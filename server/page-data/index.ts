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

    const decoded = await decode({token, salt: cookieName, secret});
    if (!decoded?.storeId || !decoded?.role) return null;

    return {
        userId: (decoded.userId as string) ?? '',
        storeId: decoded.storeId as string,
        role: decoded.role as string,
        onboarded: (decoded.onboarded as boolean) ?? false,
    };
}
