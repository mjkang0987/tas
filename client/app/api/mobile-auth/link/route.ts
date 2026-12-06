import {cookies} from 'next/headers';
import {type NextRequest, NextResponse} from 'next/server';

import {signIn} from '../../../../auth';
import {appCallback, verifyMobileLink} from '../../../../../server/auth/mobile-token';

const LINK_COOKIE = 'tas-link-user';

// 앱의 SNS 계정 추가 연결 시작점. 앱이 POST /api/account/link(Bearer)로 받은 주소를 앱 밖 웹 로그인 창으로 연다.
// 웹 연결과 같은 길을 탄다: 연결 쿠키(누구에게 붙일지)를 심고 그 SNS 로그인을 시작한다.
// 끝나면 NextAuth 콜백이 쿠키를 읽어 계정을 붙이고 /api/mobile-auth/complete?link=1 이 결과를 앱으로 돌려준다.
// 로그인 시작은 POST + CSRF 라 페이지 없이 서버에서 signIn 을 부른다(pages API 에선 못 써서 app 라우트).
export async function GET(request: NextRequest) {
    const app = request.nextUrl.searchParams.get('app') === 'android' ? 'android' : 'ios';
    const claims = verifyMobileLink(request.nextUrl.searchParams.get('code') ?? '');
    if (!claims) {
        return NextResponse.redirect(`${appCallback(app)}?error=link_expired`);
    }

    const isSecure = request.headers.get('x-forwarded-proto') === 'https'
        || request.headers.get('host')?.startsWith('localhost') === false;
    (await cookies()).set(LINK_COOKIE, claims.userId, {
        path: '/',
        maxAge: 600,
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure,
    });

    // OAuth 시작 주소로 보낸다(redirect 를 던진다 — 위 쿠키와 NextAuth 의 state 쿠키가 함께 실린다).
    await signIn(claims.provider, {redirectTo: `/api/mobile-auth/complete?link=1&app=${app}`});
}
