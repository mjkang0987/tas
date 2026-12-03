import {describe, expect, it} from 'vitest';

import {ViewType} from './constants';
import {getRangeDates} from './weekDates';

const keys = (dates: Date[]) => dates.map((d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);

describe('getRangeDates', () => {
    it('달을 걸친 주는 일요일부터 7일, 다음 달 안에서 끝난다', () => {
        // 2026-12-03(목) 이 든 주 — 주 제목이 '2026 / 11 - 2027 / 1' 로 나오던 경우
        const dates = getRangeDates(new Date(2026, 11, 3), ViewType.Week);
        expect(keys(dates)).toEqual([
            '2026-11-29', '2026-11-30', '2026-12-1', '2026-12-2', '2026-12-3', '2026-12-4', '2026-12-5',
        ]);
    });

    it('해를 걸친 주', () => {
        const dates = getRangeDates(new Date(2026, 11, 31), ViewType.Week);
        expect(keys([dates[0], dates[6]])).toEqual(['2026-12-27', '2027-1-2']);
    });

    it('3일은 기준일부터 3일', () => {
        expect(keys(getRangeDates(new Date(2026, 10, 30), ViewType.Three))).toEqual(['2026-11-30', '2026-12-1', '2026-12-2']);
    });

    it('날짜가 없으면 빈 배열', () => {
        expect(getRangeDates(null, ViewType.Week)).toEqual([]);
    });
});
