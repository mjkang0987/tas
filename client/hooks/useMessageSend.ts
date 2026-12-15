import {useMemo} from 'react';

import {useCalendarStore} from '../store/calendarStore';
import {useToastStore} from '../store/toastStore';
import type {Reservation} from '../utils/reservations';
import {
    bookingLookupUrl,
    formatMessageDate,
    isMobileUserAgent,
    smsHref,
    type MessageKind,
    type MessageValues,
} from '../features/messages/template';
import {NOTICE_LABELS, type NoticeVia} from '../features/messages/noticeSent';

/** 문구 틀에 채울 값과 보낼 번호(지운 고객은 비운다). 보내기 창·안내 목록이 같이 쓴다 */
export function useMessageValues(reservation: Reservation): {values: MessageValues; tel: string} {
    const customer = useCalendarStore((s) => s.customerMap[reservation.customerId]);
    const assignees = useCalendarStore((s) => s.assignees);
    const storeName = useCalendarStore((s) => s.storeName);
    const bookingSlug = useCalendarStore((s) => s.bookingSlug);
    const useOnlineBooking = useCalendarStore((s) => s.useOnlineBooking);

    const values = useMemo((): MessageValues => ({
        고객명: customer?.deleted ? '' : customer?.name ?? '',
        날짜: formatMessageDate(reservation.date),
        시간: reservation.startTime,
        서비스: reservation.service,
        담당자: assignees.find((a) => a.id === reservation.assigneeId)?.name ?? '',
        매장명: storeName,
        '예약 조회 링크': bookingLookupUrl(window.location.origin, bookingSlug, useOnlineBooking),
    }), [customer, reservation, assignees, storeName, bookingSlug, useOnlineBooking]);

    return {values, tel: customer?.deleted ? '' : (customer?.tel ?? '').trim()};
}

interface SendTarget {
    reservationId: number;
    kind: MessageKind;
    text: string;
    tel: string;
    /** 복사 권한이 막혔을 때 골라 복사할 칸(보내기 창의 글 칸). 없으면 잠깐 만든 칸으로 */
    field?: HTMLTextAreaElement | null;
}

/**
 * 복사·문자·카카오톡으로 보내고 그 종류에 보냄 표시를 남긴다. 서버는 보내지 않는다.
 * PC 는 문자 앱이 없어 문자·카카오톡이 복사로 바뀐다. 결과는 토스트로 보인다.
 */
export function useMessageSend() {
    const toast = useToastStore((s) => s.show);
    const setReservationNotice = useCalendarStore((s) => s.setReservationNotice);
    const isMobile = isMobileUserAgent(navigator.userAgent, navigator.maxTouchPoints);
    const canShare = isMobile && typeof navigator.share === 'function';

    /** 복사에 성공하면 true(성공 토스트까지 띄운다) */
    const copy = async (text: string, done: string, field?: HTMLTextAreaElement | null): Promise<boolean> => {
        try {
            await navigator.clipboard.writeText(text);
            toast(done);
            return true;
        } catch {
            // 권한이 막힌 곳(앱 안 브라우저 등): 칸의 글을 골라 옛 방식으로 복사한다
        }
        // 임시 칸을 지우면 포커스가 body 로 떨어진다(대화창이 첫 칸으로 되돌림): 누른 버튼으로 돌려놓는다
        const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const temp = field ? null : document.createElement('textarea');
        if (temp) {
            temp.value = text;
            temp.setAttribute('readonly', '');
            temp.className = 'a11y';
            document.body.appendChild(temp);
        }
        const target = field ?? temp;
        target?.select();
        // execCommand 는 낡은 API 지만 Clipboard API 가 막힌 곳의 유일한 대안이다
        const ok = !!target && document.execCommand('copy');
        if (temp) {
            temp.remove();
            before?.focus();
        }
        const failed = field ? '복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요.' : '복사하지 못했어요. 예약 상세의 안내 보내기에서 글을 길게 눌러 복사해 주세요.';
        toast(ok ? done : failed, ok ? 'success' : 'error');
        return ok;
    };

    /** 보냄 표시까지 남겼으면 true(실제로 갔는지는 모른다: 버튼을 누른 기록) */
    const send = async (via: NoticeVia, {reservationId, kind, text, tel, field}: SendTarget): Promise<boolean> => {
        if (!text.trim()) {
            toast('보낼 글을 입력해 주세요.', 'error');
            return false;
        }
        // 버튼을 누른 기록일 뿐 실제로 갔는지는 모른다: "보냈어요" 라고 단정하지 않는다
        const marked = ` ${NOTICE_LABELS[kind]} 보냄 표시를 남겼어요.`;
        const mark = (how: NoticeVia) => void setReservationNotice(reservationId, kind, how);
        const copyAndMark = async (done: string) => {
            const ok = await copy(text, done + marked, field);
            if (ok) mark('copy');
            return ok;
        };

        if (via === 'copy') return copyAndMark('복사했어요.');

        if (via === 'sms') {
            if (!isMobile) return copyAndMark('복사했어요. 휴대폰 문자에 붙여 넣어 주세요.');
            // 문자 앱으로 넘어가기 전에 남긴다(요청은 keepalive)
            mark('sms');
            window.location.assign(smsHref(tel, text));
            toast((tel ? '문자 앱을 열었어요.' : '문자 앱을 열었어요. 받는 사람을 골라 주세요.') + marked, 'info');
            return true;
        }

        if (!canShare) return copyAndMark('복사했어요. 카카오톡에 붙여 넣어 주세요.');
        try {
            await navigator.share({text});
            toast('공유했어요.' + marked);
            mark('kakao');
            return true;
        } catch (e) {
            // 공유 창을 그냥 닫은 것: 사장님이 직접 한 일이라 따로 알리지 않는다
            if (e instanceof DOMException && e.name === 'AbortError') return false;
            return copyAndMark('공유 창을 열지 못해 복사했어요. 카카오톡에 붙여 넣어 주세요.');
        }
    };

    return {isMobile, canShare, send};
}
