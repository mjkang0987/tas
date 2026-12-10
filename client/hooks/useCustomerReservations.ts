import {useEffect, useMemo, useRef, useState} from 'react';

import {loadedReservationIds, overlayCustomerReservations} from '../features/customers/customerReservations';
import type {CustomerAggregate} from '../features/customers/aggregate';
import {shouldUseLocalDb} from '../lib/local-db';
import {reservationSavesSettled, useCalendarStore} from '../store/calendarStore';
import type {Reservation, ReservationMap} from '../utils/reservations';

const EMPTY_MAP: ReservationMap = {};

// 맵이 바뀌고(드래그·연속 수정) 잠깐 기다렸다 다시 받는다 — 바뀔 때마다 요청하지 않게.
const REFETCH_DELAY_MS = 300;

/**
 * 화면 예약 맵이 바뀐 뒤 대기 중인 저장이 끝나면 1씩 오른다 — 서버 목록을 다시 받을 신호.
 * 저장이 끝나기 전에 받으면 지운 예약·다른 고객으로 옮긴 예약이 서버 목록에 남는다.
 */
export function useReservationsSettledTick(reservationMap: ReservationMap, enabled: boolean): number {
    const prevMapRef = useRef(reservationMap);
    const [tick, setTick] = useState(0);

    useEffect(() => {
        if (!enabled || prevMapRef.current === reservationMap) return;
        prevMapRef.current = reservationMap;
        let cancelled = false;
        const timer = setTimeout(() => {
            void reservationSavesSettled().then(() => { if (!cancelled) setTick((n) => n + 1); });
        }, REFETCH_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [reservationMap, enabled]);

    return tick;
}

export async function fetchCustomerReservations(customerId: number): Promise<Reservation[]> {
    const response = await fetch(`/api/reservations?customerId=${customerId}`);
    if (!response.ok) throw new Error(String(response.status));
    return ((await response.json()) as {reservations: Reservation[]}).reservations;
}

/**
 * 버튼을 누른 순간 한 번 쓰는 고객별 예약(병합 기준 고객 고르기 등). 서버 모드는 고객마다 받아 화면 맵과 합친다.
 * 실패하면 맵 값만 쓴다(맵이 전부인 지금은 같은 값).
 */
export async function loadCustomerReservations(customerIds: readonly number[]): Promise<Reservation[]> {
    const server = shouldUseLocalDb()
        ? customerIds.map(() => [] as Reservation[])
        : await Promise.all(customerIds.map((id) => fetchCustomerReservations(id).catch((error) => {
            console.warn('[customer-reservations] 고객 예약 조회 실패:', error);
            return [] as Reservation[];
        })));
    const {reservationMap} = useCalendarStore.getState();
    const loadedIds = loadedReservationIds(reservationMap);
    return customerIds.flatMap((id, i) => overlayCustomerReservations(id, server[i], reservationMap, loadedIds));
}

/**
 * 고객별 예약(전 기간). 서버 모드는 `GET /api/reservations?customerId=` 로 받아 화면 맵과 합친다 — 맵에 있는 예약은 맵 값이 이긴다.
 * 받기 전·실패 시엔 맵 값만(지금은 맵이 전부라 같은 값). 게스트는 맵이 전부라 받지 않는다.
 */
export function useCustomerReservations(customerIds: readonly number[]): Record<number, Reservation[]> {
    const key = [...new Set(customerIds)].sort((a, b) => a - b).join(',');
    // 고객이 없으면(접힌 주소록 행 등) 맵을 구독하지 않는다 — 행 수천 개가 맵이 바뀔 때마다 다시 그려지지 않게.
    const reservationMap = useCalendarStore((s) => (key ? s.reservationMap : EMPTY_MAP));
    const remote = !shouldUseLocalDb();
    const tick = useReservationsSettledTick(reservationMap, remote && key !== '');

    // 고객별로 받은 tick 과 목록. 입력 중 바뀌는 후보(비슷한 고객)를 다시 받지 않게 고객 단위로 둔다.
    const [cache, setCache] = useState<ReadonlyMap<number, {tick: number; rows: Reservation[]}>>(() => new Map());
    const inflightRef = useRef(new Set<string>());

    useEffect(() => {
        if (!remote || !key) return;
        for (const id of key.split(',').map(Number)) {
            const flight = `${id}:${tick}`;
            if ((cache.get(id)?.tick ?? -1) >= tick || inflightRef.current.has(flight)) continue;
            inflightRef.current.add(flight);
            fetchCustomerReservations(id)
                .then((rows) => setCache((prev) => {
                    // 늦게 온 옛 응답이 새 목록을 덮지 않게
                    if ((prev.get(id)?.tick ?? -1) > tick) return prev;
                    return new Map(prev).set(id, {tick, rows});
                }))
                .catch((error) => console.warn('[customer-reservations] 고객 예약 조회 실패:', error))
                .finally(() => inflightRef.current.delete(flight));
        }
    }, [remote, key, tick, cache]);

    const loadedIds = useMemo(() => loadedReservationIds(reservationMap), [reservationMap]);

    return useMemo(() => {
        const result: Record<number, Reservation[]> = {};
        if (!key) return result;
        for (const id of key.split(',').map(Number)) {
            result[id] = overlayCustomerReservations(id, cache.get(id)?.rows ?? [], reservationMap, loadedIds);
        }
        return result;
    }, [key, reservationMap, loadedIds, cache]);
}

/**
 * 서버 모드 주소록 통계: `GET /api/customers/summary`(고객별 건수·최근 시술). 맵이 바뀌면 저장이 끝난 뒤 다시 받는다.
 * 받기 전·실패 시엔 null — 호출 측이 화면 맵으로 센 값을 쓴다. 게스트는 받지 않는다.
 */
export function useServerCustomerSummaries(): Record<number, CustomerAggregate> | null {
    const remote = !shouldUseLocalDb();
    const reservationMap = useCalendarStore((s) => s.reservationMap);
    const tick = useReservationsSettledTick(reservationMap, remote);
    const [summary, setSummary] = useState<Record<number, CustomerAggregate> | null>(null);

    useEffect(() => {
        if (!remote) return;
        let cancelled = false;
        fetch('/api/customers/summary')
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const data = await response.json() as {customers: Array<CustomerAggregate & {customerId: number}>};
                if (cancelled) return;
                setSummary(Object.fromEntries(data.customers.map(({customerId, ...rest}) => [customerId, rest])));
            })
            .catch((error) => console.warn('[customer-summary] 고객 집계 조회 실패:', error));
        return () => { cancelled = true; };
    }, [remote, tick]);

    return remote ? summary : null;
}
