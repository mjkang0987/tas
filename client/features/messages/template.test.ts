import {describe, expect, it} from 'vitest';

import {
    DEFAULT_MESSAGE_TEMPLATES,
    MESSAGE_TEMPLATE_MAX_LENGTH,
    bookingLookupUrl,
    fillMessageTemplate,
    formatMessageDate,
    isMobileUserAgent,
    messageKindForStatusChange,
    parseMessageTemplates,
    shouldOfferConfirmOnCreate,
    smsHref,
    templateFor,
} from './template';

describe('fillMessageTemplate', () => {
    it('값을 채운다', () => {
        expect(fillMessageTemplate('{고객명}님 {날짜} {시간}', {고객명: '김민지', 날짜: '12월 5일(토)', 시간: '14:00'}))
            .toBe('김민지님 12월 5일(토) 14:00');
    });

    it('빈 값만 있는 줄은 뺀다', () => {
        const text = fillMessageTemplate(DEFAULT_MESSAGE_TEMPLATES.confirm, {
            매장명: '피카헤어', 고객명: '김민지', 날짜: '12월 5일(토)', 시간: '14:00', 서비스: '커트',
        });
        expect(text).not.toContain('담당');
        expect(text).not.toContain('예약 조회');
        expect(text).toContain('서비스: 커트');
        expect(text.startsWith('[피카헤어] 김민지님')).toBe(true);
    });

    it('전날 안내 기본 문구도 담당자·링크가 없으면 그 줄을 뺀다', () => {
        const text = fillMessageTemplate(DEFAULT_MESSAGE_TEMPLATES.remind, {
            매장명: '피카헤어', 고객명: '김민지', 날짜: '12월 5일(토)', 시간: '14:00', 서비스: '커트',
        });
        expect(text).toBe('[피카헤어] 김민지님, 내일 예약을 알려 드려요.\n일시: 12월 5일(토) 14:00\n서비스: 커트\n일정이 바뀌면 미리 알려 주세요. 내일 뵐게요.');
    });

    it('줄에 채워진 값이 하나라도 있으면 남긴다', () => {
        expect(fillMessageTemplate('{날짜} {시간} 예약', {날짜: '12월 5일(토)'})).toBe('12월 5일(토)  예약');
    });

    it('모르는 중괄호는 그대로 둔다', () => {
        expect(fillMessageTemplate('{쿠폰} 안내', {})).toBe('{쿠폰} 안내');
    });
});

describe('parseMessageTemplates', () => {
    it('문자열만, 기본 문구와 같은 것은 빼고 남긴다', () => {
        expect(parseMessageTemplates({confirm: '확정!', change: '', cancel: DEFAULT_MESSAGE_TEMPLATES.cancel, extra: 'x'}))
            .toEqual({confirm: '확정!'});
    });

    it('전날 안내(remind)도 받아 저장한다, 기본 문구와 같으면 뺀다', () => {
        expect(parseMessageTemplates({remind: '내일 뵐게요', extra: 'x'})).toEqual({remind: '내일 뵐게요'});
        expect(parseMessageTemplates({remind: DEFAULT_MESSAGE_TEMPLATES.remind})).toEqual({});
        expect(templateFor({}, 'remind')).toBe(DEFAULT_MESSAGE_TEMPLATES.remind);
    });

    it('객체가 아니면 빈 값', () => {
        expect(parseMessageTemplates(null)).toEqual({});
        expect(parseMessageTemplates('x')).toEqual({});
        expect(parseMessageTemplates(['x'])).toEqual({});
    });

    it('길이를 자른다', () => {
        expect(parseMessageTemplates({confirm: 'a'.repeat(MESSAGE_TEMPLATE_MAX_LENGTH + 5)}).confirm).toHaveLength(MESSAGE_TEMPLATE_MAX_LENGTH);
        // 이모지를 반으로 자르지 않는다
        const cut = parseMessageTemplates({confirm: 'a'.repeat(MESSAGE_TEMPLATE_MAX_LENGTH - 1) + '😀😀'}).confirm ?? '';
        expect(cut.endsWith('😀')).toBe(true);
        expect(Array.from(cut)).toHaveLength(MESSAGE_TEMPLATE_MAX_LENGTH);
    });

    it('templateFor 는 없으면 기본 문구', () => {
        expect(templateFor({confirm: 'x'}, 'confirm')).toBe('x');
        expect(templateFor(null, 'cancel')).toBe(DEFAULT_MESSAGE_TEMPLATES.cancel);
    });
});

