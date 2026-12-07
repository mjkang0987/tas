// 앱 SNS 연결의 OAuth 쪽 흐름: 시작 주소(/api/mobile-auth/link) → NextAuth jwt 콜백 → 콜백 라우트.
// NextAuth 자체는 흉내 내고(설정만 받아 둔다), 우리 코드(jwt 분기·쿠키 다루기·주소 고치기)만 실제로 돈다.
import {NextRequest} from 'next/server';
import {beforeEach, describe, expect, it, vi} from 'vitest';

process.env.AUTH_SECRET = 'test-secret';

const h = vi.hoisted(() => ({
    config: undefined as undefined | {callbacks: {jwt: (args: Record<string, unknown>) => Promise<Record<string, unknown>>}},
    handlerGET: vi.fn(),
    signIn: vi.fn(),
    cookieSet: vi.fn(),
    syncAuthUser: vi.fn(),
}));

vi.mock('next-auth', () => ({
    default: (config: typeof h.config) => {
        h.config = config;
        return {handlers: {GET: (...a: unknown[]) => h.handlerGET(...a), POST: vi.fn()}, auth: vi.fn(), signIn: (...a: unknown[]) => h.signIn(...a), signOut: vi.fn()};
    },
}));
vi.mock('next/headers', () => ({cookies: async () => ({set: h.cookieSet})}));
vi.mock('../../../server/auth/sync-auth-user', () => ({syncAuthUser: h.syncAuthUser}));
vi.mock('../../../server/auth/resolve-user-membership', () => ({resolveUserMembership: vi.fn(async () => null)}));
vi.mock('../../../server/db/prisma', () => ({prisma: {
    authAccount: {findFirst: vi.fn(async () => null)},
    store: {findUnique: vi.fn(async () => null)},
    user: {findUnique: vi.fn(async () => null)},
}}));

const {createHash} = await import('node:crypto');
const {authRequestContext} = await import('../../auth');
const {GET: nextAuthGET} = await import('../../app/api/auth/[...nextauth]/route');
const {GET: linkGET} = await import('../../app/api/mobile-auth/link/route');
const {signMobileLink, verifyMobileLinkResult} = await import('../../../server/auth/mobile-token');

const CHALLENGE = createHash('sha256').update('v'.repeat(43)).digest('base64url');
const LINK = {userId: 'u-owner', provider: 'kakao' as const, challenge: CHALLENGE};

beforeEach(() => {
    vi.clearAllMocks();
});

describe('jwt 콜백의 앱 연결 분기', () => {
    it('연결 중인 SNS 로 로그인하면 붙이지도 로그인시키지도 않고, 결과 표만 요청 문맥에 둔다', async () => {
        const ctx: Record<string, unknown> = {mobileLink: LINK};
        const token = await authRequestContext.run(ctx, () => h.config!.callbacks.jwt({
            token: {sub: 'x', name: '카카오이름'}, account: {provider: 'kakao', providerAccountId: 'k-9'}, user: {name: '카카오이름'},
        }));
        expect(token).toEqual({}); // 혹시 쿠키로 남아도 아무도 아니다
        expect(verifyMobileLinkResult(ctx.mobileLinkResult as string)).toEqual({...LINK, providerSub: 'k-9'});
        expect(h.syncAuthUser).not.toHaveBeenCalled(); // 이 SNS 로 새 사용자가 생기지 않는다
    });

    it('연결 쿠키가 남은 채 다른 SNS 로 로그인하면 평소 로그인이다', async () => {
        h.syncAuthUser.mockResolvedValue({id: 'u-naver', nickname: '별', email: null, image: null});
        const ctx: Record<string, unknown> = {mobileLink: LINK};
        const token = await authRequestContext.run(ctx, () => h.config!.callbacks.jwt({
            token: {}, account: {provider: 'naver', providerAccountId: 'n-1'}, user: {},
        }));
        expect(ctx.mobileLinkResult).toBeUndefined();
        expect(h.syncAuthUser).toHaveBeenCalledOnce();
        expect(token.userId).toBe('u-naver');
    });
});

