import {create} from 'zustand';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
    label: string;
    onClick: () => void;
    /** 같은 대상(예: 예약·안내 종류)이면 이미 떠 있는 것을 두고 다시 띄우지 않는다 */
    key?: string;
}

export interface Toast {
    id: string;
    message: string;
    type: ToastType;
    /** 토스트 안 버튼 하나(예: "안내 보내기"). 다른 길로도 할 수 있는 일만 둔다 — 토스트는 사라진다 */
    action?: ToastAction;
}

// 버튼이 있는 토스트는 읽고 누를 시간이 더 필요하다.
export const TOAST_MS = 3000;
export const ACTION_TOAST_MS = 8000;

interface ToastStore {
    toasts: Toast[];
    show: (message: string, type?: ToastType, action?: ToastAction) => void;
    dismiss: (id: string) => void;
    /** 그 `action.key` 토스트를 닫는다(예: 다시 받아 성공했으면 실패 안내를 거둔다) */
    dismissKey: (key: string) => void;
}

export const useToastStore = create<ToastStore>((set, get) => ({
    toasts: [],
    show: (message, type = 'success', action) => {
        // 같은 문구가 이미 떠 있으면 겹쳐 쌓지 않는다. 한 번의 사용자 동작이 서버 쓰기를
        // 여러 건 일으키는 경로가 있어(예: 예약 취소 → 예약 PATCH + 고객 PUT), 서버가
        // 죽으면 같은 안내가 여러 장 쌓인다. 오프라인에선 화면을 덮는다.
        // 동작 버튼이 붙은 토스트는 예약마다 따로다 — 같은 문구라도 막으면 뒤 예약의 안내를 잃는다.
        if (!action && get().toasts.some((t) => t.message === message && t.type === type && !t.action)) return;
        if (action?.key && get().toasts.some((t) => t.action?.key === action.key)) return;

        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        // 사라지는 시간은 ToastItem 이 센다 — 마우스를 올리거나 포커스가 들어가 있으면 멈춘다.
        set((s) => ({toasts: [...s.toasts, {id, message, type, ...(action ? {action} : {})}]}));
    },
    dismiss: (id) => set((s) => ({toasts: s.toasts.filter((t) => t.id !== id)})),
    dismissKey: (key) => set((s) => ({toasts: s.toasts.filter((t) => t.action?.key !== key)})),
}));
