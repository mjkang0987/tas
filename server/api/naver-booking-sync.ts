import type {NextApiRequest, NextApiResponse} from 'next';

import {Prisma} from '../../client/prisma/generated/prisma/client';

import {prisma} from '../db/prisma';
import {getApiSession, requireRole} from '../auth/api-session';
import {releaseReservationBenefits} from '../db/reservation-benefits';
import {getValidAccessTokenWithReason} from './gmail/token-manager';
import {
    listNaverBookingEmails,
    listNaverCancellationEmails,
    getEmailContent,
    describeEmailFetchFailure,
} from './gmail/gmail-client';
import {
    MAX_EMAILS_PER_LIST,
    fetchUntilRateLimited,
    isRateLimitFailure,
    listWatermark,
    nextWatermark,
    oldestFirst,
} from './gmail/sync-progress';
import {parseNaverBookingEmail, parseNaverCancellationEmail} from './gmail/naver-booking-parser';
import type {NaverBookingData} from './gmail/naver-booking-parser';
import {dbReservationToFrontend} from '../db/mappers';
import {reservationSelectWithNames} from '../db/prisma-includes';
import {calcEndTime, getLastNaverSyncTimestamp, markNaverSyncCompleted} from './gmail/helpers';
import {findByNameContains} from '../utils/string-matching';
import {notifySlackOps} from '../notify/slack';
import {errorSummary} from '../../client/features/notify/slack-text';
import {recordSyncNotifications} from '../db/sync-notifications';

const DEFAULT_DURATION = 30;
const ASSIGNEE_COLORS = [
    '#2D7FF9', '#E85D75', '#00A896', '#FB8C00', '#6D6F78', '#7E57C2',
];
// 10개씩 동시에 받다 Gmail 사용자별 호출 제한(403 rateLimitExceeded)에 걸렸다(2026-12-07). 절반으로 낮춘다.
const EMAIL_FETCH_CONCURRENCY = 5;

interface SyncedEntry {
    bookingId: string;
    customerName: string;
    assigneeName: string;
    appointmentDate: string;
    appointmentTime: string;
    reservationId: number;
}

interface CancelledEntry {
    bookingId: string;
    reservationId: number;
    appointmentDate: string;
    appointmentTime: string;
    customerName: string;
    assigneeName: string;
}

interface SyncContext {
    storeId: string;
    existingBookingMap: Map<string, {id: string; naverBookingUrl: string | null; serviceSummary: string | null; assigneeId: string | null; customerDeleted: boolean}>;
    assigneeMap: Map<string, {id: string; legacyId: number; color?: string | null}>;
    serviceMap: Map<string, {name: string; duration: number}>;
    nextCustomerLegacyId: number;
    nextReservationLegacyId: number;
    nextAssigneeLegacyId: number;
}

function syncNotificationFields(entry: SyncedEntry | CancelledEntry) {
    return {
        bookingId: entry.bookingId,
        reservationLegacyId: entry.reservationId,
        customerName: entry.customerName || '고객',
        assigneeName: entry.assigneeName || '미지정',
        appointmentDate: entry.appointmentDate || '',
        appointmentTime: entry.appointmentTime || '',
    };
}

export interface NaverSyncResult {
    error?: string;
    synced: SyncedEntry[];
    cancelled: CancelledEntry[];
    skipped: string[];
    errors: string[];
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', ['POST']);
        return res.status(405).end(`Method ${req.method} Not Allowed`);
    }

    const session = await getApiSession(req, res);
    if (!requireRole(session, 'owner', res)) return;

    const result = await syncNaverBookingsForStore(session.storeId);
    return res.status(200).json(result);
}

