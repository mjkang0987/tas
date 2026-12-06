// 앱(Bearer 토큰)이 쓰는 계정·멤버 API: SNS 연결 목록·해제·연결 시작, 별명 수정, 멤버·초대코드.
// 웹 쿠키 세션만 받던 것을 Bearer 도 받게 했다. 토큰은 진짜 서명으로 만들고, 쿠키 세션(auth)과 DB(prisma)만 흉내 낸다.
import type {NextApiRequest, NextApiResponse} from 'next';
import {beforeEach, describe, expect, it, vi} from 'vitest';

process.env.AUTH_SECRET = 'test-secret';

const auth = vi.fn();
vi.mock('../../auth', () => ({auth: (...args: unknown[]) => auth(...args)}));

const prisma = {
    authAccount: {findMany: vi.fn(), count: vi.fn(), deleteMany: vi.fn()},
    user: {findUnique: vi.fn(), update: vi.fn()},
    membership: {findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), delete: vi.fn()},
    invite: {create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn()},
};
vi.mock('../../../server/db/prisma', () => ({prisma}));

const {signMobileAccess, signMobileCode, signMobileLink, verifyMobileLink} = await import('../../../server/auth/mobile-token');
const {default: linked} = await import('../../../server/api/account/linked');
const {default: unlink} = await import('../../../server/api/account/unlink');
const {default: link} = await import('../../../server/api/account/link');
const {default: nickname} = await import('../../../server/api/user/nickname');
const {default: members} = await import('../../../server/api/members');
const {default: invites} = await import('../../../server/api/invites');
const {default: complete} = await import('../../../server/api/mobile-auth/complete');

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

const OWNER = {userId: 'u-owner', storeId: 's1', role: 'owner' as const};
const STAFF = {userId: 'u-staff', storeId: 's1', role: 'staff' as const};

async function call(handler: Handler, {method = 'GET', token, body, query = {}}: {
    method?: string; token?: string; body?: unknown; query?: Record<string, string>;
} = {}) {
    const out = {status: 200, json: undefined as unknown, headers: {} as Record<string, unknown>, redirect: ''};
    const res = {
        status(code: number) { out.status = code; return res; },
        json(value: unknown) { out.json = value; return res; },
        end() { return res; },
        setHeader(name: string, value: unknown) { out.headers[name] = value; return res; },
        redirect(code: number, url: string) { out.status = code; out.redirect = url; return res; },
    };
    const req = {method, body, query, headers: token ? {authorization: `Bearer ${token}`} : {}};
    await handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse);
    return out;
}

beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue(null);
});

