import {useEffect, useMemo, useRef, useState} from 'react';

import {createPortal} from 'react-dom';
import Link from 'next/link';
import {useSession} from 'next-auth/react';
import styled from 'styled-components';

import {useCalendarStore} from '../../../store/calendarStore';
import {useToastStore} from '../../../store/toastStore';
import type {Reservation} from '../../../utils/reservations';
import {formatTel} from '../../../utils/customers';
import {takeMessageOffer} from '../../../utils/messageOffer';
import {findReservationInMap} from '../../../features/reservations/lookup';
import {lookupReservation} from '../../../hooks/useReservationLookup';
import {
    MESSAGE_KINDS,
    bookingLookupUrl,
    fillMessageTemplate,
    formatMessageDate,
    isMobileUserAgent,
    smsHref,
    templateFor,
    type MessageKind,
} from '../../../features/messages/template';
import {NOTICE_LABELS, type NoticeVia} from '../../../features/messages/noticeSent';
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

    // 보내려던 예약이 사라지면(삭제 등) 닫는다
    useEffect(() => {
        if (sheet && !reservation) closeMessageSheet();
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
    const customer = useCalendarStore((s) => s.customerMap[reservation.customerId]);
    const assignees = useCalendarStore((s) => s.assignees);
    const storeName = useCalendarStore((s) => s.storeName);
    const templates = useCalendarStore((s) => s.messageTemplates);
    const bookingSlug = useCalendarStore((s) => s.bookingSlug);
    const useOnlineBooking = useCalendarStore((s) => s.useOnlineBooking);
    const toast = useToastStore((s) => s.show);
    const {data: session, status} = useSession();
    // 문구 틀은 오너가 고친다(멤버 메뉴엔 없다). 게스트는 자기 기기 문구. 역할을 읽는 동안엔 숨긴다.
    const canEditTemplates = status !== 'loading' && (!session?.user?.role || session.user.role === 'owner');
    const {layerId, layerDataId} = useLayerInstanceId('reservation-message');
    const dialogRef = useDialogAccessibility<HTMLDivElement>(onClose);

    const values = useMemo(() => ({
        고객명: customer?.deleted ? '' : customer?.name ?? '',
        날짜: formatMessageDate(reservation.date),
        시간: reservation.startTime,
        서비스: reservation.service,
        담당자: assignees.find((a) => a.id === reservation.assigneeId)?.name ?? '',
        매장명: storeName,
        '예약 조회 링크': bookingLookupUrl(window.location.origin, bookingSlug, useOnlineBooking),
    }), [customer, reservation, assignees, storeName, bookingSlug, useOnlineBooking]);

    const [kind, setKind] = useState<MessageKind>(initialKind);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [text, setText] = useState(() => fillMessageTemplate(templateFor(templates, initialKind), values));
    const tel = customer?.deleted ? '' : (customer?.tel ?? '').trim();
    const isMobile = isMobileUserAgent(navigator.userAgent, navigator.maxTouchPoints);
    const canShare = isMobile && typeof navigator.share === 'function';

    const chooseKind = (next: MessageKind) => {
        setKind(next);
        setText(fillMessageTemplate(templateFor(templates, next), values));
    };

    const setReservationNotice = useCalendarStore((s) => s.setReservationNotice);
    // 버튼을 누른 기록일 뿐 실제로 갔는지는 모른다 — "보냈어요" 라고 단정하지 않는다
    const marked = ` ${NOTICE_LABELS[kind]} 보냄 표시를 남겼어요.`;
    const markSent = (via: NoticeVia) => void setReservationNotice(reservation.id, kind, via);

    /** 복사에 성공하면 true(성공 토스트까지 띄운다) */
    const copy = async (done: string): Promise<boolean> => {
        try {
            await navigator.clipboard.writeText(text);
            toast(done);
            return true;
        } catch {
            // 권한이 막힌 곳(앱 안 브라우저 등) — 아래 칸의 글을 골라 옛 방식으로 복사한다
        }
        const field = textareaRef.current;
        field?.select();
        // execCommand 는 낡은 API 지만 Clipboard API 가 막힌 곳의 유일한 대안이다
        const ok = !!field && document.execCommand('copy');
        toast(ok ? done : '복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요.', ok ? 'success' : 'error');
        return ok;
    };

    const copyAndMark = async (done: string) => {
        if (await copy(done + marked)) markSent('copy');
    };

    const ensureText = () => {
        if (text.trim()) return true;
        toast('보낼 글을 입력해 주세요.', 'error');
        return false;
    };

    const handleCopy = () => {
        if (ensureText()) void copyAndMark('복사했어요.');
    };

    const handleSms = () => {
        if (!ensureText()) return;
        if (!isMobile) {
            void copyAndMark('복사했어요. 휴대폰 문자에 붙여 넣어 주세요.');
            return;
        }
        // 문자 앱으로 넘어가기 전에 남긴다(요청은 keepalive)
        markSent('sms');
        window.location.assign(smsHref(tel, text));
        toast((tel ? '문자 앱을 열었어요.' : '문자 앱을 열었어요. 받는 사람을 골라 주세요.') + marked, 'info');
    };

    const handleKakao = async () => {
        if (!ensureText()) return;
        if (!canShare) {
            await copyAndMark('복사했어요. 카카오톡에 붙여 넣어 주세요.');
            return;
        }
        try {
            await navigator.share({text});
            toast('공유했어요.' + marked);
            markSent('kakao');
        } catch (e) {
            // 공유 창을 그냥 닫은 것 — 사장님이 직접 한 일이라 따로 알리지 않는다
            if (e instanceof DOMException && e.name === 'AbortError') return;
            await copyAndMark('공유 창을 열지 못해 복사했어요. 카카오톡에 붙여 넣어 주세요.');
        }
    };

    const hint = !isMobile
        ? 'PC에서는 문자·카카오톡 버튼이 글을 복사해요. 휴대폰에서 열면 바로 보낼 수 있어요.'
        : [
            tel ? '' : '고객 전화번호가 없어요. 문자 앱에서 받는 사람을 골라 주세요.',
            canShare ? '카카오톡은 공유 창에서 카카오톡을 고른 뒤 손님을 골라 주세요.' : '카카오톡 버튼은 글을 복사해요. 카카오톡에 붙여 넣어 주세요.',
        ].filter(Boolean).join(' ');

    return (
        <StyledMessageOverlay onClick={onClose} role="dialog" aria-modal="true" aria-label="안내 보내기"
            id={layerId} data-layer-id={layerDataId}>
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
                    <StyledActionButton type="button" onClick={handleCopy}>복사하기</StyledActionButton>
                    <StyledActionButton type="button" onClick={handleSms}>문자 보내기</StyledActionButton>
                    <StyledActionButton type="button" $primary onClick={() => void handleKakao()}>카카오톡으로 보내기</StyledActionButton>
                </StyledMessageFooter>
            </StyledMessageDetail>
        </StyledMessageOverlay>
    );
}

// 예약 상세(detail)·고객 상세 위에 뜬다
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
