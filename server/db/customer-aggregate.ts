import {prisma} from './prisma';
import {toDateKey} from './mappers';
import type {CustomerReservationRow} from '../../client/features/customers/aggregate';
import type {ReservationStatus} from '../../client/features/reservations/model';

/** 고객 집계에 필요한 예약 칸만 읽는다(매장 전체 또는 고객 하나). 고객 번호는 `toCustomerReservationRows` 가 맞춘다 */
export function queryCustomerReservations(storeId: string, customerCuid?: string) {
    return prisma.reservation.findMany({
        where: customerCuid ? {storeId, customerId: customerCuid} : {storeId},
        select: {customerId: true, date: true, startTime: true, status: true, serviceSummary: true},
    });
}

/**
 * DB 행 → 화면 고객 번호 기준 행. 고객 번호는 호출 측이 이미 읽은 고객 목록에서 맞춘다 —
 * 예약마다 고객을 붙여 읽으면 고객 id 수천 개 IN 조회가 하나 더 붙는다.
 */
export function toCustomerReservationRows(
    reservations: Awaited<ReturnType<typeof queryCustomerReservations>>,
    customers: Array<{id: string; legacyId: number | null}>,
): CustomerReservationRow[] {
    const legacyIdOf = new Map(customers.map((c) => [c.id, c.legacyId]));
    const rows: CustomerReservationRow[] = [];
    for (const r of reservations) {
        const customerId = legacyIdOf.get(r.customerId);
        if (customerId == null) continue;
        rows.push({customerId, date: toDateKey(r.date), startTime: r.startTime, status: r.status as ReservationStatus, service: r.serviceSummary});
    }
    return rows;
}