// 매장 Gmail을 파싱해 네이버 예약을 DB에 동기화한다. 세션 무관(storeId만) — 공개 예약 신청 흐름에서
// 비동기(fire-and-forget)로도 호출해 예약 겹침을 2중 검증한다.
export async function syncNaverBookingsForStore(storeId: string): Promise<NaverSyncResult> {
    // 워터마크로 저장할 값. '시작' 시각이어야 한다 — 종료 시각을 쓰면 실행 중에 도착한 메일이
    // (messages.list 스냅샷에 없었으므로) 다음 조회 범위에서 빠진다.
    const runStartedAt = new Date();

    const {token: accessToken, reason: tokenFailReason} = await getValidAccessTokenWithReason(storeId);
    if (!accessToken) {
        return {
            error: tokenFailReason === 'token_expired' ? 'gmail_token_expired' : 'gmail_not_connected',
            synced: [],
            cancelled: [],
            skipped: [],
            errors: [],
        };
    }

    const afterTimestamp = await getLastNaverSyncTimestamp(storeId);

    // 이메일 목록 조회 + 참조 데이터 DB 로드를 병렬 실행
    const [
        [bookingList, cancelList],
        existingBookings,
        allAssignees,
        allServices,
        maxCustomerLegacy,
        maxReservationLegacy,
        maxAssigneeLegacy,
    ] = await Promise.all([
        Promise.all([
            listNaverBookingEmails(accessToken, afterTimestamp),
            listNaverCancellationEmails(accessToken, afterTimestamp),
        ]),
        prisma.reservation.findMany({
            where: {storeId, naverBookingId: {not: null}},
            select: {naverBookingId: true, id: true, naverBookingUrl: true, serviceSummary: true, assigneeId: true, customer: {select: {deletedAt: true}}},
        }),
        prisma.assignee.findMany({
            where: {storeId},
            select: {id: true, name: true, legacyId: true, color: true},
        }),
        prisma.service.findMany({
            where: {storeId},
            select: {name: true, duration: true},
        }),
        prisma.customer.findFirst({
            where: {storeId},
            orderBy: {legacyId: {sort: 'desc', nulls: 'last'}},
            select: {legacyId: true},
        }),
        prisma.reservation.findFirst({
            where: {storeId},
            orderBy: {legacyId: {sort: 'desc', nulls: 'last'}},
            select: {legacyId: true},
        }),
        prisma.assignee.findFirst({
            where: {storeId},
            orderBy: {legacyId: {sort: 'desc', nulls: 'last'}},
            select: {legacyId: true},
        }),
    ]);

    // 취소 이메일이 예약 확정 쿼리에도 매칭되는 경우 제거
    const cancelIdSet = new Set(cancelList.ids);
    // 오래된 순으로, 한 실행에 MAX_EMAILS_PER_LIST 통까지만. 나머지는 다음 실행이 이어 받는다.
    const bookingPick = oldestFirst(bookingList.ids.filter((id) => !cancelIdSet.has(id)), MAX_EMAILS_PER_LIST);
    const cancelPick = oldestFirst(cancelList.ids, MAX_EMAILS_PER_LIST);
    const bookingMessageIds = bookingPick.ids;
    const cancelMessageIds = cancelPick.ids;

    const ctx: SyncContext = {
        storeId,
        existingBookingMap: new Map(
            existingBookings
                .filter((r) => r.naverBookingId)
                .map((r) => [r.naverBookingId!, {id: r.id, naverBookingUrl: r.naverBookingUrl, serviceSummary: r.serviceSummary, assigneeId: r.assigneeId, customerDeleted: r.customer.deletedAt !== null}])
        ),
        assigneeMap: new Map(
            allAssignees.map((d) => [d.name, {id: d.id, legacyId: d.legacyId ?? 0, color: d.color}])
        ),
        serviceMap: new Map(allServices.map((s) => [s.name, s])),
        nextCustomerLegacyId: (maxCustomerLegacy?.legacyId ?? 0) + 1,
        nextReservationLegacyId: (maxReservationLegacy?.legacyId ?? 0) + 1,
        nextAssigneeLegacyId: (maxAssigneeLegacy?.legacyId ?? 0) + 1,
    };

    const synced: SyncedEntry[] = [];
    const cancelled: CancelledEntry[] = [];
    const skipped: string[] = [];
    const errors: string[] = [];
    // 취소 메일 실패만 따로 센다 — 취소가 반영되지 않으면 취소된 예약이 캘린더에
    // active로 남는(유령 예약) 유일한 경로라, 예약 메일 실패와 등급이 다르다.
    let cancelFailureCount = 0;
    // 호출 제한으로 이번 실행에서 못 본 메일 수. 오류가 아니라 '다음으로 미룸'이라 errors에 넣지 않는다.
    let rateLimitedCount = 0;
    // 워터마크 계산용: 메일별로 완전히 처리했으면 수신 시각, 아니면 null (오래된 순).
    const bookingDoneAt: Array<number | null> = [];
    const cancelDoneAt: Array<number | null> = [];

    // 이메일 본문을 배치로 병렬 fetch.
    // 예약·취소 두 배치를 Promise.all로 함께 돌리면 실동시성이 EMAIL_FETCH_CONCURRENCY의
    // 2배(=20)가 돼 Gmail burst 스로틀을 유발한다. 순차로 돌려 의도한 상한을 지킨다.
    // 호출 제한을 맞으면 그 뒤 메일(취소 목록 포함)은 부르지 않는다 — stop을 공유한다.
    const fetchOne = (id: string) => getEmailContent(accessToken, id);
    const stop = {rateLimited: false};
    const bookingContents = await fetchUntilRateLimited(bookingMessageIds, fetchOne, EMAIL_FETCH_CONCURRENCY, stop);
    const cancellationContents = await fetchUntilRateLimited(cancelMessageIds, fetchOne, EMAIL_FETCH_CONCURRENCY, stop);

    // 예약 이메일 처리 (DB 쓰기는 순차 유지)
    for (let i = 0; i < bookingMessageIds.length; i++) {
        const fetched = bookingContents[i];
        bookingDoneAt.push(null);
        if (isRateLimitFailure(fetched)) {
            rateLimitedCount++;
            continue;
        }
        if (!fetched.ok) {
            errors.push(`예약 메일 조회 실패 ${bookingMessageIds[i]} — ${describeEmailFetchFailure(fetched.failure)}`);
            continue;
        }

        const booking = parseNaverBookingEmail(fetched.html);
        if (!booking) {
            errors.push(`예약 메일 파싱 실패 ${bookingMessageIds[i]}`);
            continue;
        }

        try {
            const result = await createReservationFromBooking(ctx, booking);
            // 충돌(conflict)은 다음 폴링에서 다시 해야 하므로 처리 완료로 치지 않는다.
            if (result.status !== 'conflict') bookingDoneAt[i] = fetched.internalDate;
            if (result.status === 'created') {
                synced.push({
                    bookingId: booking.bookingId,
                    customerName: booking.customerName,
                    assigneeName: booking.assigneeName,
                    appointmentDate: booking.appointmentDate,
                    appointmentTime: booking.appointmentTime,
                    reservationId: result.legacyId,
                });
            } else if (result.status === 'conflict') {
                errors.push(
                    `예약 번호 충돌로 누락 ${booking.bookingId} — 제약 ${result.detail}`
                    + ' (동기화 동시 실행 추정, 다음 폴링에서 재시도됨)',
                );
            } else {
                skipped.push(booking.bookingId);
            }
        } catch (err) {
            errors.push(`예약 메일 처리 오류 ${bookingMessageIds[i]}: ${errorSummary(err)}`);
        }
    }

    // 취소 이메일 처리
    for (let i = 0; i < cancelMessageIds.length; i++) {
        const fetched = cancellationContents[i];
        cancelDoneAt.push(null);
        if (isRateLimitFailure(fetched)) {
            rateLimitedCount++;
            continue;
        }
        if (!fetched.ok) {
            errors.push(`취소 메일 조회 실패 ${cancelMessageIds[i]} — ${describeEmailFetchFailure(fetched.failure)}`);
            cancelFailureCount++;
            continue;
        }

        const cancellation = parseNaverCancellationEmail(fetched.html);
        if (!cancellation) {
            errors.push(`취소 메일 파싱 실패 ${cancelMessageIds[i]}`);
            cancelFailureCount++;
            continue;
        }

        try {
            const result = await cancelReservationByBookingId(storeId, cancellation.bookingId);
            cancelDoneAt[i] = fetched.internalDate;
            if (result.status === 'cancelled') {
                cancelled.push({
                    bookingId: cancellation.bookingId,
                    reservationId: result.legacyId,
                    appointmentDate: result.appointmentDate,
                    appointmentTime: result.appointmentTime,
                    customerName: result.customerName,
                    assigneeName: result.assigneeName,
                });
            } else {
                skipped.push(cancellation.bookingId);
            }
        } catch (err) {
            errors.push(`취소 메일 처리 오류 ${cancelMessageIds[i]}: ${errorSummary(err)}`);
            cancelFailureCount++;
        }
    }

    // 매장 알림으로 남긴다 — 이 결과를 받는 브라우저(또는 공개 예약 흐름의 서버)만 아는 게 아니라 매장의 모든 기기가 본다.
    await recordSyncNotifications(storeId, [
        ...synced.map((entry) => ({type: 'sync' as const, ...syncNotificationFields(entry)})),
        ...cancelled.map((entry) => ({type: 'cancel' as const, ...syncNotificationFields(entry)})),
    ]);

    // 동기화 실패(파싱/생성/취소 오류)는 운영 채널로 1건 요약 전송.
    // 폴링이 반복되므로 건별이 아닌 폴링 1회당 요약으로 노이즈를 줄인다.
    if (errors.length > 0 || rateLimitedCount > 0) {
        await notifySyncFailure(storeId, errors, cancelFailureCount, rateLimitedCount);
    }

    // 워터마크는 '앞에서부터 끊김 없이 처리한 데까지'만 옮긴다(유실 방지).
    //   - 전부 처리하고 두 목록을 끝까지 봤으면 실행 시작 시각
    //   - 실패·호출 제한·상한으로 멈췄으면, 그 앞 마지막 메일 시각까지 (실패한 메일보다 뒤로는 안 넘김)
    //   - 목록을 끝까지 못 받았으면(페이지 실패 / MAX_PAGES / 쿨다운) 그대로
    // 그래서 한 번 실패해도 기준이 통째로 멈추지 않는다 — 예전엔 멈춘 채 범위만 넓어져 매번 수백 통을
    // 받다 호출 제한에 걸리는 악순환이었다(2026-12-07).
    const watermark = nextWatermark([
        listWatermark(bookingDoneAt, !bookingPick.capped, bookingList.complete),
        listWatermark(cancelDoneAt, !cancelPick.capped, cancelList.complete),
    ], runStartedAt);
    if (watermark) {
        await markNaverSyncCompleted(storeId, watermark);
    }

    return {synced, cancelled, skipped, errors};
}

