// iOS 네이티브 Apple 로그인(POST /api/mobile-auth/apple)과 탈퇴 시 Apple 토큰 철회.
// identityToken 은 테스트용 RSA 키로 진짜 서명하고, Apple 서버(fetch)·DB(prisma)·사용자 동기화만 흉내 낸다.
import {createHash, generateKeyPairSync, sign} from 'node:crypto';

import type {NextApiRequest, NextApiResponse} from 'next';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

process.env.AUTH_SECRET = 'test-secret';

vi.mock('../../auth', () => ({auth: vi.fn()}));

const prisma = {
    authAccount: {update: vi.fn(), findUnique: vi.fn()},
    membership: {findUnique: vi.fn()},
    user: {delete: vi.fn()},
    store: {delete: vi.fn()},
    deletedBooking: {deleteMany: vi.fn()},
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
};
vi.mock('../../../server/db/prisma', () => ({prisma}));

const syncAuthUser = vi.fn();
vi.mock('../../../server/auth/sync-auth-user', () => ({syncAuthUser: (...args: unknown[]) => syncAuthUser(...args)}));
const resolveUserMembership = vi.fn();
vi.mock('../../../server/auth/resolve-user-membership', () => ({
    resolveUserMembership: (...args: unknown[]) => resolveUserMembership(...args),
}));

const {resetAppleKeyCache, verifyAppleIdentityToken, buildAppleClientSecret} = await import('../../../server/auth/apple');
const {signMobileAccess, verifyMobileAccess} = await import('../../../server/auth/mobile-token');
const {default: appleLogin} = await import('../../../server/api/mobile-auth/apple');
const {default: deleteAccount} = await import('../../../server/api/account/delete');

const BUNDLE = 'kr.co.takeaseat.app';
const NONCE = 'raw-nonce-from-app';
const rsa = generateKeyPairSync('rsa', {modulusLength: 2048});
const jwk = {...rsa.publicKey.export({format: 'jwk'}), kid: 'test-kid', alg: 'RS256', use: 'sig'};
const ec = generateKeyPairSync('ec', {namedCurve: 'P-256'});
const ecPem = ec.privateKey.export({format: 'pem', type: 'pkcs8'}).toString();

