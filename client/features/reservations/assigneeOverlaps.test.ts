// 네이버 중복예약 감지: 같은 날·같은 담당자·시간 겹침만, 취소·노쇼·미지정 제외, 네이버 쪽이 '새 예약'.
import {describe, expect, it} from 'vitest';

import {detectAssigneeOverlaps, isOverlapGone} from './assigneeOverlaps';
import type {Reservation} from './model';

function r(id: number, date: string, startTime: string, endTime: string, extra: Partial<Reservation> = {}): Reservation {
    return {id, customerId: 1, date, startTime, endTime, service: '컷', price: 0, status: 'active', assigneeId: 1, ...extra};
}

const keys = (list: Reservation[]) => detectAssigneeOverlaps(list).map((o) => `${o.newReservation.id}-${o.existingReservation.id}`);

describe('detectAssigneeOverlaps', () => {
    it('같은 날 같은 담당자의 겹치는 쌍만', () => {
        expect(keys([
            r(1, '2026-12-11', '10:00', '11:00'),
            r(2, '2026-12-11', '10:30', '11:30'),
            r(3, '2026-12-11', '11:00', '12:00'), // 1과 끝·시작이 맞닿음 — 겹침 아님, 2와는 겹침
            r(4, '2026-12-12', '10:00', '11:00'), // 다른 날
            r(5, '2026-12-11', '10:00', '11:00', {assigneeId: 2}), // 다른 담당자
        ])).toEqual(['1-2', '2-3']);
    });

    it('취소·노쇼·담당자 미지정은 보지 않는다', () => {
        expect(keys([
            r(1, '2026-12-11', '10:00', '11:00'),
            r(2, '2026-12-11', '10:00', '11:00', {status: 'cancelled'}),
            r(3, '2026-12-11', '10:00', '11:00', {status: 'noshow'}),
            r(4, '2026-12-11', '10:00', '11:00', {assigneeId: undefined}),
            r(5, '2026-12-11', '10:00', '11:00', {assigneeId: undefined}),
        ])).toEqual([]);
    });

    it('확정대기는 겹침으로 본다', () => {
        expect(keys([r(1, '2026-12-11', '10:00', '11:00'), r(2, '2026-12-11', '10:00', '11:00', {status: 'requested'})])).toEqual(['1-2']);
    });

    it('네이버 예약이 있으면 그쪽이 새 예약, 없으면 번호가 작은 쪽', () => {
        expect(keys([r(1, '2026-12-11', '10:00', '11:00'), r(2, '2026-12-11', '10:00', '11:00', {naverBookingId: 'N2'})])).toEqual(['2-1']);
        expect(keys([r(1, '2026-12-11', '10:00', '11:00', {naverBookingId: 'N1'}), r(2, '2026-12-11', '10:00', '11:00', {naverBookingId: 'N2'})])).toEqual(['1-2']);
    });

    it('입력 순서와 상관없이 같은 쌍', () => {
        const list = [r(3, '2026-12-11', '10:00', '11:00'), r(1, '2026-12-11', '10:30', '11:30')];
        expect(keys(list)).toEqual(['1-3']);
        expect(keys([...list].reverse())).toEqual(['1-3']);
    });
});

describe('isOverlapGone', () => {
    const today = '2026-12-11';
    const detected = new Set(['30766-30775']);
    const resolved = new Set([7]);

    it('오늘 이후: 감지 결과에 없으면 해소, 있으면 그대로', () => {
        expect(isOverlapGone('30766-99999', '2026-12-20', today, detected, resolved)).toBe(true);
        expect(isOverlapGone('30766-30775', today, today, detected, resolved)).toBe(false);
    });

    it('오늘 전: 감지와 상관없이 한쪽이 취소·노쇼로 확인될 때만 해소', () => {
        expect(isOverlapGone('7-1', '2026-03-10', today, detected, resolved)).toBe(true);
        expect(isOverlapGone('1-7', '2026-03-10', today, detected, resolved)).toBe(true);
        expect(isOverlapGone('1-2', '2026-03-07', today, detected, resolved)).toBe(false);
    });
});
