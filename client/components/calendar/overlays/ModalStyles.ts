import {useEffect, useRef, useState} from 'react';

import styled, {css, keyframes} from 'styled-components';
import {formControlStyle} from '../../ui/FormControls';
import {LabelBadge} from '../../ui/LabelBadge';
import {FieldError} from '../../ui/FieldError';

export const OVERLAY_Z_INDEX = {
    base: 100,
    supporting: 105,
    detail: 120,
    childDetail: 130,
    confirm: 140,
} as const;

const layerInstanceRegistry = new Map<string, Set<number>>();

function claimLayerIndex(layerKey: string): number {
    const used = layerInstanceRegistry.get(layerKey) ?? new Set<number>();
    let nextIndex = 1;

    while (used.has(nextIndex)) {
        nextIndex += 1;
    }

    used.add(nextIndex);
    layerInstanceRegistry.set(layerKey, used);
    return nextIndex;
}

function releaseLayerIndex(layerKey: string, index: number): void {
    const used = layerInstanceRegistry.get(layerKey);
    if (!used) return;

    used.delete(index);
    if (used.size === 0) {
        layerInstanceRegistry.delete(layerKey);
    }
}

export function useLayerInstanceId(layerKey: string) {
    const [instanceIndex] = useState(() => claimLayerIndex(layerKey));

    useEffect(() => {
        return () => {
            releaseLayerIndex(layerKey, instanceIndex);
        };
    }, [instanceIndex, layerKey]);

    return {
        layerId: `${layerKey}-layer-${instanceIndex}`,
        layerDataId: `${layerKey}-${instanceIndex}`,
        layerIndex: instanceIndex,
    };
}

const FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** 요소나 가장 가까운 조상의 z-index(모두 auto 면 0) — 창 안에 겹쳐 뜬 레이어는 바깥 창 값을 물려받는다 */
function effectiveZIndex(el: Element): number {
    for (let node: Element | null = el; node; node = node.parentElement) {
        const z = getComputedStyle(node).zIndex;
        if (z !== 'auto') return Number(z) || 0;
    }
    return 0;
}

/**
 * 상세 창 위에서 따로 여는 창(확인 창·보내기 창·병합 제안)의 z-index: 지금 modal-root 에 떠 있는 창 중 가장 높은 값(최소 base).
 * 상세는 globalStyle.ts 의 형제 순서 규칙으로 150~190까지 올라가, 고정값(140)이면 그 뒤에 깔린다.
 * +1 이 아니라 같은 값인 이유: 같은 값이면 나중에 붙은 창이 위라, 이 창에서 다시 연 상세(같은 규칙 값)도 이 창 위로 온다.
 */
export function useStackAbove(base: number): number {
    const [zIndex] = useState(() => {
        if (typeof document === 'undefined') return base;
        let top = base;
        document.querySelectorAll('#modal-root > [aria-modal="true"]').forEach((el) => {
            top = Math.max(top, effectiveZIndex(el));
        });
        return top;
    });
    return zIndex;
}

