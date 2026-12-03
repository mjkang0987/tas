import Document, {Html, Head, Main, NextScript, DocumentContext} from 'next/document';

import {ServerStyleSheet} from 'styled-components';

import {SITE_KEYWORDS, SITE_OG_DESCRIPTION, SITE_OG_IMAGE, SITE_OG_IMAGE_HEIGHT, SITE_OG_IMAGE_WIDTH, SITE_TITLE, SITE_TWITTER_DESCRIPTION, SITE_URL} from '../lib/seo';
import {ADSENSE_CLIENT} from '../lib/ads';
import {isBookLang, isBookingRoute} from '../features/booking/routing';
import {HTML_LANG, type BookOgMeta} from '../features/booking/i18n';
import {themeAttribute} from '../styles/theme';

class ReservationDocument extends Document {
    static async getInitialProps(ctx: DocumentContext) {
        const sheet = new ServerStyleSheet();
        const originalRenderPage = ctx.renderPage;

        try {
            ctx.renderPage = () =>
                originalRenderPage({
                    enhanceApp: (App) => (props) =>
                        sheet.collectStyles(<App {...props} />)
                });

            const initialProps = await Document.getInitialProps(ctx);
            return {
                ...initialProps,
                styles: (
                    <>
                        {initialProps.styles}
                        {sheet.getStyleElement()}
                    </>
                )
            };
        } finally {
            sheet.seal();
        }
    }

    render() {
        // 공개 예약 페이지에는 광고 유닛(AdBanner)이 하나도 렌더되지 않는다(isBarePage라 Footer 광고 영역을 안 탐).
        // 스크립트만 로드되면 고객 브라우저에 광고 식별 쿠키(__eoi·_gcl_au)만 남으므로 제외한다.
        const isBookingPage = isBookingRoute(this.props.__NEXT_DATA__?.page);
        // 손님 예약 페이지는 주소 언어(/en·/ja·/zh → rewrite 가 넣은 lang 쿼리)로 첫 HTML 부터 lang 을 맞춘다.
        const bookLang = this.props.__NEXT_DATA__?.query?.lang;
        const htmlLang = isBookingPage && isBookLang(bookLang) ? HTML_LANG[bookLang] : 'ko';
        // 손님 예약 링크 미리보기 카드는 매장 이름·손님용 문구로(pages/book/[slug] 가 서버에서 만든다). 그 외는 사이트 공통.
        const bookOg: BookOgMeta | undefined = isBookingPage ? this.props.__NEXT_DATA__?.props?.pageProps?.og : undefined;
        const og = bookOg ?? {title: SITE_TITLE, description: SITE_OG_DESCRIPTION, locale: undefined, url: SITE_URL};
        return (
            // 손님 화면·정책 문서는 첫 그림부터 밝게(바뀌며 깜빡이지 않게) — 앱 안 이동은 _app 이 맞춘다
            <Html lang={htmlLang} data-theme={themeAttribute(this.props.__NEXT_DATA__?.page, this.props.__NEXT_DATA__?.props?.pageProps?.landing === true)}>
                <Head>
                    <meta name="naver-site-verification" content="007f9bb5b9d7d529ee9b602a19c8a3da58298eee" />
                    <meta name="keywords" content={SITE_KEYWORDS} />
                    <meta name="author" content="TAS" />
                    <meta property="og:type" content="website" />
                    <meta property="og:title" content={og.title} />
                    <meta property="og:description" content={og.description} />
                    {og.locale && <meta property="og:locale" content={og.locale} />}
                    <meta property="og:image" content={SITE_OG_IMAGE} />
                    <meta property="og:image:width" content={SITE_OG_IMAGE_WIDTH} />
                    <meta property="og:image:height" content={SITE_OG_IMAGE_HEIGHT} />
                    <meta property="og:url" content={og.url} />
                    <meta name="twitter:title" content={og.title} />
                    <meta name="twitter:description" content={bookOg ? bookOg.description : SITE_TWITTER_DESCRIPTION} />
                    <meta name="twitter:card" content="summary_large_image" />
                    <meta name="twitter:image" content={SITE_OG_IMAGE} />
                    <link rel="icon"
                          href="/favicon/favicon.ico"
                          sizes="any" />
                    <link rel="icon"
                          type="image/png"
                          sizes="32x32"
                          href="/favicon/favicon32x32.png" />
                    <link rel="icon"
                          type="image/png"
                          sizes="16x16"
                          href="/favicon/favicon16x16.png" />
                    <link rel="apple-touch-icon"
                          sizes="180x180"
                          href="/favicon/apple-icon-180x180.png" />
                    <link rel="manifest"
                          href="/favicon/manifest.json" />
                    {ADSENSE_CLIENT && !isBookingPage && (
                        <script async
                                src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
                                crossOrigin="anonymous" />
                    )}
                </Head>
                <body>
                <Main />
                <NextScript />
                <div id="modal-root"></div>
                </body>
            </Html>
        );
    }
}

export default ReservationDocument;