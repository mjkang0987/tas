import type {GetServerSidePropsContext} from 'next';
import {decode} from 'next-auth/jwt';

export async function getPageSession(ctx: GetServerSidePropsContext) {
    const secureName = '__Secure-authjs.session-token';
    const plainName = 'authjs.session-token';
    const token = ctx.req.cookies[secureName] ?? ctx.req.cookies[plainName];
    if (!token) return null;

    const cookieName = ctx.req.cookies[secureName] ? secureName : plainName;

    const secret = process.env.AUTH_SECRET;
    if (!secret) return null;

    // 다른 비밀키(교체 전·다른 환경)로 만든 쿠키나 깨진 쿠키는 복호화가 던진다. 그대로 두면 페이지가 500 이므로 로그인 전으로 본다.
    const decoded = await decode({token, salt: cookieName, secret}).catch(() => null);
    if (!decoded?.storeId || !decoded?.role) return null;

    return {
        userId: (decoded.userId as string) ?? '',
        storeId: decoded.storeId as string,
        role: decoded.role as string,
        onboarded: (decoded.onboarded as boolean) ?? false,
    };
}
