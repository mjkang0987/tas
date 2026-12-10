import type {NextApiRequest, NextApiResponse} from 'next';

import {prisma} from '../db/prisma';
import {getApiSession, requireRole} from '../auth/api-session';
import {queryCustomerReservations, toCustomerReservationRows} from '../db/customer-aggregate';
import {nowKst} from './book/booking-helpers';
import {summarizeCustomers} from '../../client/features/customers/aggregate';
import {parsePositiveInt} from '../../client/features/reservations/listQuery';

/**
 * GET /api/customers/summary[?customerId=<번호>] — 고객별 예약 집계(첫 방문일·건수·최근 시술·마지막 방문).
 * 예약이 하나도 없는 고객은 빠진다. "오늘"(지난 진행 예약을 완료로 세는 기준)은 KST.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'GET') return res.status(405).end(`Method ${req.method} Not Allowed`);
    const session = await getApiSession(req, res);
    if (!requireRole(session, 'staff', res)) return;
    const storeId = session.storeId;
    const today = nowKst().todayStr;

    const raw = req.query.customerId;
    let customers: Array<{id: string; legacyId: number | null}>;
    let reservations: Awaited<ReturnType<typeof queryCustomerReservations>>;
    if (raw !== undefined) {
        const customerId = typeof raw === 'string' ? parsePositiveInt(raw) : null;
        if (customerId == null) return res.status(400).json({error: 'customerId must be a positive integer'});
        const customer = await prisma.customer.findUnique({where: {storeId_legacyId: {storeId, legacyId: customerId}}, select: {id: true, legacyId: true}});
        if (!customer) return res.status(200).json({today, customers: []});
        customers = [customer];
        reservations = await queryCustomerReservations(storeId, customer.id);
    } else {
        [customers, reservations] = await Promise.all([
            prisma.customer.findMany({where: {storeId}, select: {id: true, legacyId: true}}),
            queryCustomerReservations(storeId),
        ]);
    }

    const summary = summarizeCustomers(toCustomerReservationRows(reservations, customers), today);
    return res.status(200).json({
        today,
        customers: Array.from(summary, ([customerId, s]) => ({customerId, ...s})),
    });
}
