import type {NextApiRequest, NextApiResponse} from 'next';

import {prisma} from '../db/prisma';
import {createWithFreeLegacyId, isUniqueConflict, nextReservationLegacyId} from '../db/legacy-id';
import {releaseReservationBenefits, type PointRefund} from '../db/reservation-benefits';
import {getApiSession, requireRole} from '../auth/api-session';
import {
    dbReservationToFrontend,
    dbHistoryToFrontend,
    frontendReservationStatusToDb,
    frontendPaymentMethodToDb,
    frontendChannelToDb,
} from '../db/mappers';
import {reservationSelect} from '../db/prisma-includes';
import {notifySlackForStore, customerNoteLine} from '../notify/slack';
import type {Reservation, ReservationStatus} from '../../client/features/reservations/model';
import {hasCompletedPayment} from '../../client/features/reservations/model';
import {parseReservationListQuery} from '../../client/features/reservations/listQuery';

async function resolveCustomerCuid(storeId: string, legacyId: number): Promise<string | null> {
    const customer = await prisma.customer.findUnique({
        where: {storeId_legacyId: {storeId, legacyId}},
        select: {id: true},
    });
    return customer?.id ?? null;
}

async function resolveAssigneeCuid(storeId: string, legacyId: number | undefined): Promise<string | null> {
    if (!legacyId) return null;
    const assignee = await prisma.assignee.findUnique({
        where: {storeId_legacyId: {storeId, legacyId}},
        select: {id: true},
    });
    return assignee?.id ?? null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    const session = await getApiSession(req, res);

    if (req.method === 'GET') {
        if (!requireRole(session, 'staff', res)) return;
        const storeId = session.storeId;

        const query = parseReservationListQuery(req.query);
        if (query.kind === 'invalid') return res.status(400).json({error: query.error});

        if (query.kind === 'range' || query.kind === 'customer') {
            const where =
                query.kind === 'range'
                    ? {
                          storeId,
                          // 저장 규칙(횡단 규칙 1)과 같은 서버 로컬 자정 기준. 끝은 "다음 날 자정 미만" 이라야
                          // 자정이 아닌 시각으로 들어간 행(시드·옛 데이터)도 그 날에 포함된다(lte 자정이면 빠진다).
                          date: {
                              gte: new Date(`${query.from}T00:00:00`),
                              ...(query.toExclusive ? {lt: new Date(`${query.toExclusive}T00:00:00`)} : {}),
                          },
                      }
                    : {storeId, customer: {legacyId: query.customerId}};
            const rows = await prisma.reservation.findMany({where, select: reservationSelect});
            return res.status(200).json({reservations: rows.map(dbReservationToFrontend)});
        }

        if (query.kind === 'id') {
            const [row, histories] = await Promise.all([
                prisma.reservation.findUnique({
                    where: {storeId_legacyId: {storeId, legacyId: query.id}},
                    select: reservationSelect,
                }),
                prisma.reservationHistory.findMany({
                    where: {storeId, reservation: {storeId, legacyId: query.id}},
                    select: {
                        reservationId: true,
                        beforeJson: true,
                        afterJson: true,
                        createdAt: true,
                        reservation: {select: {legacyId: true}},
                    },
                    orderBy: {createdAt: 'asc'},
                }),
            ]);
            if (!row) return res.status(404).json({error: 'Reservation not found'});
            return res.status(200).json({
                reservation: dbReservationToFrontend(row),
                history: histories.map(dbHistoryToFrontend),
            });
        }

        // 파라미터 없음: 앱(iOS·안드로이드)이 쓰는 전체 응답. 두 앱이 달 단위로 옮길 때까지 모양을 바꾸지 않는다.
        const [dbReservations, dbHistories] = await Promise.all([
            prisma.reservation.findMany({
                where: {storeId: session.storeId},
                select: reservationSelect,
            }),
            prisma.reservationHistory.findMany({
                where: {storeId: session.storeId},
                include: {reservation: {select: {legacyId: true}}},
                orderBy: {createdAt: 'asc'},
            }),
        ]);

        const reservations = dbReservations.map(dbReservationToFrontend);
        const history = dbHistories.map(dbHistoryToFrontend);

        return res.status(200).json({reservations, history});
    }

    if (req.method === 'POST') {
        if (!requireRole(session, 'staff', res)) return;

        const reservation = req.body as Reservation;

        const customerId = await resolveCustomerCuid(session.storeId, reservation.customerId);
        if (!customerId) {
            return res.status(400).json({error: 'Customer not found'});
        }

        const assigneeId = await resolveAssigneeCuid(session.storeId, reservation.assigneeId);

        const paymentEntries = (reservation.paymentEntries ?? []).map((e) => ({
            method: frontendPaymentMethodToDb(e.method),
            amount: e.amount,
        }));

        // 번호는 서버가 최종으로 정한다 — 화면이 보낸 번호가 네이버 동기화·온라인 예약이 먼저 쓴 번호면
        // 예전엔 P2002 로 500 이 나 예약이 사라졌다. 겹치면 DB 최대+1 로 다시 만들고 실제 번호를 응답한다.
        // 웹은 임시 번호를 음수로 보낸다(서버 번호와 겹치지 않게) — 양의 정수가 아니면 처음부터 새 번호.
        const preferredFree = Number.isInteger(reservation.id) && reservation.id > 0;
        let created;
        try {
            created = await createWithFreeLegacyId(reservation.id, preferredFree, () => nextReservationLegacyId(session.storeId), (legacyId) => prisma.reservation.create({
                data: {
                    storeId: session.storeId,
                    legacyId,
                    customerId,
                    assigneeId,
                    date: new Date(`${reservation.date}T00:00:00`),
                    startTime: reservation.startTime,
                    endTime: reservation.endTime,
                    serviceSummary: reservation.service,
                    status: frontendReservationStatusToDb(reservation.status),
                    price: reservation.price ?? 0,
                    memo: reservation.memo ?? null,
                    paymentCompleted: reservation.paymentCompleted ?? false,
                    pointEarned: reservation.pointEarned ?? 0,
                    ...(reservation.channel && { channel: frontendChannelToDb(reservation.channel) }),
                    paymentEntries: paymentEntries.length > 0
                        ? {createMany: {data: paymentEntries}}
                        : undefined,
                },
                select: reservationSelect,
            }));
        } catch (err) {
            // 몇 번 다시 골라도 겹치면(동시에 여럿이 만드는 중) 500 대신 다시 시도하라고 알린다.
            if (isUniqueConflict(err)) return res.status(409).json({error: 'Reservation id conflict'});
            throw err;
        }

        await notifySlackForStore(session.storeId,
            `🗓️ *새 예약*\n• 날짜: ${reservation.date}`
            + `\n• 시간: ${reservation.startTime}~${reservation.endTime}`
            + `\n• 시술: ${reservation.service ?? '-'}`
            + await customerNoteLine(customerId)
        );

        return res.status(201).json({reservation: dbReservationToFrontend(created)});
    }

    if (req.method === 'PUT') {
        if (!requireRole(session, 'staff', res)) return;

        // 일괄 분기: 서비스 카탈로그 수정으로 다수 예약의 시술명·가격·종료시각만 바뀌는 경우.
        // 한 트랜잭션으로 N건 update + 이력 기록. Slack 미발송(카탈로그 변경은 매장 알림 대상 아님),
        // 클라가 N개 개별 PUT을 동시 발사하던 것을 단일 요청으로 대체(풀 고갈·알림 도배·무음 유실 제거).
        const batch = (req.body as {updates?: Array<{prev: Reservation; updated: Reservation}>}).updates;
        if (Array.isArray(batch)) {
            if (batch.length === 0) return res.status(200).json({count: 0});

            const dbRows = await prisma.reservation.findMany({
                where: {storeId: session.storeId, legacyId: {in: batch.map(({prev}) => prev.id)}},
                select: {id: true, legacyId: true},
            });
            const cuidByLegacy = new Map(dbRows.map((r) => [r.legacyId, r.id]));

            const ops = batch.flatMap(({prev, updated}) => {
                const dbId = cuidByLegacy.get(prev.id);
                if (!dbId) return []; // DB에 없는 예약(이미 삭제 등)은 건너뜀

                return [
                    prisma.reservation.update({
                        where: {id: dbId},
                        data: {
                            serviceSummary: updated.service,
                            price: updated.price ?? 0,
                            endTime: updated.endTime,
                        },
                    }),
                    prisma.reservationHistory.create({
                        data: {
                            storeId: session.storeId,
                            reservationId: dbId,
                            beforeJson: prev as object,
                            afterJson: updated as object,
                        },
                    }),
                ];
            });

            await prisma.$transaction(ops);
            return res.status(200).json({count: ops.length / 2});
        }

        const {prev, updated} = req.body as { prev: Reservation; updated: Reservation };

        if (updated.status === 'completed' && !hasCompletedPayment(updated)) {
            return res.status(400).json({error: 'Only paid reservations can be completed'});
        }

        const dbReservation = await prisma.reservation.findUnique({
            where: {storeId_legacyId: {storeId: session.storeId, legacyId: prev.id}},
            select: {id: true},
        });

        if (!dbReservation) {
            return res.status(404).json({error: 'Reservation not found'});
        }

        const customerId = await resolveCustomerCuid(session.storeId, updated.customerId);
        if (!customerId) {
            return res.status(400).json({error: 'Customer not found'});
        }

        const assigneeId = await resolveAssigneeCuid(session.storeId, updated.assigneeId);

        const paymentEntries = (updated.paymentEntries ?? []).map((e) => ({
            method: frontendPaymentMethodToDb(e.method),
            amount: e.amount,
        }));

        // 결제 내역을 다시 쓴 뒤에 select 해야 새 내역이 응답에 실린다(먼저 하면 옛 내역이 돌아와 화면을 덮었다).
        const savedReservation = await prisma.$transaction(async (tx) => {
            await tx.reservationPaymentEntry.deleteMany({where: {reservationId: dbReservation.id}});
            if (paymentEntries.length > 0) {
                await tx.reservationPaymentEntry.createMany({
                    data: paymentEntries.map((e) => ({reservationId: dbReservation.id, ...e})),
                });
            }
            const saved = await tx.reservation.update({
                where: {id: dbReservation.id},
                data: {
                    customerId,
                    assigneeId,
                    date: new Date(`${updated.date}T00:00:00`),
                    startTime: updated.startTime,
                    endTime: updated.endTime,
                    serviceSummary: updated.service,
                    status: frontendReservationStatusToDb(updated.status),
                    price: updated.price ?? 0,
                    memo: updated.memo ?? null,
                    // 예약경로 — 빠져 있어 상세에서 바꿔도 새로고침하면 예전 경로였다(만들 때만 저장했다).
                    ...(updated.channel && {channel: frontendChannelToDb(updated.channel)}),
                    paymentCompleted: updated.paymentCompleted ?? false,
                    pointEarned: updated.pointEarned ?? 0,
                },
                select: reservationSelect,
            });
            await tx.reservationHistory.create({
                data: {
                    storeId: session.storeId,
                    reservationId: dbReservation.id,
                    beforeJson: prev as object,
                    afterJson: updated as object,
                },
            });
            return saved;
        });

        const entry = {
            reservationId: prev.id,
            before: prev,
            after: updated,
            timestamp: new Date().toISOString(),
        };

        // 일정·시술·담당자가 실제로 바뀐 경우에만 알림 (결제만 저장한 경우 제외)
        const scheduleChanged = prev.date !== updated.date
            || prev.startTime !== updated.startTime
            || prev.endTime !== updated.endTime
            || prev.service !== updated.service
            || prev.assigneeId !== updated.assigneeId;
        if (scheduleChanged) {
            await notifySlackForStore(session.storeId,
                `✏️ *예약 변경*\n• 날짜: ${updated.date}`
                + `\n• 시간: ${updated.startTime}~${updated.endTime}`
                + `\n• 시술: ${updated.service ?? '-'}`
                + await customerNoteLine(customerId)
                + `\n• (이전) ${prev.date} ${prev.startTime}~${prev.endTime} ${prev.service ?? '-'}`
            );
        }

        return res.status(200).json({reservation: dbReservationToFrontend(savedReservation), historyEntry: entry});
    }

    if (req.method === 'PATCH') {
        if (!requireRole(session, 'staff', res)) return;

        const {id, status, reason} = req.body as { id: number; status: ReservationStatus; reason?: string };
        // 취소 사유(선택). 고객 조회 페이지에 노출. 빈 값은 저장하지 않음(고객 페이지가 기본문구로 대체).
        const decisionReason = typeof reason === 'string' ? reason.trim().slice(0, 300) : '';

        const dbReservation = await prisma.reservation.findUnique({
            where: {storeId_legacyId: {storeId: session.storeId, legacyId: id}},
            select: reservationSelect,
        });

        if (!dbReservation) {
            return res.status(404).json({error: 'Reservation not found'});
        }

        const before = dbReservationToFrontend(dbReservation);

        // 상태 변경과 이력 기록을 한 트랜잭션으로 묶어 원자화(이력 생성 실패 시 상태도 롤백).
        let pointRefund: PointRefund | null = null;
        const after = await prisma.$transaction(async (tx) => {
            // 취소되면 그 예약에 쓴 쿠폰·회원권·적립금을 돌려주고 결제를 비운다(이미 취소였으면 다시 하지 않는다).
            // 상태를 바꾸기 전에 해야 아래 select 가 비워진 결제를 담는다.
            if (status === 'cancelled' && dbReservation.status !== 'cancelled') {
                pointRefund = await releaseReservationBenefits(tx, session.storeId, dbReservation.id, {clearPayment: true});
            }

            const updatedReservation = await tx.reservation.update({
                where: {id: dbReservation.id},
                data: {
                    status: frontendReservationStatusToDb(status),
                    ...(decisionReason ? {decisionReason} : {}),
                },
                select: reservationSelect,
            });

            const afterFront = dbReservationToFrontend(updatedReservation);

            await tx.reservationHistory.create({
                data: {
                    storeId: session.storeId,
                    reservationId: dbReservation.id,
                    beforeJson: before as object,
                    afterJson: afterFront as object,
                },
            });

            return afterFront;
        });

        const entry = {
            reservationId: id,
            before,
            after,
            timestamp: new Date().toISOString(),
        };

        if (after.status === 'cancelled') {
            await notifySlackForStore(session.storeId,
                `❌ *예약 취소*\n• 날짜: ${after.date}`
                + `\n• 시간: ${after.startTime}~${after.endTime}`
                + `\n• 시술: ${after.service ?? '-'}`
                + await customerNoteLine(dbReservation.customerId)
            );
        } else if (after.status === 'noshow') {
            await notifySlackForStore(session.storeId,
                `🚫 *노쇼*\n• 날짜: ${after.date}`
                + `\n• 시간: ${after.startTime}~${after.endTime}`
                + `\n• 시술: ${after.service ?? '-'}`
                + await customerNoteLine(dbReservation.customerId)
            );
        }

        return res.status(200).json({reservation: after, historyEntry: entry, pointRefund});
    }

    if (req.method === 'DELETE') {
        // 예약 영구 삭제는 매니저 이상(매니저·오너).
        if (!requireRole(session, 'manager', res)) return;

        const {id} = req.body as { id: number };

        const dbReservation = await prisma.reservation.findUnique({
            where: {storeId_legacyId: {storeId: session.storeId, legacyId: id}},
            // publicToken·decisionReason 은 삭제 흔적에만 쓰므로 공유 select 를 넓히지 않고 여기서만 더한다
            // (공유 select 를 넓히면 새 컬럼이 메인 예약 조회에 실려 배포순서 사고 위험이 생긴다).
            select: {...reservationSelect, publicToken: true, decisionReason: true},
        });

        if (!dbReservation) {
            return res.status(404).json({error: 'Reservation not found'});
        }

        const deleted = dbReservationToFrontend(dbReservation);

        // 결제내역·예약이력은 cascade 삭제, 포인트이력의 참조는 SET NULL 로 정리됨.
        //
        // 예약페이지로 들어온 건(publicToken 보유)은 고객이 이미 관리 링크를 받아 갔다. 행을 그냥
        // 지우면 그 링크가 404가 돼 고객은 취소된 건지 링크가 잘못된 건지 알 수 없다. 그래서
        // 고객 조회에 필요한 최소 정보만 흔적으로 남기고 지운다(매장 화면에는 남지 않는다).
        // 흔적 생성과 삭제는 한 트랜잭션 — 흔적만 남고 예약이 살아 있는 상태를 만들지 않는다.
        const {publicToken} = dbReservation;
        let pointRefund: PointRefund | null = null;
        await prisma.$transaction(async (tx) => {
            // 지우기 전에 쓴 쿠폰·회원권·적립금을 돌려준다 — 지우면 연결만 풀리고(SET NULL) 사용됨으로 남는다.
            pointRefund = await releaseReservationBenefits(tx, session.storeId, dbReservation.id, {clearPayment: false});
            if (publicToken) await tx.deletedBooking.create({
                data: {
                    storeId: session.storeId,
                    customerId: dbReservation.customerId,
                    publicToken,
                    date: dbReservation.date,
                    startTime: dbReservation.startTime,
                    endTime: dbReservation.endTime,
                    serviceSummary: dbReservation.serviceSummary,
                    // 사유는 **이미 취소된 건**에서만 가져온다. decisionReason 은 취소 전용이 아니라
                    // 승인 시에도 쓰이므로(book-requests.ts), 확정 상태 예약을 삭제하면 "취소됨 ·
                    // 사유: 확정됐습니다" 처럼 승인 문구가 취소 사유로 둔갑한다.
                    // 비우면 고객 페이지가 매장 취소 안내문구 → 기본 취소문구 순으로 대체한다.
                    reason: dbReservation.status === 'cancelled' ? dbReservation.decisionReason : null,
                },
            });
            await tx.reservation.delete({where: {id: dbReservation.id}});
        });

        await notifySlackForStore(session.storeId,
            `🗑️ *예약 삭제*\n• 날짜: ${deleted.date}`
            + `\n• 시간: ${deleted.startTime}~${deleted.endTime}`
            + `\n• 시술: ${deleted.service ?? '-'}`
            + await customerNoteLine(dbReservation.customerId)
        );

        // 돌려준 적립금 — 화면이 잔액·이력을 이 값으로 맞춘다(다시 저장하지 않는다).
        return res.status(200).json({ok: true, pointRefund});
    }

    res.setHeader('Allow', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
}
