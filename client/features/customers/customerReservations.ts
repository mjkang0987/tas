import type {Reservation, ReservationMap} from '../reservations/model';

/**
 * 한 고객의 예약 = 화면에 불러온 예약(맵) 중 그 고객 것 + 서버 목록 중 맵에 **아예 없는** 예약.
 *
 * 맵에 있는 예약은 맵 값이 이긴다 — 저장 전 낙관적 변경(상태·고객 변경 포함)이 바로 보여야 한다.
 * 그래서 제외 기준은 이 고객 것만이 아니라 맵 전체 번호다(다른 고객으로 옮긴 예약이 서버 목록에 남아 다시 붙지 않게).
 * 맵이 전부일 땐 결과가 맵만 본 것과 같고, 맵이 일부일 땐 안 불러온 달을 서버 목록이 채운다.
 */
export function overlayCustomerReservations(
    customerId: number,
    server: readonly Reservation[],
    loaded: ReservationMap,
    loadedIds: ReadonlySet<number> = loadedReservationIds(loaded),
): Reservation[] {
    const result: Reservation[] = [];
    for (const items of Object.values(loaded)) {
        for (const r of items) if (r.customerId === customerId) result.push(r);
    }
    for (const r of server) if (!loadedIds.has(r.id)) result.push(r);
    return result;
}

export function loadedReservationIds(loaded: ReservationMap): Set<number> {
    const ids = new Set<number>();
    for (const items of Object.values(loaded)) for (const r of items) ids.add(r.id);
    return ids;
}

/**
 * 고객 화면이 그릴 고객별 예약. 서버 모드(`remote`)에서 아직 받지 않은 고객은 결과에 넣지 않는다(undefined = 불러오는 중).
 * 받아 둔 달 일부로 그리면 '예약 내역 (0)'·'(1)' 이 먼저 보였다가 바뀐다. 게스트는 맵이 전부라 바로 낸다.
 */
export function customerReservationsResult(
    customerIds: readonly number[],
    fetched: ReadonlyMap<number, {rows: readonly Reservation[]}>,
    remote: boolean,
    loaded: ReservationMap,
    loadedIds: ReadonlySet<number> = loadedReservationIds(loaded),
): Partial<Record<number, Reservation[]>> {
    const result: Partial<Record<number, Reservation[]>> = {};
    for (const id of customerIds) {
        const rows = fetched.get(id)?.rows;
        if (remote && !rows) continue;
        result[id] = overlayCustomerReservations(id, rows ?? [], loaded, loadedIds);
    }
    return result;
}
