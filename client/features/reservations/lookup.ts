import type {Reservation, ReservationHistoryEntry, ReservationMap} from './model';

export function findReservationInMap(map: ReservationMap, id: number): Reservation | null {
    for (const items of Object.values(map)) {
        const found = items.find((r) => r.id === id);
        if (found) return found;
    }
    return null;
}

/**
 * 맵에 그 번호가 없을 때만 넣는다 — 있으면 맵 값이 이긴다(저장 전 낙관적 변경을 서버 값으로 덮지 않게).
 * 바뀐 게 없으면 같은 맵을 돌려준다(구독 화면이 다시 그려지지 않게).
 */
export function withReservation(map: ReservationMap, reservation: Reservation): ReservationMap {
    if (findReservationInMap(map, reservation.id)) return map;
    return {...map, [reservation.date]: [...(map[reservation.date] ?? []), reservation]};
}

/**
 * 맵에 같은 날짜·같은 번호로 있는 예약만 새 값으로 갈아끼운다 — 안 불러온 예약은 넣지 않는다(맵을 불러온 범위로 둔다).
 * 바뀐 게 없으면 같은 맵을 돌려준다.
 */
export function withReplacedReservations(map: ReservationMap, replacements: readonly Reservation[]): ReservationMap {
    let next: ReservationMap | null = null;
    for (const item of replacements) {
        const list = (next ?? map)[item.date];
        if (!list?.some((r) => r.id === item.id)) continue;
        next ??= {...map};
        next[item.date] = list.map((r) => (r.id === item.id ? item : r));
    }
    return next ?? map;
}

/**
 * 예약 상세의 이력 = 서버에서 받은 그 예약 이력 + 요청을 보낸 뒤 이 화면에서 생긴 이력(스토어, 낙관적).
 * 아직 못 받았으면(`server` null) 스토어 이력만 — 게스트·실패도 같다.
 * 요청 직후 저장이 끝난 이력은 잠깐 두 번 보일 수 있다 — 저장이 끝나면 다시 받아 `since` 가 당겨지며 사라진다.
 */
export function mergeReservationHistory(
    reservationId: number,
    server: readonly ReservationHistoryEntry[] | null,
    since: number,
    local: readonly ReservationHistoryEntry[],
): ReservationHistoryEntry[] {
    const mine = local.filter((h) => h.reservationId === reservationId);
    if (!server) return mine;
    return [...server, ...mine.filter((h) => Date.parse(h.timestamp) >= since)];
}