function b64(value: object) {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function identityToken(overrides: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    const data = `${b64({alg: 'RS256', kid: 'test-kid', ...header})}.${b64({
        iss: 'https://appleid.apple.com',
        aud: BUNDLE,
        exp: now + 600,
        iat: now,
        sub: 'apple-sub-1',
        nonce: createHash('sha256').update(NONCE).digest('hex'),
        email: 'abc@privaterelay.appleid.com',
        email_verified: 'true',
        ...overrides,
    })}`;
    return `${data}.${sign('RSA-SHA256', Buffer.from(data), rsa.privateKey).toString('base64url')}`;
}

type Call = {url: string; body: URLSearchParams | null};
let calls: Call[];
let tokenResponse: Response;
let revokeResponse: Response;

function mockRes() {
    const res = {statusCode: 200, body: undefined as unknown, headers: {} as Record<string, unknown>};
    const api = {
        status(code: number) { res.statusCode = code; return api; },
        json(body: unknown) { res.body = body; return api; },
        setHeader(key: string, value: unknown) { res.headers[key] = value; return api; },
    };
    return {res, api: api as unknown as NextApiResponse};
}

function req(method: string, body: unknown, headers: Record<string, string> = {}) {
    return {method, body, headers, query: {}} as unknown as NextApiRequest;
}

beforeEach(() => {
    vi.clearAllMocks();
    resetAppleKeyCache();
    delete process.env.APPLE_BUNDLE_ID;
    delete process.env.APPLE_TEAM_ID;
    delete process.env.APPLE_KEY_ID;
    delete process.env.APPLE_PRIVATE_KEY;
    calls = [];
    tokenResponse = Response.json({refresh_token: 'apple-refresh'});
    revokeResponse = new Response(null, {status: 200});
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({url, body: (init?.body as URLSearchParams) ?? null});
        if (url.endsWith('/auth/keys')) return Response.json({keys: [jwk]});
        if (url.endsWith('/auth/token')) return tokenResponse;
        if (url.endsWith('/auth/revoke')) return revokeResponse;
        throw new Error(`unexpected ${url}`);
    }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    syncAuthUser.mockResolvedValue({id: 'user-1', nickname: '빠른고래001', email: null, image: null});
    resolveUserMembership.mockResolvedValue({storeId: 'store-1', role: 'owner'});
    prisma.authAccount.update.mockResolvedValue({});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function withAppleSecret() {
    process.env.APPLE_TEAM_ID = 'TEAM123456';
    process.env.APPLE_KEY_ID = 'KEY1234567';
    // 운영 env 처럼 줄바꿈을 '\n' 글자로 넣는다.
    process.env.APPLE_PRIVATE_KEY = ecPem.replace(/\n/g, '\\n');
}

describe('verifyAppleIdentityToken', () => {
    it('맞는 토큰은 sub·이메일을 돌려준다', async () => {
        expect(await verifyAppleIdentityToken(identityToken(), NONCE)).toEqual({
            sub: 'apple-sub-1', email: 'abc@privaterelay.appleid.com', emailVerified: true,
        });
    });

    it.each([
        ['aud 가 다른 앱', {aud: 'com.other.app'}],
        ['iss 가 Apple 아님', {iss: 'https://evil.example.com'}],
        ['만료', {exp: Math.floor(Date.now() / 1000) - 1}],
        ['nonce 해시 불일치', {nonce: createHash('sha256').update('other').digest('hex')}],
        ['nonce 를 해시 없이 그대로', {nonce: NONCE}],
        ['sub 없음', {sub: ''}],
    ])('%s 이면 거절', async (_label, overrides) => {
        expect(await verifyAppleIdentityToken(identityToken(overrides), NONCE)).toBeNull();
    });

    it('서명이 틀리거나 alg·kid 가 다르면 거절', async () => {
        // 클레임은 다 맞고 서명만 다른 키
        const [h, body] = identityToken().split('.');
        const other = generateKeyPairSync('rsa', {modulusLength: 2048}).privateKey;
        const forged = `${h}.${body}.${sign('RSA-SHA256', Buffer.from(`${h}.${body}`), other).toString('base64url')}`;
        expect(await verifyAppleIdentityToken(forged, NONCE)).toBeNull();
        expect(await verifyAppleIdentityToken(identityToken({}, {alg: 'HS256'}), NONCE)).toBeNull();
        expect(await verifyAppleIdentityToken(identityToken({}, {kid: 'unknown'}), NONCE)).toBeNull();
        expect(await verifyAppleIdentityToken('not-a-jwt', NONCE)).toBeNull();
    });

    it('APPLE_BUNDLE_ID 가 있으면 그 값을 aud 로 본다', async () => {
        process.env.APPLE_BUNDLE_ID = 'kr.co.takeaseat.dev';
        expect(await verifyAppleIdentityToken(identityToken(), NONCE)).toBeNull();
        expect(await verifyAppleIdentityToken(identityToken({aud: 'kr.co.takeaseat.dev'}), NONCE)).not.toBeNull();
    });

    it('공개키는 캐시하고, 모르는 kid 재조회는 5분에 한 번', async () => {
        const keyFetches = () => calls.filter((c) => c.url.endsWith('/auth/keys')).length;
        await verifyAppleIdentityToken(identityToken(), NONCE);
        await verifyAppleIdentityToken(identityToken(), NONCE);
        await verifyAppleIdentityToken(identityToken({}, {kid: 'rotated'}), NONCE);
        expect(keyFetches()).toBe(1);

        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60 * 1000);
        expect(await verifyAppleIdentityToken(identityToken({}, {kid: 'rotated'}), NONCE)).toBeNull();
        expect(keyFetches()).toBe(2);
    });
});

describe('buildAppleClientSecret', () => {
    it('ES256 JWT, sub = 번들 ID, aud = Apple', () => {
        const secret = buildAppleClientSecret({teamId: 'T', keyId: 'K', privateKey: ecPem});
        const [header, body, signature] = secret.split('.');
        expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({alg: 'ES256', kid: 'K'});
        expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toMatchObject({
            iss: 'T', sub: BUNDLE, aud: 'https://appleid.apple.com',
        });
        // ES256 서명은 r||s 64바이트(DER 아님)
        expect(Buffer.from(signature, 'base64url')).toHaveLength(64);
    });
});

describe('POST /api/mobile-auth/apple', () => {
    const body = {identityToken: '', authorizationCode: 'auth-code', nonce: NONCE, fullName: {givenName: '지우', familyName: '김'}};

    it('exchange 와 같은 모양 {accessToken, expiresAt} 을 준다', async () => {
        const {res, api} = mockRes();
        await appleLogin(req('POST', {...body, identityToken: identityToken()}), api);

        expect(res.statusCode).toBe(200);
        const out = res.body as {accessToken: string; expiresAt: number};
        expect(Object.keys(out).sort()).toEqual(['accessToken', 'expiresAt']);
        expect(verifyMobileAccess(out.accessToken)).toEqual({userId: 'user-1', storeId: 'store-1', role: 'owner'});
        expect(out.expiresAt).toBeGreaterThan(Date.now() / 1000);

        expect(syncAuthUser).toHaveBeenCalledWith({
            account: expect.objectContaining({provider: 'apple', providerAccountId: 'apple-sub-1'}),
            user: {email: 'abc@privaterelay.appleid.com', image: null},
            displayName: '김 지우',
        });
    });

    it('확인 안 된 이메일은 넘기지 않는다(다른 SNS 에 이메일로 붙지 않게), 이름 없으면 null', async () => {
        const {api} = mockRes();
        await appleLogin(req('POST', {identityToken: identityToken({email_verified: false}), nonce: NONCE}), api);
        expect(syncAuthUser).toHaveBeenCalledWith(expect.objectContaining({user: {email: null, image: null}, displayName: null}));
    });

    it('환경변수가 없으면 토큰 교환을 건너뛰고 로그인은 된다', async () => {
        const {res, api} = mockRes();
        await appleLogin(req('POST', {...body, identityToken: identityToken()}), api);
        expect(res.statusCode).toBe(200);
        expect(calls.some((c) => c.url.endsWith('/auth/token'))).toBe(false);
        expect(prisma.authAccount.update).not.toHaveBeenCalled();
        expect(console.warn).toHaveBeenCalled();
    });

    it('환경변수가 있으면 authorizationCode 를 교환해 refresh token 을 저장한다', async () => {
        withAppleSecret();
        const {res, api} = mockRes();
        await appleLogin(req('POST', {...body, identityToken: identityToken()}), api);

        expect(res.statusCode).toBe(200);
        const exchange = calls.find((c) => c.url.endsWith('/auth/token'))!;
        expect(exchange.body?.get('code')).toBe('auth-code');
        expect(exchange.body?.get('client_id')).toBe(BUNDLE);
        expect(exchange.body?.get('grant_type')).toBe('authorization_code');
        expect(prisma.authAccount.update).toHaveBeenCalledWith({
            where: {provider_providerSub: {provider: 'apple', providerSub: 'apple-sub-1'}},
            data: {refreshToken: 'apple-refresh'},
        });
    });

    it('교환이 실패해도 로그인은 된다', async () => {
        withAppleSecret();
        tokenResponse = Response.json({error: 'invalid_grant'}, {status: 400});
        const {res, api} = mockRes();
        await appleLogin(req('POST', {...body, identityToken: identityToken()}), api);
        expect(res.statusCode).toBe(200);
        expect(prisma.authAccount.update).not.toHaveBeenCalled();
    });

    it('검증 실패 401, 본문 빠짐 400, GET 405, 매장 없음 403', async () => {
        let r = mockRes();
        await appleLogin(req('POST', {...body, identityToken: identityToken({aud: 'x'})}), r.api);
        expect(r.res.statusCode).toBe(401);

        r = mockRes();
        await appleLogin(req('POST', {identityToken: identityToken()}), r.api);
        expect(r.res.statusCode).toBe(400);

        r = mockRes();
        await appleLogin(req('GET', {}), r.api);
        expect(r.res.statusCode).toBe(405);

        resolveUserMembership.mockResolvedValue(null);
        r = mockRes();
        await appleLogin(req('POST', {...body, identityToken: identityToken()}), r.api);
        expect(r.res.statusCode).toBe(403);
        expect(r.res.body).toEqual({error: 'no_store'});
    });
});

describe('DELETE /api/account/delete — Apple 토큰 철회', () => {
    function deleteReq() {
        const token = signMobileAccess({userId: 'user-1', storeId: 'store-1', role: 'staff'});
        return req('DELETE', {}, {authorization: `Bearer ${token}`});
    }

    beforeEach(() => {
        prisma.membership.findUnique.mockResolvedValue({role: 'staff'});
        prisma.authAccount.findUnique.mockResolvedValue({refreshToken: 'apple-refresh'});
    });

    it('삭제 뒤 저장된 refresh token 을 철회한다', async () => {
        withAppleSecret();
        const {res, api} = mockRes();
        await deleteAccount(deleteReq(), api);

        expect(res.statusCode).toBe(200);
        expect(prisma.user.delete).toHaveBeenCalledWith({where: {id: 'user-1'}});
        const revoke = calls.find((c) => c.url.endsWith('/auth/revoke'))!;
        expect(revoke.body?.get('token')).toBe('apple-refresh');
        expect(revoke.body?.get('token_type_hint')).toBe('refresh_token');
    });

    it('철회가 실패해도 탈퇴는 성공', async () => {
        withAppleSecret();
        revokeResponse = new Response('bad', {status: 400});
        const {res, api} = mockRes();
        await deleteAccount(deleteReq(), api);
        expect(res.statusCode).toBe(200);
    });

    it('환경변수가 없으면 철회를 건너뛰고 탈퇴는 성공', async () => {
        const {res, api} = mockRes();
        await deleteAccount(deleteReq(), api);
        expect(res.statusCode).toBe(200);
        expect(calls.some((c) => c.url.endsWith('/auth/revoke'))).toBe(false);
    });

    it('Apple 계정이 없으면 Apple 을 부르지 않는다', async () => {
        withAppleSecret();
        prisma.authAccount.findUnique.mockResolvedValue(null);
        const {res, api} = mockRes();
        await deleteAccount(deleteReq(), api);
        expect(res.statusCode).toBe(200);
        expect(calls).toHaveLength(0);
    });

    it('삭제가 실패하면 철회하지 않는다', async () => {
        withAppleSecret();
        prisma.user.delete.mockRejectedValueOnce(new Error('db down'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const {res, api} = mockRes();
        await deleteAccount(deleteReq(), api);
        expect(res.statusCode).toBe(500);
        expect(calls).toHaveLength(0);
    });
});