export function useDialogAccessibility<T extends HTMLElement>(onClose: () => void) {
    const dialogRef = useRef<T | null>(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;

        // 닫히면 연 자리(저장 버튼 등)로 포커스를 돌려준다 — 안 하면 body 로 떨어져 키보드·스크린리더가 위치를 잃는다(WCAG 2.4.3)
        const opener = document.activeElement as HTMLElement | null;
        const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        const initialTarget = focusable[0] ?? dialog;
        initialTarget.focus();

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                // 여기서 멈춘다 — 레이어가 겹쳐 있으면(상세 위 히스토리 등) 바깥 레이어도
                // 같은 리스너를 걸고 있어, 올려 보내면 Esc 한 번에 여러 겹이 함께 닫힌다.
                event.stopPropagation();
                onCloseRef.current();
                return;
            }

            if (event.key !== 'Tab') return;

            const currentFocusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
            if (currentFocusable.length === 0) {
                event.preventDefault();
                dialog.focus();
                return;
            }

            const first = currentFocusable[0];
            const last = currentFocusable[currentFocusable.length - 1];
            const active = document.activeElement as HTMLElement | null;

            if (event.shiftKey) {
                if (active === first || !dialog.contains(active)) {
                    event.preventDefault();
                    last.focus();
                }
                return;
            }

            if (active === last) {
                event.preventDefault();
                first.focus();
            }
        };

        // 누른 버튼이 사라지면(예약 상세 저장·취소로 화면이 바뀔 때) 포커스가 body 로 떨어진다 —
        // 창 안 첫 칸으로 되돌려 키보드·스크린리더가 창 안에 머물게 한다(WCAG 2.4.3)
        let lastFocused: HTMLElement | null = null;
        const handleFocusIn = (event: FocusEvent) => {
            lastFocused = event.target as HTMLElement;
        };
        const observer = new MutationObserver(() => {
            if (!lastFocused || lastFocused.isConnected) return;
            lastFocused = null;
            if (document.activeElement && document.activeElement !== document.body) return;
            // 위에 다른 창이 떠 있으면 그 창 몫이다 — 가려진 창으로 포커스를 가져오지 않는다
            // 맨 위는 DOM 순서가 아니라 z-index 로 정한다(예약 상세는 고객 상세를 띄우면 그 위로 올라간다). 같으면 뒤에 붙은 것
            let top: Element | undefined;
            let topZ = -Infinity;
            document.querySelectorAll('[aria-modal="true"]').forEach((el) => {
                const z = effectiveZIndex(el);
                if (z >= topZ) { top = el; topZ = z; }
            });
            if (top && !top.contains(dialog) && !dialog.contains(top)) return;
            // 줄 지우기처럼 스크롤 아래에서 사라진 경우에도 화면이 맨 위로 튀지 않게
            (dialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? dialog).focus({preventScroll: true});
        });
        observer.observe(dialog, {childList: true, subtree: true});

        dialog.addEventListener('keydown', handleKeyDown);
        dialog.addEventListener('focusin', handleFocusIn);
        return () => {
            observer.disconnect();
            dialog.removeEventListener('keydown', handleKeyDown);
            dialog.removeEventListener('focusin', handleFocusIn);
            if (opener?.isConnected) opener.focus();
        };
    }, []);

    return dialogRef;
}

// 레이어 등장 애니메이션 — 뒤 화면은 서서히 어두워지고, 레이어는 살짝 떠오르며(모바일 시트는 아래에서 올라오며) 나타난다.
// 새 레이어가 떴다는 걸 눈으로 구분하려는 것이라 짧게(0.2초 안팎) 둔다. 움직임 줄이기 설정이면 끈다.
const overlayFadeIn = keyframes`
    from { opacity: 0; }
    to { opacity: 1; }
`;

const layerPopIn = keyframes`
    from { opacity: 0; transform: translateY(8px) scale(0.98); }
    to { opacity: 1; transform: none; }
`;

const sheetSlideUp = keyframes`
    from { opacity: 0.6; transform: translateY(32px); }
    to { opacity: 1; transform: none; }
`;

export const StyledOverlay = styled.div`
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 100vh;
    height: 100dvh; /* 모바일 브라우저 툴바 제외한 실제 보이는 높이 — 모달이 헤더/푸터까지 화면 안에 들어오도록 */
    z-index: ${OVERLAY_Z_INDEX.base};
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--overlay-padding);
    /* .1 은 뒤 화면(예약 카드·탭바)이 팝업과 섞여 보였다 — 팝업을 확실히 앞으로 띄운다 */
    background: rgba(15, 23, 42, 0.4);
    backdrop-filter: blur(var(--overlay-backdrop-blur));
    box-sizing: border-box;
    animation: ${overlayFadeIn} 0.18s ease-out;

    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }

    /* 모바일은 화면 아래에 붙는 시트 — && 로 확장 컴포넌트(z-index 등만 덮음)보다 우선 */
    @media (max-width: 640px) {
        && {
            align-items: flex-end;
            padding: 0;
        }
    }
`;

