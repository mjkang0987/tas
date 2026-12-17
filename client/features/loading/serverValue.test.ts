// 서버 모드에서 받기 전·실패에 받아 둔 달(맵)로 센 숫자를 내지 않는 판정.

import {describe, expect, it} from 'vitest';

import {readyValueOr, resolveServerValue} from './serverValue';

const local = () => 3;

describe('resolveServerValue', () => {
    it('서버 모드에서 받기 전이면 loading. 맵으로 센 값을 내지 않는다', () => {
        expect(resolveServerValue(true, undefined, false, local)).toEqual({status: 'loading'});
    });

    it('받은 뒤엔 받은 값', () => {
        expect(resolveServerValue(true, 10, false, local)).toEqual({status: 'ready', value: 10});
    });

    it('받은 값이 0 이어도 받은 값이다', () => {
        expect(resolveServerValue(true, 0, false, local)).toEqual({status: 'ready', value: 0});
    });

    it('받은 값 없이 실패하면 error. 맵 값으로 대신하지 않는다', () => {
        expect(resolveServerValue(true, undefined, true, local)).toEqual({status: 'error'});
    });

    it('다시 받다 실패하면 전에 받은 값을 둔다', () => {
        expect(resolveServerValue(true, 10, true, local)).toEqual({status: 'ready', value: 10});
    });

    it('게스트는 받지 않고 기기 데이터로 바로 낸다', () => {
        expect(resolveServerValue(false, undefined, false, local)).toEqual({status: 'ready', value: 3});
    });
});

describe('readyValueOr', () => {
    it('받은 값만 쓰고 받기 전·실패·없음은 대체값', () => {
        expect(readyValueOr({status: 'ready', value: 1}, 0)).toBe(1);
        expect(readyValueOr({status: 'loading'}, 0)).toBe(0);
        expect(readyValueOr({status: 'error'}, 0)).toBe(0);
        expect(readyValueOr(undefined, 0)).toBe(0);
    });
});
