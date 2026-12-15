// 전날(이후 당일 아침) 안내 목록: 누구에게 보낼지, 언제 알릴지. 안드로이드·iOS 알림(10~11단계)이 같은 규칙을 옮겨 쓴다.
import type {NoticeSent} from './noticeSent';

export interface NoticeAlert {
    enabled: boolean;
    /** 'HH:MM'(기기 로컬 시각) */
    time: string;
}

/** 매장 설정 `Store.noticeAlertsJson`. eve = 전날 저녁(내일 예약), morning = 당일 아침(오늘 예약) */
export interface NoticeAlerts {
    eve: NoticeAlert;
    morning: NoticeAlert;
}

/** 처음 값: 둘 다 켜짐(기획 결정 3·4) */
export const DEFAULT_NOTICE_ALERTS: NoticeAlerts = {
    eve: {enabled: true, time: '18:00'},
    morning: {enabled: true, time: '09:00'},
};

/** 'HH:MM'(00:00~23:59) */
export function isAlertTime(value: unknown): value is string {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isNoticeAlert(value: unknown): value is NoticeAlert {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const {enabled, time} = value as Record<string, unknown>;
    return typeof enabled === 'boolean' && isAlertTime(time);
}

/** PATCH 본문 검사: 두 칸 모두 올바른 값이어야 한다(통째로 덮어쓰므로 조용히 버리지 않는다) */
export function isValidNoticeAlerts(value: unknown): value is NoticeAlerts {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const {eve, morning} = value as Record<string, unknown>;
    return isNoticeAlert(eve) && isNoticeAlert(morning);
}

/** 저장된 값 읽기: 칸마다 올바르지 않으면 처음 값 */
export function parseNoticeAlerts(raw: unknown): NoticeAlerts {
    const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return {
        eve: isNoticeAlert(obj.eve) ? {enabled: obj.eve.enabled, time: obj.eve.time} : DEFAULT_NOTICE_ALERTS.eve,
        morning: isNoticeAlert(obj.morning) ? {enabled: obj.morning.enabled, time: obj.morning.time} : DEFAULT_NOTICE_ALERTS.morning,
    };
}

/** '2026-12-31' + 1 → '2027-01-01' (로컬 달력 기준) */
export function addDaysToKey(dateKey: string, days: number): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    const next = new Date(y, m - 1, d + days);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

interface RemindReservation {
    id: number;
    customerId: number;
    startTime: string;
    status?: string;
    naverBookingId?: string;
    noticeSent?: NoticeSent;
}

interface RemindCustomer {
    tel?: string;
    deleted?: boolean;
}

/**
 * 그 날 안내 대상(시간순). 진행 중(`active`)인 예약 중 전화번호가 있고, 네이버 예약이 아니고(네이버가 알린다),
 * 지운 고객이 아닌 것. 이미 보낸 것도 목록에 남는다(보냄 표시·취소를 그 줄에서 한다).
 */
export function remindTargets<R extends RemindReservation>(
    reservations: readonly R[] | undefined,
    customers: Record<number, RemindCustomer | undefined>,
): R[] {
    return (reservations ?? [])
        .filter((r) => {
            const customer = customers[r.customerId];
            return (r.status ?? 'active') === 'active'
                && !r.naverBookingId
                && !!customer && !customer.deleted
                && !!customer.tel?.replace(/[^\d]/g, '');
        })
        .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.id - b.id);
}

/** "N건 중 M건 보냄" */
export function remindProgress(targets: readonly RemindReservation[]): {total: number; sent: number} {
    return {total: targets.length, sent: targets.filter((r) => !!r.noticeSent?.remind).length};
}

/** 배너·알림 종 한 줄: "내일 예약 3건 (1건 보냄), 안내 보내기 ›" */
export function remindAlertLabel({total, sent}: {total: number; sent: number}): string {
    return `내일 예약 ${total}건${sent > 0 ? ` (${sent}건 보냄)` : ''}, 안내 보내기 ›`;
}

/**
 * 알림(배너·종 항목)을 띄울지: 켜져 있고, 지금이 설정 시각 이후이고, 아직 안 보낸 대상이 있을 때.
 * 그날 닫은 배너는 부르는 쪽이 따로 거른다(종 항목은 닫아도 남는다).
 */
export function shouldAlertRemind(alert: NoticeAlert, now: Date, progress: {total: number; sent: number}): boolean {
    if (!alert.enabled || progress.sent >= progress.total) return false;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())}` >= alert.time;
}
