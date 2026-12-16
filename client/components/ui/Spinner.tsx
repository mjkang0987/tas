import {useEffect, useState, type ComponentProps} from 'react';
import styled, {keyframes} from 'styled-components';

import {createDelayedReveal} from '../../features/loading/delayedReveal';

const spin = keyframes`
    to { transform: rotate(360deg); }
`;

// 짧게 끝나는 로딩에서 스피너가 번쩍이지 않도록 이만큼(ms) 기다렸다 보인다. 그동안도 자리는 차지한다.
export const SPINNER_DELAY_MS = 300;

const StyledSpinner = styled.span<{
    $size?: number;
    $thickness?: number;
    $color?: string;
    $track?: string;
    $hidden?: boolean;
}>`
    display: inline-block;
    box-sizing: border-box;
    width: ${(p) => p.$size ?? 36}px;
    height: ${(p) => p.$size ?? 36}px;
    border: ${(p) => p.$thickness ?? 3}px solid ${(p) => p.$track ?? 'var(--light-gray-color)'};
    border-top-color: ${(p) => p.$color ?? 'var(--brand-color)'};
    border-radius: 50%;
    animation: ${spin} 0.7s linear infinite;
    visibility: ${(p) => (p.$hidden ? 'hidden' : 'visible')};
`;

// 공통 로딩 스피너 (회전 원형). 크기·두께·색은 transient prop으로 조정.
// $delay(ms)를 주면 그동안 숨긴 채 자리만 지키다 나타난다. 받으면 호출 측이 스피너를 빼므로 바로 사라진다.
export function Spinner({$delay, ...props}: Omit<ComponentProps<typeof StyledSpinner>, '$hidden'> & {$delay?: number}) {
    const [visible, setVisible] = useState(!$delay);
    useEffect(() => {
        if (!$delay) return;
        const reveal = createDelayedReveal($delay, setVisible);
        reveal.start();
        return reveal.finish;
    }, [$delay]);
    return <StyledSpinner {...props} $hidden={!visible} />;
}
