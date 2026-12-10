import {useEffect, useState} from 'react';

import {useCalendarStore} from '../store/calendarStore';
import {useReservationsSettledTick} from './useCustomerReservations';

/**
 * `url` 의 JSON. 화면 예약 맵이 바뀌면 저장이 끝난 뒤 다시 받는다. `url` 이 null(게스트 등)이면 받지 않는다.
 * 지금 `url` 로 받은 값만 돌려준다 — 받기 전·실패·다른 url 의 응답이면 null.
 */
export function useServerJson<T>(url: string | null): T | null {
    const reservationMap = useCalendarStore((s) => s.reservationMap);
    const tick = useReservationsSettledTick(reservationMap, url !== null);
    const [loaded, setLoaded] = useState<{url: string; data: T} | null>(null);

    useEffect(() => {
        if (url === null) return;
        let cancelled = false;
        fetch(url)
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const data = await response.json() as T;
                if (!cancelled) setLoaded({url, data});
            })
            .catch((error) => console.warn('[server-json] 조회 실패:', url, error));
        return () => { cancelled = true; };
    }, [url, tick]);

    return url !== null && loaded?.url === url ? loaded.data : null;
}
