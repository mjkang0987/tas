import type {NextApiRequest, NextApiResponse} from 'next';

import {getApiUserId} from '../../auth/api-session';
import {prisma} from '../../db/prisma';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({error: 'Method Not Allowed'});
    }

    const userId = await getApiUserId(req, res);
    if (!userId) return res.status(401).json({error: 'Unauthorized'});

    const accounts = await prisma.authAccount.findMany({
        where: {userId},
        select: {provider: true, createdAt: true},
        orderBy: {createdAt: 'asc'},
    });

    return res.json(accounts);
}
