import {describe, expect, it} from 'vitest';

import {parseReservationListQuery as parse} from './listQuery';

const invalid = (q: Parameters<typeof parse>[0]) => expect(parse(q).kind).toBe('invalid');

describe('조회 키 없음', () => {
    // 예약 전부 + 이력 전부를 돌려주던 전체 응답은 없앴다(달 단위 11번).
    it('빈 쿼리는 400 이다', () => {
        expect(parse({})).toEqual({kind: 'invalid', error: 'from, id or customerId is required'});
    });
    it('모르는 키만 있어도 400 이다(캐시 무력화용 키 등)', () => {
        invalid({_: '123', foo: 'bar'});
    });
});

describe('기간 조회 from/to', () => {
    // 끝을 "to 자정 이하" 로 비교하면 자정이 아닌 시각으로 들어간 행이 to 날짜에서 빠진다(성능 DB 하루 조회가 0건).
    // 그래서 끝은 to 다음 날(미포함)로 돌려준다.
    it('끝은 to 의 다음 날(미포함)로 돌려준다', () => {
        expect(parse({from: '2026-12-01', to: '2026-12-31'})).toEqual({kind: 'range', from: '2026-12-01', toExclusive: '2027-01-01'});
    });
    it('하루짜리(from=to)는 그 다음 날까지', () => {
        expect(parse({from: '2026-12-09', to: '2026-12-09'})).toEqual({kind: 'range', from: '2026-12-09', toExclusive: '2026-12-10'});
    });
    it('월말·윤년 2월 말의 다음 날을 맞게 넘긴다', () => {
        expect(parse({from: '2026-11-01', to: '2026-11-30'})).toMatchObject({toExclusive: '2026-12-01'});
        expect(parse({from: '2028-02-01', to: '2028-02-28'})).toMatchObject({toExclusive: '2028-02-29'});
        expect(parse({from: '2028-02-01', to: '2028-02-29'})).toMatchObject({toExclusive: '2028-03-01'});
    });
    it('to 를 빼면 끝 없음(null)', () => {
        expect(parse({from: '2026-12-09'})).toEqual({kind: 'range', from: '2026-12-09', toExclusive: null});
    });
    it('1900년 이전·9999년은 거부', () => {
        invalid({from: '0050-01-01'});
        invalid({from: '1899-12-31'});
        invalid({from: '9999-12-01', to: '9999-12-31'});
    });
    it('to 만 있으면 거부', () => invalid({to: '2026-12-31'}));
    it('형식이 YYYY-MM-DD 가 아니면 거부', () => {
        invalid({from: '2026-1-01'});
        invalid({from: '20261201'});
        invalid({from: '2026-12-01T00:00:00'});
        invalid({from: ''});
        invalid({from: '2026-12-01', to: 'tomorrow'});
    });
    it('달력에 없는 날짜는 거부(2월 30일, 평년 2월 29일, 13월)', () => {
        invalid({from: '2026-02-30'});
        invalid({from: '2027-02-29'});
        invalid({from: '2026-13-01'});
        invalid({from: '2026-00-10'});
    });
    it('윤년 2월 29일은 받는다', () => {
        expect(parse({from: '2028-02-29'}).kind).toBe('range');
    });
    it('to 가 from 보다 앞이면 거부', () => invalid({from: '2026-12-02', to: '2026-12-01'}));
    it('양끝 포함 400일까지 받고 401일은 거부', () => {
        // 2026-01-01 + 399일 = 2027-02-04 (2026년은 365일)
        expect(parse({from: '2026-01-01', to: '2027-02-04'}).kind).toBe('range');
        invalid({from: '2026-01-01', to: '2027-02-05'});
    });
    it('같은 키를 두 번 주면 거부', () => invalid({from: ['2026-12-01', '2026-12-02']}));
});

describe('단건 id·고객 customerId', () => {
    it('양의 정수를 숫자로 돌려준다', () => {
        expect(parse({id: '42'})).toEqual({kind: 'id', id: 42});
        expect(parse({customerId: '7'})).toEqual({kind: 'customer', customerId: 7});
    });
    it('0·음수·소수·문자·빈 값은 거부', () => {
        for (const v of ['0', '-1', '1.5', 'abc', '', ' 1', '1e3']) {
            invalid({id: v});
            invalid({customerId: v});
        }
    });
    it('Postgres int 상한까지 받고 넘으면 거부(Prisma 500 방지)', () => {
        expect(parse({id: '2147483647'}).kind).toBe('id');
        invalid({id: '2147483648'});
        invalid({customerId: '99999999999999999999'});
    });
});

describe('섞어 쓰기', () => {
    it('기간·단건·고객 중 둘 이상이면 거부', () => {
        invalid({from: '2026-12-01', id: '1'});
        invalid({to: '2026-12-01', customerId: '1'});
        invalid({id: '1', customerId: '1'});
    });
});
