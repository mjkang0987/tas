import type {NextApiRequest, NextApiResponse} from 'next';

import {getApiSession} from '../../auth/api-session';
import {prisma} from '../../db/prisma';

// 앱(Bearer)용 내 정보. 웹은 NextAuth 세션에 이미 있어 쓰지 않는다.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        res.status(405).json({error: 'Method Not Allowed'});
        return;
    }

    const session = await getApiSession(req, res);
    if (!session) {
        res.status(401).json({error: 'Unauthorized'});
        return;
    }

    const user = await prisma.user.findUnique({
        where: {id: session.userId},
        select: {id: true, nickname: true, email: true},
    });
    if (!user) {
        res.status(401).json({error: 'Unauthorized'});
        return;
    }

    res.status(200).json({...user, storeId: session.storeId, role: session.role});
}
