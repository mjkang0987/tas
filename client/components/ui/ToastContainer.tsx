import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import styled, {keyframes, css} from 'styled-components';
import {useToastStore, ACTION_TOAST_MS, TOAST_MS, type Toast} from '../../store/toastStore';

export function ToastContainer() {
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    const toasts = useToastStore((s) => s.toasts);
    const dismiss = useToastStore((s) => s.dismiss);
    const root = mounted ? document.getElementById('modal-root') : null;
    if (!root) return null;
    return createPortal(
        <StyledList role="region" aria-live="polite" aria-label="알림">
            {toasts.map((t) => (
                <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
            ))}
        </StyledList>,
        root
    );
}

function ToastItem({toast, onDismiss}: {toast: Toast; onDismiss: (id: string) => void}) {
    const ref = useRef<HTMLLIElement>(null);
    const actionRef = useRef<HTMLButtonElement>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const autoFocusingRef = useRef(false);
    const [paused, setPaused] = useState(false);

    // 보통 토스트는 포커스를 가져가지 않는다 — 읽기는 aria-live 가 하고, 가져가면 쓰던 자리(입력 칸·레이어)를 잃는다.
    // 버튼이 있는 토스트만 버튼으로 옮겨 키보드·낭독기로 바로 누르게 하고, 닫히면 원래 자리로 돌려준다.
    // 다만 열린 창(aria-modal)이 있거나 입력 칸 안에 있으면 그 자리를 지킨다(WCAG 2.4.3) — 그때는 낭독과 창 안의 같은 버튼으로 간다.
    useEffect(() => {
        if (!toast.action) return;
        const active = document.activeElement as HTMLElement | null;
        openerRef.current = active;
        // 누른 버튼이 사라져 포커스가 body 로 떨어졌어도 창은 열려 있을 수 있다 — 문서에서 찾는다
        if (document.querySelector('[aria-modal="true"]')) return;
        if (active?.closest('input, textarea, select, [contenteditable="true"]')) return;
        // 이미 다른 토스트 안에 있으면 그대로 둔다 — 그 버튼은 곧 사라져 돌아갈 자리가 못 된다(Tab 으로 닿는다)
        if (active?.closest('[data-toast]')) return;
        autoFocusingRef.current = true;
        actionRef.current?.focus();
        autoFocusingRef.current = false;
    }, [toast.action]);

    const close = useCallback(() => {
        if (ref.current?.contains(document.activeElement) && openerRef.current?.isConnected) openerRef.current.focus();
        onDismiss(toast.id);
    }, [onDismiss, toast.id]);

    // 마우스를 올리거나 포커스가 안에 있으면 시간을 멈춘다(WCAG 2.2.1).
    useEffect(() => {
        if (paused) return;
        const timer = setTimeout(close, toast.action ? ACTION_TOAST_MS : TOAST_MS);
        return () => clearTimeout(timer);
    }, [paused, toast.action, close]);

    return (
        <StyledItem ref={ref} $type={toast.type} tabIndex={-1} role="alert" data-toast
            // 마우스만 — 휴대폰은 톡 누르면 hover 가 남아 안 닫힌다
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setPaused(true); }}
            onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPaused(false); }}
            // 우리가 옮긴 포커스로는 멈추지 않는다(안 그러면 영영 안 닫힌다). 사람이 들어오거나 키를 누르면 멈춘다.
            onFocus={() => { if (!autoFocusingRef.current) setPaused(true); }}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false); }}
            onKeyDown={(e) => {
                if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
                setPaused(true);
            }}>
            <ToastIcon type={toast.type} />
            <StyledMsg>{toast.message}</StyledMsg>
            {toast.action ? (
                <StyledAction ref={actionRef} type="button" onClick={() => {
                    // 원래 자리로 먼저 돌려 둔다 — 열린 레이어가 그 자리를 기억했다가 닫힐 때 돌려준다(사라질 이 버튼 말고)
                    if (openerRef.current?.isConnected) openerRef.current.focus();
                    toast.action?.onClick();
                    onDismiss(toast.id);
                }}>
                    {toast.action.label}
                </StyledAction>
            ) : null}
            <StyledClose
                type="button"
                onClick={close}
                aria-label="닫기"
            >×</StyledClose>
        </StyledItem>
    );
}

// 종류를 색만으로 알리지 않는다(WCAG 1.4.1) — 성공 ✓ · 오류 ! · 안내 i. 뜻은 문구가 전하므로 낭독에선 뺀다.
// 안드로이드(tas-android)도 같은 모양을 쓴다.
const TOAST_ICON_PATHS: Record<Toast['type'], string> = {
    success: 'M8 12.5L10.5 15L16 9.5',
    error: 'M12 7.5V13M12 16.5H12.01',
    info: 'M12 11V16.5M12 7.5H12.01',
};

function ToastIcon({type}: {type: Toast['type']}) {
    return (
        <StyledIcon viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d={TOAST_ICON_PATHS[type]} />
        </StyledIcon>
    );
}

const StyledIcon = styled.svg`
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
`;

const slideIn = keyframes`
    from { transform: translateY(-8px); opacity: 0; }
    to   { transform: translateY(0);    opacity: 1; }
`;

const StyledList = styled.ul`
    position: fixed;
    /* 헤더(약 48px) 아래 컨텐츠 영역 기준 상단에서 50px */
    top: calc(48px + 50px);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 8px;
    list-style: none;
    margin: 0;
    padding: 0;
    z-index: 9999;
    pointer-events: none;
    width: max-content;
    max-width: calc(100vw - 32px);
`;

const typeStyles = {
    success: css`background: #1a7f3c; color: #fff;`,
    error:   css`background: var(--danger-fill); color: #fff;`,
    info:    css`background: var(--toast-bg); color: #fff;`,
};

const StyledItem = styled.li<{$type: Toast['type']}>`
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-md);
    font-size: var(--medium-font);
    font-weight: 500;
    pointer-events: all;
    animation: ${slideIn} 0.18s ease;
    ${(p) => typeStyles[p.$type]}
`;

const StyledMsg = styled.span`flex: 1;`;

// 흰 글자 토스트 위 테두리 버튼 — 바탕색과 상관없이 같은 모양
const StyledAction = styled.button`
    flex-shrink: 0;
    min-height: 32px;
    padding: 0 10px;
    border: 1px solid currentColor;
    border-radius: var(--radius-md);
    background: transparent;
    color: inherit;
    font-size: var(--small-font);
    font-weight: 600;
    cursor: pointer;

    &:hover { background: color-mix(in srgb, currentColor 15%, transparent); }
    &:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
`;

const StyledClose = styled.button`
    background: none;
    border: none;
    color: inherit;
    font-size: var(--large-font);
    line-height: 1;
    padding: 0 2px;
    opacity: 0.7;
    cursor: pointer;
    flex-shrink: 0;

    &:hover { opacity: 1; }
`;
