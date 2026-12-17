import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {resolveServerValue, type ServerValue} from '../features/loading/serverValue';
import {findReservationInMap, mergeReservationHistory} from '../features/reservations/lookup';
import {shouldUseLocalDb} from '../lib/local-db';
import {reservationSavesSettled, useCalendarStore} from '../store/calendarStore';
import {useToastStore} from '../store/toastStore';
import type {Reservation, ReservationHistoryEntry} from '../utils/reservations';

type ReservationById = {reservation: Reservation; history: ReservationHistoryEntry[]};

/** `GET /api/reservations?id=` — 예약 하나와 그 이력. 없으면(404) null, 그 밖의 실패는 throw. */
export async function fetchReservationById(id: number): Promise<ReservationById | null> {
    const response = await fetch(`/api/reservations?id=${id}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(String(response.status));
    return await response.json() as ReservationById;
}

// 방금 단건 조회로 받은 이력 — 곧바로 열리는 상세가 같은 요청을 한 번 더 보내지 않게 한 번 쓰고 지운다.
const PRIMED_TTL_MS = 10_000;
const primedHistory = new Map<number, {since: number; rows: ReservationHistoryEntry[]}>();

function peekPrimedHistory(id: number) {
    const primed = primedHistory.get(id);
    return primed && Date.now() - primed.since < PRIMED_TTL_MS ? primed : null;
}

/**
 * 번호로 예약 하나 찾기(알림·적립금 이력 등). 화면 맵에 있으면 맵 값, 없으면 서버 모드에서만 단건 조회해 맵에 넣는다.
 * 못 찾으면 null, 조회 실패는 throw. 게스트는 맵이 전부라 서버에 묻지 않는다.
 */
export async function lookupReservation(id: number): Promise<Reservation | null> {
    const inMap = findReservationInMap(useCalendarStore.getState().reservationMap, id);
    if (inMap || shouldUseLocalDb()) return inMap;
    const since = Date.now();
    const found = await fetchReservationById(id);
    if (!found) return null;
    primedHistory.set(id, {since, rows: found.history});
    // 받는 사이 맵에 들어왔으면 맵 값이 이긴다
    useCalendarStore.getState().rememberReservation(found.reservation);
    return findReservationInMap(useCalendarStore.getState().reservationMap, id);
}

/** 번호로 찾은 예약을 연다(알림·적립금 이력 클릭). 못 찾거나 받지 못하면 알림 문구만. */
export async function openReservationById(id: number, onFound: (reservation: Reservation) => void): Promise<void> {
    const toast = useToastStore.getState().show;
    try {
        const reservation = await lookupReservation(id);
        if (reservation) onFound(reservation);
        else toast('예약을 찾지 못했습니다.', 'error');
    } catch {
        toast('예약을 불러오지 못했습니다.', 'error');
    }
}

/**
 * 예약 상세의 이력. 서버 모드는 열 때 그 예약 것만 `?id=` 로 받고, 이 예약 이력이 늘면(수정·취소 등) 저장이 끝난 뒤 다시 받는다.
 * `history` 는 받기 전·실패·게스트면 넘겨받은 스토어 이력(`local`), 받은 뒤 이 화면에서 생긴 이력은 스토어 값을 덧붙인다.
 * `count` 는 화면 숫자용: 서버 모드에선 받기 전 `loading`, 받은 값 없이 실패하면 `error`(스토어 이력은 일부라 세지 않는다).
 */
export function useReservationHistory(reservationId: number, local: ReservationHistoryEntry[]): {
    history: ReservationHistoryEntry[];
    count: ServerValue<number>;
    retry: () => void;
} {
    const remote = !shouldUseLocalDb();
    const localCount = useMemo(() => local.filter((h) => h.reservationId === reservationId).length, [local, reservationId]);
    // rows 가 null 이면 서버에 아직 없는 예약(404, 만드는 중) — 스토어 이력이 전부다
    const [server, setServer] = useState<{id: number; since: number; rows: ReservationHistoryEntry[] | null} | null>(() => {
        const primed = remote ? peekPrimedHistory(reservationId) : null;
        return primed && {id: reservationId, ...primed};
    });
    const [failedId, setFailedId] = useState<number | null>(null);
    const [attempt, setAttempt] = useState(0);
    // 미리 받은 이력으로 시작했으면 첫 조회를 건너뛴다(이 예약·이 이력 수일 때만)
    const skipRef = useRef(server ? `${reservationId}:${localCount}` : null);

    useEffect(() => {
        if (!remote) return;
        if (skipRef.current === `${reservationId}:${localCount}`) {
            primedHistory.delete(reservationId);
            return;
        }
        skipRef.current = null;
        let cancelled = false;
        // 저장이 끝나기 전에 받으면 방금 생긴 이력이 서버에 아직 없다
        void reservationSavesSettled().then(() => {
            if (cancelled) return;
            const since = Date.now();
            return fetchReservationById(reservationId)
                .then((found) => {
                    if (cancelled) return;
                    setServer({id: reservationId, since, rows: found ? found.history : null});
                    setFailedId(null);
                });
        }).catch((error) => {
            console.warn('[reservation-history] 예약 이력 조회 실패:', error);
            if (!cancelled) setFailedId(reservationId);
        });
        return () => { cancelled = true; };
    }, [remote, reservationId, localCount, attempt]);

    const retry = useCallback(() => {
        setFailedId(null);
        setAttempt((n) => n + 1);
    }, []);

    const fresh = server?.id === reservationId ? server : null;
    const history = useMemo(
        () => mergeReservationHistory(reservationId, fresh?.rows ?? null, fresh?.since ?? 0, local),
        [fresh, reservationId, local],
    );
    const count = resolveServerValue(remote, fresh ? history.length : undefined, failedId === reservationId, () => history.length);
    return {history, count, retry};
}
