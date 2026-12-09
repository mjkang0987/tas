import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import type {GetServerSidePropsContext} from 'next';
import {encode} from 'next-auth/jwt';

import {getPageSession} from './page-data';

const COOKIE = 'authjs.session-token';
const ctxWith = (token: string) => ({req: {cookies: {[COOKIE]: token}}}) as unknown as GetServerSidePropsContext;

describe('getPageSession', () => {
    const prevSecret = process.env.AUTH_SECRET;
    beforeEach(() => {
        process.env.AUTH_SECRET = 'current-secret';
    });
    afterEach(() => {
        process.env.AUTH_SECRET = prevSecret;
    });

    it('현재 비밀키로 만든 쿠키는 세션을 읽는다', async () => {
        const token = await encode({secret: 'current-secret', salt: COOKIE, token: {userId: 'u', storeId: 's', role: 'owner'}});
        expect(await getPageSession(ctxWith(token))).toMatchObject({userId: 'u', storeId: 's', role: 'owner'});
    });

    // 비밀키 교체·다른 환경 쿠키면 복호화가 실패한다. 던지면 페이지가 500 이라 로그인 전 상태(null)로 본다.
    it('다른 비밀키로 만든 쿠키는 예외 없이 null', async () => {
        const token = await encode({secret: 'old-secret', salt: COOKIE, token: {userId: 'u', storeId: 's', role: 'owner'}});
        await expect(getPageSession(ctxWith(token))).resolves.toBeNull();
    });

    it('깨진 쿠키는 예외 없이 null', async () => {
        await expect(getPageSession(ctxWith('not-a-jwt'))).resolves.toBeNull();
    });
});
