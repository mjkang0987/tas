import {createHash, createHmac, timingSafeEqual, randomUUID} from 'node:crypto';

import type {AppRole} from './roles';

// 모바일(iOS/Android) 전용 토큰. 웹은 기존 NextAuth 쿠키 세션을 그대로 쓰고,
// 앱만 이 Bearer 토큰으로 인증한다. 외부 의존성 없이 node:crypto로 HS256 서명한다.
//
// 두 종류:
//  - code   : 로그인 완료 직후 발급하는 1회성 교환용(짧은 TTL). URL로 앱에 전달.
//  - access : code 교환으로 받는 실제 API 인증 토큰(긴 TTL). Keychain 보관.
//  - link   : 앱에서 SNS 계정을 더 연결할 때, 앱 밖 웹 로그인 창에 '누구에게 붙일지'를 넘기는 표(TTL 5분, OAuth 왕복 동안 쿠키로도 쓴다).
//  - linkres: 그 SNS 로그인이 끝난 결과(어느 SNS 계정인지). 앱이 Bearer + 비밀값으로 확인해야 실제로 붙는다(TTL 2분).
//
// 연결은 PKCE 처럼 앱에 묶는다: 앱이 비밀값(verifier)의 해시(challenge)를 link 표에 싣고, 붙이기는 verifier 를 아는 앱만.
// 그래서 link 주소가 남의 브라우저에서 열려도(로그인 CSRF) 그 결과는 공격자 계정에 붙지 않는다.

export const MOBILE_CODE_TTL_SEC = 60;
export const MOBILE_ACCESS_TTL_SEC = 60 * 60 * 24 * 30; // 30일
export const MOBILE_LINK_TTL_SEC = 5 * 60;
export const MOBILE_LINK_RESULT_TTL_SEC = 2 * 60;

// 앱으로 돌아가는 커스텀 스킴(허용 목록). app=android 면 안드로이드, 그 외(기존 iOS)는 tasios.
export const APP_CALLBACKS = {ios: 'tasios://auth/callback', android: 'tasandroid://auth/callback'} as const;

export function appCallback(app: unknown): string {
    return app === 'android' ? APP_CALLBACKS.android : APP_CALLBACKS.ios;
}

export const LINK_PROVIDERS = ['google', 'kakao', 'naver'] as const;
export type LinkProvider = typeof LINK_PROVIDERS[number];

export function isLinkProvider(value: unknown): value is LinkProvider {
    return typeof value === 'string' && (LINK_PROVIDERS as readonly string[]).includes(value);
}

interface BaseClaims {
    iat: number;
    exp: number;
}

interface CodeClaims extends BaseClaims {
    typ: 'code';
    jti: string;
    userId: string;
    storeId: string;
    role: AppRole;
    nonce: string;
}

interface LinkClaims extends BaseClaims {
    typ: 'link';
    userId: string;
    provider: LinkProvider;
    challenge: string;
}

interface LinkResultClaims extends BaseClaims {
    typ: 'linkres';
    userId: string;
    provider: LinkProvider;
    providerSub: string;
    challenge: string;
}

interface AccessClaims extends BaseClaims {
    typ: 'access';
    userId: string;
    storeId: string;
    role: AppRole;
}

function getSecret(): string {
    const secret = process.env.AUTH_SECRET;
    if (!secret) {
        throw new Error('AUTH_SECRET is not set');
    }
    return secret;
}

