import {resolveServerValue, type ServerValue} from '../loading/serverValue';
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

/** 고객별 서버 목록 받기 결과. `rows` 가 없고 `failed` 면 처음 받기부터 실패했다. */
export type FetchedCustomerReservations = {rows?: readonly Reservation[]; failed?: boolean};

/**
 * 고객 화면이 그릴 고객별 예약. 서버 모드(`remote`)는 받기 전이면 `loading`, 처음 받기부터 실패면 `error` —
 * 받아 둔 달 일부로 그리면 '예약 내역 (0)'·'(1)' 처럼 틀린 숫자가 보인다. 게스트는 맵이 전부라 바로 낸다.
 */
export function customerReservationsResult(
    customerIds: readonly number[],
    fetched: ReadonlyMap<number, FetchedCustomerReservations>,
    remote: boolean,
    loaded: ReservationMap,
    loadedIds: ReadonlySet<number> = loadedReservationIds(loaded),
): Record<number, ServerValue<Reservation[]>> {
    const result: Record<number, ServerValue<Reservation[]>> = {};
    for (const id of customerIds) {
        const entry = fetched.get(id);
        result[id] = resolveServerValue(
            remote,
            entry?.rows && overlayCustomerReservations(id, entry.rows, loaded, loadedIds),
            entry?.failed ?? false,
            () => overlayCustomerReservations(id, [], loaded, loadedIds),
        );
    }
    return result;
}
