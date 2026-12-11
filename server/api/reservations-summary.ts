import type {NextApiRequest, NextApiResponse} from 'next';

import {prisma} from '../db/prisma';
import {getApiSession, requireRole} from '../auth/api-session';
import {dbReservationToFrontend, toDateKey} from '../db/mappers';
import {reservationSelect} from '../db/prisma-includes';
import type {ReservationStatus} from '../../client/features/reservations/model';
import {getPriorVisitDates} from '../../client/features/reservations/revenueStats';
import {parseReservationSummaryQuery, summarizeYear} from '../../client/features/reservations/revenueSummary';

// 날짜 비교는 GET /api/reservations 기간 조회와 같은 서버 로컬 자정 기준(끝은 다음 날 자정 미만).
const midnight = (dateKey: string) => new Date(`${dateKey}T00:00:00`);

/**
 * GET /api/reservations/summary
 * - `?year=YYYY[&assigneeId=]` → `{year, months: [{count, revenue}] ×12}`: 캘린더 연 보기.
 * - `?priorVisitsBefore=<from>&to=<to>&mode=booked|completed[&assigneeId=]` → `{priorVisits: {고객번호: 날짜}}`:
 *   기간에 예약이 있는 고객의 기간 전 마지막 매출 대상 방문일(매출 신규/재방문). 이전 방문이 없으면 빠진다.
 * - `?assigneeReservationCount=<담당자 번호>` → `{count}`: 담당자 영구 삭제 확인창의 예약 수(상태 무관 전 기간).
 * `assigneeId=0` 은 미지정. 계산은 화면(게스트)과 같은 순수 함수.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'GET') return res.status(405).end(`Method ${req.method} Not Allowed`);
    const session = await getApiSession(req, res);
    if (!requireRole(session, 'staff', res)) return;
    const storeId = session.storeId;

    const query = parseReservationSummaryQuery(req.query);
    if (query.kind === 'invalid') return res.status(400).json({error: query.error});

    if (query.kind === 'assigneeCount') {
        const count = await prisma.reservation.count({where: {storeId, assignee: {storeId, legacyId: query.assigneeId}}});
        return res.status(200).json({count});
    }

    if (query.kind === 'year') {
        const rows = await prisma.reservation.findMany({
            where: {storeId, date: {gte: midnight(`${query.year}-01-01`), lt: midnight(`${query.year + 1}-01-01`)}},
            select: reservationSelect,
        });
        return res.status(200).json({year: query.year, months: summarizeYear(rows.map(dbReservationToFrontend), query.year, query.assigneeId)});
    }

    const rows = await prisma.reservation.findMany({
        where: {
            storeId,
            date: {lt: midnight(query.from)},
            customer: {reservations: {some: {storeId, date: {gte: midnight(query.from), lt: midnight(query.toExclusive)}}}},
        },
        // 판정에 쓰는 칸만(1년 넘는 이전 예약을 읽을 수 있어 결제·쿠폰 관계는 빼고). 값 변환은 dbReservationToFrontend 와 같게.
        select: {date: true, status: true, customer: {select: {legacyId: true}}, assignee: {select: {legacyId: true}}},
    });
    const prior = getPriorVisitDates(rows.map((row) => ({
        date: toDateKey(row.date),
        customerId: row.customer.legacyId!,
        ...(row.assignee?.legacyId != null && {assigneeId: row.assignee.legacyId}),
        status: row.status as ReservationStatus,
    })), query.from, query.assigneeId, query.mode);
    return res.status(200).json({priorVisits: Object.fromEntries(prior)});
}