describe('콜백 라우트', () => {
    const callbackRequest = () => new NextRequest('http://localhost:3210/api/auth/callback/kakao?code=c&state=s', {
        headers: {cookie: `tas-mobile-link=${signMobileLink(LINK)}; authjs.session-token=OLD-WEB-SESSION`},
    });
    const authResponse = () => {
        const headers = new Headers({location: 'http://localhost:3210/api/mobile-auth/complete?link=1&app=ios'});
        headers.append('set-cookie', 'authjs.session-token=NEW; Path=/; HttpOnly');
        headers.append('set-cookie', '__Secure-authjs.session-token.0=NEW0; Path=/; HttpOnly; Secure');
        headers.append('set-cookie', 'authjs.callback-url=x; Path=/');
        return new Response(null, {status: 302, headers});
    };

    it('연결이면 세션 쿠키를 쓰지 않고(브라우저의 웹 로그인 유지) 결과 표를 완료 주소에 싣는다', async () => {
        h.handlerGET.mockImplementation(async () => {
            authRequestContext.getStore()!.mobileLinkResult = 'RESULT.TOKEN';
            return authResponse();
        });
        const res = await nextAuthGET(callbackRequest());
        const cookies = res.headers.getSetCookie();
        expect(cookies.some((c) => c.includes('session-token'))).toBe(false);
        expect(cookies.some((c) => c.startsWith('authjs.callback-url='))).toBe(true);
        expect(cookies.some((c) => c.startsWith('tas-mobile-link=;') && c.includes('Max-Age=0'))).toBe(true);
        const location = new URL(res.headers.get('location')!);
        expect(location.pathname).toBe('/api/mobile-auth/complete');
        expect(location.searchParams.get('app')).toBe('ios');
        expect(location.searchParams.get('link_result')).toBe('RESULT.TOKEN');
    });

    it('남은 연결 쿠키로 같은 SNS 웹 로그인이면 세션은 안 쓰고 웹 주소에 표도 싣지 않는다', async () => {
        h.handlerGET.mockImplementation(async () => {
            authRequestContext.getStore()!.mobileLinkResult = 'RESULT.TOKEN';
            const res = authResponse();
            const headers = new Headers(res.headers);
            headers.set('location', 'http://localhost:3210/');
            return new Response(null, {status: 302, headers});
        });
        const res = await nextAuthGET(callbackRequest());
        expect(res.headers.get('location')).toBe('http://localhost:3210/');
        expect(res.headers.getSetCookie().some((c) => c.includes('session-token'))).toBe(false);
    });

    it('평소 로그인은 세션 쿠키·주소 그대로', async () => {
        h.handlerGET.mockImplementation(async () => authResponse());
        const res = await nextAuthGET(callbackRequest());
        expect(res.headers.getSetCookie().filter((c) => c.includes('session-token'))).toHaveLength(2);
        expect(res.headers.get('location')).toBe('http://localhost:3210/api/mobile-auth/complete?link=1&app=ios');
    });
});

describe('연결 시작 주소', () => {
    it('표가 맞으면 연결 쿠키(5분)를 심고 그 SNS 로그인을 시작한다', async () => {
        const code = signMobileLink(LINK);
        await linkGET(new NextRequest(`http://localhost:3210/api/mobile-auth/link?code=${code}&app=android`));
        expect(h.cookieSet).toHaveBeenCalledWith('tas-mobile-link', code, expect.objectContaining({maxAge: 300, httpOnly: true, sameSite: 'lax'}));
        expect(h.signIn).toHaveBeenCalledWith('kakao', {redirectTo: '/api/mobile-auth/complete?link=1&app=android'});
    });

    it('표가 없거나 틀리면 쿠키 없이 앱으로 link_expired', async () => {
        for (const code of ['', `${signMobileLink(LINK)}x`]) {
            const res = await linkGET(new NextRequest(`http://localhost:3210/api/mobile-auth/link?code=${code}`));
            expect(res?.headers.get('location')).toBe('tasios://auth/callback?error=link_expired');
        }
        expect(h.cookieSet).not.toHaveBeenCalled();
        expect(h.signIn).not.toHaveBeenCalled();
    });
});
