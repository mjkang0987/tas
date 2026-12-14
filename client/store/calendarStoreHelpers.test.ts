// 서버 반영 실패를 삼키지 않는지 고정한다.
//
// 예전 구현은 `fetch(...).then(() => undefined).catch(() => {})` 였다. `fetch` 는
// 500·403·401 에도 정상 resolve 하므로 `res.ok` 를 보지 않으면 실패가 `.catch` 에
// 걸리지 않는다. 즉 **성공으로 처리됐다.** 화면은 저장된 것처럼 남고, 사용자는
// 새로고침하고 나서야 사라진 것을 알았다. 이 파일은 그 회귀를 막는다.

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {jsonRequest, markReservationMapPartial, requestServerSync, syncReservationState} from './calendarStoreHelpers';
import {useToastStore} from './toastStore';

function toastMessages(): string[] {
    return useToastStore.getState().toasts.map((t) => t.message);
}

function response(status: number, body?: unknown): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: {'Content-Type': 'application/json'},
    });
}

beforeEach(() => {
    useToastStore.setState({toasts: []});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('requestServerSync', () => {
    it('2xx 면 true 를 주고 알림을 띄우지 않는다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, {ok: true})));

        await expect(requestServerSync('/api/x', jsonRequest('PUT', {}), '실패')).resolves.toBe(true);
        expect(toastMessages()).toEqual([]);
    });

    it('500 이면 false 를 주고 알림을 띄운다 — 예전엔 여기가 성공으로 흘러갔다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(500, {error: '서버 오류'})));

        await expect(requestServerSync('/api/x', jsonRequest('PUT', {}), '저장 실패')).resolves.toBe(false);
        expect(toastMessages()).toEqual(['저장 실패']);
    });

    it('403 도 마찬가지다 — 권한 없음이 조용히 지나가면 안 된다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(403, {error: '권한 없음'})));

        await expect(requestServerSync('/api/x', jsonRequest('DELETE', {id: 1}), '삭제 실패')).resolves.toBe(false);
        expect(toastMessages()).toEqual(['삭제 실패']);
    });

    it('네트워크 오류도 알린다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

        await expect(requestServerSync('/api/x', jsonRequest('POST', {}), '전송 실패')).resolves.toBe(false);
        expect(toastMessages()).toEqual(['전송 실패']);
    });

    it('알림 종류는 error 다 — 성공 토스트와 같은 색이면 실패로 안 읽힌다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(500)));

        await requestServerSync('/api/x', jsonRequest('PUT', {}), '저장 실패');

        expect(useToastStore.getState().toasts[0]?.type).toBe('error');
    });

    it('본문이 JSON 이 아니어도 죽지 않는다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>502</html>', {status: 502})));

        await expect(requestServerSync('/api/x', jsonRequest('PUT', {}), '저장 실패')).resolves.toBe(false);
        expect(toastMessages()).toEqual(['저장 실패']);
    });
});

describe('jsonRequest', () => {
    it('메서드·헤더·본문을 한 벌로 만든다', () => {
        expect(jsonRequest('PATCH', {id: 7})).toEqual({
            method: 'PATCH',
            headers: {'Content-Type': 'application/json'},
            body: '{"id":7}',
        });
    });
});

// 한 번의 사용자 동작이 서버 쓰기를 여러 건 일으키는 경로가 있다
// (예: 예약 취소 → 예약 PATCH + 고객 PUT). 서버가 죽으면 같은 안내가 겹쳐 쌓인다.
describe('알림 중복', () => {
    it('같은 문구가 이미 떠 있으면 겹쳐 쌓지 않는다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(500)));

        await requestServerSync('/api/a', jsonRequest('PUT', {}), '저장 실패');
        await requestServerSync('/api/b', jsonRequest('PUT', {}), '저장 실패');

        expect(toastMessages()).toEqual(['저장 실패']);
    });

    it('문구가 다르면 각각 띄운다 — 무엇이 실패했는지 구분돼야 한다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(500)));

        await requestServerSync('/api/a', jsonRequest('PUT', {}), '예약 저장 실패');
        await requestServerSync('/api/b', jsonRequest('PUT', {}), '고객 저장 실패');

        expect(toastMessages()).toEqual(['예약 저장 실패', '고객 저장 실패']);
    });
});

// 게스트 스냅샷 보호: 서버 모드의 맵은 받은 달만이라, 스냅샷에 쓰면 게스트 데이터가 그 달들만 남는다.
describe('syncReservationState', () => {
    function memoryStorage(): Storage {
        const data = new Map<string, string>();
        return {
            get length() { return data.size; },
            clear: () => data.clear(),
            getItem: (k) => data.get(k) ?? null,
            key: (i) => [...data.keys()][i] ?? null,
            removeItem: (k) => { data.delete(k); },
            setItem: (k, v) => { data.set(k, String(v)); },
        };
    }
    const r = {id: 1, customerId: 1, date: '2026-12-01', startTime: '10:00', endTime: '11:00', service: '커트', status: 'active' as const};
    const snapshotReservations = () => (JSON.parse(localStorage.getItem('takeaseat.local-db.v1') ?? '{}') as {reservations?: unknown[]}).reservations;

    beforeEach(() => {
        const local = memoryStorage();
        vi.stubGlobal('localStorage', local);
        vi.stubGlobal('sessionStorage', memoryStorage());
        vi.stubGlobal('window', {localStorage: local, dispatchEvent: () => true});
        markReservationMapPartial(false);
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        markReservationMapPartial(false);
    });

    it('게스트는 맵 전체를 스냅샷에 쓴다', () => {
        syncReservationState({'2026-12-01': [r]}, []);
        expect(snapshotReservations()).toHaveLength(1);
    });

    it('서버 모드(로그인 표식)는 쓰지 않는다', () => {
        sessionStorage.setItem('takeaseat.authenticated', '1');
        syncReservationState({'2026-12-01': [r]}, []);
        expect(snapshotReservations()).toBeUndefined();
    });

    it('달 단위로 받은 일부 맵이면 로그인 표식이 없어도 쓰지 않는다', () => {
        markReservationMapPartial();
        syncReservationState({'2026-12-01': [r]}, []);
        expect(snapshotReservations()).toBeUndefined();
    });
});
