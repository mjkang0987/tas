import {describe, expect, it} from 'vitest';

import {formatNoticeTime, noticeLines, parseNoticeRequest, parseNoticeSent, withNoticeSent} from './noticeSent';

const AT = '2026-12-08T05:02:00.000Z';

describe('parseNoticeSent', () => {
    it('아는 종류·올바른 값만 남긴다', () => {
        expect(parseNoticeSent({
            confirm: {at: AT, via: 'sms'},
            remind: {at: 'not-a-date', via: 'sms'},
            change: {at: AT, via: 'fax'},
            unknown: {at: AT, via: 'sms'},
        })).toEqual({confirm: {at: AT, via: 'sms'}});
    });

    it('비었거나 객체가 아니면 undefined', () => {
        expect(parseNoticeSent(null)).toBeUndefined();
        expect(parseNoticeSent([])).toBeUndefined();
        expect(parseNoticeSent('x')).toBeUndefined();
        expect(parseNoticeSent({})).toBeUndefined();
    });
});

describe('withNoticeSent', () => {
    it('종류 하나만 바꾸고 다른 종류는 둔다', () => {
        const start = {confirm: {at: AT, via: 'sms' as const}};
        const added = withNoticeSent(start, 'remind', {at: AT, via: 'kakao'});
        expect(added).toEqual({confirm: {at: AT, via: 'sms'}, remind: {at: AT, via: 'kakao'}});
        expect(start).toEqual({confirm: {at: AT, via: 'sms'}});
        expect(withNoticeSent(added, 'confirm', null)).toEqual({remind: {at: AT, via: 'kakao'}});
    });

    it('다 지우면 undefined', () => {
        expect(withNoticeSent({confirm: {at: AT, via: 'copy'}}, 'confirm', null)).toBeUndefined();
        expect(withNoticeSent(undefined, 'cancel', null)).toBeUndefined();
    });
});

describe('parseNoticeRequest', () => {
    it('기록은 id·종류·보낸 길이 다 맞아야 한다', () => {
        expect(parseNoticeRequest('POST', {id: 3, kind: 'remind', via: 'kakao'})).toEqual({ok: true, id: 3, kind: 'remind', via: 'kakao'});
        expect(parseNoticeRequest('POST', {id: 3, kind: 'remind'}).ok).toBe(false);
        expect(parseNoticeRequest('POST', {id: 3, kind: 'hello', via: 'sms'}).ok).toBe(false);
        expect(parseNoticeRequest('POST', {id: '3', kind: 'confirm', via: 'sms'}).ok).toBe(false);
        expect(parseNoticeRequest('POST', {id: -1, kind: 'confirm', via: 'sms'}).ok).toBe(false);
        expect(parseNoticeRequest('POST', null).ok).toBe(false);
    });

    it('되돌리기는 보낸 길이 없어도 된다', () => {
        expect(parseNoticeRequest('DELETE', {id: 3, kind: 'confirm'})).toEqual({ok: true, id: 3, kind: 'confirm', via: null});
    });
});

describe('noticeLines', () => {
    const today = '2026-12-10';

    it('다가오는 활성 예약은 확정·전날 안내를 아직 안 보냄으로 보인다', () => {
        expect(noticeLines({date: '2026-12-11', status: 'active'}, today)).toEqual([
            {kind: 'confirm', sent: null},
            {kind: 'remind', sent: null},
        ]);
    });

    it('기록된 종류는 상태와 상관없이 보이고, 지난·취소·네이버 예약엔 빈 줄을 늘어놓지 않는다', () => {
        const noticeSent = {cancel: {at: AT, via: 'sms' as const}};
        expect(noticeLines({date: '2026-12-11', status: 'cancelled', noticeSent}, today)).toEqual([{kind: 'cancel', sent: noticeSent.cancel}]);
        expect(noticeLines({date: '2026-12-09', status: 'active'}, today)).toEqual([]);
        expect(noticeLines({date: '2026-12-11', status: 'active', naverBookingId: 'n1'}, today)).toEqual([]);
    });

    it('오늘 예약도 다가오는 예약이다', () => {
        expect(noticeLines({date: today}, today)).toHaveLength(2);
    });
});

describe('formatNoticeTime', () => {
    it('올해는 월/일 시:분, 다른 해는 연도를 붙인다', () => {
        const at = new Date(2026, 11, 8, 14, 2).toISOString();
        expect(formatNoticeTime(at, new Date(2026, 11, 15))).toBe('12/8 14:02');
        expect(formatNoticeTime(at, new Date(2027, 0, 2))).toBe('2026/12/8 14:02');
        expect(formatNoticeTime('bad')).toBe('bad');
    });
});
