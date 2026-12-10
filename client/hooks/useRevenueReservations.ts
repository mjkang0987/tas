import {useEffect, useMemo, useState} from 'react';

import {shouldUseLocalDb} from '../lib/local-db';
import {useCalendarStore} from '../store/calendarStore';
import {groupByDate, type Reservation, type ReservationMap} from '../utils/reservations';
import {getPriorVisitDates, type RevenueFilterMode} from '../utils/revenue';
import {useReservationsSettledTick} from './useCustomerReservations';

interface RevenueReservations {
    /** 기간 예약(서버 모드) 또는 스토어 맵(게스트·받기 전·실패). 기간 밖 날짜로 계산하지 않는다. */
    reservationMap: ReservationMap;
    /** 고객별 기간 시작 전 마지막 매출 대상 방문일 — 신규/재방문 판정 */
    priorVisitDates: ReadonlyMap<number, string>;
}

/**
 * 매출 화면 예약. 서버 모드는 `GET /api/reservations?from=&to=` 와 `/api/reservations/summary?priorVisitsBefore=` 로 받아
 * 화면 안에서만 들고 있는다(달력 맵에 섞으면 1년치가 쌓인다). 맵이 바뀌면 저장이 끝난 뒤 다시 받는다.
 * 게스트는 로컬 전체 맵이 전부라 받지 않는다.
 * shortcut: 받기 전·실패 시엔 스토어 맵으로 계산한다 — 맵이 전부인 지금은 같은 값. 9번(맵이 보고 있는 달만)에서 로딩 표시로 바꿀 것.
 */
export function useRevenueReservations(from: string, to: string, assigneeId: number | null, mode: RevenueFilterMode): RevenueReservations {
    const storeMap = useCalendarStore((s) => s.reservationMap);
    const remote = !shouldUseLocalDb();
    const tick = useReservationsSettledTick(storeMap, remote);

    const rangeKey = `${from}~${to}`;
    const priorKey = `${rangeKey}~${assigneeId}~${mode}`;
    const [range, setRange] = useState<{key: string; map: ReservationMap} | null>(null);
    const [prior, setPrior] = useState<{key: string; dates: ReadonlyMap<number, string>} | null>(null);

    useEffect(() => {
        if (!remote) return;
        let cancelled = false;
        fetch(`/api/reservations?from=${from}&to=${to}`)
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const data = await response.json() as {reservations: Reservation[]};
                if (!cancelled) setRange({key: rangeKey, map: groupByDate(data.reservations)});
            })
            .catch((error) => console.warn('[revenue] 기간 예약 조회 실패:', error));
        return () => { cancelled = true; };
    }, [remote, from, to, rangeKey, tick]);

    useEffect(() => {
        if (!remote) return;
        let cancelled = false;
        const params = new URLSearchParams({priorVisitsBefore: from, to, mode});
        if (assigneeId != null) params.set('assigneeId', String(assigneeId));
        fetch(`/api/reservations/summary?${params}`)
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const data = await response.json() as {priorVisits: Record<string, string>};
                if (!cancelled) setPrior({key: priorKey, dates: new Map(Object.entries(data.priorVisits).map(([id, date]) => [Number(id), date]))});
            })
            .catch((error) => console.warn('[revenue] 이전 방문일 조회 실패:', error));
        return () => { cancelled = true; };
    }, [remote, from, to, assigneeId, mode, priorKey, tick]);

    const serverReady = remote && range?.key === rangeKey && prior?.key === priorKey;
    const localPrior = useMemo(
        () => (serverReady ? null : getPriorVisitDates(Object.values(storeMap).flat(), from, assigneeId, mode)),
        [serverReady, storeMap, from, assigneeId, mode],
    );

    return remote && range?.key === rangeKey && prior?.key === priorKey
        ? {reservationMap: range.map, priorVisitDates: prior.dates}
        : {reservationMap: storeMap, priorVisitDates: localPrior ?? new Map()};
}
