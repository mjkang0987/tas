import type {NextApiRequest, NextApiResponse} from 'next';

import {auth} from '../../../client/auth';
import {appCallback, signMobileCode} from '../../auth/mobile-token';

// 모바일 로그인 완료 지점. iOS는 ASWebAuthenticationSession으로 웹 로그인을 열고,
// NextAuth OAuth 성공 후 callbackUrl=/api/mobile-auth/complete 로 돌아온다.
// 여기서 세션을 읽어 1회성 code를 발급하고 커스텀 스킴으로 앱에 돌려보낸다.
// 허용 목록만: app=android 면 안드로이드 스킴, 그 외(기존 iOS)는 tasios.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    const APP_CALLBACK = appCallback(req.query.app);
    const session = await auth(req, res);

    // 앱의 SNS 계정 추가 연결(/api/mobile-auth/link)이 끝난 자리. 토큰은 새로 주지 않고 결과만 알린다.
    // 다른 사용자에게 이미 붙은 SNS면 연결되지 않고 병합 대기가 된다(웹은 병합 창, 앱은 안내만).
    if (req.query.link === '1') {
        if (!session?.user?.id) {
            return res.redirect(302, `${APP_CALLBACK}?error=no_session`);
        }
        return res.redirect(302, `${APP_CALLBACK}?${session.user.pendingMerge ? 'error=already_linked' : 'linked=1'}`);
    }
    const nonce = typeof req.query.nonce === 'string' ? req.query.nonce : '';

    // 세션 유효 + 매장/권한 확정(온보딩 완료)이어야 발급. 그 외는 오류 사유와 함께 앱으로 복귀.
    if (!session?.user?.id || !session.user.storeId || !session.user.role) {
        const reason = session?.user?.id ? 'no_store' : 'no_session';
        return res.redirect(302, `${APP_CALLBACK}?error=${reason}`);
    }

    const code = signMobileCode({
        userId: session.user.id,
        storeId: session.user.storeId,
        role: session.user.role,
        nonce,
    });

    return res.redirect(302, `${APP_CALLBACK}?code=${encodeURIComponent(code)}`);
}
