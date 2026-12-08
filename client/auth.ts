import {AsyncLocalStorage} from 'node:async_hooks';

import NextAuth from 'next-auth';
import type {Provider} from 'next-auth/providers';
import Google from 'next-auth/providers/google';
import Kakao from 'next-auth/providers/kakao';
import Naver from 'next-auth/providers/naver';

import {prisma} from '../server/db/prisma';
import {resolveUserMembership} from '../server/auth/resolve-user-membership';
import {isLinkProvider, signMobileLinkResult} from '../server/auth/mobile-token';
import {syncAuthUser} from '../server/auth/sync-auth-user';

export type AuthRequestContext = {
    inviteCode?: string | null;
    linkUserId?: string | null;
    mobileLink?: {userId: string; provider: string; challenge: string} | null;
    // jwt 가 채우고 콜백 라우트가 읽는다 — 세션 쿠키에 싣지 않는다(브라우저의 웹 로그인을 덮지 않게).
    mobileLinkResult?: string;
};
export const authRequestContext = new AsyncLocalStorage<AuthRequestContext>();

type KakaoProfile = {
    id?: string | number;
    sub?: string;
    kakao_account?: {
        email?: string;
        profile?: {
            nickname?: string;
            profile_image_url?: string;
        };
    };
    properties?: {
        nickname?: string;
        profile_image?: string;
    };
};

const providers: Provider[] = [];

if (process.env.AUTH_GOOGLE_ID && !process.env.AUTH_GOOGLE_ID.startsWith('REPLACE'))
    providers.push(Google({
        clientId: process.env.AUTH_GOOGLE_ID,
        clientSecret: process.env.AUTH_GOOGLE_SECRET,
        // 기본 scope(openid email profile) 사용 — 이메일·이름·프로필이미지를 수집해 저장.
        // 단, 화면 표시는 랜덤 닉네임으로 하고 실명/이메일은 노출하지 않음(sync-auth-user 참고).
    }));
if (process.env.AUTH_KAKAO_ID && !process.env.AUTH_KAKAO_ID.startsWith('REPLACE'))
    providers.push(Kakao({
        clientId: process.env.AUTH_KAKAO_ID,
        clientSecret: process.env.AUTH_KAKAO_SECRET,
        profile(profile) {
            const kakaoProfile = profile as KakaoProfile;
            const id = kakaoProfile.id ?? kakaoProfile.sub;

            if (id === undefined || id === null) {
                const profileKeys = Object.keys(profile as Record<string, unknown>).sort().join(', ');
                throw new Error(`Kakao profile is missing id. Received keys: ${profileKeys || '(none)'}`);
            }

            return {
                id: String(id),
                name: kakaoProfile.kakao_account?.profile?.nickname ?? kakaoProfile.properties?.nickname,
                email: kakaoProfile.kakao_account?.email,
                image: kakaoProfile.kakao_account?.profile?.profile_image_url ?? kakaoProfile.properties?.profile_image,
            };
        }
    }));
if (process.env.AUTH_NAVER_ID && !process.env.AUTH_NAVER_ID.startsWith('REPLACE'))
    providers.push(Naver({
        clientId: process.env.AUTH_NAVER_ID,
        clientSecret: process.env.AUTH_NAVER_SECRET,
    }));

