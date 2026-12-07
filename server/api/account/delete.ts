import type {NextApiRequest, NextApiResponse} from 'next';

import {auth} from '../../../client/auth';
import {getApiSession, getApiUserId} from '../../auth/api-session';
import {prisma} from '../../db/prisma';
import {notifySlackOpsError} from '../../notify/slack';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'DELETE') {
        res.setHeader('Allow', 'DELETE');
        res.status(405).json({error: 'Method Not Allowed'});
        return;
    }

    // 앱은 Bearer 토큰, 웹은 쿠키. 웹은 매장 없는(온보딩 전) 사용자도 탈퇴할 수 있어야 해 getApiSession(매장 필수) 대신 auth 를 그대로 쓴다.
    const bearer = Boolean(req.headers.authorization);
    const app = bearer ? await getApiSession(req, res) : null;
    const session = app ? null : await auth(req, res);
    // 매장에서 내보내진 직원의 앱 토큰(멤버십 없음)도 탈퇴는 되게 — 사용자만 확인하고 매장은 건드리지 않는다.
    const strayUserId = bearer && !app && !session?.user?.id ? await getApiUserId(req, res) : null;
    const userId = app?.userId ?? session?.user?.id ?? strayUserId;
    if (!userId) {
        res.status(401).json({error: 'Unauthorized'});
        return;
    }

    const storeId = app?.storeId ?? session?.user?.storeId;
    const role = app?.role ?? session?.user?.role;

    try {
        await prisma.$transaction(async (tx) => {
            if (role === 'owner' && storeId) {
                // 삭제된 온라인 예약의 흔적은 FK 가 없어 store cascade 로 지워지지 않는다.
                // 탈퇴하면 매장이 통째로 사라지므로 흔적도 남길 이유가 없다(안 지우면 영구 고아).
                await tx.deletedBooking.deleteMany({where: {storeId}});
                await tx.store.delete({where: {id: storeId}});
            }

            await tx.user.delete({where: {id: userId}});
        });

        res.status(200).json({ok: true});
    } catch (error) {
        console.error('Account deletion failed:', error);
        await notifySlackOpsError('DELETE /api/account/delete', error);
        res.status(500).json({error: 'Failed to delete account'});
    }
}
