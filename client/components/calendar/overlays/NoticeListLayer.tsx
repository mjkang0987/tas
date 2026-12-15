import {useEffect, useRef, useState} from 'react';

import {createPortal} from 'react-dom';
import styled from 'styled-components';

import {ensureDateMonths, useCalendarStore} from '../../../store/calendarStore';
import {useToastStore} from '../../../store/toastStore';
import {localTodayKey, type Reservation} from '../../../utils/reservations';
import {fillMessageTemplate, formatMessageDate, isMobileUserAgent, templateFor} from '../../../features/messages/template';
import {formatNoticeTime, type NoticeVia} from '../../../features/messages/noticeSent';
import {addDaysToKey, morningTargets, remindProgress, remindTargets, remindTextForDay} from '../../../features/messages/remindList';
import {useMessageSend, useMessageValues} from '../../../hooks/useMessageSend';
import {ConfirmDialog} from '../../ui/ConfirmDialog';
import {CloseIconButton} from '../../ui/CloseIconButton';
import {Spinner} from '../../ui/Spinner';
import {
    OVERLAY_Z_INDEX,
    StyledActionButton,
    StyledBody,
    StyledBodyInner,
    StyledDetail,
    StyledHeader,
    StyledHeaderTitle,
    StyledHeaderTitleGroup,
    StyledHeaderTitleGroupText,
    StyledOverlay,
    useDialogAccessibility,
    useLayerInstanceId,
} from './ModalStyles';

/**
 * 그 날 예약 손님에게 전날 안내(`remind`)를 차례로 보내는 목록. 앱 전체에 하나(`_app`), 배너·알림 종이 연다.
 * 날짜를 받는다: 내일(전날 저녁)·오늘(당일 아침). 오늘이면 시작 전 예약만, 글의 '내일'은 '오늘'로.
 */
export function NoticeListLayer() {
    const list = useCalendarStore((s) => s.noticeList);
    const close = useCalendarStore((s) => s.closeNoticeList);
    if (!list) return null;
    const root = document.getElementById('modal-root');
    if (!root) return null;
    return createPortal(<NoticeList key={list.date} date={list.date} onClose={close} />, root);
}

function listTitle(date: string): string {
    const today = localTodayKey();
    if (date === addDaysToKey(today, 1)) return '내일 예약 안내';
    if (date === today) return '오늘 예약 안내';
    return '예약 안내';
}

function NoticeList({date, onClose}: {date: string; onClose: () => void}) {
    const reservations = useCalendarStore((s) => s.reservationMap[date]);
    const customerMap = useCalendarStore((s) => s.customerMap);
    const {layerId, layerDataId} = useLayerInstanceId('notice-list');
    const dialogRef = useDialogAccessibility<HTMLDivElement>(onClose);
    const listRef = useRef<HTMLUListElement>(null);
    const isMobile = isMobileUserAgent(navigator.userAgent, navigator.maxTouchPoints);
    // 그 날의 달을 받아야 목록이 맞다(맵은 받은 달만 들고 있다)
    const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');
    useEffect(() => {
        let alive = true;
        ensureDateMonths([date])
            .then(() => { if (alive) setLoadState('ready'); })
            .catch(() => { if (alive) setLoadState('failed'); });
        return () => { alive = false; };
    }, [date]);

    // 오늘이면 아침 배너와 같은 기준(시작한 예약은 빠진다). 열려 있는 동안엔 다시 그릴 때의 시각
    const isToday = date === localTodayKey();
    const targets = isToday ? morningTargets(reservations, customerMap, new Date()) : remindTargets(reservations, customerMap);
    const {total, sent} = remindProgress(targets);

    // 보낸 뒤 다음 줄의 첫 버튼으로(차례로 보내기)
    const focusNext = (index: number) => {
        const next = listRef.current?.querySelector<HTMLButtonElement>(`[data-row-index="${index + 1}"] .notice-send`);
        next?.focus();
    };

    return (
        <StyledListOverlay onClick={onClose} role="dialog" aria-modal="true" aria-labelledby={`${layerId}-title`}
            id={layerId} data-layer-id={layerDataId}>
            <StyledListDetail ref={dialogRef} tabIndex={-1} onClick={(e) => e.stopPropagation()} $width={520}>
                <StyledHeader>
                    <StyledHeaderTitleGroup>
                        <StyledHeaderTitle id={`${layerId}-title`}>{listTitle(date)}</StyledHeaderTitle>
                        <StyledHeaderTitleGroupText>{formatMessageDate(date)}</StyledHeaderTitleGroupText>
                    </StyledHeaderTitleGroup>
                    <CloseIconButton onClick={onClose} />
                </StyledHeader>
                <StyledBody>
                    <StyledBodyInner>
                        {loadState === 'loading' && !reservations ? (
                            <StyledCenter><Spinner /></StyledCenter>
                        ) : loadState === 'failed' && !reservations ? (
                            <StyledEmpty role="alert">예약을 불러오지 못했어요. 닫았다가 다시 열어 주세요.</StyledEmpty>
                        ) : (
                            <>
                                <StyledProgress aria-live="polite">
                                    <strong>{total}건</strong> 중 <strong>{sent}건</strong> 보냄
                                </StyledProgress>
                                <StyledHint>
                                    {isMobile
                                        ? '줄마다 문자나 카카오톡을 누르면 전날 안내 글이 채워져요.'
                                        : 'PC에서는 버튼이 글을 복사해요. 휴대폰에서 열면 바로 보낼 수 있어요.'}
                                    {isToday && ' 오늘 예약이라 글의 \'내일\'은 \'오늘\'로 바꿔 채워요.'}
                                    {' '}문자는 휴대폰 요금제의 문자 한도를 쓰고, 한꺼번에 많이 보내면 통신사가 스팸으로 볼 수 있어요.
                                </StyledHint>
                                {targets.length === 0 ? (
                                    <StyledEmpty>
                                        보낼 예약이 없어요. 전화번호가 있는 예약만 보여요(네이버 예약은 네이버가 알려요).
                                        {isToday && ' 이미 시작한 예약은 빠져요.'}
                                    </StyledEmpty>
                                ) : (
                                    <StyledRows ref={listRef} aria-label="안내 보낼 예약">
                                        {targets.map((r, index) => (
                                            <NoticeRow key={r.id} reservation={r} index={index} onSent={() => focusNext(index)} />
                                        ))}
                                    </StyledRows>
                                )}
                            </>
                        )}
                    </StyledBodyInner>
                </StyledBody>
            </StyledListDetail>
        </StyledListOverlay>
    );
}

