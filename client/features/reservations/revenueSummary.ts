// GET /api/reservations/summary — 연 보기 달별 요약과 매출 신규/재방문용 이전 방문일.
// 계산은 화면(게스트 로컬 맵)과 서버가 같은 함수를 쓴다.
import type {Reservation} from './model';
import {groupByDate} from './model';
import {parsePositiveInt, parseReservationListQuery} from './listQuery';
import {getMonthlyRevenue, matchAssignee, type RevenueFilterMode} from './revenueStats';

export interface YearMonthSummary {
    count: number;
    revenue: number;
}

/**
 * 연 보기 달별(0=1월) 건수·매출. 건수는 담당자만 거른 전체 상태, 매출은 매출 화면과 같은 집계의 'booked' 모드
 * (취소·노쇼·확정대기 제외 — 완료 처리를 안 쓰는 운영에서도 0원이 되지 않게, iOS 연 뷰도 같다).
 * `assigneeId` null = 전체, 0 = 미지정.
 */
export function summarizeYear(reservations: readonly Reservation[], year: number, assigneeId: number | null): YearMonthSummary[] {
    const map = groupByDate(reservations.filter((r) => r.date.startsWith(`${year}-`)));
    const counts = Array.from({length: 12}, () => 0);
    for (const [dateKey, list] of Object.entries(map)) {
        counts[Number(dateKey.slice(5, 7)) - 1] += list.filter((r) => matchAssignee(r.assigneeId, assigneeId)).length;
    }
    return counts.map((count, month) => ({count, revenue: getMonthlyRevenue(map, year, month, assigneeId, 'booked').total}));
}

export type ReservationSummaryQuery =
    | {kind: 'year'; year: number; assigneeId: number | null}
    // 서버는 [from 자정, toExclusive 자정) 에 예약이 있는 고객의 from 전 예약으로 getPriorVisitDates 를 계산한다.
    | {kind: 'priorVisits'; from: string; toExclusive: string; mode: RevenueFilterMode; assigneeId: number | null};

type RawQuery = Partial<Record<string, string | string[]>>;

const KEYS = ['year', 'assigneeId', 'priorVisitsBefore', 'to', 'mode'] as const;

export function parseReservationSummaryQuery(query: RawQuery): ReservationSummaryQuery | {kind: 'invalid'; error: string} {
    const values: Partial<Record<(typeof KEYS)[number], string>> = {};
    for (const k of KEYS) {
        const v = query[k];
        if (v === undefined) continue;
        if (typeof v !== 'string') return {kind: 'invalid', error: `${k} must be given once`};
        values[k] = v;
    }

    // 0 = 미지정 담당자(캘린더 필터와 같은 값)
    let assigneeId: number | null = null;
    if (values.assigneeId !== undefined) {
        assigneeId = values.assigneeId === '0' ? 0 : parsePositiveInt(values.assigneeId);
        if (assigneeId === null) return {kind: 'invalid', error: 'assigneeId must be a non-negative integer'};
    }

    if (values.year !== undefined) {
        if (values.priorVisitsBefore !== undefined || values.to !== undefined || values.mode !== undefined) {
            return {kind: 'invalid', error: 'year cannot be combined with priorVisitsBefore/to/mode'};
        }
        const year = /^\d{4}$/.test(values.year) ? Number(values.year) : NaN;
        if (!(year >= 1900 && year <= 9998)) return {kind: 'invalid', error: 'year must be YYYY'};
        return {kind: 'year', year, assigneeId};
    }

    if (values.priorVisitsBefore === undefined) return {kind: 'invalid', error: 'year or priorVisitsBefore is required'};
    if (values.to === undefined) return {kind: 'invalid', error: 'to is required with priorVisitsBefore'};
    if (values.mode !== 'booked' && values.mode !== 'completed') return {kind: 'invalid', error: 'mode must be booked or completed'};
    const range = parseReservationListQuery({from: values.priorVisitsBefore, to: values.to});
    if (range.kind === 'invalid') return {kind: 'invalid', error: range.error.replace(/^from/, 'priorVisitsBefore')};
    if (range.kind !== 'range' || range.toExclusive === null) return {kind: 'invalid', error: 'to is required with priorVisitsBefore'};
    return {kind: 'priorVisits', from: range.from, toExclusive: range.toExclusive, mode: values.mode, assigneeId};
}
