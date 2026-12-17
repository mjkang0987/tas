// 고객 화면(상세·주소록·병합)이 고객별 서버 조회와 화면 맵을 합치는 규칙.
// 맵이 전부일 땐 맵만 본 옛 결과와 같아야 하고, 맵이 일부일 땐 서버 목록이 빈 곳을 채워야 한다.

import {describe, expect, it} from 'vitest';

import {customerReservationsResult, overlayCustomerReservations, type FetchedCustomerReservations} from './customerReservations';
import type {ServerValue} from '../loading/serverValue';
import type {Reservation, ReservationMap} from '../reservations/model';

function reservation(id: number, customerId: number, date: string, status: Reservation['status'] = 'active'): Reservation {
    return {id, customerId, date, startTime: '10:00', endTime: '11:00', service: '펌', price: 0, status};
}

function map(...items: Reservation[]): ReservationMap {
    const out: ReservationMap = {};
    for (const r of items) (out[r.date] ??= []).push(r);
    return out;
}

const ids = (items: Reservation[]) => items.map((r) => r.id).sort((a, b) => a - b);

describe('overlayCustomerReservations', () => {
    it('맵이 전부면 맵에서 고른 그 고객 예약과 같다', () => {
        const all = [reservation(1, 7, '2026-01-01'), reservation(2, 8, '2026-01-02'), reservation(3, 7, '2026-02-01')];
        const result = overlayCustomerReservations(7, all.filter((r) => r.customerId === 7), map(...all));
        expect(ids(result)).toEqual([1, 3]);
    });

    it('맵에 있는 예약은 맵 값이 이긴다(저장 전 상태 변경)', () => {
        const server = [reservation(1, 7, '2026-01-01', 'active')];
        const result = overlayCustomerReservations(7, server, map(reservation(1, 7, '2026-01-01', 'cancelled')));
        expect(result).toHaveLength(1);
        expect(result[0].status).toBe('cancelled');
    });

    it('맵에서 다른 고객으로 옮긴 예약은 서버 목록에 남아 있어도 붙이지 않는다', () => {
        const server = [reservation(1, 7, '2026-01-01')];
        expect(overlayCustomerReservations(7, server, map(reservation(1, 8, '2026-01-01')))).toEqual([]);
    });

    it('맵에 없는 달의 예약은 서버 목록이 채운다', () => {
        const server = [reservation(1, 7, '2025-06-01'), reservation(2, 7, '2026-01-01')];
        const result = overlayCustomerReservations(7, server, map(reservation(2, 7, '2026-01-01'), reservation(3, 7, '2026-01-05')));
        expect(ids(result)).toEqual([1, 2, 3]);
    });

    it('서버 목록이 아직 없으면 맵 값만', () => {
        expect(ids(overlayCustomerReservations(7, [], map(reservation(1, 7, '2026-01-01'))))).toEqual([1]);
    });
});

describe('customerReservationsResult', () => {
    const loaded = map(reservation(1, 7, '2026-12-01'));
    const fetched = (entries: Array<[number, FetchedCustomerReservations]>) => new Map(entries);
    const value = (state: ServerValue<Reservation[]>) => (state.status === 'ready' ? ids(state.value) : state.status);

    it('서버 모드에서 받기 전인 고객은 loading — 받아 둔 달만으로 (1) 을 먼저 그리지 않게', () => {
        expect(customerReservationsResult([7], fetched([]), true, loaded)[7]).toEqual({status: 'loading'});
    });

    it('받은 고객은 서버 목록과 맵을 합쳐 낸다', () => {
        const result = customerReservationsResult([7], fetched([[7, {rows: [reservation(2, 7, '2026-09-18')]}]]), true, loaded);
        expect(value(result[7])).toEqual([1, 2]);
    });

    it('여러 고객 중 받은 고객만 채운다', () => {
        const result = customerReservationsResult([7, 8], fetched([[8, {rows: []}]]), true, loaded);
        expect(result[7]).toEqual({status: 'loading'});
        expect(value(result[8])).toEqual([]);
    });

    it('처음 받기가 실패하면 error — 맵 값만으로 센 숫자를 내지 않는다', () => {
        expect(customerReservationsResult([7], fetched([[7, {failed: true}]]), true, loaded)[7]).toEqual({status: 'error'});
    });

    it('받은 뒤 다시 받다 실패하면 받은 목록을 둔다', () => {
        const result = customerReservationsResult([7], fetched([[7, {rows: [reservation(2, 7, '2026-09-18')], failed: true}]]), true, loaded);
        expect(value(result[7])).toEqual([1, 2]);
    });

    it('게스트는 받지 않으므로 맵만으로 바로 낸다', () => {
        expect(value(customerReservationsResult([7], fetched([]), false, loaded)[7])).toEqual([1]);
    });
});
