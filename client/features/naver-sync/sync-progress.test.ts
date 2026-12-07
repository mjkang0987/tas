// 네이버 동기화 진행 계산: 호출 제한 시 중단, 부분 워터마크 전진, 실패 뒤로는 안 넘김, 한 실행 상한.
// 2026-12-07: 한 번 실패로 워터마크가 멈추고, 넓어진 범위를 한꺼번에 받다 403 rateLimitExceeded 97건이 반복됐다.
import {afterEach, describe, expect, it, vi} from 'vitest';

import {getEmailContent, type EmailFetchResult} from '../../../server/api/gmail/gmail-client';
import {
    fetchUntilRateLimited,
    listWatermark,
    nextWatermark,
    oldestFirst,
} from '../../../server/api/gmail/sync-progress';

const ok = (at: number): EmailFetchResult => ({ok: true, html: '<p/>', internalDate: at});
const limited: EmailFetchResult = {ok: false, failure: {reason: 'rate_limited', detail: 'rateLimitExceeded'}};

describe('fetchUntilRateLimited', () => {
    it('호출 제한을 맞으면 그 묶음까지만 부르고 나머지는 부르지 않는다', async () => {
        const fetchOne = vi.fn(async (id: string) => (id === 'c' ? limited : ok(1)));
        const stop = {rateLimited: false};
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

        const results = await fetchUntilRateLimited(ids, fetchOne, 2, stop);

        // a,b / c,d 까지 부르고 e,f,g 는 안 부른다
        expect(fetchOne.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c', 'd']);
        expect(results).toHaveLength(7);
        expect(results.slice(4).every((r) => !r.ok && r.failure.reason === 'rate_limited')).toBe(true);
        expect(stop.rateLimited).toBe(true);
    });

    it('앞 목록이 막혔으면 다음 목록(취소)은 한 통도 부르지 않는다', async () => {
        const fetchOne = vi.fn(async () => ok(1));
        const results = await fetchUntilRateLimited(['x', 'y'], fetchOne, 5, {rateLimited: true});
        expect(fetchOne).not.toHaveBeenCalled();
        expect(results.every((r) => !r.ok)).toBe(true);
    });
});

describe('oldestFirst', () => {
    it('최신순 목록을 오래된 순으로 뒤집어 상한만큼만 고른다', () => {
        expect(oldestFirst(['n3', 'n2', 'n1'], 2)).toEqual({ids: ['n1', 'n2'], capped: true});
        expect(oldestFirst(['n2', 'n1'], 2)).toEqual({ids: ['n1', 'n2'], capped: false});
    });
});

describe('listWatermark', () => {
    it('다 처리하고 목록을 끝까지 봤으면 all', () => {
        expect(listWatermark([10, 20], true, true)).toBe('all');
        expect(listWatermark([], true, true)).toBe('all');
    });

    it('앞에서부터 끊김 없이 처리한 마지막 메일까지만 — 실패 뒤의 성공은 무시한다', () => {
        expect(listWatermark([10, 20, null, 40], true, true)).toBe(20);
    });

    it('첫 메일부터 실패면 한 칸도 못 나간다', () => {
        expect(listWatermark([null, 20], true, true)).toBeNull();
    });

    it('상한으로 잘렸으면 다 처리해도 마지막 메일 시각까지만', () => {
        expect(listWatermark([10, 20], false, true)).toBe(20);
    });

    it('목록 자체를 끝까지 못 받았으면(가장 오래된 메일을 모름) 그대로', () => {
        expect(listWatermark([10, 20], true, false)).toBeNull();
    });
});

describe('nextWatermark', () => {
    const start = new Date(1000);

    it('두 목록 모두 다 봤으면 실행 시작 시각', () => {
        expect(nextWatermark(['all', 'all'], start)).toEqual(start);
    });

    it('두 목록 중 더 이른 지점까지만', () => {
        expect(nextWatermark([300, 'all'], start)).toEqual(new Date(300));
        expect(nextWatermark([300, 200], start)).toEqual(new Date(200));
    });

    it('한 목록이라도 못 나갔으면 옮기지 않는다', () => {
        expect(nextWatermark([300, null], start)).toBeNull();
    });
});

describe('getEmailContent 호출 제한', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('403 rateLimitExceeded가 이어지면 지수 백오프로 몇 번 기다린 뒤 rate_limited로 멈춘다', async () => {
        vi.useFakeTimers();
        const body = JSON.stringify({error: {errors: [{reason: 'rateLimitExceeded'}]}});
        const fetchMock = vi.fn(async () => new Response(body, {status: 403}));
        vi.stubGlobal('fetch', fetchMock);

        const pending = getEmailContent('token', 'm1');
        await vi.runAllTimersAsync();
        const result = await pending;

        expect(result).toEqual({ok: false, failure: {reason: 'rate_limited', detail: 'rateLimitExceeded'}});
        expect(fetchMock).toHaveBeenCalledTimes(5); // 처음 1번 + 백오프 4번
    });

    it('백오프 중 풀리면 수신 시각과 함께 성공한다', async () => {
        vi.useFakeTimers();
        const limitedRes = () => new Response(JSON.stringify({error: {errors: [{reason: 'userRateLimitExceeded'}]}}), {status: 403});
        const html = Buffer.from('<p>ok</p>').toString('base64url');
        const okRes = () => new Response(JSON.stringify({internalDate: '1761400000000', payload: {mimeType: 'text/html', body: {data: html}}}), {status: 200});
        const fetchMock = vi.fn().mockResolvedValueOnce(limitedRes()).mockResolvedValueOnce(okRes());
        vi.stubGlobal('fetch', fetchMock);

        const pending = getEmailContent('token', 'm2');
        await vi.runAllTimersAsync();

        expect(await pending).toEqual({ok: true, html: '<p>ok</p>', internalDate: 1761400000000});
    });
});
