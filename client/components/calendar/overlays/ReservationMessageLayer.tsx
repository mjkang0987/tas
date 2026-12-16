import {useEffect, useRef, useState} from 'react';

import {createPortal} from 'react-dom';
import Link from 'next/link';
import {useSession} from 'next-auth/react';
import styled from 'styled-components';

import {useCalendarStore} from '../../../store/calendarStore';
import {useToastStore} from '../../../store/toastStore';
import {localTodayKey, type Reservation} from '../../../utils/reservations';
import {formatTel} from '../../../utils/customers';
import {takeMessageOffer} from '../../../utils/messageOffer';
import {findReservationInMap} from '../../../features/reservations/lookup';
import {lookupReservation} from '../../../hooks/useReservationLookup';
import {MESSAGE_KINDS, fillMessageTemplate, templateFor, type MessageKind} from '../../../features/messages/template';
import type {NoticeVia} from '../../../features/messages/noticeSent';
import {remindTextForDay} from '../../../features/messages/remindList';
import {useMessageSend, useMessageValues} from '../../../hooks/useMessageSend';
import {formControlStyle} from '../../ui/FormControls';
import {CloseIconButton} from '../../ui/CloseIconButton';
import {StyledTab, StyledTabs} from '../../layout/NotificationCenter.styles';
import {
    OVERLAY_Z_INDEX,
    StyledActionButton,
    StyledBody,
    StyledBodyInner,
    StyledDetail,
    StyledFooter,
    StyledHeader,
    StyledHeaderTitle,
    StyledHeaderTitleGroup,
    StyledHeaderTitleGroupText,
    StyledOverlay,
    useDialogAccessibility,
    useLayerInstanceId,
    useStackAbove,
} from './ModalStyles';

/**
 * 예약 안내 보내기 — 앱 전체에 하나(`_app`). 예약 상세가 여러 화면에 따로 붙어 있어 상태(`messageSheet`)로 띄운다.
 * 서버는 보내지 않는다: 사장님이 복사하거나 자기 휴대폰의 문자·카카오톡으로 보낸다.
 */
export function ReservationMessageLayer() {
    const sheet = useCalendarStore((s) => s.messageSheet);
    const reservationMap = useCalendarStore((s) => s.reservationMap);
    const closeMessageSheet = useCalendarStore((s) => s.closeMessageSheet);
    const reservation = sheet ? findReservationInMap(reservationMap, sheet.reservationId) : null;

    // 확정·거절은 새로고침된다 — 남겨 둔 제안을 예약이 화면에 들어온 뒤 한 번 띄운다.
    // undefined = 아직 안 읽음
    const pendingOfferRef = useRef<ReturnType<typeof takeMessageOffer> | undefined>(undefined);
    useEffect(() => {
        if (pendingOfferRef.current === undefined) pendingOfferRef.current = takeMessageOffer();
        const offer = pendingOfferRef.current;
        if (!offer || Object.keys(reservationMap).length === 0) return;
        // 맵에 없으면 그 예약 하나만 받아 띄운다(못 찾으면 버린다). 첫 로드 직후 한 번만 — 한참 뒤 뜬금없이 뜨지 않게
        pendingOfferRef.current = null;
        lookupReservation(offer.reservationId)
            .then((found) => { if (found) useCalendarStore.getState().offerReservationMessage(found.id, offer.kind); })
            .catch((error) => console.warn('[message-offer] 예약 조회 실패:', error));
    }, [reservationMap]);

    // 맵에서 본 적 있는 예약 — 그 뒤 사라지면(삭제 등) 다시 받지 않고 닫는다(지운 예약을 맵에 되살리지 않게)
    const seenIdRef = useRef<number | null>(null);
    useEffect(() => {
        if (!sheet) {
            seenIdRef.current = null;
            return;
        }
        if (reservation) {
            seenIdRef.current = sheet.reservationId;
            return;
        }
        if (seenIdRef.current === sheet.reservationId) {
            closeMessageSheet();
            return;
        }
        // 받아 둔 달 밖 예약(고객 상세의 지난 예약 등)은 그 하나만 받아 맵에 넣는다 — 넣으면 위 reservation 이 채워진다
        let cancelled = false;
        const fail = (message: string) => {
            if (cancelled) return;
            useToastStore.getState().show(message, 'error');
            closeMessageSheet();
        };
        lookupReservation(sheet.reservationId)
            .then((found) => { if (!found) fail('예약을 찾지 못했습니다.'); })
            .catch(() => fail('예약을 불러오지 못했습니다.'));
        return () => { cancelled = true; };
    }, [sheet, reservation, closeMessageSheet]);

    if (!sheet || !reservation) return null;
    const root = document.getElementById('modal-root');
    if (!root) return null;
    return createPortal(
        <MessageSheet key={sheet.reservationId} reservation={reservation} initialKind={sheet.kind} onClose={closeMessageSheet} />,
        root,
    );
}

