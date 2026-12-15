// 손님 안내 "보냄 표시"(`Reservation.noticeSentJson`). 실제 전송 확인이 아니라 보내기 창의 복사·문자·카카오톡
// 버튼을 누른 기록이다. 서버(웹·앱 공용 API)·게스트 스냅샷이 같은 모양을 쓴다.
import {MESSAGE_KINDS, type MessageKind} from './template';

export type NoticeVia = 'sms' | 'kakao' | 'copy';
export const NOTICE_VIAS: readonly NoticeVia[] = ['sms', 'kakao', 'copy'];

// interface 가 아니라 type: Prisma Json 입력(색인 시그니처)에 그대로 넘기려고
export type NoticeSentEntry = {
    /** 누른 시각(ISO). 서버 모드는 서버 시각 */
    at: string;
    via: NoticeVia;
};

export type NoticeSent = Partial<Record<MessageKind, NoticeSentEntry>>;

/** 상세 표시 이름 */
export const NOTICE_LABELS: Record<MessageKind, string> = {
    confirm: '확정 안내',
    change: '변경 안내',
    cancel: '취소 안내',
    remind: '전날 안내',
};

export function isMessageKind(value: unknown): value is MessageKind {
    return MESSAGE_KINDS.some(({kind}) => kind === value);
}

function isNoticeVia(value: unknown): value is NoticeVia {
    return NOTICE_VIAS.includes(value as NoticeVia);
}

/** 저장된 JSON 에서 아는 종류·올바른 값만 남긴다. 남는 게 없으면 undefined */
export function parseNoticeSent(json: unknown): NoticeSent | undefined {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined;
    const result: NoticeSent = {};
    for (const [kind, entry] of Object.entries(json as Record<string, unknown>)) {
        if (!isMessageKind(kind) || !entry || typeof entry !== 'object') continue;
        const {at, via} = entry as Record<string, unknown>;
        if (typeof at !== 'string' || Number.isNaN(new Date(at).getTime()) || !isNoticeVia(via)) continue;
        result[kind] = {at, via};
    }
    return Object.keys(result).length > 0 ? result : undefined;
}

/** 종류 하나만 기록(entry)하거나 지운다(null). 비면 undefined */
export function withNoticeSent(current: NoticeSent | undefined, kind: MessageKind, entry: NoticeSentEntry | null): NoticeSent | undefined {
    const next: NoticeSent = {...current};
    if (entry) next[kind] = entry;
    else delete next[kind];
    return Object.keys(next).length > 0 ? next : undefined;
}

export type NoticeRequest =
    | {ok: true; id: number; kind: MessageKind; via: NoticeVia | null}
    | {ok: false; error: string};

/** `POST {id, kind, via}`(기록)·`DELETE {id, kind}`(되돌리기) 본문 검사 */
export function parseNoticeRequest(method: 'POST' | 'DELETE', body: unknown): NoticeRequest {
    const {id, kind, via} = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return {ok: false, error: 'id must be a positive integer'};
    if (!isMessageKind(kind)) return {ok: false, error: 'unknown kind'};
    if (method === 'DELETE') return {ok: true, id, kind, via: null};
    if (!isNoticeVia(via)) return {ok: false, error: 'via must be sms, kakao or copy'};
    return {ok: true, id, kind, via};
}

export interface NoticeLine {
    kind: MessageKind;
    sent: NoticeSentEntry | null;
}

/**
 * 예약 상세에 보일 줄. 기록된 종류는 모두, 기록이 없어도 다가오는 활성 예약(네이버 아님, 네이버가 손님에게 알린다)은
 * 확정·전날 안내를 "아직 안 보냄" 으로 보인다. 지난 예약·취소·노쇼·완료엔 빈 줄을 늘어놓지 않는다.
 */
export function noticeLines(
    reservation: {date: string; status?: string; naverBookingId?: string; noticeSent?: NoticeSent},
    todayKey: string,
): NoticeLine[] {
    const upcoming = (reservation.status ?? 'active') === 'active' && reservation.date >= todayKey && !reservation.naverBookingId;
    return MESSAGE_KINDS.flatMap(({kind}): NoticeLine[] => {
        const sent = reservation.noticeSent?.[kind] ?? null;
        if (sent) return [{kind, sent}];
        return upcoming && (kind === 'confirm' || kind === 'remind') ? [{kind, sent: null}] : [];
    });
}

/** "12/8 14:02"(실행 환경 시간대, 화면 전용). 올해가 아니면 앞에 연도 */
export function formatNoticeTime(iso: string, now: Date = new Date()): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, '0');
    const year = d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}/`;
    return `${year}${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
