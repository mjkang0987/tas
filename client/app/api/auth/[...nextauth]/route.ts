import type {NextRequest} from 'next/server';

import {handlers, authRequestContext, type AuthRequestContext} from '../../../../auth';
import {MOBILE_LINK_COOKIE} from '../../../../../server/auth/mobile-link-cookie';
import {verifyMobileLink} from '../../../../../server/auth/mobile-token';

const INVITE_COOKIE = 'tas-invite-code';
const LINK_COOKIE = 'tas-link-user';

function isCallbackRoute(request: NextRequest) {
    return request.nextUrl.pathname.includes('/api/auth/callback/');
}

function appendClearCookies(response: Response, cookieNames: string[]) {
    const headers = new Headers(response.headers);
    for (const name of cookieNames) {
        headers.append(
            'Set-Cookie',
            `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure`
        );
    }
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

/**
 * 앱 SNS 연결 콜백: 결과 표를 완료 주소(/api/mobile-auth/complete?link=1)에 실어 보내고, NextAuth 가 새로 쓰려는
 * 세션 쿠키는 버린다. 연결은 로그인이 아니라서, 이 브라우저(앱 인증창은 Safari·Chrome 과 쿠키를 같이 쓴다)에
 * 이미 있던 웹 로그인을 덮으면 안 된다.
 */
function withMobileLinkResult(response: Response, result: string) {
    const headers = new Headers();
    response.headers.forEach((value, name) => {
        if (name.toLowerCase() !== 'set-cookie') headers.append(name, value);
    });
    for (const cookie of response.headers.getSetCookie()) {
        // authjs.session-token · __Secure-authjs.session-token · 나눠 쓴 .0 .1 …
        if (!/^(__Secure-)?authjs\.session-token(\.\d+)?=/.test(cookie)) headers.append('Set-Cookie', cookie);
    }
    const location = headers.get('location');
    const url = location ? new URL(location, 'http://placeholder.invalid') : null;
    // 앱 연결 완료 주소에만 싣는다 — 남은 연결 쿠키로 웹 로그인한 경우 웹 주소·방문 기록에 표를 남기지 않게
    if (url && url.pathname === '/api/mobile-auth/complete' && url.searchParams.get('link') === '1') {
        url.searchParams.set('link_result', result);
        headers.set('location', url.origin === 'http://placeholder.invalid' ? url.pathname + url.search : url.toString());
    }
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

async function handleAuthRequest(
    request: NextRequest,
    callback: () => Promise<Response>
) {
    const inviteCode = request.cookies.get(INVITE_COOKIE)?.value ?? null;
    const linkUserId = request.cookies.get(LINK_COOKIE)?.value ?? null;
    const mobileLinkCookie = request.cookies.get(MOBILE_LINK_COOKIE)?.value ?? null;
    const mobileLink = mobileLinkCookie ? verifyMobileLink(mobileLinkCookie) : null;

    const context: AuthRequestContext = {inviteCode, linkUserId, mobileLink};
    let response = await authRequestContext.run(context, callback);

    if (!isCallbackRoute(request)) {
        return response;
    }

    if (context.mobileLinkResult) {
        response = withMobileLinkResult(response, context.mobileLinkResult);
    }

    const cookiesToClear: string[] = [INVITE_COOKIE];
    if (linkUserId) cookiesToClear.push(LINK_COOKIE);
    if (mobileLinkCookie) cookiesToClear.push(MOBILE_LINK_COOKIE);

    return appendClearCookies(response, cookiesToClear);
}

export async function GET(request: NextRequest) {
    return handleAuthRequest(request, () => handlers.GET(request));
}

export async function POST(request: NextRequest) {
    return handleAuthRequest(request, () => handlers.POST(request));
}
