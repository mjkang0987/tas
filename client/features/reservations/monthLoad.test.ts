// 달 단위 불러오기: 받을 달 묶기, 받은 달 날짜키 통째 교체.

import {describe, expect, it} from 'vitest';

import type {Reservation, ReservationMap} from './model';
import {addMonths, monthOf, monthRuns, monthsBetween, replaceMonths} from './monthLoad';

function reservation(id: number, date: string): Reservation {
    return {id, customerId: 1, date, startTime: '10:00', endTime: '11:00', service: '펌', price: 0, status: 'active'};
}

describe('addMonths·monthsBetween', () => {
    it('해를 넘어 더하고 뺀다', () => {
        expect(addMonths('2026-12', 1)).toBe('2027-01');
        expect(addMonths('2027-01', -1)).toBe('2026-12');
        expect(addMonths('2026-03', -14)).toBe('2025-01');
        expect(monthOf('2026-12-31')).toBe('2026-12');
    });

    it('양끝 포함, 거꾸로면 빈 배열', () => {
        expect(monthsBetween('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
        expect(monthsBetween('2026-12', '2026-12')).toEqual(['2026-12']);
        expect(monthsBetween('2027-01', '2026-12')).toEqual([]);
    });
});

describe('monthRuns', () => {
    it('이어진 달은 한 번에, 떨어진 달은 따로, 끝은 그 달 말일', () => {
        expect(monthRuns(['2027-01', '2026-11', '2026-12', '2027-04', '2026-12'])).toEqual([
            {from: '2026-11-01', to: '2027-01-31', months: ['2026-11', '2026-12', '2027-01']},
            {from: '2027-04-01', to: '2027-04-30', months: ['2027-04']},
        ]);
        expect(monthRuns(['2028-02'])[0].to).toBe('2028-02-29');
        expect(monthRuns([])).toEqual([]);
    });
});

describe('replaceMonths', () => {
    it('받은 달의 날짜키는 서버 목록으로 통째로, 다른 달은 그대로', () => {
        const map: ReservationMap = {
            '2026-12-01': [reservation(1, '2026-12-01'), reservation(-1, '2026-12-01')],
            '2026-12-05': [reservation(2, '2026-12-05')],
            '2027-01-03': [reservation(3, '2027-01-03')],
        };
        const next = replaceMonths(map, ['2026-12'], [reservation(1, '2026-12-01'), reservation(4, '2026-12-20')]);
        expect(next['2026-12-01'].map((r) => r.id)).toEqual([1]);
        expect(next['2026-12-05']).toBeUndefined();
        expect(next['2026-12-20'].map((r) => r.id)).toEqual([4]);
        expect(next['2027-01-03']).toBe(map['2027-01-03']);
    });

    it('받은 목록에 있는 번호는 다른 달 옛 날짜에서 뺀다', () => {
        const map: ReservationMap = {'2027-02-10': [reservation(5, '2027-02-10'), reservation(6, '2027-02-10')]};
        const next = replaceMonths(map, ['2026-12'], [reservation(5, '2026-12-09')]);
        expect(next['2027-02-10'].map((r) => r.id)).toEqual([6]);
        expect(next['2026-12-09'].map((r) => r.id)).toEqual([5]);
    });

    it('받은 달 밖의 서버 행은 넣지 않고, 빈 달이면 그 달 키가 사라진다', () => {
        const map: ReservationMap = {'2026-12-01': [reservation(1, '2026-12-01')]};
        const next = replaceMonths(map, ['2026-12'], [reservation(7, '2027-03-01')]);
        expect(next).toEqual({});
    });
});
