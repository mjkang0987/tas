// 서버 모드 새 예약의 임시 번호: 서버 번호(양수)와 겹치지 않고, 세션 안에서 다시 쓰지 않는다.
import {describe, expect, it} from 'vitest';

import {nextTempReservationId} from './tempId';

describe('nextTempReservationId', () => {
    it('음수이고 부를 때마다 줄어든다', () => {
        const a = nextTempReservationId();
        const b = nextTempReservationId();
        expect(a).toBeLessThan(0);
        expect(b).toBe(a - 1);
    });
});
