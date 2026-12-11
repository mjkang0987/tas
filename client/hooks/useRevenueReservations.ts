import {useMemo} from 'react';

import {shouldUseLocalDb} from '../lib/local-db';
import {useCalendarStore} from '../store/calendarStore';
import {groupByDate, type Reservation, type ReservationMap} from '../features/reservations/model';
import {getPriorVisitDates, type RevenueFilterMode} from '../features/reservations/revenueStats';
import {summarizeYear, type YearMonthSummary} from '../features/reservations/revenueSummary';
import {useServerJson} from './useServerJson';

interface RevenueReservations {
    /** 기간 예약(서버 모드) 또는 스토어 맵(게스트). 기간 밖 날짜로 계산하지 않는다. 서버 모드에서 받기 전·실패면 빈 맵. */
    reservationMap: ReservationMap;
    /** 고객별 기간 시작 전 마지막 매출 대상 방문일 — 신규/재방문 판정 */
    priorVisitDates: ReadonlyMap<number, string>;
    /** 서버 모드에서 아직 못 받았다(받는 중·실패) — 숫자 대신 불러오는 중으로 보인다. */
    loading: boolean;
}

const EMPTY_MAP: ReservationMap = {};
const EMPTY_PRIOR: ReadonlyMap<number, string> = new Map();

/**
 * 매출 화면 예약. 서버 모드는 `GET /api/reservations?from=&to=` 와 `/api/reservations/summary?priorVisitsBefore=` 로 받아
 * 화면 안에서만 들고 있는다(달력 맵에 섞으면 1년치가 쌓인다). 맵이 바뀌면 저장이 끝난 뒤 다시 받는다.
 * 게스트는 로컬 전체 맵이 전부라 받지 않는다. 서버 모드의 스토어 맵은 받은 달만이라 계산에 쓰지 않는다.
 */
export function useRevenueReservations(from: string, to: string, assigneeId: number | null, mode: RevenueFilterMode): RevenueReservations {
    const remote = !shouldUseLocalDb();
    const storeMap = useCalendarStore((s) => (remote ? EMPTY_MAP : s.reservationMap));
    const priorParams = new URLSearchParams({priorVisitsBefore: from, to, mode});
    if (assigneeId != null) priorParams.set('assigneeId', String(assigneeId));

    const range = useServerJson<{reservations: Reservation[]}>(remote ? `/api/reservations?from=${from}&to=${to}` : null);
    const prior = useServerJson<{priorVisits: Record<string, string>}>(remote ? `/api/reservations/summary?${priorParams}` : null);

    return useMemo(() => {
        if (!remote) {
            return {reservationMap: storeMap, priorVisitDates: getPriorVisitDates(Object.values(storeMap).flat(), from, assigneeId, mode), loading: false};
        }
        if (!range || !prior) return {reservationMap: EMPTY_MAP, priorVisitDates: EMPTY_PRIOR, loading: true};
        return {
            reservationMap: groupByDate(range.reservations),
            priorVisitDates: new Map(Object.entries(prior.priorVisits).map(([id, date]) => [Number(id), date])),
            loading: false,
        };
    }, [remote, range, prior, storeMap, from, assigneeId, mode]);
}

const EMPTY_YEAR: YearMonthSummary[] = summarizeYear([], 0, null);

/**
 * 연 보기 달별(0=1월) 건수·매출. 서버 모드는 `GET /api/reservations/summary?year=`(받기 전·실패면 빈 칸), 게스트는 로컬 맵으로 같은 계산.
 */
export function useYearSummary(year: number, assigneeId: number | null): YearMonthSummary[] {
    const remote = !shouldUseLocalDb();
    const storeMap = useCalendarStore((s) => (remote ? EMPTY_MAP : s.reservationMap));
    const params = new URLSearchParams({year: String(year)});
    if (assigneeId != null) params.set('assigneeId', String(assigneeId));
    // year 0 = 스토어 초기값
    const server = useServerJson<{months: YearMonthSummary[]}>(remote && year ? `/api/reservations/summary?${params}` : null);

    return useMemo(
        () => (remote ? server?.months ?? EMPTY_YEAR : summarizeYear(Object.values(storeMap).flat(), year, assigneeId)),
        [remote, server, storeMap, year, assigneeId],
    );
}
