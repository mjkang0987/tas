
import {useMemo} from 'react';

import styled from 'styled-components';

import {useCalendarStore} from '../../../store/calendarStore';

import {computeTargetDerived} from '../../../utils/calendarDerived';
import {toDateKey} from '../../../utils/reservations';
import {useDateMonths} from '../../../hooks/useDateMonths';

import {LoadError} from '../../ui/LoadError';

import {Month} from './Month';

export const MonthWrap = () => {
    const target = useCalendarStore((s) => s.target);
    const curr = useMemo(() => computeTargetDerived(target), [target])!;

    const {
        fullYear,
        month,
        monthFirstDay,
        monthPrevLastNumber,
        monthLastNumber,
        monthLastDay
    } = curr;

    const arrayPrev = () => {
        return +monthFirstDay < 7 && new Array(monthFirstDay).fill(0).reduce((acc, curr, i) => [+monthPrevLastNumber - i, ...acc], []);
    };

    const arrayCurrent = () => {
        return new Array(monthLastNumber).fill(0).reduce((acc, _, i) => [...acc, i + 1], []);
    };

    const arrayNext = () => {
        return +monthLastDay < 6 && new Array(6 - +monthLastDay).fill(0).reduce((acc, _, i) => [...acc, i + 1], []);
    };

    // 격자에 보이는 달(앞뒤 달 꼬리 포함)을 다 받아야 칸의 건수를 그린다. 게스트는 바로 ready.
    const monthLoad = useDateMonths([
        ...(arrayPrev() ? [toDateKey(fullYear, month - 1, 1)] : []),
        toDateKey(fullYear, month, 1),
        ...(arrayNext() ? [toDateKey(fullYear, month + 1, 1)] : []),
    ]);
    const loaded = monthLoad.status === 'ready';

    return (<StyledMonthWrap aria-busy={monthLoad.status === 'loading'}>
            {arrayPrev() && <Month monthDates={arrayPrev()} currMonth={month - 1} type="prev" loaded={loaded}/>}
            <Month monthDates={arrayCurrent()} currMonth={month} type="current" loaded={loaded}/>
            {arrayNext() && <Month monthDates={arrayNext()} currMonth={month + 1} type="next" loaded={loaded}/>}
            {monthLoad.status === 'error' && (
                <StyledMonthError><LoadError message={`${month + 1}월 예약을 불러오지 못했어요`} onRetry={monthLoad.retry}/></StyledMonthError>
            )}
        </StyledMonthWrap>
    );
};

// 칸 사이에 끼지 않게 격자 위 가운데에 띄운다(연 보기 StyledYearError 와 같은 처리).
const StyledMonthError = styled.li`
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 2;
  transform: translate(-50%, -50%);
  padding: var(--gap-md) var(--gap-lg);
  border: 1px solid var(--danger-border);
  border-radius: var(--radius-sm);
  background: var(--surface-color);
  list-style: none;
`;

const StyledMonthWrap = styled.ul`
  position: relative;
  /* 아래에 예약 목록이 붙어도 달력이 자리를 내주며 눌리지 않게.
     flex: 1 은 basis 0 이라 형제가 생기면 0 까지 쪼그라든다 — basis 를 auto 로 둔다.
     **바닥을 min-height: 100% 로 깔지 않는다.** 100% 는 부모 **전체** 높이인데,
     부모(세로 flex)에는 요일 머리줄(일 월 화 …, 21px)이 이미 들어 있다. 그래서 격자가
     머리줄만큼 아래로 넘쳤고, 상위 overflow: hidden 이 **마지막 줄을 21px 잘라내**
     그 줄만 낮아 보였다(6주짜리 달에서 특히 눈에 띈다).
     min-height: 0 + flex-shrink: 1 로 두면 머리줄을 뺀 **남는 자리**를 채운다. */
  flex: 1 1 auto;
  min-height: 0;

  /* 모바일은 칸에 이름 한 줄만 들어가므로 화면을 꽉 채울 이유가 없다.
     칸 높이를 내용에 맞춰 줄이고(한 줄 기준 46px), 남는 자리는 아래 목록이 쓴다. */
  @media (max-width: 640px) {
    flex: 0 0 auto;
    min-height: 0;
    height: auto;
    /* 칸에 들어가는 건 날짜 원 + 이름 한 줄뿐이다. 바닥을 더 낮춰 그만큼을 아래 목록에 넘긴다. */
    grid-auto-rows: minmax(40px, auto);
    gap: 3px;
    padding: 0 12px;
  }
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-auto-rows: 1fr;
  height: 100%;
  overflow: hidden;
`;

