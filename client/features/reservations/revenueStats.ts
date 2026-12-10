import type {PaymentMethod, Reservation, ReservationChannel, ReservationMap} from './model';
import {getReservationRevenue, isRevenuePaymentMethod} from './model';
import {parseServiceString, sumPrice} from '../services/model';

interface RevenueItem {
    reservationId: number;
    service: string;
    price: number;
    startTime: string;
}

export interface DailyRevenue {
    items: RevenueItem[];
    total: number;
    count: number;
}

export interface MonthlyDayEntry {
    dateKey: string;
    total: number;
    count: number;
}

export interface MonthlyRevenue {
    days: MonthlyDayEntry[];
    total: number;
    count: number;
}

export interface RangeRevenue {
    days: MonthlyDayEntry[];
    total: number;
    count: number;
}

export interface RevenueSeriesEntry {
    dateKey: string;
    total: number;
    count: number;
}

export interface RevenueAssigneeEntry {
    assigneeId: number | null;
    total: number;
    count: number;
}

export interface RevenuePaymentEntry {
    method: PaymentMethod;
    total: number;
}

export interface RevenueChannelEntry {
    channel: ReservationChannel;
    count: number;
}

export interface RevenueInsights {
    series: RevenueSeriesEntry[];
    assignees: RevenueAssigneeEntry[];
    payments: RevenuePaymentEntry[];
    channels: RevenueChannelEntry[];
    paidTotal: number;
    averagePrice: number;
    newCustomerCount: number;
    returningCustomerCount: number;
}

export interface CustomerNoshowRateEntry {
    customerId: number;
    total: number;
    noshow: number;
    rate: number;
}

export interface AssigneeCancellationRateEntry {
    assigneeId: number | null;
    total: number;
    cancelled: number;
    rate: number;
}

export interface OperationInsights {
    customerNoshowRates: CustomerNoshowRateEntry[];
    assigneeCancellationRates: AssigneeCancellationRateEntry[];
    totalReservations: number;
    totalNoshowCount: number;
    totalCancelledCount: number;
    totalNoshowRate: number;
    totalCancelledRate: number;
}

export type RevenueFilterMode = 'completed' | 'booked';

export function resolvePrice(service: string, price?: number): number {
    if (price != null) return price;
    return sumPrice(parseServiceString(service));
}

/** 예약의 매출 — 서비스 금액에서 할인·적립금으로 낸 만큼 뺀 값(받은 돈 기준). 매출 합계는 모두 이걸 쓴다 */
export function resolveRevenue(reservation: Reservation): number {
    return getReservationRevenue(resolvePrice(reservation.service, reservation.price), reservation.paymentEntries);
}

export function matchAssignee(assigneeId: number | null | undefined, targetAssigneeId: number | null): boolean {
    if (targetAssigneeId == null) return true;
    // 0 = 캘린더 '미지정' — 카드 거르기(`calendarAssigneeId === 0 ? !assigneeId`)와 같은 기준
    if (targetAssigneeId === 0) return !assigneeId;
    return assigneeId === targetAssigneeId;
}

type RevenueTargetFields = Pick<Reservation, 'status' | 'assigneeId'>;

export function isCompletedReservationTarget(reservation: RevenueTargetFields, assigneeId: number | null): boolean {
    if (!matchAssignee(reservation.assigneeId, assigneeId)) return false;
    return reservation.status === 'completed';
}

export function isBookedReservationTarget(reservation: RevenueTargetFields, assigneeId: number | null): boolean {
    return (
        reservation.status !== 'cancelled' &&
        reservation.status !== 'noshow' &&
        reservation.status !== 'requested' &&
        matchAssignee(reservation.assigneeId, assigneeId)
    );
}

export function isRevenueReservationTarget(
    reservation: RevenueTargetFields,
    assigneeId: number | null,
    filterMode: RevenueFilterMode
): boolean {
    return filterMode === 'completed'
        ? isCompletedReservationTarget(reservation, assigneeId)
        : isBookedReservationTarget(reservation, assigneeId);
}

export function isPaidReservationTarget(reservation: Reservation, assigneeId: number | null): boolean {
    if (!matchAssignee(reservation.assigneeId, assigneeId)) return false;
    if (reservation.status === 'cancelled' || reservation.status === 'noshow' || reservation.status === 'requested') return false;

    if (Array.isArray(reservation.paymentEntries) && reservation.paymentEntries.length > 0) {
        return reservation.paymentEntries.some((entry) => entry.amount > 0);
    }

    return reservation.paymentCompleted === true;
}

function resolvePaymentEntries(reservation: Reservation): RevenuePaymentEntry[] {
    if (Array.isArray(reservation.paymentEntries) && reservation.paymentEntries.length > 0) {
        // 할인·적립금은 받은 돈이 아니라 결제 합계·결제수단 분포에서 뺀다.
        return reservation.paymentEntries
            .filter((entry) => entry.amount > 0 && isRevenuePaymentMethod(entry.method))
            .map((entry) => ({method: entry.method, total: entry.amount}));
    }

    if (reservation.paymentCompleted && reservation.paymentMethod) {
        return [{
            method: reservation.paymentMethod,
            total: resolveRevenue(reservation),
        }];
    }

    return [];
}

