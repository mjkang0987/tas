// 앱 SNS 연결 중임을 OAuth 콜백에 알리는 쿠키. 값은 서명된 link 표(mobile-token.ts) 그대로다.
// 웹 연결 쿠키(tas-link-user, 사용자 id)와 따로 둔다 — 이쪽은 계정을 바로 붙이지 않는다.
export const MOBILE_LINK_COOKIE = 'tas-mobile-link';
