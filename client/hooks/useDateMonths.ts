import {useEffect, useState} from 'react';

import {ensureDateMonths, useCalendarStore} from '../store/calendarStore';
import {shouldUseLocalDb} from '../features/local-db/storage';
import {monthsLoaded} from '../features/loading/monthsLoaded';
import {resolveServerValue, type ServerValue} from '../features/loading/serverValue';

/**
 * 그 날짜들의 달을 받는다(서버 모드). 받기 전 `loading`, 못 받으면 `error`(+ `retry`), 받았으면 `ready`.
 * 맵은 받은 달만 들고 있어, 단건 조회로 들어온 예약 하나로 센 숫자가 맞는 숫자처럼 보이면 안 된다.
 * 한 번 받은 뒤엔 재조회(탭 복귀·동기화)가 `loadedMonths` 를 비워도 `ready` 를 둔다 — 맵엔 그동안 옛 전체 값이 있다.
 * 게스트는 바로 `ready`. `enabled` 가 false 면 받지 않는다(`loading` 으로 남는다).
 */
export function useDateMonths(dateKeys: readonly string[], enabled = true): {status: ServerValue<true>['status']; retry: () => void} {
    const key = dateKeys.join(',');
    const local = shouldUseLocalDb();
    const loaded = useCalendarStore((s) => monthsLoaded(s.loadedMonths, dateKeys));
    const [seenKey, setSeenKey] = useState('');
    if (loaded && seenKey !== key) setSeenKey(key);
    const [failedKey, setFailedKey] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (local || loaded || !enabled || !key) return;
        let alive = true;
        ensureDateMonths(key.split(',')).catch(() => {
            if (alive) setFailedKey(key);
        });
        return () => {
            alive = false;
        };
    }, [key, local, loaded, enabled, attempt]);

    const fetched = loaded || seenKey === key ? true : undefined;
    return {
        status: resolveServerValue(!local, fetched, failedKey === key, () => true as const).status,
        retry: () => {
            setFailedKey(null);
            setAttempt((n) => n + 1);
        },
    };
}