function encodeSegment(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function sign(payload: object, expiresInSec: number): string {
    const now = Math.floor(Date.now() / 1000);
    const header = {alg: 'HS256', typ: 'JWT'};
    const body = {...payload, iat: now, exp: now + expiresInSec};
    const data = `${encodeSegment(header)}.${encodeSegment(body)}`;
    const signature = createHmac('sha256', getSecret()).update(data).digest('base64url');
    return `${data}.${signature}`;
}

function verify<T extends BaseClaims>(token: string): T | null {
    const parts = token.split('.');
    if (parts.length !== 3) {
        return null;
    }

    const [encodedHeader, encodedBody, signature] = parts;
    const data = `${encodedHeader}.${encodedBody}`;
    const expected = createHmac('sha256', getSecret()).update(data).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        return null;
    }

    let claims: T;
    try {
        claims = JSON.parse(Buffer.from(encodedBody, 'base64url').toString('utf8')) as T;
    } catch {
        return null;
    }

    if (typeof claims.exp !== 'number' || Math.floor(Date.now() / 1000) >= claims.exp) {
        return null;
    }

    return claims;
}

// MARK: - code(1회성 교환 토큰)

export function signMobileCode(input: {userId: string; storeId: string; role: AppRole; nonce: string}): string {
    const claims: Omit<CodeClaims, keyof BaseClaims> = {typ: 'code', jti: randomUUID(), ...input};
    return sign(claims, MOBILE_CODE_TTL_SEC);
}

export function verifyMobileCode(
    token: string
): {userId: string; storeId: string; role: AppRole; nonce: string} | null {
    const claims = verify<CodeClaims>(token);
    if (!claims || claims.typ !== 'code') {
        return null;
    }
    return {userId: claims.userId, storeId: claims.storeId, role: claims.role, nonce: claims.nonce ?? ''};
}

// MARK: - access(API 인증 토큰)

export function signMobileAccess(input: {userId: string; storeId: string; role: AppRole}): string {
    const claims: Omit<AccessClaims, keyof BaseClaims> = {typ: 'access', ...input};
    return sign(claims, MOBILE_ACCESS_TTL_SEC);
}

export function verifyMobileAccess(token: string): {userId: string; storeId: string; role: AppRole} | null {
    const claims = verify<AccessClaims>(token);
    if (!claims || claims.typ !== 'access') {
        return null;
    }
    return {userId: claims.userId, storeId: claims.storeId, role: claims.role};
}

// MARK: - link(SNS 계정 추가 연결 시작 표)

type LinkInput = {userId: string; provider: LinkProvider; challenge: string};

// challenge = base64url(sha256(verifier)), 43자. 앱이 만든 값이 아니면 받지 않는다.
export function isLinkChallenge(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function linkChallengeMatches(verifier: unknown, challenge: string): boolean {
    if (typeof verifier !== 'string' || verifier.length < 32 || verifier.length > 128) return false;
    const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
    const expected = Buffer.from(challenge);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function signMobileLink(input: LinkInput): string {
    const claims: Omit<LinkClaims, keyof BaseClaims> = {typ: 'link', ...input};
    return sign(claims, MOBILE_LINK_TTL_SEC);
}

export function verifyMobileLink(token: string): LinkInput | null {
    const claims = verify<LinkClaims>(token);
    if (!claims || claims.typ !== 'link' || !isLinkProvider(claims.provider) || !isLinkChallenge(claims.challenge)) {
        return null;
    }
    return {userId: claims.userId, provider: claims.provider, challenge: claims.challenge};
}

// MARK: - linkres(SNS 로그인이 끝난 결과 — 앱이 확인해야 붙는다)

type LinkResultInput = LinkInput & {providerSub: string};

export function signMobileLinkResult(input: LinkResultInput): string {
    const claims: Omit<LinkResultClaims, keyof BaseClaims> = {typ: 'linkres', ...input};
    return sign(claims, MOBILE_LINK_RESULT_TTL_SEC);
}

export function verifyMobileLinkResult(token: string): LinkResultInput | null {
    const claims = verify<LinkResultClaims>(token);
    if (!claims || claims.typ !== 'linkres' || !isLinkProvider(claims.provider) || !isLinkChallenge(claims.challenge)
        || typeof claims.providerSub !== 'string' || !claims.providerSub) {
        return null;
    }
    return {userId: claims.userId, provider: claims.provider, providerSub: claims.providerSub, challenge: claims.challenge};
}
