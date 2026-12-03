// 사장님이 한국어로 쓴 이름·문구를 예약 페이지 언어(en/ja/zh)로 옮긴다.
// 브라우저 내장 Translator API(데스크톱 Chrome 138+, Edge 148+)만 쓴다. 무료 유지라 외부 번역 API는 쓰지 않는다.
// 런타임 import 없는 순수 모듈: Translator 는 인자로 받아 테스트에서 모킹한다.

export const AUTO_TRANSLATE_LANGS = ['en', 'ja', 'zh'] as const;
export type AutoTranslateLang = (typeof AUTO_TRANSLATE_LANGS)[number];
export type AutoTranslateValues = Record<AutoTranslateLang, string>;

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type LangPair = {sourceLanguage: string; targetLanguage: string};

export interface TranslatorApi {
    availability(options: LangPair): Promise<Availability>;
    create(options: LangPair): Promise<{translate(text: string): Promise<string>; destroy?(): void}>;
}

// availability 가 끝나지 않는 브라우저가 있다(Translator 는 보이지만 번역 모듈이 없는 Chromium 셸). 버튼이 '번역 중'에 묶이지 않게 끊는다.
// 모델을 받는 create 는 클릭의 일시 활성화(약 5초)가 살아 있어야 해 그보다 짧게 둔다.
export const AVAILABILITY_TIMEOUT_MS = 4_000;

export type AutoTranslateResult =
    | {ok: true; values: AutoTranslateValues}
    | {ok: false; reason: 'unavailable' | 'failed'};

/** 이 브라우저에 Translator 가 있으면 그것을, 없으면 null. */
export function getTranslator(scope: object = globalThis): TranslatorApi | null {
    return 'Translator' in scope ? (scope as {Translator: TranslatorApi}).Translator : null;
}

/**
 * 한국어 → en/ja/zh 를 한 번에. 하나라도 못 하면 아무것도 채우지 않는다(일부만 바뀌면 헷갈린다).
 * 모델을 받아야 하면 create 전에 onDownload 를 한 번 부른다.
 */
export async function translateToAll(
    text: string,
    api: TranslatorApi,
    onDownload?: () => void,
): Promise<AutoTranslateResult> {
    const pairs = AUTO_TRANSLATE_LANGS.map((targetLanguage) => ({sourceLanguage: 'ko', targetLanguage}));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const states = await Promise.race([
            Promise.all(pairs.map((p) => api.availability(p))),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), AVAILABILITY_TIMEOUT_MS); }),
        ]);
        clearTimeout(timer);
        if (states.includes('unavailable')) return {ok: false, reason: 'unavailable'};
        if (states.some((s) => s !== 'available')) onDownload?.();
        // 여기부터는 시간 제한을 두지 않는다: 첫 모델 내려받기는 몇 분 걸릴 수 있다.
        // create 는 모델을 받을 때 사용자 클릭(일시 활성화)이 살아 있어야 해 셋을 동시에 연다.
        const translators = await Promise.all(pairs.map((p) => api.create(p)));
        try {
            const out = (await Promise.all(translators.map((t) => t.translate(text)))).map((v) => v.trim());
            // 빈 결과가 하나라도 있으면 실패로 본다(직접 입력처럼 빈 키가 저장되지 않게, 그리고 전부 아니면 없음).
            if (out.some((v) => !v)) return {ok: false, reason: 'failed'};
            return {ok: true, values: {en: out[0], ja: out[1], zh: out[2]}};
        } finally {
            translators.forEach((t) => t.destroy?.());
        }
    } catch {
        clearTimeout(timer);
        return {ok: false, reason: 'failed'};
    }
}