// 실패 요약을 ops 채널로. 매장명이 없으면 멀티매장에서 어느 매장인지 알 수 없어 반드시 붙인다.
// 알림 전송 실패가 동기화 결과를 뒤엎지 않도록 삼킨다.
async function notifySyncFailure(
    storeId: string,
    errors: string[],
    cancelFailureCount: number,
    rateLimitedCount: number,
): Promise<void> {
    try {
        const store = await prisma.store.findUnique({where: {id: storeId}, select: {name: true}});
        const prefix = store?.name ? `*[${store.name}]* ` : '';
        const head = errors.slice(0, 5).map((e) => `• ${e}`).join('\n');
        const more = errors.length > 5 ? `\n…외 ${errors.length - 5}건` : '';
        const cancelWarning = cancelFailureCount > 0
            ? `\n⚠️ 이 중 취소 메일 ${cancelFailureCount}건 — 취소된 예약이 캘린더에 남아 있을 수 있습니다.`
            : '';
        // 호출 제한은 건마다 쏟아내지 않고 한 줄로. 다음 실행이 이어 받으므로 실패가 아니다.
        const rateLimitLine = rateLimitedCount > 0
            ? `⏸ ${prefix}Gmail 호출 제한으로 메일 ${rateLimitedCount}통은 다음 동기화로 미룸`
            : '';

        await notifySlackOps(errors.length > 0
            ? `🛑 ${prefix}*네이버 동기화 실패* (${errors.length}건)\n${head}${more}${cancelWarning}${rateLimitLine ? `\n${rateLimitLine}` : ''}`
            : rateLimitLine);
    } catch (err) {
        console.error('[naver-sync] 실패 알림 전송 오류', err);
    }
}

