import {describe, expect, it} from 'vitest';

import {messageKindForRequestDecision} from './messageOffer';

describe('messageKindForRequestDecision', () => {
    it('신청 수락은 확정, 거절은 취소', () => {
        expect(messageKindForRequestDecision('new', 'approve')).toBe('confirm');
        expect(messageKindForRequestDecision('new', 'reject')).toBe('cancel');
    });

    it('변경·취소 요청 수락은 그 종류, 거절은 예약이 그대로라 제안 없음', () => {
        expect(messageKindForRequestDecision('change', 'approve')).toBe('change');
        expect(messageKindForRequestDecision('cancel', 'approve')).toBe('cancel');
        expect(messageKindForRequestDecision('change', 'reject')).toBeNull();
        expect(messageKindForRequestDecision('cancel', 'reject')).toBeNull();
    });
});
