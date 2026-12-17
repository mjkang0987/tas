import {describe, expect, it} from 'vitest';

import {monthsLoaded} from './monthsLoaded';

describe('monthsLoaded', () => {
    it('그 날의 달을 받았으면 true', () => {
        expect(monthsLoaded(['2026-12'], ['2026-12-18'])).toBe(true);
    });

    it('단건 조회로 맵에 예약이 있어도 달을 안 받았으면 false', () => {
        expect(monthsLoaded(['2026-11'], ['2026-12-18'])).toBe(false);
    });

    it('여러 날짜는 모든 달을 받아야 true', () => {
        expect(monthsLoaded(['2026-12'], ['2026-12-31', '2027-01-01'])).toBe(false);
        expect(monthsLoaded(['2026-12', '2027-01'], ['2026-12-31', '2027-01-01'])).toBe(true);
    });

    it('날짜가 없거나 잘못되면 false', () => {
        expect(monthsLoaded(['2026-12'], [])).toBe(false);
        expect(monthsLoaded(['2026-12'], [''])).toBe(false);
    });
});
