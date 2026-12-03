import {describe, expect, it} from 'vitest';

import {
    bookBaseForHost,
    bookHref,
    bookLangRedirectPath,
    detectBookLang,
    preferredBookLang,
    isBookLang,
    isBookingHost,
    isBookingRoute,
    isMainHost,
    resolveHostFromHeaders,
    resolveRequestHost,
} from './routing';

// 기본 호스트(NEXT_PUBLIC_BOOKING_HOST 미지정 시). 이 값이 robots.txt·sitemap 분기의 기준이다.
const BOOKING = 'book.takeaseat.co.kr';

describe('resolveRequestHost', () => {
    it('x-forwarded-host 를 host 보다 우선한다', () => {
        // 오리진의 host 는 항상 run.app 이라(Cloudflare Worker 가 갈아끼움) 원 호스트는 이쪽에만 있다.
        expect(resolveRequestHost(BOOKING, 'tas-xxx.run.app')).toBe(BOOKING);
    });

    it('프록시가 겹쳐 콤마로 이어붙으면 최초 값(원 요청 호스트)만 쓴다', () => {
        expect(resolveRequestHost(`${BOOKING}, proxy.internal`, null)).toBe(BOOKING);
    });

    it('대문자·공백을 정규화한다', () => {
        expect(resolveRequestHost('  BOOK.TakeASeat.co.KR  ', null)).toBe(BOOKING);
    });

    it('x-forwarded-host 가 없으면 host 로 폴백한다', () => {
        expect(resolveRequestHost(null, 'takeaseat.co.kr')).toBe('takeaseat.co.kr');
    });

    it('빈 문자열은 폴백을 막지 않는다', () => {
        expect(resolveRequestHost('', 'takeaseat.co.kr')).toBe('takeaseat.co.kr');
    });

    it('둘 다 없으면 빈 문자열', () => {
        expect(resolveRequestHost(undefined, undefined)).toBe('');
    });
});

describe('resolveHostFromHeaders', () => {
    it('SSR 헤더에서 원 요청 호스트를 뽑는다', () => {
        expect(resolveHostFromHeaders({'x-forwarded-host': BOOKING, host: 'tas-xxx.run.app'})).toBe(BOOKING);
    });

    it('헤더가 배열로 오면 최초 값을 쓴다', () => {
        // Node 는 보통 ', ' 로 이어붙이지만 타입상 string[] 도 가능하다 — 캐스팅으로 덮지 않는다.
        expect(resolveHostFromHeaders({'x-forwarded-host': [BOOKING, 'proxy.internal']})).toBe(BOOKING);
    });

    it('x-forwarded-host 가 없으면 host 를 쓴다', () => {
        expect(resolveHostFromHeaders({host: 'takeaseat.co.kr'})).toBe('takeaseat.co.kr');
    });

    it('헤더가 비어도 던지지 않는다', () => {
        expect(resolveHostFromHeaders({})).toBe('');
    });
});

describe('isBookingHost / isMainHost', () => {
    it('예약 서브도메인을 알아본다', () => {
        expect(isBookingHost(BOOKING)).toBe(true);
        expect(isBookingHost('takeaseat.co.kr')).toBe(false);
    });

    it('메인 호스트는 www 포함 두 가지', () => {
        expect(isMainHost('takeaseat.co.kr')).toBe(true);
        expect(isMainHost('www.takeaseat.co.kr')).toBe(true);
    });

    it('로컬·dev·run.app 은 메인 호스트가 아니다 — 구 /book 경로가 그대로 동작해야 한다', () => {
        expect(isMainHost('localhost:3000')).toBe(false);
        expect(isMainHost('dev.takeaseat.co.kr')).toBe(false);
        expect(isMainHost('tas-xxx.run.app')).toBe(false);
    });

    it('두 판정 모두 빈 호스트에 false', () => {
        expect(isBookingHost('')).toBe(false);
        expect(isMainHost(null)).toBe(false);
    });
});

describe('bookBaseForHost', () => {
    it('예약 서브도메인에서는 슬러그가 루트 바로 아래라 접두가 없다', () => {
        expect(bookBaseForHost(BOOKING)).toBe('');
    });

    it('그 외 호스트에서는 /book 접두를 쓴다', () => {
        expect(bookBaseForHost('takeaseat.co.kr')).toBe('/book');
        expect(bookBaseForHost('localhost:3000')).toBe('/book');
    });
});

describe('isBookingRoute', () => {
    it('내부 라우트 접두로 판정한다(호스트·rewrite 와 무관)', () => {
        expect(isBookingRoute('/book/[slug]')).toBe(true);
        expect(isBookingRoute('/book/[slug]/r/[token]')).toBe(true);
    });

    it('접두만 같고 하위가 없으면 예약 페이지가 아니다', () => {
        expect(isBookingRoute('/book')).toBe(false);
        expect(isBookingRoute('/bookmark')).toBe(false);
    });

    it('빈 값에 false', () => {
        expect(isBookingRoute(undefined)).toBe(false);
        expect(isBookingRoute(null)).toBe(false);
    });
});

