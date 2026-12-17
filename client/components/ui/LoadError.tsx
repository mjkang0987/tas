import styled from 'styled-components';

interface LoadErrorProps {
    onRetry: () => void;
    /** 작게: 줄 안의 숫자 자리(노쇼·건수 등). 기본: 목록·카드 자리. */
    size?: 'small' | 'default';
    /** 무엇을 못 불러왔는지 문구. 예: '예약 내역을 불러오지 못했어요' */
    message?: string;
    className?: string;
}

/**
 * 서버에서 받아야 맞는 값을 받지 못했을 때 숫자 대신 보인다 — 받아 둔 일부로 센 숫자가 맞는 숫자처럼 보이지 않게.
 * 다시 시도는 네이티브 버튼이라 키보드(Enter·Space)로도 눌린다.
 */
export function LoadError({onRetry, size = 'default', message = '불러오지 못했어요', className}: LoadErrorProps) {
    return (
        <StyledLoadError role="alert" $size={size} className={className}>
            {message}
            <StyledRetryButton type="button" $size={size} onClick={onRetry}>다시 시도</StyledRetryButton>
        </StyledLoadError>
    );
}

const StyledLoadError = styled.span<{$size: 'small' | 'default'}>`
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--gap-sm);
    font-size: ${(p) => (p.$size === 'small' ? 'var(--xsmall-font)' : 'var(--small-font)')};
    line-height: 1.4;
    color: var(--danger-color);
`;

// 24px 는 터치 타깃 최소치(WCAG 2.5.8)
const StyledRetryButton = styled.button<{$size: 'small' | 'default'}>`
    min-height: 24px;
    padding: 0 ${(p) => (p.$size === 'small' ? '6px' : '10px')};
    border: 1px solid var(--danger-border);
    border-radius: var(--radius-sm);
    background: var(--danger-bg);
    color: var(--danger-color);
    font: inherit;
    cursor: pointer;

    &:focus-visible {
        outline: 2px solid var(--danger-color);
        outline-offset: 2px;
    }
`;