export const StyledDetail = styled.div<{ $width?: number | string }>`
    width: ${({$width = 400}) => typeof $width === 'number' ? `${$width}px` : $width};
    max-width: min(360px, 90vw);
    max-height: 80vh;
    max-height: 80dvh;
    display: flex;
    flex-direction: column;
    background: linear-gradient(180deg, rgba(var(--surface-rgb), 0.98) 0%, var(--bg-subtle-98) 100%);
    border: 1px solid var(--modal-border);
    border-radius: var(--modal-radius);
    box-shadow: var(--modal-shadow);
    overflow: hidden;
    animation: ${layerPopIn} 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);

    /* 바텀시트: 전체 폭 + 위쪽만 둥글게. && 로 확장 모달들의 width/max-width 지정보다 우선한다.
       모달이 아닌 확장(ReservationListSection 의 목록 패널)은 &&& 로 되돌려야 한다. */
    @media (max-width: 640px) {
        && {
            width: 100%;
            max-width: none;
            max-height: 90vh;
            max-height: 90dvh;
            border-bottom: 0;
            border-radius: var(--modal-radius-mobile) var(--modal-radius-mobile) 0 0;
            animation-name: ${sheetSlideUp};
            animation-duration: 0.26s;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        && {
            animation: none;
        }
    }
`;

export const StyledHeader = styled.div`
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-shrink: 0;
    gap: var(--modal-header-gap);
    padding: var(--modal-header-padding);
    border-bottom: 1px solid var(--modal-header-border);
    background: linear-gradient(180deg, rgba(var(--surface-rgb), 0.88) 0%, var(--bg-subtle-92) 100%);
    backdrop-filter: blur(10px);

    > button:not([class]) {
        min-width: 44px;
        height: 30px;
        padding: 0 10px;
        border: 1px solid var(--light-gray-color);
        border-radius: 8px;
        background: var(--surface-color);
        font-size: var(--modal-subtitle-font);
        font-weight: 600;
        cursor: pointer;
        color: var(--dark-gray-color);

        @media (hover: hover) and (pointer: fine) {
            &:hover {
                background-color: var(--black-color-10);
            }
        }
    }
`;

export const StyledHeaderTitle = styled.strong`
    display: block;
    align-self: center;
    margin: 0;
    font-size: var(--modal-title-font);
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--black-color);
`;

export const StyledHeaderTitleGroup = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;

    /* 그룹(제목+부제목) 안에서는 제목의 align-self:center(헤더 직접 자식용)를 무효화해
       가로 중앙 정렬로 튀는 것을 막고 원래 좌측 정렬을 유지한다. */
    ${StyledHeaderTitle} {
        align-self: stretch;
    }
`;

export const StyledHeaderTitleGroupText = styled.p`
    margin: 0;
    font-size: var(--small-font);
    line-height: 1.45;
    color: var(--dark-gray-color2);
    font-weight: 500;
`;

export const scrollHintStyle = css`
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;

    &::after {
        content: '';
        position: absolute;
        bottom: 0;
        left: 0;
        width: 100%;
        height: 30px;
        background: linear-gradient(to top, rgba(var(--surface-rgb), 1), rgba(var(--surface-rgb), 0));
        pointer-events: none;
        z-index: 1;
    }
`;

export const scrollContentStyle = css`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: auto;
`;

export const StyledBody = styled.div`
    flex: 1;
    ${scrollHintStyle};
`;

export const StyledBodyInner = styled.div`
    ${scrollContentStyle};
    overflow-x: hidden; /* 세로 스크롤(overflow-y:auto)이 가로축까지 auto로 만들어 라벨이 잘리는 현상 방지 */
    padding: var(--modal-body-padding);
