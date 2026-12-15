import {useEffect, useState} from 'react';

import {ensureDateMonths, useCalendarStore} from '../store/calendarStore';
import {localTodayKey} from '../utils/reservations';
import {addDaysToKey, morningTargets, remindProgress, remindTargets, shouldAlertRemind} from '../features/messages/remindList';

/** eve = 전날 저녁(내일 예약), morning = 당일 아침(오늘 시작 전 예약) */
export type RemindAlertKind = 'eve' | 'morning';

/**
 * 안내 알림(배너·알림 종): 설정 시각 이후, 안내 안 보낸 예약이 있을 때 show.
 * 그 날이 맵에 없는 달이면 받는다(맵은 받은 달만). 분 경계마다 다시 센다(아침은 시작한 예약이 빠진다).
 */
export function useRemindAlert(kind: RemindAlertKind): {date: string; total: number; sent: number; show: boolean} {
    const alert = useCalendarStore((s) => s.noticeAlerts[kind]);
    // 서버 렌더와 어긋나지 않게 마운트 뒤에 시각을 잡는다. null = 아직 마운트 전
    const [now, setNow] = useState<Date | null>(null);
    // 분 경계(:00초)마다 다시 센다: 10:00 예약이 10:00 에 바로 빠지게(목록과 어긋나지 않게)
    useEffect(() => {
        let id: ReturnType<typeof setTimeout>;
        const tick = () => {
            setNow(new Date());
            id = setTimeout(tick, 60_000 - (Date.now() % 60_000));
        };
        id = setTimeout(tick, 0);
        return () => clearTimeout(id);
    }, []);

    const date = now ? addDaysToKey(localTodayKey(now), kind === 'eve' ? 1 : 0) : '';
    const reservations = useCalendarStore((s) => (date ? s.reservationMap[date] : undefined));
    const customerMap = useCalendarStore((s) => s.customerMap);

    // 서버 모드에서 그 날 달이 맵에 없으면 받는다. 첫 달 받기가 시작된 뒤에만(게스트는 맵 전체라 loadedMonths 가 비어 있다),
    // 재조회(탭 복귀·네이버 동기화)가 받은 달을 비우면 다시 받는다
    const needMonth = useCalendarStore((s) => !!date && s.loadedMonths.length > 0 && !s.loadedMonths.includes(date.slice(0, 7)));
    useEffect(() => {
        if (needMonth && alert.enabled) ensureDateMonths([date]).catch(() => {}); // 못 받으면 배너를 안 띄울 뿐, 다음 재조회 때 다시
    }, [needMonth, date, alert.enabled]);

    const targets = kind === 'eve' || !now
        ? remindTargets(reservations, customerMap)
        : morningTargets(reservations, customerMap, now);
    const progress = remindProgress(targets);
    return {date, ...progress, show: !!now && shouldAlertRemind(alert, now, progress)};
}
