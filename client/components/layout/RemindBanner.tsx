import {useState} from 'react';

import styled from 'styled-components';

import {useCalendarStore} from '../../store/calendarStore';
import {localTodayKey} from '../../utils/reservations';
import {useRemindAlert, type RemindAlertKind} from '../../hooks/useRemindAlert';
import {morningAlertLabel, remindAlertLabel} from '../../features/messages/remindList';

// 닫음은 종류별로 따로(전날 것을 닫아도 아침 것은 뜬다). 끄는 곳 안내는 한 번만
const BANNER = {
    eve: {dismissedKey: 'tas.remindBanner.dismissedOn', name: '전날 안내 알림', label: remindAlertLabel},
    morning: {dismissedKey: 'tas.morningBanner.dismissedOn', name: '당일 아침 안내 알림', label: morningAlertLabel},
} as const;
const HINT_SEEN_KEY = 'tas.remindBanner.hintSeen';

/**
 * 달력 위 한 줄. 전날: "내일 예약 N건, 안내 보내기 ›", 아침: "오늘 예약 중 안내 안 한 N건, 안내 보내기 ›".
 * 설정 시각 이후, 안 보낸 대상이 있을 때만. 닫으면 그날(기기 날짜)은 다시 안 뜬다. 알림 종의 같은 항목은 닫아도 남는다.
 */
export function RemindBanner({kind}: {kind: RemindAlertKind}) {
    const {dismissedKey, name, label} = BANNER[kind];
    const {date, total, sent, show} = useRemindAlert(kind);
    const openNoticeList = useCalendarStore((s) => s.openNoticeList);
    // 첫 렌더는 show=false(시각을 마운트 뒤에 잡는다)라 여기서 localStorage 를 읽어도 서버 렌더와 어긋나지 않는다
    const [seen, setSeen] = useState(() => (typeof window === 'undefined'
        ? {dismissedOn: null as string | null, hintSeen: true}
        : {dismissedOn: localStorage.getItem(dismissedKey), hintSeen: localStorage.getItem(HINT_SEEN_KEY) === '1'}));

    if (!show || seen.dismissedOn === localTodayKey()) return null;

    // 기본 켜짐이라 처음 한 번은 끄는 곳을 알린다(닫거나 열면 다음부턴 안 보인다)
    const markHintSeen = () => localStorage.setItem(HINT_SEEN_KEY, '1');
    const dismiss = () => {
        const today = localTodayKey();
        localStorage.setItem(dismissedKey, today);
        markHintSeen();
        setSeen({dismissedOn: today, hintSeen: true});
    };

    return (
        <StyledBanner role="region" aria-label={name}>
            <StyledOpen type="button" onClick={() => { markHintSeen(); openNoticeList(date); }}>
                <span>
                    {label({total, sent})}
                    {!seen.hintSeen && <StyledHint>설정에서 끌 수 있어요</StyledHint>}
                </span>
            </StyledOpen>
            <StyledClose type="button" aria-label="오늘은 그만 보기" onClick={dismiss}>✕</StyledClose>
        </StyledBanner>
    );
}

const StyledHint = styled.span`
    display: block;
    font-weight: 400;
    color: var(--dark-gray-color2);
`;

// 전날·아침 배너가 함께 뜨면 끄는 곳 안내는 위 하나만
const StyledBanner = styled.div`
    display: flex;
    align-items: stretch;
    margin: 4px;
    border: 1px solid var(--brand-color-border);
    border-radius: var(--radius-lg);
    background: var(--brand-color-bg);
    color: var(--brand-color);

    & + & ${StyledHint} {
        display: none;
    }
`;

const StyledOpen = styled.button`
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 8px 14px;
    border: none;
    background: none;
    color: inherit;
    font-size: var(--small-font);
    font-weight: 600;
    text-align: left;
`;

const StyledClose = styled.button`
    flex-shrink: 0;
    min-width: 44px;
    border: none;
    background: none;
    color: var(--dark-gray-color);
    font-size: var(--small-font);
`;
