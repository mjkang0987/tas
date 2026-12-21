import {describe, expect, it} from 'vitest';

import {errorSummary, redactContacts, reservationAlert, safePath} from './slack-text';

// 국내 전화번호 모양(하이픈·공백 유무 무관)과 이메일이 하나라도 남으면 실패.
const PHONE_LIKE = /0\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{4}/;
const EMAIL_LIKE = /@[\w-]+\./;

describe('reservationAlert', () => {
    it('예약 번호·날짜·시간·시술만 담고 손님 이름·연락처 자리는 없다', () => {
        const text = reservationAlert('🔔 *온라인 예약 신청*',
            {no: 42, date: '2026-12-24', startTime: '14:00', endTime: '15:00', service: '커트'},
            '앱에서 확정/거절해 주세요.');
        expect(text).toBe('🔔 *온라인 예약 신청*\n• 예약 번호: 42\n• 날짜: 2026-12-24\n• 시간: 14:00~15:00\n• 시술: 커트\n앱에서 확정/거절해 주세요.');
        expect(text).not.toMatch(/고객|요청사항|연락처/);
    });

    it('손님 정보가 든 객체를 통째로 넘겨도 이름·전화번호·메모가 새지 않는다', () => {
        const reservation = {
            id: 7, date: '2026-12-24', startTime: '10:00', endTime: '11:00', service: null,
            customerName: '홍길동', tel: '010-1234-5678', memo: '앞머리 짧게 010 9876 5432',
        };
        const text = reservationAlert('❌ *예약 취소*', {...reservation, no: reservation.id});
        expect(text).not.toContain('홍길동');
        expect(text).not.toContain('앞머리');
        expect(text).not.toMatch(PHONE_LIKE);
        expect(text).toContain('• 시술: -');
    });

    it('번호가 없으면 예약 번호 줄을 뺀다', () => {
        expect(reservationAlert('t', {no: null, date: 'd', startTime: 's', endTime: 'e'})).not.toContain('예약 번호');
    });
});

describe('redactContacts', () => {
    it.each([
        '010-1234-5678', '01012345678', '010 1234 5678', '010.1234.5678',
        '+82-10-1234-5678', '+82 10 1234 5678', '02-123-4567', '031-1234-5678', '070-1234-5678',
    ])('전화번호 %s 를 가린다', (tel) => {
        const out = redactContacts(`고객 ${tel} 확인`);
        expect(out).toBe('고객 [전화번호] 확인');
    });

    it('이메일을 가린다', () => {
        const out = redactContacts('owner.kim+test@example.co.kr 로 보냄');
        expect(out).toBe('[이메일] 로 보냄');
        expect(out).not.toMatch(EMAIL_LIKE);
    });

    it('예약 번호·날짜·시간·매장 ID 는 건드리지 않는다', () => {
        const text = '• 예약 번호: 12345\n• 날짜: 2026-12-24\n• 시간: 14:00~15:00\n• 매장 ID: cm9abc123def456';
        expect(redactContacts(text)).toBe(text);
    });
});

describe('errorSummary', () => {
    it('Prisma 검증 오류 본문(호출 인자)은 버리고 마지막 원인 줄만 남긴다', () => {
        const err = new Error([
            '',
            'Invalid `prisma.customer.create()` invocation:',
            '{',
            '  data: {',
            '    name: "홍길동",',
            '    tel: "01012345678",',
            '  }',
            '}',
            'Unique constraint failed on the fields: (`storeId`,`tel`)',
        ].join('\n'));
        Object.assign(err, {code: 'P2002'});
        const out = errorSummary(err);
        expect(out).toBe('Error [P2002]: Unique constraint failed on the fields: (`storeId`,`tel`)');
        expect(out).not.toContain('홍길동');
        expect(out).not.toMatch(PHONE_LIKE);
    });

    it('한 줄짜리 오류와 Error 가 아닌 값', () => {
        expect(errorSummary(new TypeError('x is undefined'))).toBe('TypeError: x is undefined');
        expect(errorSummary('boom')).toBe('boom');
    });
});

describe('safePath', () => {
    it('쿼리·해시를 버리고 토큰 같은 긴 조각을 가린다', () => {
        expect(safePath('/book/my-shop/r/a1B2c3D4e5F6g7H8i9?tel=01012345678#x')).toBe('/book/my-shop/r/:token');
        expect(safePath('/calendar/day')).toBe('/calendar/day');
    });
});
