import type {NextApiRequest, NextApiResponse} from 'next';

import {auth} from '../../../client/auth';
import {getApiUserId} from '../../auth/api-session';
import {isLinkChallenge, isLinkProvider, signMobileLink} from '../../auth/mobile-token';

const LINK_COOKIE = 'tas-link-user';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({error: 'Method Not Allowed'});
    }

    const {provider, app, challenge} = (req.body ?? {}) as {provider?: string; app?: string; challenge?: string};

    // 앱(Bearer): 앱 밖 웹 로그인 창에서 SNS 로그인을 시작할 주소를 준다.
    // 그 창은 쿠키 저장소가 따로라 여기서 쿠키를 심어도 닿지 않는다 → 짧은 표를 주소에 실어 보낸다.
    // 표에는 앱 비밀값의 해시(challenge)를 싣는다. 실제로 붙이는 건 POST /api/account/link-confirm(비밀값 필요).
    if (req.headers.authorization) {
        const userId = await getApiUserId(req, res);
        if (!userId) return res.status(401).json({error: 'Unauthorized'});
        if (!isLinkProvider(provider)) return res.status(400).json({error: 'Invalid provider'});
        if (!isLinkChallenge(challenge)) return res.status(400).json({error: 'Invalid challenge'});

        const code = signMobileLink({userId, provider, challenge});
        const appParam = app === 'android' ? 'android' : 'ios';
        return res.json({url: `/api/mobile-auth/link?code=${encodeURIComponent(code)}&app=${appParam}`});
    }

    const session = await auth(req, res);
    if (!session?.user?.id) return res.status(401).json({error: 'Unauthorized'});

    if (!isLinkProvider(provider)) {
        return res.status(400).json({error: 'Invalid provider'});
    }

    const isSecure = (req.headers['x-forwarded-proto'] === 'https')
        || req.headers.host?.startsWith('localhost') === false;
    const securePart = isSecure ? '; Secure' : '';

    res.setHeader(
        'Set-Cookie',
        `${LINK_COOKIE}=${session.user.id}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax${securePart}`
    );

    return res.json({ok: true});
}