describe('도움 함수', () => {
    it('날짜 표기', () => {
        expect(formatMessageDate('2026-12-05')).toBe('12월 5일(토)');
        expect(formatMessageDate('bad')).toBe('bad');
    });

    it('예약 조회 링크는 예약 페이지가 켜졌을 때만', () => {
        expect(bookingLookupUrl('https://takeaseat.co.kr', 'pika', true)).toBe('https://takeaseat.co.kr/book/pika?m=lookup');
        expect(bookingLookupUrl('https://takeaseat.co.kr', 'pika', false)).toBe('');
        expect(bookingLookupUrl('https://takeaseat.co.kr', null, true)).toBe('');
    });

    it('문자 주소', () => {
        expect(smsHref('010-1234-5678', '안녕 & 감사')).toBe('sms:01012345678?body=%EC%95%88%EB%85%95%20%26%20%EA%B0%90%EC%82%AC');
        expect(smsHref('', 'a')).toBe('sms:?body=a');
    });

    it('휴대폰 판단', () => {
        expect(isMobileUserAgent('Mozilla/5.0 (Linux; Android 14)')).toBe(true);
        expect(isMobileUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe(true);
        expect(isMobileUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
        expect(isMobileUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
        expect(isMobileUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    });
});

describe('messageKindForStatusChange', () => {
    const base = {status: 'active', date: '2026-12-05', startTime: '14:00', assigneeId: 1, service: '커트'};

    it('취소·거절', () => {
        expect(messageKindForStatusChange(base, {...base, status: 'cancelled'})).toBe('cancel');
        expect(messageKindForStatusChange({...base, status: 'requested'}, {...base, status: 'cancelled'})).toBe('cancel');
    });

    it('확정대기 → 확정', () => {
        expect(messageKindForStatusChange({...base, status: 'requested'}, base)).toBe('confirm');
    });

    it('날짜·시간·담당자·서비스가 바뀌면 변경', () => {
        expect(messageKindForStatusChange(base, {...base, date: '2026-12-06'})).toBe('change');
        expect(messageKindForStatusChange(base, {...base, startTime: '15:00'})).toBe('change');
        expect(messageKindForStatusChange(base, {...base, assigneeId: 2})).toBe('change');
        expect(messageKindForStatusChange(base, {...base, service: '펌'})).toBe('change');
    });

    it('메모·결제·완료·노쇼는 제안하지 않는다', () => {
        expect(messageKindForStatusChange(base, {...base})).toBeNull();
        expect(messageKindForStatusChange(base, {...base, status: 'completed'})).toBeNull();
        expect(messageKindForStatusChange(base, {...base, status: 'noshow', date: '2026-12-06'})).toBeNull();
        // 확정대기인 채로 옮긴 것은 변경 안내가 아니다
        expect(messageKindForStatusChange({...base, status: 'requested'}, {...base, status: 'requested', date: '2026-12-06'})).toBeNull();
    });
});

describe('shouldOfferConfirmOnCreate', () => {
    const r = {status: 'active', date: '2026-12-10'};
    const c = {tel: '010-1234-5678'};
    it('오늘·앞으로의 확정 예약에 번호가 있으면 권한다', () => {
        expect(shouldOfferConfirmOnCreate(r, c, '2026-12-10')).toBe(true);
        expect(shouldOfferConfirmOnCreate({date: '2026-12-11'}, c, '2026-12-10')).toBe(true);
    });
    it('번호 없음·지난 날짜·네이버·확정 전은 권하지 않는다', () => {
        expect(shouldOfferConfirmOnCreate(r, {tel: ''}, '2026-12-10')).toBe(false);
        expect(shouldOfferConfirmOnCreate(r, {tel: ' - '}, '2026-12-10')).toBe(false);
        expect(shouldOfferConfirmOnCreate(r, undefined, '2026-12-10')).toBe(false);
        expect(shouldOfferConfirmOnCreate(r, c, '2026-12-11')).toBe(false);
        expect(shouldOfferConfirmOnCreate({...r, naverBookingId: 'N1'}, c, '2026-12-10')).toBe(false);
        expect(shouldOfferConfirmOnCreate({...r, status: 'requested'}, c, '2026-12-10')).toBe(false);
    });
});
