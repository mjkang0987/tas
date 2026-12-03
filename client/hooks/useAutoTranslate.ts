import {useEffect, useRef, useState, useSyncExternalStore} from 'react';

import {getTranslator, translateToAll, type AutoTranslateValues} from '../features/translation/autoTranslate';
import {useToastStore} from '../store/toastStore';

export const AUTO_TRANSLATE_UNSUPPORTED = '자동 번역은 PC의 크롬·엣지에서 사용해 주세요';

const noopSubscribe = () => () => {};

/**
 * 설정의 다국어 칸 "자동 번역" 버튼 공용 훅.
 * supported: 서버 렌더·첫 하이드레이션은 null(버튼도 안내도 그리지 않는다), 그 뒤 true/false.
 * translate: 누를 때만 번역해 apply 로 넘긴다. 결과는 늘 토스트로 알린다.
 * busy 동안 버튼은 disabled 대신 aria-disabled 로 둔다(disabled 면 키보드 포커스가 body 로 빠진다).
 */
export function useAutoTranslate() {
    const supported = useSyncExternalStore(noopSubscribe, () => getTranslator() !== null, () => null);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const translate = async (text: string, apply: (values: AutoTranslateValues) => void) => {
        const {show} = useToastStore.getState();
        const api = getTranslator();
        if (!api || busyRef.current) return;
        if (!text.trim()) {
            show('먼저 한국어를 입력해 주세요.', 'info');
            return;
        }
        busyRef.current = true;
        setBusy(true);
        const res = await translateToAll(text.trim(), api, () => show('번역 모델을 내려받고 있어요. 잠시만 기다려 주세요.', 'info'));
        busyRef.current = false;
        // 기다리는 사이 창을 닫았으면 채우지도 알리지도 않는다(닫힌 창에 '채웠어요'가 뜨면 헷갈린다).
        if (!mountedRef.current) return;
        setBusy(false);
        if (res.ok) {
            apply(res.values);
            show('번역해 채웠어요. 확인하고 고쳐 주세요.', 'success');
        } else {
            // 모델을 못 받거나(unavailable) 번역이 실패해도 미지원과 같은 안내(사용자 결정 2026-12-03). 직접 입력은 그대로 쓸 수 있다.
            show(AUTO_TRANSLATE_UNSUPPORTED, 'error');
        }
    };

    return {supported, busy, translate};
}