export function getDailyRevenue(
    reservationMap: ReservationMap,
    dateKey: string,
    assigneeId: number | null = null,
    filterMode: RevenueFilterMode = 'completed'
): DailyRevenue {
    const reservations = reservationMap[dateKey] ?? [];
    const active = reservations.filter((r) => isRevenueReservationTarget(r, assigneeId, filterMode));

    const items: RevenueItem[] = active.map((r) => ({
        reservationId: r.id,
        service: r.service,
        price: resolveRevenue(r),
        startTime: r.startTime,
    }));

    items.sort((a, b) => a.startTime.localeCompare(b.startTime));

    const total = items.reduce((sum, item) => sum + item.price, 0);

    return {items, total, count: items.length};
}

export function getMonthlyRevenue(
    reservationMap: ReservationMap,
    year: number,
    month: number,
    assigneeId: number | null = null,
    filterMode: RevenueFilterMode = 'completed'
): MonthlyRevenue {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const days: MonthlyDayEntry[] = [];
    let total = 0;
    let count = 0;

    for (let d = 1; d <= daysInMonth; d++) {
        const dateKey = `${prefix}-${String(d).padStart(2, '0')}`;
        const daily = getDailyRevenue(reservationMap, dateKey, assigneeId, filterMode);

        if (daily.count > 0) {
            days.push({dateKey, total: daily.total, count: daily.count});
        }

        total += daily.total;
        count += daily.count;
    }

    return {days, total, count};
}

/**
 * 고객별로 `beforeDateKey` 전(그 날 제외) 마지막 매출 대상 예약 날짜. 매출 신규/재방문 판정에 쓴다:
 * 기간 안에 대상 예약이 있는 고객은 기간 시작 전 대상 예약이 없으면 신규, 있으면 재방문이고 이 날짜가 '이전 방문'이다.
 * 서버(`/api/reservations/summary?priorVisitsBefore=`)와 게스트(로컬 맵)가 같이 쓴다.
 */
export function getPriorVisitDates(
    reservations: Iterable<Pick<Reservation, 'customerId' | 'date' | 'status' | 'assigneeId'>>,
    beforeDateKey: string,
    assigneeId: number | null,
    filterMode: RevenueFilterMode
): Map<number, string> {
    const result = new Map<number, string>();
    for (const reservation of reservations) {
        if (reservation.date >= beforeDateKey) continue;
        if (!isRevenueReservationTarget(reservation, assigneeId, filterMode)) continue;
        const current = result.get(reservation.customerId);
        if (!current || reservation.date > current) result.set(reservation.customerId, reservation.date);
    }
    return result;
}

/**
 * `priorVisitDates` 는 `getPriorVisitDates(…, startDateKey, …)` 값 — 맵이 기간만 들고 있어도 신규/재방문을 셀 수 있게.
 * 생략하면 맵에서 계산한다(맵이 전 기간일 때만 맞다).
 */
export function getRevenueInsights(
    reservationMap: ReservationMap,
    startDateKey: string,
    endDateKey: string,
    assigneeId: number | null = null,
    filterMode: RevenueFilterMode = 'completed',
    priorVisitDates: ReadonlyMap<number, string> = getPriorVisitDates(Object.values(reservationMap).flat(), startDateKey, assigneeId, filterMode)
): RevenueInsights {
    const start = new Date(startDateKey + 'T00:00:00');
    const end = new Date(endDateKey + 'T00:00:00');
    const [from, to] = start <= end ? [start, end] : [end, start];
    const series: RevenueSeriesEntry[] = [];
    const assigneeTotals = new Map<number | null, RevenueAssigneeEntry>();
    const paymentTotals = new Map<PaymentMethod, number>();
    const channelTotals = new Map<ReservationChannel, number>();
    const customerIdsInRange = new Set<number>();
    let total = 0;
    let count = 0;
    let paidTotal = 0;

    const cursor = new Date(from);

    while (cursor <= to) {
        const dateKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        const reservations = (reservationMap[dateKey] ?? []).filter((reservation) => isRevenueReservationTarget(reservation, assigneeId, filterMode));
        const dayTotal = reservations.reduce((sum, reservation) => sum + resolveRevenue(reservation), 0);

        series.push({
            dateKey,
            total: dayTotal,
            count: reservations.length,
        });

        for (const reservation of reservations) {
            const resolvedPrice = resolveRevenue(reservation);
            const entryKey = reservation.assigneeId ?? null;
            customerIdsInRange.add(reservation.customerId);
            const existingAssignee = assigneeTotals.get(entryKey);

            if (existingAssignee) {
                existingAssignee.total += resolvedPrice;
                existingAssignee.count += 1;
            } else {
                assigneeTotals.set(entryKey, {
                    assigneeId: entryKey,
                    total: resolvedPrice,
                    count: 1,
                });
            }

            const ch = reservation.channel ?? '전화예약';
            channelTotals.set(ch, (channelTotals.get(ch) ?? 0) + 1);

            for (const paymentEntry of resolvePaymentEntries(reservation)) {
                paymentTotals.set(paymentEntry.method, (paymentTotals.get(paymentEntry.method) ?? 0) + paymentEntry.total);
                paidTotal += paymentEntry.total;
            }
        }

        total += dayTotal;
        count += reservations.length;
        cursor.setDate(cursor.getDate() + 1);
    }

    let newCustomerCount = 0;
    let returningCustomerCount = 0;

    for (const customerId of customerIdsInRange) {
        if (!priorVisitDates.has(customerId)) {
            newCustomerCount += 1;
        } else {
            returningCustomerCount += 1;
        }
    }

    return {
        series,
        assignees: [...assigneeTotals.values()].sort((a, b) => b.total - a.total),
        payments: [...paymentTotals.entries()]
            .map(([method, methodTotal]) => ({method, total: methodTotal}))
            .sort((a, b) => b.total - a.total),
        channels: [...channelTotals.entries()]
            .map(([channel, channelCount]) => ({channel, count: channelCount}))
            .sort((a, b) => b.count - a.count),
        paidTotal,
        averagePrice: count > 0 ? Math.round(total / count) : 0,
        newCustomerCount,
        returningCustomerCount,
    };
}