// P2002가 어느 제약에서 났는지. naverBookingId 중복이면 이미 동기화된 예약(정상),
// legacyId 충돌이면 동시 실행이 같은 번호를 발급한 경쟁 상황이라 의미가 전혀 다르다.
function p2002Target(err: Prisma.PrismaClientKnownRequestError): string {
    const target = (err.meta as {target?: unknown} | undefined)?.target;
    if (Array.isArray(target)) return target.join(',');
    if (typeof target === 'string') return target;
    return '';
}

async function createReservationFromBooking(
    ctx: SyncContext,
    booking: NaverBookingData,
): Promise<{status: 'created'; legacyId: number} | {status: 'skipped'} | {status: 'conflict'; detail: string}> {
    const {storeId, existingBookingMap, assigneeMap, serviceMap} = ctx;

    // 중복 확인 — DB 조회 없이 메모리에서 처리
    const existing = existingBookingMap.get(booking.bookingId);
    if (existing) {
        const updates: Record<string, string | null> = {};
        // 삭제(익명 처리)된 고객의 예약은 링크를 되살리지 않는다 — 네이버 예약 페이지에 이름·연락처가 그대로 있다.
        if (booking.bookingUrl && !existing.naverBookingUrl && !existing.customerDeleted && booking.bookingUrl.includes('partner.booking.naver.com')) {
            updates.naverBookingUrl = booking.bookingUrl;
        }
        if ((!existing.serviceSummary || existing.serviceSummary === booking.assigneeName) && booking.services.length > 0) {
            const names = booking.services.map((s) => s.name);
            updates.serviceSummary = names.join('+');
        }
        // 담당자 미매칭 상태면 이메일에서 파싱한 담당자명으로 매칭
        if (!existing.assigneeId && booking.assigneeName) {
            const assignee = findByNameContains(assigneeMap, booking.assigneeName);
            if (assignee) {
                updates.assigneeId = assignee.id;
            }
        }
        if (Object.keys(updates).length > 0) {
            await prisma.reservation.update({
                where: {id: existing.id},
                data: updates,
            });
        }
        return {status: 'skipped'};
    }

    // 담당자 매칭 — 메모리에서 처리, 없으면 생성 후 맵 업데이트
    let assignee = findByNameContains(assigneeMap, booking.assigneeName);
    if (!assignee && booking.assigneeName) {
        const legacyId = ctx.nextAssigneeLegacyId++;
        const usedColors = new Set(Array.from(assigneeMap.values()).map((d) => d.color).filter(Boolean));
        const available = ASSIGNEE_COLORS.filter((c) => !usedColors.has(c));
        const color = available.length > 0
            ? available[assigneeMap.size % available.length]
            : ASSIGNEE_COLORS[assigneeMap.size % ASSIGNEE_COLORS.length];
        const created = await prisma.assignee.create({
            data: {storeId, name: booking.assigneeName, status: 'active', color, legacyId},
            select: {id: true},
        });
        assignee = {id: created.id, legacyId, color};
        assigneeMap.set(booking.assigneeName, assignee);
    }

    // 서비스 매칭 — 메모리에서 처리
    let totalDuration = 0;
    const serviceNames: string[] = [];

    for (const svc of booking.services) {
        const dbService = findByNameContains(serviceMap, svc.name);
        if (dbService) {
            serviceNames.push(dbService.name);
            totalDuration += dbService.duration;
        } else {
            // 등록되지 않은 서비스 → "네이버예약" 카테고리로 자동 추가
            await prisma.service.create({
                data: {storeId, name: svc.name, duration: DEFAULT_DURATION, category: '네이버예약', price: svc.price},
            });
            serviceMap.set(svc.name, {name: svc.name, duration: DEFAULT_DURATION});
            serviceNames.push(svc.name);
            totalDuration += DEFAULT_DURATION;
        }
    }

    if (totalDuration === 0) totalDuration = DEFAULT_DURATION;

    const endTime = calcEndTime(booking.appointmentTime, totalDuration);
    const totalPrice = booking.services.reduce((sum, s) => sum + s.price, 0);
    const serviceSummary = serviceNames.join('+') || booking.assigneeName;

    // legacyId 메모리 카운터 사용 — DB findFirst 불필요
    const customerLegacyId = ctx.nextCustomerLegacyId++;
    const resLegacyId = ctx.nextReservationLegacyId++;

    try {
        // 고객+예약을 한 트랜잭션으로 묶는다. 예약 생성이 실패하면 고객 생성도 함께 롤백돼
        // '예약 없는 빈 고객'(orphan) 잔존을 원천 차단한다. (기존엔 고객을 먼저 커밋한 뒤
        // 예약 실패 시 best-effort 삭제라, P2002 외 오류에선 orphan이 남았다.)
        const created = await prisma.$transaction(async (tx) => {
            const customer = await tx.customer.create({
                data: {
                    storeId,
                    name: booking.customerName,
                    tel: '',
                    legacyId: customerLegacyId,
                },
                select: {id: true},
            });

            return tx.reservation.create({
                data: {
                    storeId,
                    customerId: customer.id,
                    assigneeId: assignee?.id ?? null,
                    legacyId: resLegacyId,
                    date: new Date(`${booking.appointmentDate}T00:00:00`),
                    startTime: booking.appointmentTime,
                    endTime,
                    serviceSummary,
                    status: 'active',
                    price: totalPrice,
                    memo: booking.memo || null,
                    paymentCompleted: false,
                    naverBookingId: booking.bookingId,
                    naverBookingUrl: booking.bookingUrl || null,
                    naverDeposit: booking.deposit || null,
                    channel: 'naver',
                },
                select: {id: true},
            });
        });

        // 이후 중복 체크를 위해 메모리 맵 업데이트
        existingBookingMap.set(booking.bookingId, {
            id: created.id,
            naverBookingUrl: booking.bookingUrl || null,
            serviceSummary,
            assigneeId: assignee?.id ?? null,
            customerDeleted: false,
        });

        return {status: 'created', legacyId: resLegacyId};
    } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            // 트랜잭션이 고객 생성까지 롤백하므로 수동 삭제 불필요(orphan 방지).
            const target = p2002Target(err);

            // naverBookingId 중복 = 이미 동기화된 예약. 정상 스킵.
            if (target.includes('naverBookingId')) return {status: 'skipped'};

            // 그 외(주로 legacyId) = 동기화가 겹쳐 돌면서 같은 번호를 발급한 경쟁 상황.
            // legacyId는 실행 시작 시점 max+1을 메모리에서 증가시키므로, 정시 폴링과
            // 온라인 예약이 트리거한 백그라운드 동기화가 겹치면 충돌한다.
            // 이 예약은 이번 폴링에서 누락된다(다음 폴링에서 복구) — 조용히 삼키지 않고 집계한다.
            return {status: 'conflict', detail: target || '알 수 없는 제약'};
        }
        throw err;
    }
}