`;

export const StyledForm = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;

    label:not(:has(input[type="checkbox"])) {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0; /* 그리드/플렉스 컬럼 안에서 줄어들 수 있게(라벨 기본 min-width:auto 방지) */

        > strong {
            font-size: var(--small-font);
            font-weight: 600;
            color: var(--dark-gray-color);
        }

        input, select {
            ${formControlStyle};
            height: 36px;
            padding: 0 10px;
            font-size: var(--medium-font);
            color: var(--black-color);
            width: 100%;
            min-width: 0; /* iOS date/time 등 네이티브 컨트롤이 컨테이너를 밀어내지 않도록 */
        }

        /* iOS Safari의 date/time 네이티브 컨트롤은 고유 최소폭이 있어 width:100%를
           무시하고 박스를 넘쳐 이웃/아래 행과 겹친다. appearance:none으로 일반 입력처럼
           폭을 따르게 한다(탭하면 네이티브 피커는 그대로 동작). */
        input[type="date"], input[type="time"] {
            -webkit-appearance: none;
            appearance: none;
            text-align: center;
        }
    }
`;

export const StyledFieldRow = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;

    /* 그룹 라벨 — StyledForm 의 label > strong 과 같은 모양(같은 폼 안에서 라벨이 섞여 있다) */
    > span, > strong {
        font-size: var(--small-font);
        color: var(--dark-gray-color);
        font-weight: 600;
    }
`;

export {FieldError as StyledError, FieldError as StyledInlineError};

export const StyledPriceRow = styled.div`
    display: flex;
    align-items: center;
    gap: var(--gap-xs);
`;

export const StyledPriceRowInput = styled.input`
    flex: 1;
    text-align: right;
`;

export const StyledPriceUnit = styled.span`
    flex-shrink: 0;
    font-size: var(--medium-font);
    color: var(--dark-gray-color);
`;

export const StyledStatusBadge = styled(LabelBadge).attrs<{ $variant: 'neutral' | 'danger' | 'warning' | 'success' }>((props) => ({
    $tone: props.$variant,
    $size: 'md',
    $shape: 'soft',
}))<{ $variant: 'neutral' | 'danger' | 'warning' | 'success' }>`
    font-size: var(--small-font);
    font-weight: 600;
`;

export const StyledModalMessage = styled.p<{ $color?: string }>`
    margin: var(--modal-message-margin);
    font-size: var(--modal-message-font);
    font-weight: 600;
    line-height: 1.55;
    text-align: left;
    color: ${(p) => p.$color || 'var(--black-color)'};
`;

export const StyledModalContent = styled.div`
    padding: var(--modal-content-padding);
`;

export const StyledInfoGrid = styled.dl`
    display: grid;
    gap: var(--info-grid-gap);
    margin: 0;
`;

export const StyledInfoGridRow = styled.div`
    display: grid;
    grid-template-columns: 64px 1fr;
    gap: var(--info-grid-cell-gap);
    align-items: start;
    padding: var(--info-grid-cell-padding);
    border-radius: var(--info-grid-cell-radius);
    background: var(--bg-subtle-90);
    border: 1px solid var(--info-grid-border);
    font-size: var(--medium-font);
`;

export const StyledInfoGridTerm = styled.dt`
    color: var(--dark-gray-color2);
    font-weight: 600;
`;

export const StyledInfoGridDesc = styled.dd`
    margin: 0;
    color: var(--black-color);
    font-weight: 600;
    line-height: 1.45;
`;

export const StyledDiffGrid = styled.dl`
    display: grid;
    grid-template-columns: 60px 1fr;
    gap: var(--gap-xs) var(--gap-lg);
    margin: 0;
`;

export const StyledDiffGridTerm = styled.dt`
    font-size: var(--medium-font);
    color: var(--dark-gray-color);
    font-weight: 500;
`;

export const StyledDiffGridDesc = styled.dd`
    display: flex;
    align-items: center;
    gap: var(--gap-md);
    margin: 0;
    font-size: var(--medium-font);
`;

export const StyledDiffGridDel = styled.del`
    color: var(--danger-color);
    text-decoration: line-through;
    font-size: var(--small-font);
`;

export const StyledDiffGridIns = styled.ins`
    color: var(--success-color);
    text-decoration: none;
    font-weight: 600;
    font-size: var(--small-font);

    &::before {
        content: "\\2192\\00a0";
        color: var(--dark-gray-color);
        font-weight: 400;
    }
