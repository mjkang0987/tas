// Slack(해외 서비스)으로 나가는 알림 문구. 손님·사장님 개인정보(이름·연락처·이메일·메모·문의 내용)를
// 넣지 않는다 — 넣으면 개인정보 국외 이전이 되어 처리방침 고지·동의가 필요하다.
// 알림에는 매장 이름·예약 번호·날짜·시간·시술처럼 사람을 특정하지 않는 값만 남기고,
// 누구의 예약인지는 앱에서 예약 번호로 찾는다.

export type ReservationAlertInput = {
    no?: number | null;      // 매장 안 예약 번호(legacyId). 앱 화면의 예약 번호와 같다.
    date: string;
    startTime: string;
    endTime: string;
    service?: string | null;
};

export function reservationAlert(title: string, r: ReservationAlertInput, footer?: string): string {
    return `${title}`
        + (r.no ? `\n• 예약 번호: ${r.no}` : '')
        + `\n• 날짜: ${r.date}`
        + `\n• 시간: ${r.startTime}~${r.endTime}`
        + `\n• 시술: ${r.service || '-'}`
        + (footer ? `\n${footer}` : '');
}

// 국내 휴대폰·유선(하이픈·공백·점 구분 포함, +82 국가번호)과 이메일.
const PHONE = /(?:\+82[\s.-]?|\b0)(?:1[016789]|2|[3-6][1-5]|70)[\s.-]?\d{3,4}[\s.-]?\d{4}\b/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

// 안전망: 문구를 만든 쪽이 놓쳐도(예외 메시지에 섞인 값 등) 연락처·이메일은 가린다.
// 이름은 패턴으로 가릴 수 없으므로 문구를 만드는 쪽에서 아예 넣지 않는 것이 원칙이다.
export function redactContacts(text: string): string {
    return text.replace(EMAIL, '[이메일]').replace(PHONE, '[전화번호]');
}

// 예외를 한 줄 요약으로. Prisma 검증 오류는 메시지 본문에 호출 인자(손님 이름 등)를 통째로 찍으므로
// 본문은 버리고 마지막 줄(원인 요약: "Unique constraint failed on the fields: (`tel`)" 등)만 남긴다.
export function errorSummary(err: unknown, max = 300): string {
    if (!(err instanceof Error)) return String(err).slice(0, max);
    const lines = err.message.split('\n').map((l) => l.trim()).filter(Boolean);
    const code = (err as {code?: unknown}).code;
    const head = `${err.name}${typeof code === 'string' ? ` [${code}]` : ''}`;
    return `${head}: ${(lines.at(-1) ?? '').slice(0, max)}`;
}

// 브라우저 경로에서 쿼리·해시를 버리고, 토큰처럼 보이는 긴 경로 조각(예약 확인 링크 토큰 등)을 가린다.
export function safePath(path: string): string {
    return path
        .replace(/[?#].*$/, '')
        .split('/')
        .map((seg) => (/^[\w-]{16,}$/.test(seg) ? ':token' : seg))
        .join('/');
}
