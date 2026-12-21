import {createHash, createPublicKey, sign, verify, type webcrypto} from 'node:crypto';

// iOS 네이티브 'Sign in with Apple'. 웹 OAuth 를 거치지 않고 앱이 받은 identityToken 을 서버가 직접 검증한다.
// mobile-token.ts 처럼 외부 의존성 없이 node:crypto 로 RS256 검증·ES256 서명을 한다.

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const KEYS_TTL_MS = 24 * 60 * 60 * 1000;
const KEY_REFETCH_MIN_MS = 5 * 60 * 1000;

export function appleBundleId(): string {
    return process.env.APPLE_BUNDLE_ID || 'kr.co.takeaseat.app';
}

export interface AppleIdentity {
    sub: string;
    email: string | null;
    emailVerified: boolean;
}

type AppleJwk = webcrypto.JsonWebKey & {kid?: string};

let keyCache: {keys: AppleJwk[]; fetchedAt: number} | null = null;

// 테스트용: 키 캐시를 비운다.
export function resetAppleKeyCache() {
    keyCache = null;
}

async function findAppleKey(kid: string): Promise<AppleJwk | null> {
    const age = keyCache ? Date.now() - keyCache.fetchedAt : Infinity;
    const cached = age < KEYS_TTL_MS ? keyCache!.keys.find((k) => k.kid === kid) : undefined;
    if (cached) return cached;
    // Apple 이 키를 돌리면 모르는 kid 가 온다. 인증 없는 API 라 아무 kid 로 Apple 을 두드리게 두지 않으려 재조회는 5분에 한 번.
    if (age < KEY_REFETCH_MIN_MS) return null;

    const res = await fetch(APPLE_KEYS_URL);
    if (!res.ok) throw new Error(`Apple keys ${res.status}`);
    const {keys} = (await res.json()) as {keys: AppleJwk[]};
    keyCache = {keys, fetchedAt: Date.now()};
    return keys.find((k) => k.kid === kid) ?? null;
}

function decodeSegment<T>(segment: string): T | null {
    try {
        return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
    } catch {
        return null;
    }
}

/**
 * identityToken 검증. 서명(Apple 공개키 RS256)·iss·aud(번들 ID)·만료·nonce 가 모두 맞아야 통과.
 * 앱은 원래 nonce 의 SHA256(16진 소문자)을 Apple 에 넘기고, 서버엔 원래 nonce 를 보낸다.
 * 하나라도 틀리면 null. Apple 키를 못 받으면 throw(서버 쪽 문제라 401 과 구분).
 */
export async function verifyAppleIdentityToken(token: string, nonce: string): Promise<AppleIdentity | null> {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedBody, signature] = parts;

    const header = decodeSegment<{alg?: string; kid?: string}>(encodedHeader);
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string') return null;

    const jwk = await findAppleKey(header.kid);
    if (!jwk) return null;

    const valid = verify(
        'RSA-SHA256',
        Buffer.from(`${encodedHeader}.${encodedBody}`),
        createPublicKey({key: jwk, format: 'jwk'}),
        Buffer.from(signature, 'base64url'),
    );
    if (!valid) return null;

    const claims = decodeSegment<{
        iss?: string; aud?: string | string[]; exp?: number; sub?: string;
        nonce?: string; email?: string; email_verified?: boolean | string;
    }>(encodedBody);
    if (!claims) return null;

    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const expectedNonce = createHash('sha256').update(nonce).digest('hex');
    if (claims.iss !== APPLE_ISSUER
        || !audiences.includes(appleBundleId())
        || typeof claims.exp !== 'number' || Math.floor(Date.now() / 1000) >= claims.exp
        || typeof claims.sub !== 'string' || !claims.sub
        || !nonce || claims.nonce !== expectedNonce) {
        return null;
    }

    return {
        sub: claims.sub,
        email: typeof claims.email === 'string' ? claims.email : null,
        // Apple 은 문자열 'true' 로 줄 때가 있다.
        emailVerified: claims.email_verified === true || claims.email_verified === 'true',
    };
}

