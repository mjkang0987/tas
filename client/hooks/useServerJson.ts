import {useCallback, useEffect, useState} from 'react';

import {useReservationsSettledTick} from './useCustomerReservations';

export interface ServerJson<T> {
    /** 지금 `url` 로 받은 값. 받기 전·다른 url 의 응답이면 undefined. 다시 받다 실패해도 받은 값은 둔다. */
    data: T | undefined;
    /** 지금 `url` 의 마지막 받기가 실패했다. */
    failed: boolean;
    /** 실패한 받기를 다시 한다(그동안 `failed` 는 내린다). */
    retry: () => void;
}

/**
 * `url` 의 JSON. 화면 예약 맵이 바뀌면 저장이 끝난 뒤 다시 받는다. `url` 이 null(게스트 등)이면 받지 않는다.
 * 화면 상태 판정은 `resolveServerValue` 로 한다.
 */
export function useServerJson<T>(url: string | null): ServerJson<T> {
    const tick = useReservationsSettledTick(url !== null);
    const [attempt, setAttempt] = useState(0);
    const [loaded, setLoaded] = useState<{url: string; data: T} | null>(null);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);

    useEffect(() => {
        if (url === null) return;
        let cancelled = false;
        fetch(url)
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const data = await response.json() as T;
                if (cancelled) return;
                setLoaded({url, data});
                setFailedUrl(null);
            })
            .catch((error) => {
                console.warn('[server-json] 조회 실패:', url, error);
                if (!cancelled) setFailedUrl(url);
            });
        return () => { cancelled = true; };
    }, [url, tick, attempt]);

    const retry = useCallback(() => {
        setFailedUrl(null);
        setAttempt((n) => n + 1);
    }, []);

    return {
        data: url !== null && loaded?.url === url ? loaded.data : undefined,
        failed: url !== null && failedUrl === url,
        retry,
    };
}
