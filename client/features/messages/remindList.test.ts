import {describe, expect, it} from 'vitest';

import {
    DEFAULT_NOTICE_ALERTS,
    addDaysToKey,
    isAlertTime,
    isValidNoticeAlerts,
    morningAlertLabel,
    morningTargets,
    parseNoticeAlerts,
    remindAlertLabel,
    remindProgress,
    remindTargets,
    remindTextForDay,
    shouldAlertRemind,
} from './remindList';

const AT = '2026-12-15T09:42:00.000Z';

describe('parseNoticeAlerts', () => {
    it('없거나 이상하면 처음 값(켜짐 18:00 / 09:00)', () => {
        expect(parseNoticeAlerts(null)).toEqual(DEFAULT_NOTICE_ALERTS);
        expect(parseNoticeAlerts([])).toEqual(DEFAULT_NOTICE_ALERTS);
        expect(DEFAULT_NOTICE_ALERTS).toEqual({eve: {enabled: true, time: '18:00'}, morning: {enabled: true, time: '09:00'}});
    });

    it('칸마다 따로 읽는다(한 칸이 깨져도 다른 칸은 남는다)', () => {
        expect(parseNoticeAlerts({eve: {enabled: false, time: '19:30'}, morning: {enabled: 'yes', time: '09:00'}}))
            .toEqual({eve: {enabled: false, time: '19:30'}, morning: DEFAULT_NOTICE_ALERTS.morning});
    });

    it('모르는 키는 버린다', () => {
        expect(parseNoticeAlerts({eve: {enabled: true, time: '17:00', x: 1}})).toEqual({
            eve: {enabled: true, time: '17:00'}, morning: DEFAULT_NOTICE_ALERTS.morning,
        });
    });
});

describe('isValidNoticeAlerts', () => {
    it('두 칸 모두 올바라야 한다', () => {
        expect(isValidNoticeAlerts(DEFAULT_NOTICE_ALERTS)).toBe(true);
        expect(isValidNoticeAlerts({eve: DEFAULT_NOTICE_ALERTS.eve})).toBe(false);
        expect(isValidNoticeAlerts(null)).toBe(false);
    });

    it.each(['24:00', '9:00', '18:60', '18:00:00', ''])('시각 %s 는 거절', (time) => {
        expect(isValidNoticeAlerts({eve: {enabled: true, time}, morning: DEFAULT_NOTICE_ALERTS.morning})).toBe(false);
    });

    it('23:59·00:00 은 받는다', () => {
        expect(isValidNoticeAlerts({eve: {enabled: true, time: '23:59'}, morning: {enabled: false, time: '00:00'}})).toBe(true);
    });
});

describe('isAlertTime·remindAlertLabel', () => {
    it('시각 형식', () => {
        expect(isAlertTime('18:00')).toBe(true);
        expect(isAlertTime('7:00')).toBe(false);
        expect(isAlertTime(1800)).toBe(false);
    });

    it('보낸 건이 있을 때만 괄호', () => {
        expect(remindAlertLabel({total: 3, sent: 0})).toBe('내일 예약 3건, 안내 보내기 ›');
        expect(remindAlertLabel({total: 3, sent: 1})).toBe('내일 예약 3건 (1건 보냄), 안내 보내기 ›');
    });
});

describe('addDaysToKey', () => {
    it('달·해를 넘긴다', () => {
        expect(addDaysToKey('2026-12-15', 1)).toBe('2026-12-16');
        expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
        expect(addDaysToKey('2028-02-28', 1)).toBe('2028-02-29');
        expect(addDaysToKey('2027-03-01', -1)).toBe('2027-02-28');
    });
});

describe('remindTargets', () => {
    const customers = {
        1: {tel: '010-1111-2222'},
        2: {tel: ''},
        3: {tel: '010-3333-4444', deleted: true},
        4: {tel: '01055556666'},
    };
    const base = {status: 'active'};

    it('진행 중·번호 있음·네이버 아님·지운 고객 아님만, 시간순', () => {
        const list = [
            {...base, id: 10, customerId: 4, startTime: '15:00'},
            {...base, id: 11, customerId: 1, startTime: '10:00'},
            {...base, id: 12, customerId: 2, startTime: '11:00'}, // 번호 없음
            {...base, id: 13, customerId: 3, startTime: '12:00'}, // 지운 고객
            {...base, id: 14, customerId: 1, startTime: '13:00', naverBookingId: 'N1'}, // 네이버
            {id: 15, customerId: 1, startTime: '14:00', status: 'cancelled'},
            {id: 16, customerId: 1, startTime: '14:00', status: 'requested'},
            {id: 17, customerId: 1, startTime: '14:00', status: 'noshow'},
            {id: 18, customerId: 99, startTime: '09:00'}, // 고객 없음
            {id: 19, customerId: 1, startTime: '10:00'}, // 상태 없음 = active, 같은 시각은 번호순
        ];
        expect(remindTargets(list, customers).map((r) => r.id)).toEqual([11, 19, 10]);
    });

    it('예약이 없으면 빈 목록', () => {
        expect(remindTargets(undefined, customers)).toEqual([]);
    });
});

