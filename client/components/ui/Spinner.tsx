import styled, {css, keyframes} from 'styled-components';

const spin = keyframes`
    to { transform: rotate(360deg); }
`;

const appear = keyframes`
    to { opacity: 1; }
`;

// 짧게 끝나는 로딩에서 스피너가 번쩍이지 않도록 이만큼(ms) 기다렸다 보인다. 그동안도 자리는 차지한다.
export const SPINNER_DELAY_MS = 300;

// 공통 로딩 스피너 (회전 원형). 크기·두께·색은 transient prop으로 조정.
// $delay(ms)를 주면 그동안 투명하게 자리만 지키다 나타난다.
export const Spinner = styled.span<{
    $size?: number;
    $thickness?: number;
    $color?: string;
    $track?: string;
    $delay?: number;
}>`
    display: inline-block;
    box-sizing: border-box;
    width: ${(p) => p.$size ?? 36}px;
    height: ${(p) => p.$size ?? 36}px;
    border: ${(p) => p.$thickness ?? 3}px solid ${(p) => p.$track ?? 'var(--light-gray-color)'};
    border-top-color: ${(p) => p.$color ?? 'var(--brand-color)'};
    border-radius: 50%;
    animation: ${spin} 0.7s linear infinite;
    ${(p) => p.$delay ? css`
        opacity: 0;
        animation: ${spin} 0.7s linear infinite, ${appear} 0s linear ${p.$delay}ms forwards;
    ` : ''}
`;
