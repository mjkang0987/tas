import {useEffect, useState} from 'react';

import {ensureDateMonths, useCalendarStore} from '../store/calendarStore';
import {localTodayKey} from '../utils/reservations';
import {addDaysToKey, remindProgress, remindTargets, shouldAlertRemind} from '../features/messages/remindList';

/**
 * 전날 안내 알림(배너·알림 종): 설정 시각 이후, 내일 안내 안 보낸 예약이 있을 때 show.
 * 내일이 다음 달이면 그 달도 받는다(맵은 받은 달만). 1분마다 다시 센다.
 */
export function useRemindAlert(): {date: string; total: number; sent: number; show: boolean} {
    const eve = useCalendarStore((s) => s.noticeAlerts.eve);
    // 서버 모드 첫 달 받기가 시작된 뒤에 내일 달을 보탠다(게스트는 맵 전체라 필요 없다)
    const monthsStarted = useCalendarStore((s) => s.loadedMonths.length > 0);
    // 서버 렌더와 어긋나지 않게 마운트 뒤에 시각을 잡는다. null = 아직 마운트 전
    const [now, setNow] = useState<Date | null>(null);
    useEffect(() => {
        const tick = () => setNow(new Date());
        const first = setTimeout(tick, 0);
        const id = setInterval(tick, 60_000);
        return () => { clearTimeout(first); clearInterval(id); };
    }, []);

    const date = now ? addDaysToKey(localTodayKey(now), 1) : '';
    const reservations = useCalendarStore((s) => (date ? s.reservationMap[date] : undefined));
    const customerMap = useCalendarStore((s) => s.customerMap);

    useEffect(() => {
        if (date && monthsStarted && eve.enabled) ensureDateMonths([date]).catch(() => {}); // 못 받으면 배너를 안 띄울 뿐
    }, [date, monthsStarted, eve.enabled]);

    const progress = remindProgress(remindTargets(reservations, customerMap));
    return {date, ...progress, show: !!now && shouldAlertRemind(eve, now, progress)};
}