export const {handlers, auth, signIn, signOut} = NextAuth({
    providers,
    session: {
        strategy: 'jwt'
    },
    pages: {
        signIn: '/login',
        error: '/login',
    },
    callbacks: {
        authorized({auth, request}) {
            const pathname = request.nextUrl.pathname;

            if (pathname === '/login' || pathname.startsWith('/api/auth')) {
                return true;
            }

            if (auth?.user?.loginError === 'no-account') {
                return Response.redirect(new URL('/login', request.nextUrl));
            }

            return true;
        },
        async jwt({token, account, user, trigger, session}) {
            if (trigger === 'update') {
                if (session?.clearPendingMerge) {
                    token.pendingMerge = undefined;
                }
                if (session?.name) {
                    token.name = session.name;
                }
                if (session?.storeId) {
                    token.preferredStoreId = session.storeId as string;
                }
                if (session?.name && !session?.storeId && !session?.clearPendingMerge) {
                    return token;
                }
            }

            // 앱 SNS 연결(/api/mobile-auth/link 에서 시작): 여기선 붙이지도, 로그인 세션을 만들지도 않는다.
            // 어느 SNS 계정이었는지만 서명해 요청 문맥에 두고, 앱이 비밀값으로 확인할 때 붙인다(link-confirm).
            // 이 응답의 세션 쿠키는 콜백 라우트가 버린다 — 빈 토큰은 혹시 남더라도 아무도 아니게.
            // SNS 가 다르면(쿠키가 남아 있는 채 다른 로그인을 하면) 연결로 보지 않고 평소 로그인으로 둔다.
            const ctx = account ? authRequestContext.getStore() : undefined;
            const mobileLink = ctx?.mobileLink;
            if (account && ctx && mobileLink && isLinkProvider(account.provider) && account.provider === mobileLink.provider) {
                ctx.mobileLinkResult = signMobileLinkResult({
                    userId: mobileLink.userId,
                    provider: account.provider,
                    providerSub: account.providerAccountId,
                    challenge: mobileLink.challenge,
                });
                return {};
            }

            if (account) {
                token.sub = account.providerAccountId;
                token.provider = account.provider;

                const inviteCode = authRequestContext.getStore()?.inviteCode ?? null;
                const linkUserId = authRequestContext.getStore()?.linkUserId ?? null;

                try {
                    const syncedUser = await syncAuthUser({account, user, inviteCode, linkUserId, displayName: user?.name ?? null});

                    if (!syncedUser) {
                        token.loginError = 'no-account';
                        return token;
                    }

                    token.userId = syncedUser.id;
                    token.name = syncedUser.nickname;
                    token.email = syncedUser.email;
                    token.picture = syncedUser.image;
                    token.loginError = undefined;
                    token.pendingMerge = syncedUser.pendingMerge;
                } catch (error) {
                    console.error('[auth] syncAuthUser failed:', error);
                    token.loginError = 'sync-error';
                    return token;
                }
            }

            // Backfill: 기존 JWT에 userId가 없으면 providerSub로 DB 조회해 복구
            if (!token.userId && token.sub) {
                const existing = await prisma.authAccount.findFirst({
                    where: {providerSub: token.sub},
                    select: {provider: true, user: {select: {id: true, nickname: true, email: true, image: true}}},
                });
                if (existing) {
                    token.userId = existing.user.id;
                    token.name = existing.user.nickname;
                    token.email = existing.user.email;
                    token.picture = existing.user.image;
                    if (!token.provider) token.provider = existing.provider;
                } else if (!account) {
                    // DB에서 유저를 찾을 수 없는 유령 세션 → 로그인 페이지로
                    token.loginError = 'no-account';
                    return token;
                }
            }

            // 매 요청 도는 자리라 서로 기다릴 필요 없는 조회는 같이 보낸다(순차 3번 → 왕복 2번).
            const [{membership, onboarded}, consentUser] = await Promise.all([
                resolveUserMembership((token.userId as string) ?? null, token.preferredStoreId).then(async (membership) => {
                    if (!membership?.storeId) return {membership, onboarded: false};
                    const store = await prisma.store.findUnique({
                        where: {id: membership.storeId},
                        select: {onboarded: true},
                    });
                    return {membership, onboarded: store?.onboarded ?? false};
                }),
                // 약관 동의 버전(매 요청 갱신) — 동의 게이트 판정용
                token.userId
                    ? prisma.user.findUnique({where: {id: token.userId as string}, select: {agreedTermsVersion: true}})
                    : null,
            ]);
            token.role = membership?.role;
            token.storeId = membership?.storeId;
            token.onboarded = onboarded;
            token.termsVersion = consentUser?.agreedTermsVersion ?? undefined;

            return token;
        },
        async session({session, token}) {
            if (session.user) {
                let userId = token.userId as string | undefined;

                // 기존 JWT에 userId 없으면 providerSub로 DB 조회
                if (!userId && token.sub) {
                    const found = await prisma.authAccount.findFirst({
                        where: {providerSub: token.sub},
                        select: {userId: true, provider: true},
                    });
                    if (found) {
                        userId = found.userId;
                        token.userId = found.userId;
                        if (!token.provider) token.provider = found.provider;
                    }
                }

                session.user.id = userId ?? token.sub ?? '';
                session.user.name = token.name ?? session.user.name;
                session.user.email = token.email ?? session.user.email;
                session.user.image = (token.picture as string | null | undefined) ?? session.user.image;
                session.user.provider = (token.provider as string) ?? '';
                session.user.role = token.role as 'owner' | 'manager' | 'staff' | undefined;
                session.user.storeId = token.storeId as string | undefined;
                session.user.onboarded = token.onboarded as boolean | undefined;
                session.user.termsVersion = token.termsVersion as string | undefined;
                session.user.loginError = token.loginError as string | undefined;
                session.user.pendingMerge = token.pendingMerge;
            }
            return session;
        }
    }
});
