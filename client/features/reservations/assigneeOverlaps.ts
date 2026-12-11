// 같은 날 같은 담당자의 시간이 겹치는 예약 쌍(네이버 중복예약 감지). 취소·노쇼와 담당자 미지정은 빼고 본다.
import type {Reservation} from './model';

export interface AssigneeOverlap {
    /** 네이버 예약이 있으면 그쪽(새로 들어온 쪽), 둘 다 아니거나 둘 다면 번호가 작은 쪽 */
    newReservation: Reservation;
    existingReservation: Reservation;
}

/** 키는 `${newReservation.id}-${existingReservation.id}` — 알림·해결 기록이 이 키로 묶인다. */
export function detectAssigneeOverlaps(reservations: readonly Reservation[]): AssigneeOverlap[] {
    const byDate = new Map<string, Reservation[]>();
    for (const r of reservations) {
        if (r.status === 'cancelled' || r.status === 'noshow') continue;
        const list = byDate.get(r.date);
        if (list) list.push(r);
        else byDate.set(r.date, [r]);
    }

    const overlaps: AssigneeOverlap[] = [];
    for (const active of byDate.values()) {
        for (const a of active) {
            for (const b of active) {
                if (a.id >= b.id) continue;
                if (a.assigneeId == null || a.assigneeId !== b.assigneeId) continue;
                if (a.startTime >= b.endTime || a.endTime <= b.startTime) continue;
                const newRes = a.naverBookingId ? a : b.naverBookingId ? b : a;
                overlaps.push({newReservation: newRes, existingReservation: newRes === a ? b : a});
            }
        }
    }
    return overlaps;
}

/**
 * 미해결 겹침 알림(키 `${새}-${기존}`, 날짜)이 이제 해소됐는가.
 * 오늘 이후는 감지(`detectedKeys`)에 없으면 해소. 오늘 전은 감지 범위 밖이라, 불러온 예약에서 한쪽이 취소·노쇼로
 * 확인될 때(`resolvedIds`)만 해소 — 안 불러온 예약은 모르므로 그대로 둔다.
 */
export function isOverlapGone(
    key: string,
    date: string,
    today: string,
    detectedKeys: ReadonlySet<string>,
    resolvedIds: ReadonlySet<number>,
): boolean {
    if (date >= today) return !detectedKeys.has(key);
    return key.split('-').map(Number).some((id) => resolvedIds.has(id));
}