describe('Bearer 로 계정 API', () => {
    it('연결 목록: 토큰의 사용자 것만 읽는다(쿠키 세션은 보지 않는다)', async () => {
        prisma.authAccount.findMany.mockResolvedValue([{provider: 'kakao', createdAt: '2026-01-01'}]);
        const out = await call(linked, {token: signMobileAccess(OWNER)});
        expect(out.status).toBe(200);
        expect(out.json).toEqual([{provider: 'kakao', createdAt: '2026-01-01'}]);
        expect(prisma.authAccount.findMany.mock.calls[0][0].where).toEqual({userId: 'u-owner'});
        expect(auth).not.toHaveBeenCalled();
    });

    it('토큰도 쿠키도 없으면 401, 가짜·교환용 code 토큰도 401', async () => {
        expect((await call(linked)).status).toBe(401);
        expect((await call(linked, {token: 'a.b.c'})).status).toBe(401);
        expect((await call(linked, {token: signMobileCode({...OWNER, nonce: 'n'})})).status).toBe(401);
        expect(prisma.authAccount.findMany).not.toHaveBeenCalled();
    });

    it('웹 쿠키 세션은 그대로 된다(매장 없는 사용자도)', async () => {
        auth.mockResolvedValue({user: {id: 'u-web'}});
        prisma.authAccount.findMany.mockResolvedValue([]);
        const out = await call(linked);
        expect(out.status).toBe(200);
        expect(prisma.authAccount.findMany.mock.calls[0][0].where).toEqual({userId: 'u-web'});
    });

    it('연결 해제: 토큰 사용자의 그 SNS 만 지운다, 마지막 하나는 막는다', async () => {
        prisma.authAccount.count.mockResolvedValue(2);
        const ok = await call(unlink, {method: 'DELETE', token: signMobileAccess(OWNER), body: {provider: 'naver'}});
        expect(ok.status).toBe(200);
        expect(prisma.authAccount.deleteMany).toHaveBeenCalledWith({where: {userId: 'u-owner', provider: 'naver'}});

        prisma.authAccount.count.mockResolvedValue(1);
        const last = await call(unlink, {method: 'DELETE', token: signMobileAccess(OWNER), body: {provider: 'naver'}});
        expect(last.status).toBe(400);
        expect(prisma.authAccount.deleteMany).toHaveBeenCalledTimes(1);
    });

    it('별명: 토큰 사용자 것을 바꾸고, 겹치면 409 와 추천', async () => {
        prisma.user.findUnique.mockImplementation(async ({where}: {where: {id?: string; nickname?: string}}) => {
            if (where.id) return {nickname: '옛별명'};
            if (where.nickname === '겹침') return {id: 'other'};
            return null;
        });
        const ok = await call(nickname, {method: 'PATCH', token: signMobileAccess(STAFF), body: {nickname: ' 새별명 '}});
        expect(ok.status).toBe(200);
        expect(ok.json).toEqual({nickname: '새별명'});
        expect(prisma.user.update).toHaveBeenCalledWith({where: {id: 'u-staff'}, data: {nickname: '새별명', name: '새별명'}});

        const dup = await call(nickname, {method: 'PATCH', token: signMobileAccess(STAFF), body: {nickname: '겹침'}});
        expect(dup.status).toBe(409);
        expect((dup.json as {suggestions: string[]}).suggestions.length).toBeGreaterThan(0);

        expect((await call(nickname, {method: 'PATCH', body: {nickname: '새별명'}})).status).toBe(401);
    });
});

describe('Bearer 로 SNS 연결 시작', () => {
    it('앱에는 쿠키 대신 짧은 연결 표가 든 시작 주소를 준다', async () => {
        const out = await call(link, {method: 'POST', token: signMobileAccess(OWNER), body: {provider: 'kakao'}});
        expect(out.status).toBe(200);
        expect(out.headers['Set-Cookie']).toBeUndefined();
        const url = new URL((out.json as {url: string}).url, 'https://x.test');
        expect(url.pathname).toBe('/api/mobile-auth/link');
        expect(url.searchParams.get('app')).toBe('ios');
        expect(verifyMobileLink(url.searchParams.get('code') ?? '')).toEqual({userId: 'u-owner', provider: 'kakao'});
    });

    it('안드로이드는 app=android, 모르는 SNS 는 400, 토큰이 틀리면 401', async () => {
        const android = await call(link, {method: 'POST', token: signMobileAccess(OWNER), body: {provider: 'naver', app: 'android'}});
        expect(new URL((android.json as {url: string}).url, 'https://x.test').searchParams.get('app')).toBe('android');
        expect((await call(link, {method: 'POST', token: signMobileAccess(OWNER), body: {provider: 'apple'}})).status).toBe(400);
        expect((await call(link, {method: 'POST', token: 'a.b.c', body: {provider: 'kakao'}})).status).toBe(401);
    });

    it('웹은 예전처럼 연결 쿠키를 심는다', async () => {
        auth.mockResolvedValue({user: {id: 'u-web'}});
        const out = await call(link, {method: 'POST', body: {provider: 'google'}});
        expect(out.json).toEqual({ok: true});
        expect(String(out.headers['Set-Cookie'])).toMatch(/^tas-link-user=u-web;/);
    });

    it('연결 표는 연결 용도로만 풀린다(로그인 토큰·변조·모르는 SNS 거부)', () => {
        expect(verifyMobileLink(signMobileAccess(OWNER))).toBeNull();
        const code = signMobileLink({userId: 'u1', provider: 'google'});
        expect(verifyMobileLink(code)).toEqual({userId: 'u1', provider: 'google'});
        expect(verifyMobileLink(`${code}x`)).toBeNull();
        expect(verifyMobileLink(signMobileLink({userId: 'u1', provider: 'apple' as never}))).toBeNull();
    });

    it('연결이 끝나면 결과만 앱으로: 붙었으면 linked=1, 다른 계정 것이면 already_linked', async () => {
        auth.mockResolvedValue({user: {id: 'u-owner', storeId: 's1', role: 'owner'}});
        expect((await call(complete, {query: {link: '1'}})).redirect).toBe('tasios://auth/callback?linked=1');
        auth.mockResolvedValue({user: {id: 'u-owner', pendingMerge: {conflictUserId: 'u2'}}});
        expect((await call(complete, {query: {link: '1', app: 'android'}})).redirect).toBe('tasandroid://auth/callback?error=already_linked');
        auth.mockResolvedValue(null);
        expect((await call(complete, {query: {link: '1'}})).redirect).toBe('tasios://auth/callback?error=no_session');
    });
});

