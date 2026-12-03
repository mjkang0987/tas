import {create} from 'zustand';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
    label: string;
    onClick: () => void;
}

export interface Toast {
    id: string;
    message: string;
    type: ToastType;
    /** 토스트 안 버튼 하나(예: "안내 보내기"). 다른 길로도 할 수 있는 일만 둔다 — 토스트는 사라진다 */
    action?: ToastAction;
}

// 버튼이 있는 토스트는 읽고 누를 시간이 더 필요하다.
const TOAST_MS = 3000;
const ACTION_TOAST_MS = 8000;

interface ToastStore {
    toasts: Toast[];
    show: (message: string, type?: ToastType, action?: ToastAction) => void;
    dismiss: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set, get) => ({
    toasts: [],
    show: (message, type = 'success', action) => {
        // 같은 문구가 이미 떠 있으면 겹쳐 쌓지 않는다. 한 번의 사용자 동작이 서버 쓰기를
        // 여러 건 일으키는 경로가 있어(예: 예약 취소 → 예약 PATCH + 고객 PUT), 서버가
        // 죽으면 같은 안내가 여러 장 쌓인다. 오프라인에선 화면을 덮는다.
        if (get().toasts.some((t) => t.message === message && t.type === type)) return;

        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set((s) => ({toasts: [...s.toasts, {id, message, type, ...(action ? {action} : {})}]}));
        setTimeout(() => {
            set((s) => ({toasts: s.toasts.filter((t) => t.id !== id)}));
        }, action ? ACTION_TOAST_MS : TOAST_MS);
    },
    dismiss: (id) => set((s) => ({toasts: s.toasts.filter((t) => t.id !== id)})),
}));
