import {prisma} from './prisma';
import {toDateKey} from './mappers';
import type {CustomerReservationRow} from '../../client/features/customers/aggregate';
import type {ReservationStatus} from '../../client/features/reservations/model';

/**
 * 고객 집계용 예약 행(화면 고객 번호 기준). 매장 예약 전부 또는 고객 하나.
 * 고객 번호는 고객 표에서 따로 맞춘다 — 예약마다 고객을 붙여 읽으면 고객 id 수천 개 IN 조회가 하나 더 붙는다.
 */
export async function loadCustomerReservationRows(storeId: string, customerCuid?: string): Promise<CustomerReservationRow[]> {
    const [reservations, customers] = await Promise.all([
        prisma.reservation.findMany({
            where: customerCuid ? {storeId, customerId: customerCuid} : {storeId},
            select: {customerId: true, date: true, startTime: true, status: true, serviceSummary: true},
        }),
        customerCuid
            ? prisma.customer.findMany({where: {id: customerCuid}, select: {id: true, legacyId: true}})
            : prisma.customer.findMany({where: {storeId}, select: {id: true, legacyId: true}}),
    ]);
    const legacyIdOf = new Map(customers.map((c) => [c.id, c.legacyId]));

    const rows: CustomerReservationRow[] = [];
    for (const r of reservations) {
        const customerId = legacyIdOf.get(r.customerId);
        if (customerId == null) continue;
        rows.push({customerId, date: toDateKey(r.date), startTime: r.startTime, status: r.status as ReservationStatus, service: r.serviceSummary});
    }
    return rows;
}
