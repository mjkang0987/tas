// 받기 전 스피너 0.3초 지연(세 플랫폼 공통). 빠른 응답에서 스피너가 번쩍이지 않고, 늦으면 보이고, 받으면 바로 숨어야 한다.

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {createDelayedReveal} from './delayedReveal';

describe('createDelayedReveal', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('0.3초 전에 받으면 스피너가 한 번도 안 보인다', () => {
        const onChange = vi.fn();
        const reveal = createDelayedReveal(300, onChange);
        reveal.start();
        vi.advanceTimersByTime(299);
        reveal.finish();
        vi.advanceTimersByTime(1000);
        expect(onChange).not.toHaveBeenCalled();
    });

    it('0.3초가 지나도 못 받았으면 스피너가 보인다', () => {
        const onChange = vi.fn();
        const reveal = createDelayedReveal(300, onChange);
        reveal.start();
        vi.advanceTimersByTime(299);
        expect(onChange).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('보인 뒤 받으면 기다리지 않고 바로 숨는다', () => {
        const onChange = vi.fn();
        const reveal = createDelayedReveal(300, onChange);
        reveal.start();
        vi.advanceTimersByTime(4000);
        reveal.finish();
        expect(onChange.mock.calls).toEqual([[true], [false]]);
    });

    it('불러오는 중에 start 를 다시 불러도 타이머가 처음부터 다시 돌지 않는다', () => {
        const onChange = vi.fn();
        const reveal = createDelayedReveal(300, onChange);
        reveal.start();
        vi.advanceTimersByTime(200);
        reveal.start();
        vi.advanceTimersByTime(100);
        expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    });
});
