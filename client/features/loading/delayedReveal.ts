/**
 * 짧게 끝나는 로딩에서 표시(스피너)가 번쩍이지 않게, `delayMs` 가 지나도 아직 불러오는 중일 때만 보이게 한다.
 * `start()` 로 불러오기 시작, `finish()` 로 받음. 받으면 바로 숨는다. 세 플랫폼 공통 규칙(0.3초).
 */
export function createDelayedReveal(delayMs: number, onChange: (visible: boolean) => void) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let visible = false;
    return {
        start() {
            if (timer !== undefined || visible) return;
            timer = setTimeout(() => {
                timer = undefined;
                visible = true;
                onChange(true);
            }, delayMs);
        },
        finish() {
            clearTimeout(timer);
            timer = undefined;
            if (!visible) return;
            visible = false;
            onChange(false);
        },
    };
}