describe('remindProgress·shouldAlertRemind', () => {
    const sent = {id: 1, customerId: 1, startTime: '10:00', noticeSent: {remind: {at: AT, via: 'sms' as const}}};
    const confirmOnly = {id: 2, customerId: 1, startTime: '11:00', noticeSent: {confirm: {at: AT, via: 'sms' as const}}};
    const none = {id: 3, customerId: 1, startTime: '12:00'};

    it('전날 안내만 보냄으로 센다', () => {
        expect(remindProgress([sent, confirmOnly, none])).toEqual({total: 3, sent: 1});
    });

    const at = (h: number, m: number) => new Date(2026, 11, 15, h, m);
    const eve = {enabled: true, time: '18:00'};

    it('설정 시각부터 뜬다', () => {
        expect(shouldAlertRemind(eve, at(17, 59), {total: 2, sent: 0})).toBe(false);
        expect(shouldAlertRemind(eve, at(18, 0), {total: 2, sent: 0})).toBe(true);
        expect(shouldAlertRemind(eve, at(23, 30), {total: 2, sent: 1})).toBe(true);
    });

    it('꺼짐·대상 없음·모두 보냄이면 안 뜬다', () => {
        expect(shouldAlertRemind({...eve, enabled: false}, at(19, 0), {total: 2, sent: 0})).toBe(false);
        expect(shouldAlertRemind(eve, at(19, 0), {total: 0, sent: 0})).toBe(false);
        expect(shouldAlertRemind(eve, at(19, 0), {total: 2, sent: 2})).toBe(false);
    });
});

describe('당일 아침: morningTargets·morningAlertLabel·remindTextForDay', () => {
    const customers = {1: {tel: '010-1111-2222'}, 2: {tel: ''}};
    const at = (h: number, m: number) => new Date(2026, 11, 15, h, m);
    const sentAt = {remind: {at: AT, via: 'sms' as const}};
    const list = [
        {id: 1, customerId: 1, startTime: '09:30', status: 'active'},
        {id: 2, customerId: 1, startTime: '10:00', status: 'active'},
        {id: 3, customerId: 1, startTime: '14:00', status: 'active', noticeSent: sentAt},
        {id: 4, customerId: 2, startTime: '15:00', status: 'active'}, // 번호 없음: 전날 규칙 그대로 빠짐
        {id: 5, customerId: 1, startTime: '16:00', status: 'cancelled'},
    ];

    it('시작 시각 경계: 시작 1분 전까지 대상, 시작 시각부터 빠진다', () => {
        expect(morningTargets(list, customers, at(9, 0)).map((r) => r.id)).toEqual([1, 2, 3]);
        expect(morningTargets(list, customers, at(9, 29)).map((r) => r.id)).toEqual([1, 2, 3]);
        expect(morningTargets(list, customers, at(9, 30)).map((r) => r.id)).toEqual([2, 3]);
        expect(morningTargets(list, customers, at(9, 59)).map((r) => r.id)).toEqual([2, 3]);
        expect(morningTargets(list, customers, at(10, 0)).map((r) => r.id)).toEqual([3]);
        expect(morningTargets(list, customers, at(14, 0))).toEqual([]);
    });

    it('아침 시각보다 늦게 열면 그때 시작 전인 것만(13:00 에 열면 14:00 하나)', () => {
        expect(morningTargets(list, customers, at(13, 0)).map((r) => r.id)).toEqual([3]);
    });

    it('네이버·지운 고객은 전날 규칙 그대로 빠진다', () => {
        const more = [
            {id: 6, customerId: 1, startTime: '18:00', status: 'active', naverBookingId: 'N1'},
            {id: 7, customerId: 9, startTime: '18:30', status: 'active'},
            {id: 8, customerId: 1, startTime: '19:00', status: 'active'},
        ];
        expect(morningTargets(more, {...customers, 9: {tel: '010-9999-0000', deleted: true}}, at(9, 0)).map((r) => r.id)).toEqual([8]);
    });

    it('초는 보지 않는다(10:00:59 도 10:00 예약은 시작)', () => {
        expect(morningTargets(list, customers, new Date(2026, 11, 15, 9, 59, 59)).map((r) => r.id)).toEqual([2, 3]);
        expect(morningTargets(list, customers, new Date(2026, 11, 15, 10, 0, 59)).map((r) => r.id)).toEqual([3]);
    });

    it('안 보낸 수로 알린다(보낸 것은 목록에만 남는다)', () => {
        const progress = remindProgress(morningTargets(list, customers, at(9, 0)));
        expect(progress).toEqual({total: 3, sent: 1});
        expect(morningAlertLabel(progress)).toBe('오늘 예약 중 안내 안 한 2건, 안내 보내기 ›');
        const morning = {enabled: true, time: '09:00'};
        expect(shouldAlertRemind(morning, at(8, 59), progress)).toBe(false);
        expect(shouldAlertRemind(morning, at(9, 0), progress)).toBe(true);
        // 10:00 이후 남은 건 보낸 14:00 하나뿐 → 안 뜬다
        expect(shouldAlertRemind(morning, at(10, 0), remindProgress(morningTargets(list, customers, at(10, 0))))).toBe(false);
    });

    it('오늘 예약이면 전날 안내 글의 \'내일\'을 \'오늘\'로', () => {
        const text = '내일 예약을 알려 드려요. 내일 뵐게요.';
        expect(remindTextForDay(text, '2026-12-15', '2026-12-15')).toBe('오늘 예약을 알려 드려요. 오늘 뵐게요.');
        expect(remindTextForDay(text, '2026-12-16', '2026-12-15')).toBe(text);
    });
});
