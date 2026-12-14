// 손님에게 보낼 예약 안내 메시지(사장님이 직접 복사·문자·카카오톡으로 보낸다. 서버는 보내지 않는다).
// 안드로이드(tas-android `domain/MessageTemplate.kt`)가 같은 기본 문구·규칙을 옮겨 쓴다.

export type MessageKind = 'confirm' | 'change' | 'cancel' | 'remind';

export const MESSAGE_KINDS: {kind: MessageKind; label: string}[] = [
    {kind: 'confirm', label: '예약 확정'},
    {kind: 'change', label: '예약 변경'},
    {kind: 'cancel', label: '예약 취소'},
    // 예약 전날 보내는 안내. 자동 제안은 없고 보내기 창에서 고른다(전날 목록은 이후 단계)
    {kind: 'remind', label: '전날 안내'},
];

/** 사장님이 고친 종류만 담는다. 없는 종류는 기본 문구 */
export type MessageTemplates = Partial<Record<MessageKind, string>>;

export const MESSAGE_TEMPLATE_MAX_LENGTH = 1000;

export const DEFAULT_MESSAGE_TEMPLATES: Record<MessageKind, string> = {
    confirm: '[{매장명}] {고객명}님, 예약이 확정되었어요.\n일시: {날짜} {시간}\n서비스: {서비스}\n담당: {담당자}\n예약 조회: {예약 조회 링크}\n방문을 기다릴게요. 감사합니다.',
    change: '[{매장명}] {고객명}님, 예약이 변경되었어요.\n바뀐 일시: {날짜} {시간}\n서비스: {서비스}\n담당: {담당자}\n예약 조회: {예약 조회 링크}\n확인 부탁드려요. 감사합니다.',
    cancel: '[{매장명}] {고객명}님, {날짜} {시간} 예약이 취소되었어요.\n다음에 또 찾아 주세요. 감사합니다.',
    remind: '[{매장명}] {고객명}님, 내일 예약을 알려 드려요.\n일시: {날짜} {시간}\n서비스: {서비스}\n담당: {담당자}\n예약 조회: {예약 조회 링크}\n일정이 바뀌면 미리 알려 주세요. 내일 뵐게요.',
};

export const MESSAGE_VARIABLES = ['고객명', '날짜', '시간', '서비스', '담당자', '매장명', '예약 조회 링크'] as const;
export type MessageVariable = typeof MESSAGE_VARIABLES[number];
export type MessageValues = Partial<Record<MessageVariable, string>>;

const VARIABLE_PATTERN = /\{(고객명|날짜|시간|서비스|담당자|매장명|예약 조회 링크)\}/g;

export function templateFor(templates: MessageTemplates | null | undefined, kind: MessageKind): string {
    return templates?.[kind] ?? DEFAULT_MESSAGE_TEMPLATES[kind];
}

/**
 * 문구 틀에 값을 채운다. 값이 비어 있는 변수만 있는 줄(예: 담당자 없는 "담당: {담당자}")은 통째로 뺀다.
 * 모르는 중괄호 글자는 그대로 둔다.
 */
export function fillMessageTemplate(template: string, values: MessageValues): string {
    return template
        .split('\n')
        .filter((line) => {
            const vars = [...line.matchAll(VARIABLE_PATTERN)].map((m) => m[1] as MessageVariable);
            return vars.length === 0 || vars.some((v) => (values[v] ?? '').trim() !== '');
        })
        .map((line) => line.replace(VARIABLE_PATTERN, (_, v: MessageVariable) => (values[v] ?? '').trim()))
        .join('\n')
        .trim();
}

/** 서버·기기에서 읽은 값 정리: 문자열이고 비지 않은 종류만, 길이 상한. 기본 문구와 같으면 저장하지 않는다 */
export function parseMessageTemplates(raw: unknown): MessageTemplates {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: MessageTemplates = {};
    for (const {kind} of MESSAGE_KINDS) {
        const value = (raw as Record<string, unknown>)[kind];
        if (typeof value !== 'string' || !value.trim()) continue;
        // 글자(코드포인트) 단위로 자른다 — 이모지 반쪽이 남으면 JSONB 가 받지 않는다
        const text = Array.from(value).slice(0, MESSAGE_TEMPLATE_MAX_LENGTH).join('');
        if (text !== DEFAULT_MESSAGE_TEMPLATES[kind]) out[kind] = text;
    }
    return out;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** '2026-12-05' → '12월 5일(토)' */
export function formatMessageDate(dateKey: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
    if (!m) return dateKey;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return `${d.getMonth() + 1}월 ${d.getDate()}일(${WEEKDAYS[d.getDay()]})`;
}

/** 손님이 이름·전화번호로 예약을 찾는 화면. 예약 페이지를 켠 매장만 */
export function bookingLookupUrl(origin: string, slug: string | null | undefined, useOnlineBooking: boolean): string {
    if (!useOnlineBooking || !slug) return '';
    return `${origin}/book/${encodeURIComponent(slug)}?m=lookup`;
}

/** 문자 앱을 여는 주소. 번호가 없으면 받는 사람 없이 연다(문자 앱에서 고른다) */
export function smsHref(tel: string, body: string): string {
    return `sms:${tel.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(body)}`;
}

/** 휴대폰·태블릿 브라우저인지(문자 앱·공유 시트가 있는 기기). PC 는 복사로 대신한다 */
export function isMobileUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return true;
    // iPadOS 13+ 사파리는 맥으로 보인다 — 터치가 있으면 아이패드
    return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/**
 * 새 예약을 저장한 직후 확정 안내를 권할지. 지운 고객은 `offerReservationMessage` 가 따로 거른다.
 * 전화번호 없음(보낼 곳 없음), 지난 날짜(기록용 입력), 네이버 예약(네이버가 알린다), 확정 전 상태는 권하지 않는다.
 */
export function shouldOfferConfirmOnCreate(
    reservation: {status?: string; date: string; naverBookingId?: string},
    customer: {tel?: string} | undefined,
    today: string,
): boolean {
    return (reservation.status ?? 'active') === 'active'
        && !reservation.naverBookingId
        && reservation.date >= today
        && !!customer?.tel?.replace(/[^\d]/g, '');
}

/** 상태 변경 → 손님에게 보낼 안내 종류. 해당 없으면 null */
export function messageKindForStatusChange(
    before: {status?: string; date: string; startTime: string; endTime?: string; assigneeId?: number; service: string},
    after: {status?: string; date: string; startTime: string; endTime?: string; assigneeId?: number; service: string},
): MessageKind | null {
    const prev = before.status ?? 'active';
    const next = after.status ?? 'active';
    if (prev !== 'cancelled' && next === 'cancelled') return 'cancel';
    if (prev === 'requested' && next === 'active') return 'confirm';
    // 아직 확정 전(확정대기)인 예약은 옮겨도 손님에게 알릴 '변경'이 아니다
    if (next !== 'active') return null;
    const changed = before.date !== after.date
        || before.startTime !== after.startTime
        || (before.assigneeId ?? 0) !== (after.assigneeId ?? 0)
        || before.service !== after.service;
    return changed ? 'change' : null;
}