describe('isBookLang', () => {
    it('지원 언어만 통과시킨다', () => {
        expect(isBookLang('ko')).toBe(true);
        expect(isBookLang('ja')).toBe(true);
        expect(isBookLang('de')).toBe(false);
        expect(isBookLang(3)).toBe(false);
    });
});

describe('bookHref', () => {
    it('한국어는 언어 접두가 없다', () => {
        expect(bookHref('ko', 'my-shop')).toBe('/book/my-shop');
    });

    it('그 외 언어는 /{lang} 접두', () => {
        expect(bookHref('ja', 'my-shop')).toBe('/book/ja/my-shop');
    });

    it('예약 서브도메인 base 를 주면 /book 이 사라진다', () => {
        expect(bookHref('ko', 'my-shop', undefined, bookBaseForHost(BOOKING))).toBe('/my-shop');
    });

    it('슬러그·토큰을 URL 인코딩한다', () => {
        expect(bookHref('ko', '내 가게')).toBe(`/book/${encodeURIComponent('내 가게')}`);
        expect(bookHref('ko', 'shop', {token: 'a/b'})).toBe('/book/shop/r/a%2Fb');
    });
});

describe('detectBookLang', () => {
    it('지역·대소문자와 상관없이 지원 언어로 바꾸고, 미지원은 null', () => {
        expect(detectBookLang('en-US')).toBe('en');
        expect(detectBookLang('ZH-tw')).toBe('zh');
        expect(detectBookLang('ja')).toBe('ja');
        expect(detectBookLang('ko-KR')).toBe('ko');
        expect(detectBookLang('fr')).toBeNull();
        expect(detectBookLang('*')).toBeNull();
        expect(detectBookLang(undefined)).toBeNull();
    });
});

describe('preferredBookLang', () => {
    it('손님이 고른 언어(쿠키)가 브라우저 언어보다 먼저다', () => {
        expect(preferredBookLang('ko', 'en-US,en;q=0.9')).toBe('ko');
        expect(preferredBookLang('ja', 'en-US')).toBe('ja');
    });

    it('고른 적 없으면 브라우저 언어를 따른다', () => {
        expect(preferredBookLang(undefined, 'ja-JP,ja;q=0.9,en;q=0.8')).toBe('ja');
        expect(preferredBookLang('', 'zh-CN,zh;q=0.9')).toBe('zh');
    });

    it('쿠키 값이 지원 언어가 아니면 무시한다', () => {
        expect(preferredBookLang('fr', 'en')).toBe('en');
    });

    it('q 값 순으로 훑어 처음 지원하는 언어를 쓴다', () => {
        expect(preferredBookLang(null, 'fr-FR,fr;q=0.9,en;q=0.8')).toBe('en');
        expect(preferredBookLang(null, 'en;q=0.5, ja;q=0.9')).toBe('ja');
        expect(preferredBookLang(null, 'en;q=0, ja;q=0.1')).toBe('ja');
        expect(preferredBookLang(null, 'en;Q=0.1, ja;Q=0.9')).toBe('ja');
        expect(preferredBookLang(null, 'en;q=abc, ja;q=0.2')).toBe('ja');
    });

    it('지원 언어가 없거나 헤더가 없으면 한국어', () => {
        expect(preferredBookLang(null, 'fr-FR,de;q=0.8')).toBe('ko');
        expect(preferredBookLang(null, null)).toBe('ko');
        expect(preferredBookLang(null, '')).toBe('ko');
    });
});

describe('bookLangRedirectPath', () => {
    it('언어 없는 손님 페이지 주소에 언어를 붙인다', () => {
        expect(bookLangRedirectPath('/shop', '', 'en')).toBe('/en/shop');
        expect(bookLangRedirectPath('/shop/r/tok', '', 'ja')).toBe('/ja/shop/r/tok');
        expect(bookLangRedirectPath('/book/shop', '/book', 'zh')).toBe('/book/zh/shop');
        expect(bookLangRedirectPath('/book/shop/r/tok', '/book', 'en')).toBe('/book/en/shop/r/tok');
    });

    it('한국어면 그대로 둔다(접두 없음)', () => {
        expect(bookLangRedirectPath('/shop', '', 'ko')).toBeNull();
    });

    it('이미 언어가 있는 주소는 건드리지 않는다(주소 언어 우선)', () => {
        expect(bookLangRedirectPath('/ja/shop', '', 'en')).toBeNull();
        expect(bookLangRedirectPath('/book/ja/shop/r/tok', '/book', 'en')).toBeNull();
    });

    it('손님 페이지가 아닌 경로는 건드리지 않는다', () => {
        expect(bookLangRedirectPath('/', '', 'en')).toBeNull();
        expect(bookLangRedirectPath('/shop/x', '', 'en')).toBeNull();
        expect(bookLangRedirectPath('/calendar', '/book', 'en')).toBeNull();
        expect(bookLangRedirectPath('/book', '/book', 'en')).toBeNull();
    });

    it('언어 코드 하나뿐인 주소(슬러그 없음)는 건드리지 않는다', () => {
        expect(bookLangRedirectPath('/en', '', 'ja')).toBeNull();
    });
});

