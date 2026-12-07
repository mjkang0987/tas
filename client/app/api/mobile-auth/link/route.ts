import {cookies} from 'next/headers';
import {type NextRequest, NextResponse} from 'next/server';

import {signIn} from '../../../../auth';
import {MOBILE_LINK_COOKIE} from '../../../../../server/auth/mobile-link-cookie';
import {MOBILE_LINK_TTL_SEC, appCallback, verifyMobileLink} from '../../../../../server/auth/mobile-token';

// 앱의 SNS 계정 추가 연결 시작점. 앱이 POST /api/account/link(Bearer)로 받은 주소를 앱 밖 웹 로그인 창으로 연다.
// 서명된 표를 그대로 쿠키에 담고 그 SNS 로그인을 시작한다. NextAuth 콜백은 이 쿠키가 있으면 계정을 붙이지 않고
// '어느 SNS 계정이었는지' 결과만 만들고, /api/mobile-auth/complete?link=1 이 그 결과를 앱으로 돌려준다.
// 붙이기는 앱이 비밀값과 함께 확인할 때만(POST /api/account/link-confirm) — 이 주소가 남의 브라우저에서 열려도 안전하다.
// 로그인 시작은 POST + CSRF 라 페이지 없이 서버에서 signIn 을 부른다(pages API 에선 못 써서 app 라우트).
export async function GET(request: NextRequest) {
    const app = request.nextUrl.searchParams.get('app') === 'android' ? 'android' : 'ios';
    const code = request.nextUrl.searchParams.get('code') ?? '';
    const claims = verifyMobileLink(code);
    if (!claims) {
        return NextResponse.redirect(`${appCallback(app)}?error=link_expired`);
    }

    const isSecure = request.headers.get('x-forwarded-proto') === 'https'
        || request.headers.get('host')?.startsWith('localhost') === false;
    (await cookies()).set(MOBILE_LINK_COOKIE, code, {
        path: '/',
        maxAge: MOBILE_LINK_TTL_SEC,
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure,
    });

    // OAuth 시작 주소로 보낸다(redirect 를 던진다 — 위 쿠키와 NextAuth 의 state 쿠키가 함께 실린다).
    await signIn(claims.provider, {redirectTo: `/api/mobile-auth/complete?link=1&app=${app}`});
}
