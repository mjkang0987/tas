import {describe, expect, it} from 'vitest';

import {bookAlternates, serviceSummaryL, splitServiceSummary} from './i18n';

const services = [
    {name: '커트', nameI18n: {en: 'Cut', ja: 'カット'}},
    {name: '펌', nameI18n: {en: 'Perm'}},
    {name: '두피+클리닉', nameI18n: {en: 'Scalp clinic'}},
    {name: '염색', nameI18n: null},
];

describe('splitServiceSummary', () => {
    it('예약 요약을 서비스 이름으로 쪼개 번역을 붙인다', () => {
        expect(splitServiceSummary('커트+펌', services)).toEqual([
            {name: '커트', nameI18n: {en: 'Cut', ja: 'カット'}},
            {name: '펌', nameI18n: {en: 'Perm'}},
        ]);
    });

    it("'+' 가 든 서비스명을 한 덩어리로 지킨다", () => {
        expect(splitServiceSummary('커트+두피+클리닉', services).map((s) => s.name)).toEqual(['커트', '두피+클리닉']);
    });

    it('빈 요약은 빈 목록', () => {
        expect(splitServiceSummary('', services)).toEqual([]);
    });

    it('매장에 없는 이름은 번역 없이 남긴다', () => {
        expect(splitServiceSummary('커트+없는시술', services)[1]).toEqual({name: '없는시술', nameI18n: null});
    });
});

describe('serviceSummaryL', () => {
    const names = splitServiceSummary('커트+펌+염색', services);

    it('언어별 번역으로 이어 붙이고, 번역 없는 이름은 한국어', () => {
        expect(serviceSummaryL(names, 'en', '커트+펌+염색')).toBe('Cut+Perm+염색');
        expect(serviceSummaryL(names, 'ja', '커트+펌+염색')).toBe('カット+펌+염색');
    });

    it('한국어거나 쪼갠 목록이 없으면 원문 요약', () => {
        expect(serviceSummaryL(names, 'ko', '커트+펌+염색')).toBe('커트+펌+염색');
        expect(serviceSummaryL(undefined, 'en', '커트+펌')).toBe('커트+펌');
        expect(serviceSummaryL([], 'en', '커트+펌')).toBe('커트+펌');
    });
});

describe('bookAlternates', () => {
    it('네 언어 공개 주소와 x-default(한국어 주소)를 낸다', () => {
        expect(bookAlternates('shop')).toEqual([
            {hrefLang: 'ko', href: 'https://book.takeaseat.co.kr/shop'},
            {hrefLang: 'en', href: 'https://book.takeaseat.co.kr/en/shop'},
            {hrefLang: 'ja', href: 'https://book.takeaseat.co.kr/ja/shop'},
            {hrefLang: 'zh-CN', href: 'https://book.takeaseat.co.kr/zh/shop'},
            {hrefLang: 'x-default', href: 'https://book.takeaseat.co.kr/shop'},
        ]);
    });
});
