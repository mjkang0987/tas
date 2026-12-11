// 연 보기 요약·매출 신규/재방문이 맵 일부(기간만)로도 전 기간 맵 계산과 같은 값을 내는지.

import {describe, expect, it} from 'vitest';

import type {Reservation, ReservationMap} from './model';
import {groupByDate} from './model';
import {getMonthlyRevenue, getPriorVisitDates, getRevenueInsights, isRevenueReservationTarget, type RevenueFilterMode} from './revenueStats';
import {parseReservationSummaryQuery, summarizeYear} from './revenueSummary';

const STATUSES: Reservation['status'][] = ['active', 'completed', 'cancelled', 'noshow', 'requested'];

// 고정 시드 난수 — 매번 같은 데이터
function makeRandom(seed: number) {
    let s = seed;
    return () => {
        s = (s * 1103515245 + 12345) % 2147483648;
        return s / 2147483648;
    };
}

function randomReservations(count: number, seed: number): Reservation[] {
    const random = makeRandom(seed);
    const list: Reservation[] = [];
    for (let id = 1; id <= count; id++) {
        const day = new Date(2025, 0, 1 + Math.floor(random() * 730));
        const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        const assigneeRoll = Math.floor(random() * 4);
        list.push({
            id,
            customerId: 1 + Math.floor(random() * 40),
            date,
            startTime: '10:00',
            endTime: '11:00',
            service: '컷',
            price: 1000 * (1 + Math.floor(random() * 50)),
            status: STATUSES[Math.floor(random() * STATUSES.length)],
            ...(assigneeRoll === 0 ? {} : {assigneeId: assigneeRoll}),
        });
    }
    return list;
}

// 전환 전 RevenueSection 의 신규/재방문 목록 계산(전 기간 맵 기준) 그대로
function oldCustomerLists(map: ReservationMap, from: string, to: string, assigneeId: number | null, mode: RevenueFilterMode) {
    const inRange = Object.values(map).flat()
        .filter((r) => r.date >= from && r.date <= to && isRevenueReservationTarget(r, assigneeId, mode))
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const firstVisit = new Map<number, string>();
    const visitDates = new Map<number, string[]>();
    for (const [dateKey, list] of Object.entries(map)) {
        for (const r of list) {
            if (!isRevenueReservationTarget(r, assigneeId, mode)) continue;
            const current = firstVisit.get(r.customerId);
            if (!current || dateKey < current) firstVisit.set(r.customerId, dateKey);
            visitDates.set(r.customerId, [...(visitDates.get(r.customerId) ?? []), dateKey]);
        }
    }
    const seen = new Set<number>();
    const firsts = inRange.filter((r) => (seen.has(r.customerId) ? false : (seen.add(r.customerId), true)));
    return {
        newIds: firsts.filter((r) => firstVisit.get(r.customerId) === r.date).map((r) => r.customerId),
        returning: firsts.filter((r) => (firstVisit.get(r.customerId) ?? '9') < r.date).map((r) => [
            r.customerId,
            (visitDates.get(r.customerId) ?? []).filter((d) => d < r.date).sort().at(-1),
        ]),
    };
}

// 전환 뒤 RevenueSection: 기간 맵 + 이전 방문일
function newCustomerLists(rangeMap: ReservationMap, prior: Map<number, string>, assigneeId: number | null, mode: RevenueFilterMode) {
    const inRange = Object.values(rangeMap).flat()
        .filter((r) => isRevenueReservationTarget(r, assigneeId, mode))
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const seen = new Set<number>();
    const firsts = inRange.filter((r) => (seen.has(r.customerId) ? false : (seen.add(r.customerId), true)));
    return {
        newIds: firsts.filter((r) => !prior.has(r.customerId)).map((r) => r.customerId),
        returning: firsts.filter((r) => prior.has(r.customerId)).map((r) => [r.customerId, prior.get(r.customerId)]),
    };
}

describe('getPriorVisitDates', () => {
    it('그 날 전 마지막 대상 예약 날짜만, 대상 아닌 상태·다른 담당자는 뺀다', () => {
        const list: Reservation[] = [
            {id: 1, customerId: 1, date: '2026-01-05', startTime: '10:00', endTime: '11:00', service: '컷', status: 'active'},
            {id: 2, customerId: 1, date: '2026-02-01', startTime: '10:00', endTime: '11:00', service: '컷', status: 'active'},
            {id: 3, customerId: 1, date: '2026-01-20', startTime: '10:00', endTime: '11:00', service: '컷', status: 'cancelled'},
            {id: 4, customerId: 2, date: '2026-01-10', startTime: '10:00', endTime: '11:00', service: '컷', status: 'active', assigneeId: 7},
        ];
        expect([...getPriorVisitDates(list, '2026-02-01', null, 'booked')]).toEqual([[1, '2026-01-05'], [2, '2026-01-10']]);
        expect([...getPriorVisitDates(list, '2026-02-01', 0, 'booked')]).toEqual([[1, '2026-01-05']]);
        expect([...getPriorVisitDates(list, '2026-02-01', null, 'completed')]).toEqual([]);
    });
});

