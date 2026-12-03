import type {MessageKind} from '../features/messages/template';

// 예약 확정·거절(book-requests)은 성공하면 페이지를 새로고침한다 — 그 자리에서 띄운 토스트는 사라진다.
// 제안을 탭 세션에 남겼다가, 새로고침 뒤 예약이 화면에 들어오면 한 번 띄운다.
const KEY = 'tas-message-offer';

export function rememberMessageOffer(reservationId: number, kind: MessageKind): void {
    try {
        sessionStorage.setItem(KEY, JSON.stringify({reservationId, kind}));
    } catch {
        // 저장소를 못 쓰면 제안만 빠진다(상세의 "안내 보내기"는 그대로)
    }
}

export function takeMessageOffer(): {reservationId: number; kind: MessageKind} | null {
    try {
        const raw = sessionStorage.getItem(KEY);
        sessionStorage.removeItem(KEY);
        if (!raw) return null;
        const v = JSON.parse(raw) as {reservationId?: unknown; kind?: unknown};
        if (typeof v.reservationId !== 'number' || (v.kind !== 'confirm' && v.kind !== 'change' && v.kind !== 'cancel')) return null;
        return {reservationId: v.reservationId, kind: v.kind};
    } catch {
        return null;
    }
}

/** 알림 종의 요청 수락·거절 → 손님에게 보낼 안내 종류 */
export function messageKindForRequestDecision(kind: 'new' | 'cancel' | 'change', decision: 'approve' | 'reject'): MessageKind | null {
    if (decision === 'reject') return kind === 'new' ? 'cancel' : null;
    return kind === 'new' ? 'confirm' : kind;
}
