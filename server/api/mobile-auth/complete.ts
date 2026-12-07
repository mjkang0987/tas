import type {NextApiRequest, NextApiResponse} from 'next';

import {auth} from '../../../client/auth';
import {appCallback, signMobileCode, verifyMobileLinkResult} from '../../auth/mobile-token';

// 모바일 로그인 완료 지점. iOS는 ASWebAuthenticationSession으로 웹 로그인을 열고,
// NextAuth OAuth 성공 후 callbackUrl=/api/mobile-auth/complete 로 돌아온다.
// 여기서 세션을 읽어 1회성 code를 발급하고 커스텀 스킴으로 앱에 돌려보낸다.
// 허용 목록만: app=android 면 안드로이드 스킴, 그 외(기존 iOS)는 tasios.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    const APP_CALLBACK = appCallback(req.query.app);

    // 앱의 SNS 계정 추가 연결(/api/mobile-auth/link)이 끝난 자리. 여기선 붙이지 않고 결과 표만 앱에 넘긴다.
    // 앱이 Bearer + 비밀값으로 POST /api/account/link-confirm 해야 붙는다(남의 브라우저에서 열린 연결은 쓸모없다).
    if (req.query.link === '1') {
        // 결과 표는 콜백 라우트가 주소에 실어 준다(세션 쿠키에는 없다). 서명이 맞는 것만 앱으로.
        const result = typeof req.query.link_result === 'string' ? req.query.link_result : '';
        if (!verifyMobileLinkResult(result)) {
            return res.redirect(302, `${APP_CALLBACK}?error=link_failed`);
        }
        return res.redirect(302, `${APP_CALLBACK}?link_result=${encodeURIComponent(result)}`);
    }
    const session = await auth(req, res);
    const nonce = typeof req.query.nonce === 'string' ? req.query.nonce : '';

    // 세션 유효 + 매장/권한 확정(온보딩 완료)이어야 발급. 그 외는 오류 사유와 함께 앱으로 복귀.
    // 병합 대기 세션은 이 SNS 의 주인이 아니라 연결하려던 사람의 세션이다(남은 연결 쿠키) — 토큰을 주지 않는다.
    if (session?.user?.pendingMerge) {
        return res.redirect(302, `${APP_CALLBACK}?error=already_linked`);
    }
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
