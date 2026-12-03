import {afterEach, describe, expect, it, vi} from 'vitest';

import {AVAILABILITY_TIMEOUT_MS, getTranslator, translateToAll, type TranslatorApi} from './autoTranslate';

const mockApi = (state: Awaited<ReturnType<TranslatorApi['availability']>> = 'available', fail = false) => {
    const destroy = vi.fn();
    const api: TranslatorApi = {
        availability: vi.fn(async () => state),
        create: vi.fn(async ({targetLanguage}) => ({
            translate: async (text: string) => {
                if (fail) throw new Error('boom');
                return `${targetLanguage}:${text}`;
            },
            destroy,
        })),
    };
    return {api, destroy};
};

describe('getTranslator', () => {
    it('Translator 가 있으면 돌려준다', () => {
        const {api} = mockApi();
        expect(getTranslator({Translator: api})).toBe(api);
    });
    it('없으면(사파리·파이어폭스·휴대폰) null', () => {
        expect(getTranslator({})).toBeNull();
    });
});

describe('translateToAll', () => {
    afterEach(() => { vi.useRealTimers(); });
    it('ko 에서 en/ja/zh 를 한 번에 채운다', async () => {
        const {api, destroy} = mockApi();
        const onDownload = vi.fn();
        const res = await translateToAll('커트', api, onDownload);
        expect(res).toEqual({ok: true, values: {en: 'en:커트', ja: 'ja:커트', zh: 'zh:커트'}});
        expect(api.create).toHaveBeenCalledWith({sourceLanguage: 'ko', targetLanguage: 'ja'});
        expect(onDownload).not.toHaveBeenCalled();
        expect(destroy).toHaveBeenCalledTimes(3);
    });
    it('모델을 받아야 하면 알리고 이어서 번역한다', async () => {
        const {api} = mockApi('downloadable');
        const onDownload = vi.fn();
        const res = await translateToAll('커트', api, onDownload);
        expect(onDownload).toHaveBeenCalledTimes(1);
        expect(res.ok).toBe(true);
    });
    it('언어 쌍을 못 쓰면 unavailable, 모델을 열지 않는다', async () => {
        const {api} = mockApi('unavailable');
        expect(await translateToAll('커트', api)).toEqual({ok: false, reason: 'unavailable'});
        expect(api.create).not.toHaveBeenCalled();
    });
    it('번역이 실패하면 failed, 열린 모델은 닫는다', async () => {
        const {api, destroy} = mockApi('available', true);
        expect(await translateToAll('커트', api)).toEqual({ok: false, reason: 'failed'});
        expect(destroy).toHaveBeenCalledTimes(3);
    });
    it('availability 가 끝나지 않으면 시간 제한 뒤 failed', async () => {
        vi.useFakeTimers();
        const {api} = mockApi();
        api.availability = () => new Promise(() => {});
        const pending = translateToAll('커트', api);
        await vi.advanceTimersByTimeAsync(AVAILABILITY_TIMEOUT_MS);
        expect(await pending).toEqual({ok: false, reason: 'failed'});
    });
    it('성공하면 시간 제한 타이머를 남기지 않는다', async () => {
        vi.useFakeTimers();
        const {api} = mockApi();
        await translateToAll('커트', api);
        expect(vi.getTimerCount()).toBe(0);
    });
    it('한 언어만 못 써도 unavailable', async () => {
        const {api} = mockApi();
        api.availability = vi.fn(async ({targetLanguage}) => (targetLanguage === 'ja' ? 'unavailable' : 'available'));
        expect(await translateToAll('커트', api)).toEqual({ok: false, reason: 'unavailable'});
    });
    it('빈 번역 결과가 있으면 채우지 않는다', async () => {
        const {api} = mockApi();
        api.create = vi.fn(async ({targetLanguage}) => ({translate: async () => (targetLanguage === 'zh' ? '  ' : 'x')}));
        expect(await translateToAll('커트', api)).toEqual({ok: false, reason: 'failed'});
    });
});
