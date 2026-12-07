import type {NextApiRequest, NextApiResponse} from 'next';

import {auth} from '../../client/auth';
import type {AppRole} from './roles';
import {hasRequiredRole} from './roles';
import {verifyMobileAccess} from './mobile-token';
import {prisma} from '../db/prisma';

export interface ApiSession {
    userId: string;
    storeId: string;
    role: AppRole;
}

function bearerToken(req: NextApiRequest): string | null {
    const header = req.headers.authorization;
    if (!header) {
        return null;
    }
    const [scheme, token] = header.split(' ');
    return scheme === 'Bearer' && token ? token : null;
}

export async function getApiSession(req: NextApiRequest, res: NextApiResponse): Promise<ApiSession | null> {
    // 1) 모바일 Bearer 토큰(앱) — 유효하면 세션으로 사용. 없거나 무효면 쿠키 경로로 폴백(웹 무회귀).
    const token = bearerToken(req);
    if (token) {
        const claims = verifyMobileAccess(token);
        if (claims) {
            // 역할은 토큰(30일)이 아니라 지금 DB 값 — 웹 jwt 가 요청마다 resolveUserMembership 로 다시 읽는 것과 같다.
            // 내보내졌거나 강등·탈퇴한 사람의 남은 토큰으로 오너 API 를 쓰지 못하게.
            const membership = await prisma.membership.findUnique({
                where: {userId_storeId: {userId: claims.userId, storeId: claims.storeId}},
                select: {role: true},
            });
            return membership ? {userId: claims.userId, storeId: claims.storeId, role: membership.role} : null;
        }
    }

    // 2) 웹 NextAuth 쿠키 세션 (기존 동작 그대로)
    const session = await auth(req, res);

    if (!session?.user?.storeId || !session.user.role) {
        return null;
    }

    return {
        userId: session.user.id,
        storeId: session.user.storeId,
        role: session.user.role,
    };
}

/**
 * 사용자만 있으면 되는 API(계정 연결·별명)용. 앱은 Bearer 토큰의 사용자, 웹은 쿠키 세션의 사용자.
 * 웹은 매장 없는(온보딩 전) 사용자도 써야 해 getApiSession(매장 필수) 대신 쓴다.
 */
export async function getApiUserId(req: NextApiRequest, res: NextApiResponse): Promise<string | null> {
    const token = bearerToken(req);
    const claims = token ? verifyMobileAccess(token) : null;
    if (claims) {
        // 다른 기기에서 탈퇴한 뒤 남은 토큰 — 없는 사용자로 쓰다 500 나지 않게 401
        const user = await prisma.user.findUnique({where: {id: claims.userId}, select: {id: true}});
        return user ? claims.userId : null;
    }
    const session = await auth(req, res);
    return session?.user?.id || null;
}

export function requireRole(
    session: ApiSession | null,
    requiredRole: AppRole,
    res: NextApiResponse
): session is ApiSession {
    if (!session) {
        res.status(401).json({error: 'Unauthorized'});
        return false;
    }

    if (!hasRequiredRole(session.role, requiredRole)) {
        res.status(403).json({error: 'Forbidden'});
        return false;
    }

    return true;
}