async function cancelReservationByBookingId(
    storeId: string,
    bookingId: string,
): Promise<{status: 'cancelled'; legacyId: number; appointmentDate: string; appointmentTime: string; customerName: string; assigneeName: string} | {status: 'skipped'}> {
    const reservation = await prisma.reservation.findFirst({
        where: {storeId, naverBookingId: bookingId},
        select: reservationSelectWithNames,
    });

    if (!reservation) return {status: 'skipped'};
    if (reservation.status === 'cancelled' || reservation.status === 'noshow') {
        return {status: 'skipped'};
    }

    // 이미 한 번 취소 처리된 후 수동 복귀된 예약은 재취소하지 않음
    const cancelHistory = await prisma.reservationHistory.findFirst({
        where: {
            reservationId: reservation.id,
            afterJson: {path: ['status'], equals: 'cancelled'},
        },
    });
    if (cancelHistory) return {status: 'skipped'};

    const before = dbReservationToFrontend(reservation);

    // 결제한 예약이면 쓴 쿠폰·회원권·적립금을 돌려주고 결제를 비운다(매장 화면 취소와 같은 규칙).
    // 동기화를 부른 화면은 이 뒤 고객·예약을 다시 받는다.
    const updatedReservation = await prisma.$transaction(async (tx) => {
        await releaseReservationBenefits(tx, storeId, reservation.id, {clearPayment: true});
        return tx.reservation.update({
            where: {id: reservation.id},
            data: {status: 'cancelled'},
            select: reservationSelectWithNames,
        });
    });

    const after = dbReservationToFrontend(updatedReservation);

    await prisma.reservationHistory.create({
        data: {
            storeId,
            reservationId: reservation.id,
            beforeJson: before as object,
            afterJson: after as object,
        },
    });

    return {
        status: 'cancelled',
        legacyId: reservation.legacyId!,
        appointmentDate: before.date,
        appointmentTime: before.startTime,
        customerName: reservation.customer?.name || '고객',
        assigneeName: reservation.assignee?.name || '미지정',
    };
}
