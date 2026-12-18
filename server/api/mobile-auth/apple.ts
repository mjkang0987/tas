import type {NextApiRequest, NextApiResponse} from 'next';
import type {Account} from 'next-auth';

import {exchangeAppleAuthorizationCode, verifyAppleIdentityToken} from '../../auth/apple';
import {MOBILE_ACCESS_TTL_SEC, signMobileAccess} from '../../auth/mobile-token';
import {resolveUserMembership} from '../../auth/resolve-user-membership';
import {syncAuthUser} from '../../auth/sync-auth-user';
import {prisma} from '../../db/prisma';

type AppleBody = {
    identityToken?: unknown;
    authorizationCode?: unknown;
    nonce?: unknown;
    fullName?: {givenName?: unknown; familyName?: unknown} | null;
};

function text(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

// iOS 네이티브 Apple 로그인. 웹 OAuth(complete → exchange) 대신 앱이 받은 identityToken 을 바로 앱 토큰으로 바꾼다.
// 응답은 exchange.ts 와 같은 모양 {accessToken, expiresAt}. 사용자 찾기·만들기는 Kakao/Google 과 같은 syncAuthUser.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({error: 'Method not allowed'});
    }

    const body = (req.body ?? {}) as AppleBody;
    const identityToken = text(body.identityToken);
    const nonce = text(body.nonce);
    const authorizationCode = text(body.authorizationCode);
    if (!identityToken || !nonce) {
        return res.status(400).json({error: 'Missing identityToken or nonce'});
    }

    let identity;
    try {
        identity = await verifyAppleIdentityToken(identityToken, nonce);
    } catch (error) {
        console.error('[apple] 공개키 조회 실패', error);
        return res.status(502).json({error: 'Apple keys unavailable'});
    }
    if (!identity) {
        return res.status(401).json({error: 'Invalid identity token'});
    }

    // 이름은 첫 로그인 때만 온다. 신규 가입일 때만 저장된다(syncAuthUser).
    const displayName = [text(body.fullName?.familyName), text(body.fullName?.givenName)].filter(Boolean).join(' ') || null;
    const account = {provider: 'apple', providerAccountId: identity.sub, type: 'oidc'} as Account;
    // 이메일로 다른 SNS 계정에 붙는 규칙(syncAuthUser 1.5)은 그대로. 단 Apple 이 확인했다고 한 이메일만 넘긴다.
    const email = identity.emailVerified ? identity.email : null;

    const user = await syncAuthUser({account, user: {email, image: null}, displayName});
    if (!user) {
        return res.status(401).json({error: 'no_account'});
    }

    const membership = await resolveUserMembership(user.id);
    if (!membership) {
        // complete.ts 의 no_store 와 같은 경우.
        return res.status(403).json({error: 'no_store'});
    }

    // 탈퇴 때 철회할 refresh token. 설정이 없거나 실패해도 로그인은 된다.
    if (authorizationCode) {
        const refreshToken = await exchangeAppleAuthorizationCode(authorizationCode);
        if (refreshToken) {
            await prisma.authAccount.update({
                where: {provider_providerSub: {provider: 'apple', providerSub: identity.sub}},
                data: {refreshToken},
            }).catch((error: unknown) => console.warn('[apple] refresh token 저장 실패', error));
        }
    }

    const accessToken = signMobileAccess({userId: user.id, storeId: membership.storeId, role: membership.role});
    const expiresAt = Math.floor(Date.now() / 1000) + MOBILE_ACCESS_TTL_SEC;

    return res.status(200).json({accessToken, expiresAt});
}
