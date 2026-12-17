import {useMemo} from 'react';

import {shouldUseLocalDb} from '../lib/local-db';
import {useCalendarStore} from '../store/calendarStore';
import {resolveServerValue, type ServerValue} from '../features/loading/serverValue';
import {groupByDate, type Reservation, type ReservationMap} from '../features/reservations/model';
import {getPriorVisitDates, type RevenueFilterMode} from '../features/reservations/revenueStats';
import {summarizeYear, type YearMonthSummary} from '../features/reservations/revenueSummary';
import {useServerJson} from './useServerJson';

interface RevenueData {
    /** 기간 예약(서버 모드) 또는 스토어 맵(게스트). 기간 밖 날짜로 계산하지 않는다. */
    reservationMap: ReservationMap;
    /** 고객별 기간 시작 전 마지막 매출 대상 방문일 — 신규/재방문 판정 */
    priorVisitDates: ReadonlyMap<number, string>;
}

const EMPTY_MAP: ReservationMap = {};

/**
 * 매출 화면 예약. 서버 모드는 `GET /api/reservations?from=&to=` 와 `/api/reservations/summary?priorVisitsBefore=` 로 받아
 * 화면 안에서만 들고 있는다(달력 맵에 섞으면 1년치가 쌓인다). 맵이 바뀌면 저장이 끝난 뒤 다시 받는다.
 * 둘 다 받아야 `ready`, 어느 하나라도 받은 값 없이 실패면 `error`. 서버 모드의 스토어 맵은 받은 달만이라 계산에 쓰지 않는다.
 * 게스트는 로컬 전체 맵이 전부라 받지 않는다.
 */
export function useRevenueReservations(
    from: string, to: string, assigneeId: number | null, mode: RevenueFilterMode,
): {state: ServerValue<RevenueData>; retry: () => void} {
    const remote = !shouldUseLocalDb();
    const storeMap = useCalendarStore((s) => (remote ? EMPTY_MAP : s.reservationMap));
    const priorParams = new URLSearchParams({priorVisitsBefore: from, to, mode});
    if (assigneeId != null) priorParams.set('assigneeId', String(assigneeId));

    const range = useServerJson<{reservations: Reservation[]}>(remote ? `/api/reservations?from=${from}&to=${to}` : null);
    const prior = useServerJson<{priorVisits: Record<string, string>}>(remote ? `/api/reservations/summary?${priorParams}` : null);

    const state = useMemo(() => resolveServerValue<RevenueData>(
        remote,
        range.data && prior.data && {
            reservationMap: groupByDate(range.data.reservations),
            priorVisitDates: new Map(Object.entries(prior.data.priorVisits).map(([id, date]) => [Number(id), date])),
        },
        range.failed || prior.failed,
        () => ({reservationMap: storeMap, priorVisitDates: getPriorVisitDates(Object.values(storeMap).flat(), from, assigneeId, mode)}),
    ), [remote, range.data, range.failed, prior.data, prior.failed, storeMap, from, assigneeId, mode]);

    const {retry: retryRange} = range;
    const {retry: retryPrior} = prior;
    const retry = useMemo(() => () => { retryRange(); retryPrior(); }, [retryRange, retryPrior]);
    return {state, retry};
}

/**
 * 연 보기 달별(0=1월) 건수·매출. 서버 모드는 `GET /api/reservations/summary?year=`, 게스트는 로컬 맵으로 같은 계산.
 */
export function useYearSummary(year: number, assigneeId: number | null): {state: ServerValue<YearMonthSummary[]>; retry: () => void} {
    const remote = !shouldUseLocalDb();
    const storeMap = useCalendarStore((s) => (remote ? EMPTY_MAP : s.reservationMap));
    const params = new URLSearchParams({year: String(year)});
    if (assigneeId != null) params.set('assigneeId', String(assigneeId));
    // year 0 = 스토어 초기값
    const server = useServerJson<{months: YearMonthSummary[]}>(remote && year ? `/api/reservations/summary?${params}` : null);

    const state = useMemo(
        () => resolveServerValue(remote, server.data?.months, server.failed, () => summarizeYear(Object.values(storeMap).flat(), year, assigneeId)),
        [remote, server.data, server.failed, storeMap, year, assigneeId],
    );
    return {state, retry: server.retry};
}