function NoticeRow({reservation, index, onSent}: {reservation: Reservation; index: number; onSent: () => void}) {
    const templates = useCalendarStore((s) => s.messageTemplates);
    const setReservationNotice = useCalendarStore((s) => s.setReservationNotice);
    const toast = useToastStore((s) => s.show);
    const {values, tel} = useMessageValues(reservation);
    const {isMobile, send} = useMessageSend();
    const [confirmUndo, setConfirmUndo] = useState(false);
    const remind = reservation.noticeSent?.remind;
    const name = values.고객명 || '고객';

    const sendVia = async (via: NoticeVia) => {
        const text = fillMessageTemplate(remindTextForDay(templateFor(templates, 'remind'), reservation.date, localTodayKey()), values);
        if (await send(via, {reservationId: reservation.id, kind: 'remind', text, tel})) onSent();
    };

    return (
        <StyledRow data-row-index={index}>
            <StyledRowMain>
                <StyledRowTop>
                    <span className="time">{reservation.startTime}</span>
                    <span className="name">{name}</span>
                </StyledRowTop>
                {reservation.service && <StyledRowSub>{reservation.service}</StyledRowSub>}
                {remind ? (
                    <StyledSent>
                        <span>보냄 ✓ {formatNoticeTime(remind.at)}</span>
                        <StyledUndo type="button" aria-label={`${name} 전날 안내 보냄 취소`} onClick={() => setConfirmUndo(true)}>
                            보냄 취소
                        </StyledUndo>
                    </StyledSent>
                ) : !reservation.noticeSent?.confirm && (
                    <StyledRowSub>확정 안내도 안 보냄</StyledRowSub>
                )}
            </StyledRowMain>
            <StyledRowActions>
                {isMobile ? (
                    <>
                        <StyledActionButton type="button" className="notice-send" aria-label={`${name}에게 문자 보내기`}
                            onClick={() => void sendVia('sms')}>문자</StyledActionButton>
                        <StyledActionButton type="button" aria-label={`${name}에게 카카오톡 보내기`}
                            onClick={() => void sendVia('kakao')}>카톡</StyledActionButton>
                    </>
                ) : (
                    <StyledActionButton type="button" className="notice-send" aria-label={`${name}에게 보낼 글 복사`}
                        onClick={() => void sendVia('copy')}>복사</StyledActionButton>
                )}
            </StyledRowActions>
            {confirmUndo && (
                <ConfirmDialog
                    title="보냄 표시를 지울까요?"
                    message={`${name}님 전날 안내 보냄 표시가 지워져요. 손님에게 간 글은 그대로예요.`}
                    confirmLabel="지우기"
                    layerKey="notice-list-undo"
                    onConfirm={() => {
                        setConfirmUndo(false);
                        void setReservationNotice(reservation.id, 'remind', null).then((ok) => {
                            if (ok) toast('전날 안내 보냄 표시를 지웠어요.');
                        });
                    }}
                    onClose={() => setConfirmUndo(false)}
                />
            )}
        </StyledRow>
    );
}

// 예약 상세(detail)·고객 상세와 같은 층. 보냄 취소 확인 창(confirm)이 위에 뜬다
const StyledListOverlay = styled(StyledOverlay)`
    z-index: ${OVERLAY_Z_INDEX.detail};
`;

const StyledListDetail = styled(StyledDetail)`
    max-width: min(520px, 94vw);
`;

const StyledCenter = styled.div`
    display: flex;
    justify-content: center;
    padding: 24px 0;
`;

const StyledProgress = styled.p`
    margin: 0 0 6px;
    font-size: var(--medium-font);
    color: var(--dark-gray-color);
`;

const StyledHint = styled.p`
    margin: 0 0 12px;
    font-size: var(--small-font);
    line-height: 1.5;
    color: var(--dark-gray-color2);
`;

const StyledEmpty = styled.p`
    margin: 12px 0;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;

const StyledRows = styled.ul`
    margin: 0;
    padding: 0;
    list-style: none;
`;

const StyledRow = styled.li`
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;

    & + & {
        border-top: 1px solid var(--light-gray-color);
    }
`;

const StyledRowMain = styled.div`
    flex: 1;
    min-width: 0;
`;

const StyledRowTop = styled.div`
    display: flex;
    gap: 8px;
    font-size: var(--medium-font);
    color: var(--dark-gray-color);

    .time { font-weight: 600; }
    .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

const StyledRowSub = styled.p`
    margin: 2px 0 0;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;

const StyledSent = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 8px;
    margin-top: 2px;
    font-size: var(--small-font);
    color: var(--success-color);
`;

const StyledUndo = styled.button`
    min-height: 32px;
    padding: 4px 0;
    border: none;
    background: none;
    font-size: var(--small-font);
    color: var(--dark-gray-color);
    text-decoration: underline;
`;

const StyledRowActions = styled.div`
    display: flex;
    flex-shrink: 0;
    gap: 6px;
`;
