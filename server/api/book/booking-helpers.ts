// 공개 온라인 예약 API 공용 헬퍼(availability·reserve 공유).
import {prisma} from '../../db/prisma';
import {parseI18nText} from '../../db/mappers';
import {DEFAULT_BOOKING_SETTINGS, parseBookableServiceNames} from '../../../client/features/store-settings/model';
import type {BookingSettings} from '../../../client/features/store-settings/model';

const KST_OFFSET_MIN = 9 * 60; // Asia/Seoul (UTC+9), 이 앱은 한국 전용
const MINUTES_PER_DAY = 24 * 60;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export function isValidDateStr(v: unknown): v is string {
    return typeof v === 'string' && DATE_RE.test(v);
}

export function isValidTimeStr(v: unknown): v is string {
    return typeof v === 'string' && TIME_RE.test(v);
}

// 자정 UTC 기준 일련번호(달력일 비교용). dayIndex 산출·날짜 범위 비교에 쓴다.
function dayNumber(dateStr: string): number {
    return Math.floor(Date.parse(`${dateStr}T00:00:00Z`) / (MINUTES_PER_DAY * 60000));
}

// 해당 달력일의 스케줄 인덱스(0=월 … 6=일). 앱이 AssigneeSchedule.dayIndex·StoreBusinessHour.dayIndex를
// (getDay()+6)%7 = 월=0 규칙으로 저장하므로 동일 규칙으로 맞춘다(요일 어긋남 방지).
// 시간대 영향 없이 UTC 정오로 계산.
export function dayIndexOf(dateStr: string): number {
    return (new Date(`${dateStr}T12:00:00Z`).getUTCDay() + 6) % 7;
}

// KST 기준 "오늘"(YYYY-MM-DD)과 자정 이후 경과 분.
export function nowKst(): {todayStr: string; minutesOfDay: number} {
    const shifted = new Date(Date.now() + KST_OFFSET_MIN * 60000);
    return {
        todayStr: shifted.toISOString().slice(0, 10),
        minutesOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    };
}

export interface DateWindow {
    ok: boolean;
    reason?: 'past' | 'too_far' | 'closed';
    minStartMinute: number; // 슬롯 계산에 넘길 최소 시작 분(자정 기준)
}

// 예약 날짜가 [오늘 … 오늘+maxAdvanceDays] 범위·비휴무인지 판정하고,
// 최소 사전시간(now+minLead)을 반영한 minStartMinute를 돌려준다.
export function evaluateDateWindow(
    dateStr: string,
    settings: Pick<BookingSettings, 'minLeadMinutes' | 'maxAdvanceDays'>,
    closedDates: string[],
): DateWindow {
    const {todayStr, minutesOfDay} = nowKst();
    const todayNum = dayNumber(todayStr);
    const targetNum = dayNumber(dateStr);

    if (targetNum < todayNum) return {ok: false, reason: 'past', minStartMinute: 0};
    if (targetNum > todayNum + settings.maxAdvanceDays) return {ok: false, reason: 'too_far', minStartMinute: 0};
    if (closedDates.includes(dateStr)) return {ok: false, reason: 'closed', minStartMinute: 0};

    const nowAbsolute = todayNum * MINUTES_PER_DAY + minutesOfDay;
    const earliestAbsolute = nowAbsolute + settings.minLeadMinutes;
    const targetStartAbsolute = targetNum * MINUTES_PER_DAY;
    const minStartMinute = Math.max(0, earliestAbsolute - targetStartAbsolute);

    return {ok: true, minStartMinute};
}

export interface PublicStore {
    id: string;
    name: string;
    nameI18nJson: unknown; // 매장 이름 번역(미리보기 카드 제목용)
    shopType: string | null;
}

// 온라인 예약이 켜진 매장만 조회. 없으면 null.
export async function findBookableStore(slug: string): Promise<PublicStore | null> {
    if (!slug) return null;
    return prisma.store.findFirst({
        where: {bookingSlug: slug.toLowerCase(), useOnlineBooking: true},
        select: {id: true, name: true, nameI18nJson: true, shopType: true},
    });
}

// 공개 예약 관리 링크(토큰)로 예약을 조회. 토큰이 추측 불가·unique 라 매장 스코프를 대신한다.
// 전용 select(공유 reservationSelect 미사용) — 새 컬럼을 메인 예약 조회에 노출하지 않아 배포순서 독립 유지.
export async function findReservationByPublicToken(token: string) {
    if (!token) return null;
    return prisma.reservation.findFirst({
        where: {publicToken: token},
        select: {
            id: true,
            legacyId: true,
            storeId: true,
            status: true,
            date: true,
            startTime: true,
            endTime: true,
            serviceSummary: true,
            assigneeId: true,
            pendingAction: true,
            pendingPayloadJson: true,
            pendingRequestedAt: true,
            decisionReason: true,
            store: {select: {name: true, nameI18nJson: true, shopType: true, bookingSlug: true, useOnlineBooking: true, useMembershipSystem: true, useCouponSystem: true}},
            assignee: {select: {name: true, nameI18nJson: true}},
            customer: {select: {id: true, name: true, tel: true}},
        },
    });
}

// 예약 요약(serviceSummary)을 쪼개 번역을 붙일 매장 서비스 이름·번역. 손님 화면이 언어에 맞게 고른다.
// 응답엔 쪼갠 결과(그 예약에 든 이름)만 낸다. 매장 서비스 목록 전체를 내지 않는다.
export async function loadServiceNameI18n(storeId: string) {
    const rows = await prisma.service.findMany({where: {storeId}, select: {name: true, nameI18nJson: true}});
    return rows.map((r) => ({name: r.name, nameI18n: parseI18nText(r.nameI18nJson)}));
}

// 오너가 영구 삭제한 온라인 예약의 흔적. 예약 행이 사라져도 고객이 받아 간 관리 링크가
// 404로 죽지 않게 하려고 남겨 둔 최소 정보다(DeletedBooking). 없으면 null.
export async function findDeletedBookingByPublicToken(token: string) {
    if (!token) return null;
    return prisma.deletedBooking.findUnique({
        where: {publicToken: token},
        select: {
            storeId: true,
            date: true,
            startTime: true,
            endTime: true,
            serviceSummary: true,
            reason: true,
        },
    });
}

// 매장 예약 규칙(없으면 기본값).
export async function loadBookingSettings(storeId: string): Promise<BookingSettings> {
    const row = await prisma.storeBookingSettings.findUnique({where: {storeId}});
    if (!row) return DEFAULT_BOOKING_SETTINGS;
    return {
        slotIntervalMin: row.slotIntervalMin,
        minLeadMinutes: row.minLeadMinutes,
        maxAdvanceDays: row.maxAdvanceDays,
        allowAssigneeChoice: row.allowAssigneeChoice,
        contactTel: row.contactTel,
        noticeText: row.noticeText,
        noticeI18n: parseI18nText(row.noticeI18nJson),
        doneText: row.doneText,
        doneI18n: parseI18nText(row.doneI18nJson),
        confirmText: row.confirmText,
        confirmI18n: parseI18nText(row.confirmI18nJson),
        cancelText: row.cancelText,
        cancelI18n: parseI18nText(row.cancelI18nJson),
        bookableServiceNames: parseBookableServiceNames(row.bookableServiceIdsJson),
    };
}