export function getRangeRevenue(
    reservationMap: ReservationMap,
    startDateKey: string,
    endDateKey: string,
    assigneeId: number | null = null,
    filterMode: RevenueFilterMode = 'completed'
): RangeRevenue {
    const start = new Date(startDateKey + 'T00:00:00');
    const end = new Date(endDateKey + 'T00:00:00');
    const [from, to] = start <= end ? [start, end] : [end, start];

    const days: MonthlyDayEntry[] = [];
    let total = 0;
    let count = 0;

    const cursor = new Date(from);

    while (cursor <= to) {
        const dateKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        const daily = getDailyRevenue(reservationMap, dateKey, assigneeId, filterMode);

        if (daily.count > 0) {
            days.push({dateKey, total: daily.total, count: daily.count});
        }

        total += daily.total;
        count += daily.count;
        cursor.setDate(cursor.getDate() + 1);
    }

    return {days, total, count};
}

export function getOperationInsights(
    reservationMap: ReservationMap,
    startDateKey: string,
    endDateKey: string,
    assigneeId: number | null = null
): OperationInsights {
    const start = new Date(startDateKey + 'T00:00:00');
    const end = new Date(endDateKey + 'T00:00:00');
    const [from, to] = start <= end ? [start, end] : [end, start];
    const customerStats = new Map<number, {total: number; noshow: number}>();
    const assigneeStats = new Map<number | null, {total: number; cancelled: number}>();
    let totalReservations = 0;
    let totalNoshowCount = 0;
    let totalCancelledCount = 0;

    const cursor = new Date(from);

    while (cursor <= to) {
        const dateKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        const reservations = reservationMap[dateKey] ?? [];

        for (const reservation of reservations) {
            if (!matchAssignee(reservation.assigneeId, assigneeId)) continue;

            totalReservations += 1;

            const customerEntry = customerStats.get(reservation.customerId) ?? {total: 0, noshow: 0};
            customerEntry.total += 1;
            if (reservation.status === 'noshow') {
                customerEntry.noshow += 1;
                totalNoshowCount += 1;
            }
            customerStats.set(reservation.customerId, customerEntry);

            const assigneeEntryKey = reservation.assigneeId ?? null;
            const assigneeEntry = assigneeStats.get(assigneeEntryKey) ?? {total: 0, cancelled: 0};
            assigneeEntry.total += 1;
            if (reservation.status === 'cancelled') {
                assigneeEntry.cancelled += 1;
                totalCancelledCount += 1;
            }
            assigneeStats.set(assigneeEntryKey, assigneeEntry);
        }

        cursor.setDate(cursor.getDate() + 1);
    }

    return {
        customerNoshowRates: [...customerStats.entries()]
            .map(([customerId, stats]) => ({
                customerId,
                total: stats.total,
                noshow: stats.noshow,
                rate: stats.total > 0 ? Math.round((stats.noshow / stats.total) * 100) : 0,
            }))
            .sort((a, b) => b.rate - a.rate || b.noshow - a.noshow || b.total - a.total),
        assigneeCancellationRates: [...assigneeStats.entries()]
            .map(([assigneeIdValue, stats]) => ({
                assigneeId: assigneeIdValue,
                total: stats.total,
                cancelled: stats.cancelled,
                rate: stats.total > 0 ? Math.round((stats.cancelled / stats.total) * 100) : 0,
            }))
            .sort((a, b) => b.rate - a.rate || b.cancelled - a.cancelled || b.total - a.total),
        totalReservations,
        totalNoshowCount,
        totalCancelledCount,
        totalNoshowRate: totalReservations > 0 ? Math.round((totalNoshowCount / totalReservations) * 100) : 0,
        totalCancelledRate: totalReservations > 0 ? Math.round((totalCancelledCount / totalReservations) * 100) : 0,
    };
}