describe('Bearer 로 멤버 관리', () => {
    it('목록은 토큰의 매장 것', async () => {
        prisma.membership.findMany.mockResolvedValue([]);
        const out = await call(members, {token: signMobileAccess(STAFF)});
        expect(out.status).toBe(200);
        expect(prisma.membership.findMany.mock.calls[0][0].where).toEqual({storeId: 's1'});
    });

    it('역할 변경·제거는 오너만, 자기 자신은 안 된다', async () => {
        expect((await call(members, {method: 'PATCH', token: signMobileAccess(STAFF), body: {membershipId: 'm2', role: 'manager'}})).status).toBe(403);

        prisma.membership.findUnique.mockResolvedValue({id: 'm2', storeId: 's1', userId: 'u-staff'});
        expect((await call(members, {method: 'PATCH', token: signMobileAccess(OWNER), body: {membershipId: 'm2', role: 'manager'}})).status).toBe(200);
        expect(prisma.membership.update).toHaveBeenCalledWith({where: {id: 'm2'}, data: {role: 'manager'}});

        prisma.membership.findUnique.mockResolvedValue({id: 'm1', storeId: 's1', userId: 'u-owner'});
        expect((await call(members, {method: 'DELETE', token: signMobileAccess(OWNER), body: {membershipId: 'm1'}})).status).toBe(400);

        prisma.membership.findUnique.mockResolvedValue({id: 'm9', storeId: 'other', userId: 'u9'});
        expect((await call(members, {method: 'DELETE', token: signMobileAccess(OWNER), body: {membershipId: 'm9'}})).status).toBe(404);
        expect(prisma.membership.delete).not.toHaveBeenCalled();
    });

    it('초대코드: 오너만, 토큰의 매장·사용자로 만든다', async () => {
        expect((await call(invites, {method: 'POST', token: signMobileAccess(STAFF), body: {role: 'staff'}})).status).toBe(403);
        prisma.invite.create.mockResolvedValue({id: 'i1', code: 'ABC123'});
        const out = await call(invites, {method: 'POST', token: signMobileAccess(OWNER), body: {role: 'staff'}});
        expect(out.status).toBe(201);
        expect(prisma.invite.create.mock.calls[0][0].data).toMatchObject({storeId: 's1', createdBy: 'u-owner', role: 'staff'});

        prisma.invite.findUnique.mockResolvedValue({storeId: 'other', usedAt: null});
        expect((await call(invites, {method: 'DELETE', token: signMobileAccess(OWNER), body: {id: 'i9'}})).status).toBe(404);
        expect(prisma.invite.delete).not.toHaveBeenCalled();
    });

    it('웹 쿠키 세션도 그대로 된다', async () => {
        auth.mockResolvedValue({user: {id: 'u-owner', storeId: 's1', role: 'owner'}});
        prisma.invite.findMany.mockResolvedValue([]);
        expect((await call(invites)).status).toBe(200);
        expect(prisma.invite.findMany.mock.calls[0][0].where).toEqual({storeId: 's1'});
    });
});
