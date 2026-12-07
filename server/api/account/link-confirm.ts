import type {NextApiRequest, NextApiResponse} from 'next';

import {getApiUserId} from '../../auth/api-session';
import {linkChallengeMatches, verifyMobileLinkResult} from '../../auth/mobile-token';
import {prisma} from '../../db/prisma';

// 앱 SNS 연결의 마지막 단계. 웹 로그인 창에서 SNS 로그인이 끝나면 앱은 결과 표(linkres)를 받는다.
// 그 표가 이 사용자 것이고(Bearer), 연결을 시작한 그 앱이 보낸 것(verifier → challenge)일 때만 붙인다.
// 다른 사용자에게 이미 붙은 SNS 면 409 — 웹은 병합 창을 띄우지만 앱은 안내만 한다.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({error: 'Method Not Allowed'});
    }

    const userId = await getApiUserId(req, res);
    if (!userId) return res.status(401).json({error: 'Unauthorized'});

    const {result, verifier} = (req.body ?? {}) as {result?: unknown; verifier?: unknown};
    const claims = typeof result === 'string' ? verifyMobileLinkResult(result) : null;
    if (!claims || claims.userId !== userId || !linkChallengeMatches(verifier, claims.challenge)) {
        return res.status(400).json({error: '연결 정보가 올바르지 않습니다. 다시 시도해 주세요.'});
    }

    const {provider, providerSub} = claims;
    const owner = await prisma.authAccount.findUnique({
        where: {provider_providerSub: {provider, providerSub}},
        select: {userId: true},
    });
    if (owner && owner.userId !== userId) {
        return res.status(409).json({error: 'already_linked'});
    }
    if (!owner) {
        try {
            await prisma.authAccount.create({data: {userId, provider, providerSub}});
        } catch (error) {
            // 같은 SNS 의 다른 계정이 이미 붙어 있거나(사용자당 SNS 하나) 동시에 붙은 경우
            if ((error as {code?: string}).code === 'P2002') return res.status(409).json({error: 'already_linked'});
            throw error;
        }
    }
    return res.json({ok: true, provider});
}