`;

export const StyledFooter = styled.div`
    display: flex;
    justify-content: flex-end;
    flex-shrink: 0;
    align-items: center;
    gap: var(--modal-footer-gap);
    padding: var(--modal-footer-padding);
    border-top: 1px solid var(--modal-footer-border);
    background: linear-gradient(180deg, var(--bg-subtle-72) 0%, rgba(var(--surface-rgb), 0.96) 100%);

    @media (max-width: 640px) {
        flex-wrap: wrap;
        justify-content: flex-end;
        padding-bottom: calc(14px + env(safe-area-inset-bottom)); /* 시트가 화면 끝에 붙으므로 홈 인디케이터 회피 */

        > button {
            flex: 0 0 auto;
            min-height: var(--modal-button-height);
        }
    }
`;

/* 짧은 확인창은 모바일에서도 가운데 카드로 — 결정 순간이 눈에 띄도록 시트에서 제외한다.
   기본(StyledOverlay/StyledDetail)의 모바일 && 보다 이기도록 &&& 로 덮는다. */
export const StyledConfirmOverlay = styled(StyledOverlay)`
    z-index: ${OVERLAY_Z_INDEX.confirm};

    @media (max-width: 640px) {
        &&& {
            align-items: center;
            padding: var(--overlay-padding);
        }
    }
`;

export const StyledConfirmModal = styled(StyledDetail)`
    width: min(360px, 90vw);

    @media (max-width: 640px) {
        &&& {
            width: min(360px, 90vw);
            border-bottom: 1px solid var(--modal-border);
            border-radius: var(--modal-radius-mobile);
        }

        /* 화면 끝에 붙지 않으므로 시트용 하단 안전영역 여백을 뺀다 */
        && ${StyledFooter} {
            padding-bottom: 14px;
        }
    }
`;

export const StyledChangeRow = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
`;

export const StyledArrow = styled.span`
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;

export const StyledNewTime = styled.span`
    display: inline-block;
    padding: 2px 8px;
    border-radius: var(--radius-md);
    background: rgba(0, 169, 230, 0.08);
    border: 1px solid rgba(0, 169, 230, 0.2);
    font-size: var(--medium-font);
    font-weight: 700;
    color: var(--blue-color);
`;

export const StyledActionButton = styled.button<{ $primary?: boolean; $danger?: boolean; $dangerOutline?: boolean; $warning?: boolean }>`
    min-height: var(--modal-button-height);
    padding: 0 var(--modal-button-padding-x);
    border: ${(props) => props.$dangerOutline ? '1px solid var(--danger-border)' : (props.$danger || props.$primary || props.$warning) ? 'none' : '1px solid var(--border-color)'};
    border-radius: var(--modal-button-radius);
    background-color: ${(props) => props.$dangerOutline ? 'var(--surface-color)' : props.$danger ? 'var(--danger-fill)' : props.$warning ? 'var(--warning-fill)' : props.$primary ? 'var(--brand-fill)' : 'var(--surface-color)'};
    color: ${(props) => props.$dangerOutline ? 'var(--danger-color)' : (props.$danger || props.$primary || props.$warning) ? 'var(--white-color)' : 'var(--dark-gray-color)'};
    font-size: var(--modal-button-font);
    font-weight: ${(props) => (props.$danger || props.$dangerOutline || props.$primary || props.$warning) ? 600 : 500};
    box-shadow: var(--shadow-sm);
    transition: transform 0.14s ease, opacity 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;

    @media (hover: hover) and (pointer: fine) {
        &:hover {
            opacity: 0.92;
        }
    }

    /* 막힌 버튼(받는 중·처리 중)이 눌리는 버튼처럼 보이지 않게 */
    &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    @media (max-width: 640px) {
        min-height: var(--modal-button-height);
        padding: 0 var(--modal-button-padding-x);
        font-size: var(--small-font);
        border-radius: var(--modal-button-radius);
    }
`;
