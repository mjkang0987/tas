import {useEffect, useMemo, useState} from 'react';

import {useRouter} from 'next/router';

import styled from 'styled-components';

import {
    isTodayValue,
    ViewType,
} from '../../../utils/constants';

import {useCalendarStore} from '../../../store/calendarStore';

import {setRouter} from '../../../utils/router';

import {summarizeYear, type YearMonthSummary} from '../../../features/reservations/revenueSummary';
import {formatPrice} from '../../../utils/services';
import {shouldUseLocalDb} from '../../../lib/local-db';
import {useReservationsSettledTick} from '../../../hooks/useCustomerReservations';

import {Num} from './Num';

export const Year = () => {
    const router = useRouter();
    const today = useCalendarStore((s) => s.today);
    const currValue = useCalendarStore((s) => s.target);
    const setCurr = useCalendarStore((s) => s.setTargetFromDate);
    const setView = useCalendarStore((s) => s.setView);
    const reservationMap = useCalendarStore((s) => s.reservationMap);
    const calendarAssigneeId = useCalendarStore((s) => s.calendarAssigneeId);
    const setReservationListFilter = useCalendarStore((s) => s.setReservationListFilter);
    const reservationListFilter = useCalendarStore((s) => s.reservationListFilter);

    const {fullYear} = currValue;

    const months = Array.from({length: 12}, (_, index) => index);

    const remote = !shouldUseLocalDb();
    const assigneeId = calendarAssigneeId ?? null;
    const summaryKey = `${fullYear}~${assigneeId}`;
    const tick = useReservationsSettledTick(reservationMap, remote);
    const [server, setServer] = useState<{key: string; months: YearMonthSummary[]} | null>(null);

    // 서버 모드는 GET /api/reservations/summary?year= (맵이 바뀌면 저장이 끝난 뒤 다시). 게스트는 로컬 맵으로 같은 계산.
    useEffect(() => {
        if (!remote || !fullYear) return;   // 스토어 초기값 0
        let cancelled = false;
        const params = new URLSearchParams({year: String(fullYear)});
        if (assigneeId != null) params.set('assigneeId', String(assigneeId));
        fetch(`/api/reservations/summary?${params}`)
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const data = await response.json() as {months: YearMonthSummary[]};
                if (!cancelled) setServer({key: summaryKey, months: data.months});
            })
            .catch((error) => console.warn('[year] 연 요약 조회 실패:', error));
        return () => { cancelled = true; };
    }, [remote, fullYear, assigneeId, summaryKey, tick]);

    // shortcut: 받기 전·실패 시엔 스토어 맵으로 계산 — 맵이 전부인 지금은 같은 값. 9번에서 로딩 표시로 바꿀 것.
    const serverMonths = remote && server?.key === summaryKey ? server.months : null;
    const localMonths = useMemo(
        () => (serverMonths ? null : summarizeYear(Object.values(reservationMap).flat(), fullYear, assigneeId)),
        [serverMonths, reservationMap, fullYear, assigneeId],
    );
    const monthly = serverMonths ?? localMonths ?? [];

    return (<StyledYear>
        {today && months.map((m) =>
            <StyledMonth key={`${fullYear}_${m}`}
                         $active={reservationListFilter?.type === 'month' && reservationListFilter.year === fullYear && reservationListFilter.month === m}>
                <StyledMonthHeader>
                    {/* 숫자는 오른쪽 목록만 바꾼다 — 월 뷰와 같은 규칙이다.
                        달력으로 넘어가는 건 아래 '자세히' 버튼이 맡는다. 한 칸에서 어디를
                        누르느냐로 화면이 통째로 바뀌기도 하고 목록만 바뀌기도 하면 예측이 안 된다. */}
                    <Num onClick={() => setReservationListFilter({type: 'month', year: fullYear, month: m})}
                         isToday={isTodayValue(today, +fullYear, m, today.getDate())}
                         isSelected={reservationListFilter?.type === 'month' && reservationListFilter.year === fullYear && reservationListFilter.month === m}>{m + 1}</Num>
                </StyledMonthHeader>
                {(monthly[m]?.count ?? 0) > 0 && (
                    <StyledMonthSummary type="button"
                                        aria-label={`${m + 1}월 예약 ${monthly[m].count}건 보기`}
                                        onClick={() => setReservationListFilter({type: 'month', year: fullYear, month: m})}>
                        <StyledMonthCount>{monthly[m].count}건</StyledMonthCount>
                        <StyledMonthRevenue>{formatPrice(monthly[m].revenue)}</StyledMonthRevenue>
                    </StyledMonthSummary>
                )}
                <StyledMonthDetail type="button"
                                   aria-label={`${m + 1}월 달력 보기`}
                                   onClick={() => {
                                       const monthDate = new Date(fullYear, m, 1);
                                       setCurr(monthDate);
                                       setView({type: ViewType.Month});
                                       setRouter({
                                           type: ViewType.Month,
                                           year: monthDate.getFullYear(),
                                           month: monthDate.getMonth() + 1,
                                           date: 1,
                                           router,
                                       });
                                   }}>자세히</StyledMonthDetail>
            </StyledMonth>
        )}
    </StyledYear>);
};