describe('기간 맵 + 이전 방문일 = 전 기간 맵 계산', () => {
    const all = randomReservations(3000, 42);
    const fullMap = groupByDate(all);
    const cases: Array<[string, string, number | null, RevenueFilterMode]> = [
        ['2025-06-01', '2025-06-30', null, 'booked'],
        ['2026-03-15', '2026-04-14', 2, 'booked'],
        ['2025-12-01', '2026-11-30', null, 'completed'],
        ['2026-01-01', '2026-12-31', 0, 'booked'],
        ['2025-01-01', '2025-01-01', 3, 'completed'],
    ];

    it.each(cases)('%s ~ %s 담당자 %s %s', (from, to, assigneeId, mode) => {
        const rangeMap = groupByDate(all.filter((r) => r.date >= from && r.date <= to));
        const prior = getPriorVisitDates(all, from, assigneeId, mode);

        expect(getRevenueInsights(rangeMap, from, to, assigneeId, mode, prior))
            .toEqual(getRevenueInsights(fullMap, from, to, assigneeId, mode, getPriorVisitDates(all, from, assigneeId, mode)));
        const old = oldCustomerLists(fullMap, from, to, assigneeId, mode);
        expect(newCustomerLists(rangeMap, prior, assigneeId, mode)).toEqual(old);
        // 전환 전 getRevenueInsights 는 전 기간 첫 방문일로 셌다 — 그 수(= 전환 전 목록 길이)와 같아야 한다
        const insights = getRevenueInsights(rangeMap, from, to, assigneeId, mode, prior);
        expect([insights.newCustomerCount, insights.returningCustomerCount]).toEqual([old.newIds.length, old.returning.length]);
    });
});

describe('summarizeYear', () => {
    const all = randomReservations(3000, 7);
    const map = groupByDate(all);

    it.each([null, 0, 2])('담당자 %s: 전환 전 Year 계산과 같다', (assigneeId) => {
        const expected = Array.from({length: 12}, (_, m) => ({
            count: Object.entries(map)
                .filter(([key]) => key.startsWith(`2026-${String(m + 1).padStart(2, '0')}`))
                .flatMap(([, list]) => list)
                .filter((r) => assigneeId == null || (assigneeId === 0 ? !r.assigneeId : r.assigneeId === assigneeId)).length,
            revenue: getMonthlyRevenue(map, 2026, m, assigneeId, 'booked').total,
        }));
        expect(summarizeYear(all, 2026, assigneeId)).toEqual(expected);
        expect(expected.some((e) => e.count > 0 && e.revenue > 0)).toBe(true);
    });

    it('다른 해 예약은 세지 않는다', () => {
        expect(summarizeYear(all, 2030, null).every((e) => e.count === 0 && e.revenue === 0)).toBe(true);
    });
});

describe('parseReservationSummaryQuery', () => {
    it('연 요약', () => {
        expect(parseReservationSummaryQuery({year: '2026'})).toEqual({kind: 'year', year: 2026, assigneeId: null});
        expect(parseReservationSummaryQuery({year: '2026', assigneeId: '0'})).toEqual({kind: 'year', year: 2026, assigneeId: 0});
        expect(parseReservationSummaryQuery({year: '2026', assigneeId: '12'})).toEqual({kind: 'year', year: 2026, assigneeId: 12});
    });

    it('담당자 예약 수 — 양의 정수 하나만, 다른 파라미터와 섞지 않는다', () => {
        expect(parseReservationSummaryQuery({assigneeReservationCount: '7'})).toEqual({kind: 'assigneeCount', assigneeId: 7});
        for (const bad of ['0', '-1', '1.5', 'x', '']) {
            expect(parseReservationSummaryQuery({assigneeReservationCount: bad}).kind).toBe('invalid');
        }
        expect(parseReservationSummaryQuery({assigneeReservationCount: '7', assigneeId: '7'}).kind).toBe('invalid');
        expect(parseReservationSummaryQuery({assigneeReservationCount: '7', year: '2026'}).kind).toBe('invalid');
        expect(parseReservationSummaryQuery({assigneeReservationCount: ['1', '2']}).kind).toBe('invalid');
    });

    it('이전 방문일', () => {
        expect(parseReservationSummaryQuery({priorVisitsBefore: '2026-01-01', to: '2026-12-31', mode: 'booked'}))
            .toEqual({kind: 'priorVisits', from: '2026-01-01', toExclusive: '2027-01-01', mode: 'booked', assigneeId: null});
        expect(parseReservationSummaryQuery({priorVisitsBefore: '2026-02-28', to: '2026-02-28', mode: 'completed', assigneeId: '3'}))
            .toEqual({kind: 'priorVisits', from: '2026-02-28', toExclusive: '2026-03-01', mode: 'completed', assigneeId: 3});
    });

    it.each([
        [{}],
        [{year: '26'}],
        [{year: '2026', mode: 'booked'}],
        [{year: '2026', assigneeId: '-1'}],
        [{year: '2026', assigneeId: 'x'}],
        [{year: ['2026', '2027']}],
        [{priorVisitsBefore: '2026-01-01', mode: 'booked'}],
        [{priorVisitsBefore: '2026-01-01', to: '2026-01-31'}],
        [{priorVisitsBefore: '2026-01-01', to: '2026-01-31', mode: 'all'}],
        [{priorVisitsBefore: '2026-02-30', to: '2026-03-31', mode: 'booked'}],
        [{priorVisitsBefore: '2026-03-01', to: '2026-02-01', mode: 'booked'}],
        [{priorVisitsBefore: '2024-01-01', to: '2026-01-01', mode: 'booked'}],
    ])('잘못된 값은 invalid: %j', (query) => {
        expect(parseReservationSummaryQuery(query).kind).toBe('invalid');
    });
});
