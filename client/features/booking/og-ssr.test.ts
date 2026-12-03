// 손님 예약 링크 미리보기 카드: 서버 HTML(getServerSideProps → _document <Head>)에 실리는 og 값을
// 개발 서버 없이 확인한다. 크롤러(카톡 등)는 JS 를 안 돌리므로 이 서버 HTML 이 카드의 전부다.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach, describe, expect, it, vi} from 'vitest';

const findBookableStore = vi.fn();
vi.mock('../../../server/api/book/booking-helpers', () => ({findBookableStore: (slug: string) => findBookableStore(slug)}));
// _document 의 next/document 부품은 Next 렌더 컨텍스트가 있어야 해서, 자식만 그대로 내보내는 껍데기로 바꾼다.
vi.mock('next/document', () => {
    const pass = (tag: string) => function Pass({children}: {children?: unknown}) { return createElement(tag, null, children as never); };
    return {default: class {}, Html: pass('html'), Head: pass('head'), Main: () => null, NextScript: () => null};
});

const {getServerSideProps} = await import('../../pages/book/[slug]');
const {default: ReservationDocument} = await import('../../pages/_document');

const STORE = {id: 's1', name: 'HAIR SALON 김은', nameI18nJson: {en: 'HAIR SALON KIMEUN', ja: 'ヘアサロン キムウン'}, shopType: null};

async function ssr(query: Record<string, string>, page = '/book/[slug]', headers: Record<string, string> = {}) {
    const ctx = {req: {headers: {host: 'localhost:3000', ...headers}}, query} as never;
    const result = await getServerSideProps(ctx) as {props: unknown};
    const doc = new (ReservationDocument as unknown as new () => {props: unknown; render: () => unknown})();
    doc.props = {__NEXT_DATA__: {page, query, props: {pageProps: result.props}}};
    return renderToStaticMarkup(doc.render() as never);
}

function metas(html: string, key: string): string[] {
    return [...html.matchAll(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`, 'g'))].map((m) => m[1]);
}

describe('예약 페이지 서버 HTML 미리보기 카드', () => {
    beforeEach(() => {
        findBookableStore.mockReset();
        findBookableStore.mockResolvedValue(STORE);
    });

    it.each([
        ['ko', 'HAIR SALON 김은 · 온라인 예약', 'ko_KR', /^원하는 서비스/, 'https://book.takeaseat.co.kr/hairsalonkimeun'],
        ['en', 'HAIR SALON KIMEUN · Online Reservation', 'en_US', /^Pick a service/, 'https://book.takeaseat.co.kr/en/hairsalonkimeun'],
        ['ja', 'ヘアサロン キムウン · オンライン予約', 'ja_JP', /./, 'https://book.takeaseat.co.kr/ja/hairsalonkimeun'],
        ['zh', 'HAIR SALON 김은 · 在线预约', 'zh_CN', /^选择服务/, 'https://book.takeaseat.co.kr/zh/hairsalonkimeun'],
    ])('%s: 매장 이름 · 온라인 예약, 언어별 설명·locale·주소, 태그는 한 벌', async (lang, title, locale, desc, url) => {
        const html = await ssr(lang === 'ko' ? {slug: 'HairSalonKimeun'} : {slug: 'hairsalonkimeun', lang});
        expect(metas(html, 'og:title')).toHaveLength(1);
        expect(metas(html, 'og:title')[0]).toBe(title);
        expect(metas(html, 'twitter:title')).toEqual(metas(html, 'og:title'));
        expect(metas(html, 'og:description')).toHaveLength(1);
        expect(metas(html, 'og:description')[0]).toMatch(desc);
        expect(metas(html, 'og:locale')).toEqual([locale]);
        expect(metas(html, 'og:url')).toEqual([url.replace('book.takeaseat.co.kr', process.env.NEXT_PUBLIC_BOOKING_HOST ?? 'book.takeaseat.co.kr')]);
    });

    it('매장이 없으면 일반 예약 문구', async () => {
        findBookableStore.mockResolvedValue(null);
        const html = await ssr({slug: 'nope', lang: 'en'});
        expect(metas(html, 'og:title')).toEqual(['Online Reservation']);
        expect(metas(html, 'og:locale')).toEqual(['en_US']);
    });

    it('매장 조회가 실패해도 페이지는 일반 문구로 뜬다', async () => {
        findBookableStore.mockRejectedValue(new Error('db down'));
        const html = await ssr({slug: 'hairsalonkimeun'});
        expect(metas(html, 'og:title')).toEqual(['온라인 예약']);
    });

    it('브라우저 안 이동(데이터 요청)은 매장을 안 읽는다', async () => {
        await ssr({slug: 'hairsalonkimeun', lang: 'en'}, '/book/[slug]', {'x-nextjs-data': '1'});
        expect(findBookableStore).not.toHaveBeenCalled();
    });

    it('예약 관리 링크 등 og 가 없는 페이지는 사이트 공통 카드 그대로', async () => {
        const doc = new (ReservationDocument as unknown as new () => {props: unknown; render: () => unknown})();
        doc.props = {__NEXT_DATA__: {page: '/book/[slug]/r/[token]', query: {}, props: {pageProps: {}}}};
        const html = renderToStaticMarkup(doc.render() as never);
        expect(metas(html, 'og:title')).toEqual(['TAS | 예약·고객 관리']);
        expect(metas(html, 'og:locale')).toEqual([]);
        expect(metas(html, 'og:url')).toEqual(['https://takeaseat.co.kr']);
    });
});