function MessageSheet({reservation, initialKind, onClose}: {reservation: Reservation; initialKind: MessageKind; onClose: () => void}) {
    const templates = useCalendarStore((s) => s.messageTemplates);
    const {data: session, status} = useSession();
    // 문구 틀은 오너가 고친다(멤버 메뉴엔 없다). 게스트는 자기 기기 문구. 역할을 읽는 동안엔 숨긴다.
    const canEditTemplates = status !== 'loading' && (!session?.user?.role || session.user.role === 'owner');
    const {layerId, layerDataId} = useLayerInstanceId('reservation-message');
    const zIndex = useStackAbove(OVERLAY_Z_INDEX.confirm);
    const dialogRef = useDialogAccessibility<HTMLDivElement>(onClose);
    const {values, tel} = useMessageValues(reservation);
    const {isMobile, canShare, send} = useMessageSend();

    const [kind, setKind] = useState<MessageKind>(initialKind);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    // 오늘 예약에 전날 안내를 고르면 안내 목록과 같이 '내일'을 '오늘'로
    const fill = (k: MessageKind) => {
        const template = templateFor(templates, k);
        return fillMessageTemplate(k === 'remind' ? remindTextForDay(template, reservation.date, localTodayKey()) : template, values);
    };
    const [text, setText] = useState(() => fill(initialKind));

    const chooseKind = (next: MessageKind) => {
        setKind(next);
        setText(fill(next));
    };

    const sendVia = (via: NoticeVia) => void send(via, {reservationId: reservation.id, kind, text, tel, field: textareaRef.current});

    const hint = !isMobile
        ? 'PC에서는 문자·카카오톡 버튼이 글을 복사해요. 휴대폰에서 열면 바로 보낼 수 있어요.'
        : [
            tel ? '' : '고객 전화번호가 없어요. 문자 앱에서 받는 사람을 골라 주세요.',
            canShare ? '카카오톡은 공유 창에서 카카오톡을 고른 뒤 손님을 골라 주세요.' : '카카오톡 버튼은 글을 복사해요. 카카오톡에 붙여 넣어 주세요.',
        ].filter(Boolean).join(' ');

    return (
        <StyledMessageOverlay onClick={onClose} role="dialog" aria-modal="true" aria-label="안내 보내기"
            id={layerId} data-layer-id={layerDataId} style={{zIndex}}>
            <StyledMessageDetail ref={dialogRef} tabIndex={-1} onClick={(e) => e.stopPropagation()} $width={440}>
                <StyledHeader>
                    <StyledHeaderTitleGroup>
                        <StyledHeaderTitle>안내 보내기</StyledHeaderTitle>
                        <StyledHeaderTitleGroupText>
                            {values.고객명 || '고객'}{tel ? ` · ${formatTel(tel)}` : ''}
                        </StyledHeaderTitleGroupText>
                    </StyledHeaderTitleGroup>
                    <CloseIconButton onClick={onClose} />
                </StyledHeader>
                <StyledBody>
                    <StyledBodyInner>
                        <StyledKindTabs aria-label="안내 종류">
                            {MESSAGE_KINDS.map(({kind: k, label}) => (
                                <StyledTab key={k} $active={kind === k}>
                                    <input type="radio" className="a11y" name={`${layerId}-kind`} value={k}
                                        checked={kind === k} onChange={() => chooseKind(k)} />
                                    {label}
                                </StyledTab>
                            ))}
                        </StyledKindTabs>
                        <StyledLabel htmlFor={`${layerId}-text`}>보낼 글 (여기서 고쳐도 문구 틀은 그대로예요)</StyledLabel>
                        <StyledTextarea ref={textareaRef} id={`${layerId}-text`} rows={9} value={text} onChange={(e) => setText(e.target.value)} />
                        <StyledHint>
                            {hint}
                            {canEditTemplates ? (
                                <> <StyledHintLink href="/settings/message" onClick={onClose}>문구 틀 바꾸기</StyledHintLink></>
                            ) : null}
                        </StyledHint>
                    </StyledBodyInner>
                </StyledBody>
                <StyledMessageFooter>
                    <StyledActionButton type="button" onClick={() => sendVia('copy')}>복사하기</StyledActionButton>
                    <StyledActionButton type="button" onClick={() => sendVia('sms')}>문자 보내기</StyledActionButton>
                    <StyledActionButton type="button" $primary onClick={() => sendVia('kakao')}>카카오톡으로 보내기</StyledActionButton>
                </StyledMessageFooter>
            </StyledMessageDetail>
        </StyledMessageOverlay>
    );
}

// 예약 상세(detail)·고객 상세 위에 뜬다. 상세가 더 올라가 있으면 useStackAbove 가 그 위로 올린다
const StyledMessageOverlay = styled(StyledOverlay)`
    z-index: ${OVERLAY_Z_INDEX.confirm};
`;

const StyledMessageDetail = styled(StyledDetail)`
    max-width: min(440px, 92vw);
`;

const StyledKindTabs = styled(StyledTabs)`
    margin: 0 0 14px;
`;

const StyledLabel = styled.label`
    display: block;
    margin-bottom: 6px;
    font-size: var(--small-font);
    font-weight: 600;
    color: var(--dark-gray-color);
`;

const StyledTextarea = styled.textarea`
    ${formControlStyle};
    width: 100%;
    height: auto;
    padding: 10px 12px;
    font-size: var(--medium-font);
    line-height: 1.6;
    font-family: inherit;
    resize: vertical;
`;

const StyledHint = styled.p`
    margin: 10px 0 0;
    font-size: var(--small-font);
    line-height: 1.5;
    color: var(--dark-gray-color2);
`;

const StyledHintLink = styled(Link)`
    color: var(--brand-text);
    font-weight: 600;
    text-decoration: underline;
`;

// 버튼 셋이 좁은 화면에서 밀리면 다음 줄로
const StyledMessageFooter = styled(StyledFooter)`
    flex-wrap: wrap;
`;
