import {describe, expect, it} from 'vitest';

import type {ReservationStatus} from '../reservations/model';
import {type CustomerReservationRow, firstVisitDateByCustomer, isVisitStatus, nextFirstVisitDate, summarizeCustomers} from './aggregate';

const row = (customerId: number, date: string, status?: ReservationStatus, startTime = '10:00', service = '커트'): CustomerReservationRow =>
    ({customerId, date, status, startTime, service});

// 옛 클라 규칙(삭제된 `syncCustomerFirstVisitDates`, `pages/address.tsx` customerStats) 그대로 — 새 함수가 같은 답을 내는지 대조한다.
function legacyFirstVisit(rows: CustomerReservationRow[]): Map<number, string> {
    const map = new Map<number, string>();
    for (const r of rows) {
        if (r.status === 'cancelled' || r.status === 'noshow') continue;
        const existing = map.get(r.customerId);
        if (!existing || r.date < existing) map.set(r.customerId, r.date);
    }
    return map;
}

function legacyStats(rows: CustomerReservationRow[], today: string) {
    const byCustomer: Record<number, CustomerReservationRow[]> = {};
    for (const r of rows) (byCustomer[r.customerId] ??= []).push(r);
    const stats: Record<number, {recentService: string; booked: number; cancelled: number; completed: number; noshow: number}> = {};
    for (const [id, list] of Object.entries(byCustomer)) {
        let booked = 0, cancelled = 0, completed = 0, noshow = 0;
        for (const r of list) {
            if (r.status === 'cancelled') cancelled++;
            else if (r.status === 'noshow') noshow++;
            else if (r.status === 'completed') completed++;
            else if (r.date < today) completed++;
            else booked++;
        }
        const valid = list.filter((r) => r.status !== 'cancelled' && r.status !== 'noshow')
            .sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime));
        stats[Number(id)] = {recentService: valid.length > 0 ? valid[0].service : '-', booked, cancelled, completed, noshow};
    }
    return stats;
}

// 시드 고정 난수 — 실패하면 같은 데이터로 다시 볼 수 있게
function randomRows(seed: number, n: number): CustomerReservationRow[] {
    let s = seed;
    const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const statuses: (ReservationStatus | undefined)[] = ['active', 'completed', 'cancelled', 'noshow', 'requested', undefined];
    return Array.from({length: n}, () => row(
        1 + Math.floor(rand() * 40),
        `2026-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`,
        statuses[Math.floor(rand() * statuses.length)],
        `${String(9 + Math.floor(rand() * 10)).padStart(2, '0')}:${rand() < 0.5 ? '00' : '30'}`,
        `시술${Math.floor(rand() * 5)}`,
    ));
}

describe('첫 방문일', () => {
    it('취소·노쇼는 방문이 아니고, 확정대기·진행·완료·상태 없음은 방문이다', () => {
        expect(['cancelled', 'noshow'].map((s) => isVisitStatus(s as ReservationStatus))).toEqual([false, false]);
        expect((['active', 'completed', 'requested', undefined] as const).map(isVisitStatus)).toEqual([true, true, true, true]);
    });

    it('가장 이른 방문 날짜를 고르고, 방문이 없는 고객은 빠진다', () => {
        const map = firstVisitDateByCustomer([
            row(1, '2026-03-02'), row(1, '2026-01-05', 'cancelled'), row(1, '2026-02-01', 'requested'),
            row(2, '2026-01-01', 'noshow'),
        ]);
        expect(map.get(1)).toBe('2026-02-01');
        expect(map.has(2)).toBe(false);
    });

    it('난수 예약 여러 벌에서 옛 클라 규칙과 같다', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const rows = randomRows(seed, 500);
            expect(firstVisitDateByCustomer(rows)).toEqual(legacyFirstVisit(rows));
        }
    });
});

describe('고객 집계', () => {
    it('지난 진행 예약은 완료로, 오늘 이후는 예약으로 센다', () => {
        const s = summarizeCustomers([
            row(1, '2026-12-09'), row(1, '2026-12-10'), row(1, '2026-12-11', 'requested'),
            row(1, '2026-12-01', 'completed'), row(1, '2026-12-12', 'cancelled'), row(1, '2026-11-01', 'noshow'),
        ], '2026-12-10').get(1)!;
        expect(s).toMatchObject({count: 6, booked: 2, completed: 2, cancelled: 1, noshow: 1});
    });

    it('마지막 방문은 취소·노쇼를 빼고 날짜·시각이 가장 늦은 것, 같으면 먼저 본 것', () => {
        const s = summarizeCustomers([
            row(1, '2026-05-01', 'active', '10:00', '펌'),
            row(1, '2026-05-01', 'active', '15:00', '염색'),
            row(1, '2026-05-01', 'active', '15:00', '클리닉'),
            row(1, '2026-06-01', 'cancelled', '10:00', '커트'),
        ], '2026-12-10').get(1)!;
        expect(s).toMatchObject({recentService: '염색', lastVisitDate: '2026-05-01', firstVisitDate: '2026-05-01'});
    });

    it('방문이 없으면 최근 시술은 "-" 이고 날짜는 null', () => {
        expect(summarizeCustomers([row(1, '2026-05-01', 'cancelled')], '2026-12-10').get(1))
            .toMatchObject({recentService: '-', lastVisitDate: null, firstVisitDate: null, count: 1});
    });

    it('난수 예약 여러 벌에서 옛 주소록 통계·첫 방문일과 같다', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const rows = randomRows(seed, 500);
            const legacy = legacyStats(rows, '2026-07-01');
            const legacyFirst = legacyFirstVisit(rows);
            const next = summarizeCustomers(rows, '2026-07-01');
            expect(next.size).toBe(Object.keys(legacy).length);
            for (const [id, s] of next) {
                const {firstVisitDate, recentService, booked, cancelled, completed, noshow} = s;
                expect({recentService, booked, cancelled, completed, noshow}).toEqual(legacy[id]);
                expect(firstVisitDate).toBe(legacyFirst.get(id) ?? null);
            }
        }
    });
});

describe('화면 예약으로 센 첫 방문일 반영', () => {
    it('게스트는 맵이 전부라 센 값 그대로(늦춰지거나 없어져도)', () => {
        expect(nextFirstVisitDate('2026-01-05', '2026-03-01', true)).toBe('2026-03-01');
        expect(nextFirstVisitDate('2026-01-05', null, true)).toBeNull();
    });

    it('서버 모드: 더 이른 방문이 생기면 바로 반영', () => {
        expect(nextFirstVisitDate('2026-03-01', '2026-01-05', false)).toBe('2026-01-05');
        expect(nextFirstVisitDate(null, '2026-01-05', false)).toBe('2026-01-05');
    });

    it('서버 모드: 맵이 일부라 늦춰진 값·없는 값은 믿지 않고 지금 값을 둔다', () => {
        // 첫 방문 예약이 안 불러온 달에 있으면 맵으로 센 값은 더 늦다 — 반영하면 엉뚱한 예약에 신규 배지가 붙는다
        expect(nextFirstVisitDate('2024-05-01', '2026-03-01', false)).toBe('2024-05-01');
        expect(nextFirstVisitDate('2024-05-01', null, false)).toBe('2024-05-01');
        expect(nextFirstVisitDate(null, null, false)).toBeNull();
    });
});
