// GET /api/reservations 쿼리 해석. 서버 핸들러가 이 결과로 분기한다.
// 조회 키가 없으면 400. 예약 전부 + 이력 전부를 돌려주던 전체 응답은 웹·앱이 달 단위로 옮긴 뒤 없앴다(#358).

export const RESERVATION_RANGE_MAX_DAYS = 400;

// Postgres int 상한. 넘는 번호를 Prisma 에 주면 500 이 난다.
const MAX_INT4 = 2147483647;

export type ReservationListQuery =
    // toExclusive = to 다음 날(YYYY-MM-DD). 서버는 [from 자정, toExclusive 자정) 으로 비교한다.
    | {kind: 'range'; from: string; toExclusive: string | null}
    | {kind: 'id'; id: number}
    | {kind: 'customer'; customerId: number};

export type ReservationListQueryResult = ReservationListQuery | {kind: 'invalid'; error: string};

type RawQuery = Partial<Record<string, string | string[]>>;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// 달력에 실제로 있는 날짜인지(2026-02-30 거부). UTC 로만 세므로 시간대와 무관.
function dateKeyToUtcDay(value: string): number | null {
    const m = DATE_RE.exec(value);
    if (!m) return null;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    // Date.UTC 는 0~99년을 1900년대로 읽고, 9999-12-31 의 다음 날은 YYYY 네 자리로 못 쓴다.
    if (y < 1900 || y > 9998) return null;
    const t = Date.UTC(y, mo - 1, d);
    const back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
    return t / 86400000;
}

// UTC 로 센 일 번호 → 키. DB 값을 읽는 게 아니라서 toISOString 이 맞다(횡단 규칙 1과 무관).
function utcDayToKey(day: number): string {
    return new Date(day * 86400000).toISOString().slice(0, 10);
}

export function parsePositiveInt(value: string): number | null {
    if (!/^\d+$/.test(value)) return null;
    const n = Number(value);
    return n >= 1 && n <= MAX_INT4 ? n : null;
}

export function parseReservationListQuery(query: RawQuery): ReservationListQueryResult {
    const keys = (['from', 'to', 'id', 'customerId'] as const).filter((k) => query[k] !== undefined);
    if (keys.length === 0) return {kind: 'invalid', error: 'from, id or customerId is required'};

    const values: Partial<Record<(typeof keys)[number], string>> = {};
    for (const k of keys) {
        const v = query[k];
        if (typeof v !== 'string') return {kind: 'invalid', error: `${k} must be given once`};
        values[k] = v;
    }

    const isRange = keys.some((k) => k === 'from' || k === 'to');
    const kinds = Number(isRange) + Number(values.id !== undefined) + Number(values.customerId !== undefined);
    if (kinds > 1) return {kind: 'invalid', error: 'from/to, id, customerId cannot be combined'};

    if (values.id !== undefined) {
        const id = parsePositiveInt(values.id);
        return id === null ? {kind: 'invalid', error: 'id must be a positive integer'} : {kind: 'id', id};
    }
    if (values.customerId !== undefined) {
        const customerId = parsePositiveInt(values.customerId);
        return customerId === null
            ? {kind: 'invalid', error: 'customerId must be a positive integer'}
            : {kind: 'customer', customerId};
    }

    if (values.from === undefined) return {kind: 'invalid', error: 'from is required with to'};
    const fromDay = dateKeyToUtcDay(values.from);
    if (fromDay === null) return {kind: 'invalid', error: 'from must be YYYY-MM-DD'};
    if (values.to === undefined) return {kind: 'range', from: values.from, toExclusive: null};

    const toDay = dateKeyToUtcDay(values.to);
    if (toDay === null) return {kind: 'invalid', error: 'to must be YYYY-MM-DD'};
    if (toDay < fromDay) return {kind: 'invalid', error: 'to must not be before from'};
    // 양끝 포함 일수
    if (toDay - fromDay + 1 > RESERVATION_RANGE_MAX_DAYS) {
        return {kind: 'invalid', error: `range must be at most ${RESERVATION_RANGE_MAX_DAYS} days`};
    }
    return {kind: 'range', from: values.from, toExclusive: utcDayToKey(toDay + 1)};
}
