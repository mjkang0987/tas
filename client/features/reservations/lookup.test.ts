// 예약 하나 찾기(알림·적립금 이력·상세 열기): 맵에 있으면 맵, 없으면 단건 조회 결과를 맵에 넣는다.
// 맵 값이 늘 이기고, 이력은 서버 것 + 요청 뒤 이 화면에서 생긴 것.

import {describe, expect, it} from 'vitest';

import {findReservationInMap, mergeReservationHistory, withReplacedReservations, withReservation} from './lookup';
import type {Reservation, ReservationHistoryEntry, ReservationMap} from './model';

function reservation(id: number, date: string, status: Reservation['status'] = 'active'): Reservation {
    return {id, customerId: 1, date, startTime: '10:00', endTime: '11:00', service: '펌', price: 0, status};
}

function entry(reservationId: number, timestamp: string): ReservationHistoryEntry {
    const r = reservation(reservationId, '2026-12-01');
    return {reservationId, before: r, after: r, timestamp};
}

describe('findReservationInMap', () => {
    it('날짜와 상관없이 번호로 찾고, 없으면 null', () => {
        const map: ReservationMap = {'2026-12-01': [reservation(1, '2026-12-01')], '2026-11-03': [reservation(2, '2026-11-03')]};
        expect(findReservationInMap(map, 2)?.date).toBe('2026-11-03');
        expect(findReservationInMap(map, 3)).toBeNull();
    });
});

describe('withReservation', () => {
    it('없으면 그 날짜 칸 끝에 넣는다', () => {
        const map: ReservationMap = {'2026-12-01': [reservation(1, '2026-12-01')]};
        const next = withReservation(map, reservation(2, '2026-12-01'));
        expect(next['2026-12-01'].map((r) => r.id)).toEqual([1, 2]);
        expect(map['2026-12-01']).toHaveLength(1);
        expect(withReservation({}, reservation(3, '2027-01-05'))['2027-01-05'].map((r) => r.id)).toEqual([3]);
    });

    it('이미 있으면 서버 값으로 덮지 않고 같은 맵을 돌려준다(날짜를 옮긴 낙관적 변경도)', () => {
        const map: ReservationMap = {'2026-12-02': [reservation(1, '2026-12-02', 'cancelled')]};
        expect(withReservation(map, reservation(1, '2026-12-01', 'active'))).toBe(map);
    });
});

describe('mergeReservationHistory', () => {
    const local = [entry(1, '2026-12-01T01:00:00.000Z'), entry(2, '2026-12-01T02:00:00.000Z'), entry(1, '2026-12-01T03:00:00.000Z')];

    it('서버 응답 전이면 스토어 이력 중 그 예약 것만', () => {
        expect(mergeReservationHistory(1, null, 0, local).map((h) => h.timestamp))
            .toEqual(['2026-12-01T01:00:00.000Z', '2026-12-01T03:00:00.000Z']);
    });

    it('서버 이력 + 요청을 보낸 뒤 생긴 그 예약의 스토어 이력', () => {
        const server = [entry(1, '2026-11-30T09:00:00.000Z')];
        const since = Date.parse('2026-12-01T02:30:00.000Z');
        expect(mergeReservationHistory(1, server, since, local).map((h) => h.timestamp))
            .toEqual(['2026-11-30T09:00:00.000Z', '2026-12-01T03:00:00.000Z']);
    });

    it('서버가 빈 이력이면 요청 전 스토어 이력은 버린다(서버가 정답)', () => {
        expect(mergeReservationHistory(1, [], Date.parse('2026-12-02T00:00:00.000Z'), local)).toEqual([]);
    });
});

describe('withReplacedReservations', () => {
    it('맵에 있는 번호만 갈아끼우고, 없는 건 넣지 않는다', () => {
        const map: ReservationMap = {'2026-12-01': [reservation(1, '2026-12-01'), reservation(2, '2026-12-01')], '2026-12-02': [reservation(3, '2026-12-02')]};
        const changed = {...reservation(2, '2026-12-01'), service: '컷'};
        const next = withReplacedReservations(map, [changed, reservation(9, '2026-12-05')]);
        expect(next['2026-12-01']).toEqual([map['2026-12-01'][0], changed]);
        expect(next['2026-12-02']).toBe(map['2026-12-02']);
        expect(next['2026-12-05']).toBeUndefined();
    });

    it('바뀐 게 없으면 같은 맵', () => {
        const map: ReservationMap = {'2026-12-01': [reservation(1, '2026-12-01')]};
        expect(withReplacedReservations(map, [reservation(9, '2026-12-01')])).toBe(map);
        expect(withReplacedReservations(map, [])).toBe(map);
    });
});