// MARK: - 토큰 교환·철회 (계정 삭제 시 철회: App Store 심사 규정 5.1.1(v))

interface AppleSecretConfig {
    teamId: string;
    keyId: string;
    privateKey: string;
}

/** 셋 중 하나라도 없으면 null — 교환·철회를 건너뛴다(로그인은 그대로 된다). */
export function appleSecretConfig(): AppleSecretConfig | null {
    const {APPLE_TEAM_ID: teamId, APPLE_KEY_ID: keyId, APPLE_PRIVATE_KEY: rawKey} = process.env;
    if (!teamId || !keyId || !rawKey) return null;
    // 환경변수에 한 줄로 넣으면 줄바꿈이 '\n' 글자로 들어온다.
    return {teamId, keyId, privateKey: rawKey.replace(/\\n/g, '\n')};
}

/** Apple 이 client_secret 으로 받는 ES256 JWT(5분). sub = client_id = 번들 ID. */
export function buildAppleClientSecret(config: AppleSecretConfig): string {
    const now = Math.floor(Date.now() / 1000);
    const header = {alg: 'ES256', kid: config.keyId};
    const body = {iss: config.teamId, iat: now, exp: now + 300, aud: APPLE_ISSUER, sub: appleBundleId()};
    const data = `${Buffer.from(JSON.stringify(header)).toString('base64url')}.${Buffer.from(JSON.stringify(body)).toString('base64url')}`;
    const signature = sign('sha256', Buffer.from(data), {key: config.privateKey, dsaEncoding: 'ieee-p1363'});
    return `${data}.${signature.toString('base64url')}`;
}

async function postAppleForm(url: string, config: AppleSecretConfig, fields: Record<string, string>): Promise<Response> {
    return fetch(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({client_id: appleBundleId(), client_secret: buildAppleClientSecret(config), ...fields}),
    });
}

/** authorizationCode → refresh token. 설정이 없거나 실패하면 null(경고 로그만). */
export async function exchangeAppleAuthorizationCode(code: string): Promise<string | null> {
    const config = appleSecretConfig();
    if (!config) {
        console.warn('[apple] APPLE_TEAM_ID/APPLE_KEY_ID/APPLE_PRIVATE_KEY 없음 — 토큰 교환 건너뜀(탈퇴 시 철회 불가)');
        return null;
    }
    try {
        const res = await postAppleForm(APPLE_TOKEN_URL, config, {code, grant_type: 'authorization_code'});
        if (!res.ok) {
            console.warn('[apple] 토큰 교환 실패', res.status, await res.text().catch(() => ''));
            return null;
        }
        const {refresh_token: refreshToken} = (await res.json()) as {refresh_token?: string};
        return refreshToken ?? null;
    } catch (error) {
        console.warn('[apple] 토큰 교환 오류', error);
        return null;
    }
}

/** refresh token 철회. 설정이 없거나 실패해도 throw 하지 않는다(탈퇴를 막지 않게). 성공 여부만 돌려준다. */
export async function revokeAppleToken(refreshToken: string): Promise<boolean> {
    const config = appleSecretConfig();
    if (!config) {
        console.warn('[apple] APPLE_TEAM_ID/APPLE_KEY_ID/APPLE_PRIVATE_KEY 없음 — 토큰 철회 건너뜀');
        return false;
    }
    try {
        const res = await postAppleForm(APPLE_REVOKE_URL, config, {token: refreshToken, token_type_hint: 'refresh_token'});
        if (!res.ok) {
            console.warn('[apple] 토큰 철회 실패', res.status, await res.text().catch(() => ''));
            return false;
        }
        return true;
    } catch (error) {
        console.warn('[apple] 토큰 철회 오류', error);
        return false;
    }
}