/* 그 달 달력으로 넘어가는 자리. 칸 아래에 붙여 숫자(목록 전환)와 역할을 가른다.
   높이 24px 는 터치 타깃 최소치(WCAG 2.5.8)다. */
const StyledMonthDetail = styled.button`
    margin-top: auto;
    padding: 4px 8px;
    min-height: 24px;
    border: none;
    border-radius: var(--chip-radius);
    background: none;
    color: var(--dark-gray-color2);
    font-size: var(--tiny-font);

    @media (hover: hover) and (pointer: fine) {
        &:hover {
            background-color: var(--black-color-10);
            color: var(--brand-color);
        }
    }
`;

/* 월 칸 요약 — 건수 + 매출. iOS 연 뷰(monthlySummaries)와 같은 구성이다. */
const StyledMonthSummary = styled.button`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 0;
    border: none;
    background: none;
`;

const StyledMonthCount = styled.span`
    color: var(--brand-color);
    font-size: var(--tiny-font);
    font-weight: 600;
`;

const StyledMonthRevenue = styled.span`
    color: var(--dark-gray-color2);
    font-size: var(--tiny-font);
`;

const StyledYear = styled.ul`
    display: grid;
    /* 한 줄에 4개월씩 3줄. */
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(3, 1fr);
    width: 100%;
    height: 100%;

    /* 모바일은 칸에 카드 몇 장뿐이라 화면을 꽉 채울 이유가 없다. 내용 높이로 줄여
       위로 붙이고, 남는 자리는 아래 예약 목록이 쓴다(월 뷰 MonthWrap 과 같은 처리). */
    @media (max-width: 640px) {
        flex: 0 0 auto;
        height: auto;
        grid-template-rows: repeat(3, minmax(56px, auto));
    }
    gap: 5px;
    padding: 5px;
    box-sizing: border-box;
`;

const StyledMonthHeader = styled.div`
    display: flex;
    align-items: center;
    /* 예약추가 버튼을 걷고 숫자만 남았다 — space-between 이면 왼쪽으로 밀린다(월 뷰와 동일). */
    justify-content: center;
    width: 100%;
    padding: 0 4px;
    box-sizing: border-box;
`;

const StyledMonth = styled.li<{ $active: boolean }>`
    /* 목록이 열린 달. 선택 표시는 숫자 원(Num)이 맡고, 데스크톱만 바탕을 옅게 깐다(월 뷰와 동일). */
    ${props => props.$active && `
    @media (min-width: 641px) {
        background-color: var(--brand-color-bg);
    }
    `}
    overflow-y: auto;
    overscroll-behavior: auto;
    display: flex;
    flex-direction: column;
    align-self: stretch;
    align-items: center;
    position: relative;
    padding: 3px;
    box-sizing: border-box;
    border-radius: 5px;
    background-color: var(--black-color-10);
    text-align: center;
`;
