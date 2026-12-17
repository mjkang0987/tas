import {useRouter} from 'next/router';

import styled from 'styled-components';

import {
    isTodayValue,
    ViewType,
} from '../../../utils/constants';

import {useCalendarStore} from '../../../store/calendarStore';

import {setRouter} from '../../../utils/router';

import {formatPrice} from '../../../utils/services';
import {useYearSummary} from '../../../hooks/useRevenueReservations';

import {LoadError} from '../../ui/LoadError';
import {Spinner, SPINNER_DELAY_MS} from '../../ui/Spinner';

import {Num} from './Num';

export const Year = () => {
    const router = useRouter();
    const today = useCalendarStore((s) => s.today);
    const currValue = useCalendarStore((s) => s.target);
    const setCurr = useCalendarStore((s) => s.setTargetFromDate);
    const setView = useCalendarStore((s) => s.setView);
    const calendarAssigneeId = useCalendarStore((s) => s.calendarAssigneeId);
    const setReservationListFilter = useCalendarStore((s) => s.setReservationListFilter);
    const reservationListFilter = useCalendarStore((s) => s.reservationListFilter);

    const {fullYear} = currValue;

    const months = Array.from({length: 12}, (_, index) => index);

    // 서버 모드는 요약을 받기 전·실패면 칸을 비운다 — 빈 칸이 '예약 0건'으로 읽히지 않게 로딩·오류를 따로 보인다.
    const {state: yearState, retry: retryYear} = useYearSummary(fullYear, calendarAssigneeId ?? null);
    const monthly = yearState.status === 'ready' ? yearState.value : null;

    return (<StyledYear aria-busy={yearState.status === 'loading'}>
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
                {yearState.status === 'loading' && <StyledMonthLoading aria-hidden><Spinner $delay={SPINNER_DELAY_MS} $size={12} $thickness={2} /></StyledMonthLoading>}
                {monthly && monthly[m].count > 0 && (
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
        {yearState.status === 'error' && (
            <StyledYearError><LoadError message="달별 예약을 불러오지 못했어요" onRetry={retryYear} /></StyledYearError>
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

// 달 칸 사이에 끼지 않게 격자 위 가운데에 띄운다(절대 위치라 격자 칸을 차지하지 않는다).
const StyledYearError = styled.li`
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: var(--gap-md) var(--gap-lg);
    border: 1px solid var(--danger-border);
    border-radius: var(--radius-sm);
    background: var(--surface-color);
    list-style: none;
`;

// 요약 버튼과 같은 자리(높이)를 지킨다
const StyledMonthLoading = styled.span`
    display: flex;
    justify-content: center;
    padding-top: 2px;
`;

const StyledYear = styled.ul`
    position: relative;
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
