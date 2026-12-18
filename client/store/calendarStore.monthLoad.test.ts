// 달 단위 불러오기(서버 모드): 보이는 달 ±1 + 오늘 달만 받고, 받은 달은 다시 안 받고,
// 받는 사이 저장이 시작되면 그 응답으로 덮지 않으며, 게스트는 서버에 묻지 않는다.
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ensureDateMonths, ensureMonths, ensureVisibleMonths, MONTH_LOAD_FAILED_TOAST_KEY, reloadVisibleMonths, reservationEditSeq, useCalendarStore} from './calendarStore';
import {useToastStore} from './toastStore';
import type {Reservation} from '../features/reservations/model';
import {addMonths, monthOf} from '../features/reservations/monthLoad';
import {localTodayKey} from '../utils/reservations';
import {ViewType} from '../utils/constants';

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

function reservation(id: number, date: string): Reservation {
    return {id, customerId: 1, date, startTime: '10:00', endTime: '11:00', service: '커트', status: 'active'};
}

function json(body: unknown): Response {
    return new Response(JSON.stringify(body), {status: 200});
}

/** 부를 때마다 새 응답(본문은 한 번만 읽힌다). */
function respond(body: unknown) {
    return vi.fn(() => Promise.resolve(json(body)));
}

async function settle(): Promise<void> {
    for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
}

function setTarget(date: Date, view: string): void {
    useCalendarStore.setState({
        target: {full: date, fullYear: date.getFullYear(), month: date.getMonth(), date: date.getDate(), day: date.getDay()},
        view: {type: view},
        reservationListFilter: null,
    });
}

/** GET ?from=&to= 들. */
function rangeCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
    return fetchMock.mock.calls
        .map(([url, init]) => (init?.method ? null : String(url)))
        .filter((url): url is string => url !== null && url.includes('from='))
        .map((url) => url.replace('/api/reservations?', ''));
}

const todayMonth = monthOf(localTodayKey());

beforeEach(async () => {
    vi.stubGlobal('sessionStorage', memoryStorage());
    vi.stubGlobal('localStorage', memoryStorage());
    sessionStorage.setItem('takeaseat.authenticated', '1');
    // 앞 테스트가 받은 달·받는 중인 달을 비운다
    vi.stubGlobal('fetch', respond({reservations: []}));
    await reloadVisibleMonths().catch(() => {});
    useCalendarStore.setState({reservationMap: {}, loadedMonths: []});
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('ensureVisibleMonths', () => {
    it('월 보기(오늘 달): 앞뒤 한 달까지 한 번에 받고, 다시 부르면 안 받는다', async () => {
        const fetchMock = respond({reservations: [reservation(1, `${todayMonth}-03`)]});
        vi.stubGlobal('fetch', fetchMock);
        setTarget(new Date(), ViewType.Month);

        await ensureVisibleMonths();
        const prev = addMonths(todayMonth, -1);
        const next = addMonths(todayMonth, 1);
        expect(rangeCalls(fetchMock)).toHaveLength(1);
        expect(rangeCalls(fetchMock)[0]).toMatch(new RegExp(`^from=${prev}-01&to=${next}-\\d\\d$`));
        expect(useCalendarStore.getState().loadedMonths).toEqual([prev, todayMonth, next]);
        expect(useCalendarStore.getState().reservationMap[`${todayMonth}-03`].map((r) => r.id)).toEqual([1]);

        await ensureVisibleMonths();
        expect(rangeCalls(fetchMock)).toHaveLength(1);
    });

    it('주 보기가 달 경계를 걸치면 두 달 모두 ±1, 오늘 달은 따로', async () => {
        const fetchMock = respond({reservations: []});
        vi.stubGlobal('fetch', fetchMock);
        // 2030-01-01(화) 주 = 2029-12-30 ~ 2030-01-05
        setTarget(new Date(2030, 0, 1), ViewType.Week);

        await ensureVisibleMonths();
        expect(rangeCalls(fetchMock)).toContain('from=2029-11-01&to=2030-02-28');
        expect(rangeCalls(fetchMock)).toHaveLength(2);
        expect(useCalendarStore.getState().loadedMonths).toEqual(expect.arrayContaining(['2029-11', '2029-12', '2030-01', '2030-02', todayMonth]));
    });

    it('한 달 넘기면 새로 보이는 다음 달 하나만 받는다', async () => {
        const fetchMock = respond({reservations: []});
        vi.stubGlobal('fetch', fetchMock);
        setTarget(new Date(2030, 5, 15), ViewType.Month);
        await ensureVisibleMonths();
        fetchMock.mockClear();

        setTarget(new Date(2030, 6, 15), ViewType.Month);
        await ensureVisibleMonths();
        expect(rangeCalls(fetchMock)).toEqual(['from=2030-08-01&to=2030-08-31']);
    });

    it('연 보기에서 목록이 먼 달을 고르면 그 달 ±1 만 더 받는다(사이 달은 안 받는다)', async () => {
        const fetchMock = respond({reservations: []});
        vi.stubGlobal('fetch', fetchMock);
        setTarget(new Date(2033, 11, 1), ViewType.Year);
        useCalendarStore.setState({reservationListFilter: {type: 'month', year: 2033, month: 2}});

        await ensureVisibleMonths();
        expect(rangeCalls(fetchMock)).toEqual(expect.arrayContaining(['from=2033-02-01&to=2033-04-30', 'from=2033-11-01&to=2034-01-31']));
        expect(useCalendarStore.getState().loadedMonths).not.toContain('2033-07');
    });
});

describe('저장 대기와 섞임', () => {
    it('받는 사이 저장이 시작되면 그 응답은 버리고 저장이 끝난 뒤 다시 받는다', async () => {
        const day = '2030-03-10';
        let firstGet: (value: Response) => void = () => {};
        let gets = 0;
        const fetchMock = vi.fn((url: string, init?: RequestInit) => {
            if (init?.method === 'POST') return Promise.resolve(json({reservation: reservation(50, day)}));
            if (!url.includes('from=')) return Promise.resolve(json({}));
            gets += 1;
            if (gets === 1) return new Promise<Response>((resolve) => { firstGet = resolve; });
            return Promise.resolve(json({reservations: [reservation(50, day)]}));
        });
        vi.stubGlobal('fetch', fetchMock);

        const loading = ensureMonths('2030-03', '2030-03');
        await settle();
        useCalendarStore.getState().addReservation(reservation(-1, day));
        // 저장 전에 보낸 조회 응답(새 예약 없음)
        firstGet(json({reservations: []}));
        await loading;

        expect(gets).toBe(2);
        expect(useCalendarStore.getState().reservationMap[day].map((r) => r.id)).toEqual([50]);
    });

    it('재조회(무효화) 전에 보낸 요청의 응답은 버린다', async () => {
        let firstGet: (value: Response) => void = () => {};
        let gets = 0;
        vi.stubGlobal('fetch', vi.fn(() => {
            gets += 1;
            if (gets === 1) return new Promise<Response>((resolve) => { firstGet = resolve; });
            return Promise.resolve(json({reservations: [reservation(2, `${todayMonth}-02`)]}));
        }));
        setTarget(new Date(), ViewType.Day);

        const stale = ensureVisibleMonths();
        await settle();
        const fresh = reloadVisibleMonths();
        firstGet(json({reservations: [reservation(1, `${todayMonth}-01`)]}));
        await Promise.all([stale, fresh]);

        const map = useCalendarStore.getState().reservationMap;
        expect(map[`${todayMonth}-01`]).toBeUndefined();
        expect(map[`${todayMonth}-02`].map((r) => r.id)).toEqual([2]);
    });
});

describe('겹침 검사 전 보장·게스트', () => {
    it('ensureDateMonths 는 그 날짜 달을 받은 뒤 맵을 준다', async () => {
        vi.stubGlobal('fetch', respond({reservations: [reservation(9, '2031-04-20')]}));
        const map = await ensureDateMonths(['2031-04-20', '2031-04-02']);
        expect(map['2031-04-20'].map((r) => r.id)).toEqual([9]);
        expect(useCalendarStore.getState().loadedMonths).toContain('2031-04');
    });

    it('받는 사이 재조회로 응답이 버려져도 그 달을 다시 받아서 준다', async () => {
        let firstGet: (value: Response) => void = () => {};
        let gets = 0;
        vi.stubGlobal('fetch', vi.fn((url: string) => {
            if (!url.includes('2031-06')) return Promise.resolve(json({reservations: []}));
            gets += 1;
            if (gets === 1) return new Promise<Response>((resolve) => { firstGet = resolve; });
            return Promise.resolve(json({reservations: [reservation(11, '2031-06-10')]}));
        }));
        setTarget(new Date(2031, 0, 1), ViewType.Month);

        const checking = ensureDateMonths(['2031-06-10']);
        await settle();
        await reloadVisibleMonths();
        firstGet(json({reservations: []}));
        const map = await checking;
        expect(gets).toBe(2);
        expect(map['2031-06-10'].map((r) => r.id)).toEqual([11]);
    });

    it('끝내 못 받으면 던진다(안 받은 달로 겹침 검사를 통과시키지 않는다)', async () => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', {status: 500}))));
        await expect(ensureDateMonths(['2031-07-01'])).rejects.toThrow();
    });

    it('게스트는 서버에 묻지 않고 맵을 그대로 쓴다', async () => {
        sessionStorage.removeItem('takeaseat.authenticated');
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        useCalendarStore.setState({reservationMap: {'2031-04-20': [reservation(3, '2031-04-20')]}});
        setTarget(new Date(2031, 3, 20), ViewType.Week);

        await ensureVisibleMonths();
        await reloadVisibleMonths();
        expect((await ensureDateMonths(['2031-05-01']))['2031-04-20'].map((r) => r.id)).toEqual([3]);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('reservationEditSeq', () => {
    it('달 불러오기로 바뀐 맵은 세지 않고, 쓰기로 바뀐 맵만 센다', async () => {
        vi.stubGlobal('fetch', respond({reservations: [reservation(4, '2032-01-05')]}));
        const before = reservationEditSeq();
        await ensureMonths('2032-01', '2032-01');
        expect(reservationEditSeq()).toBe(before);

        useCalendarStore.setState({reservationMap: {}});
        expect(reservationEditSeq()).toBe(before + 1);
    });

    it('재조회(동기화·병합·탭 복귀)로 받은 맵은 쓰기로 센다 — 매출·고객 서버 조회도 다시 받게', async () => {
        vi.stubGlobal('fetch', respond({reservations: []}));
        setTarget(new Date(2032, 4, 1), ViewType.Day);
        const before = reservationEditSeq();
        await reloadVisibleMonths();
        expect(reservationEditSeq()).toBeGreaterThan(before);
    });
});

describe('달 불러오기 실패 토스트', () => {
    function showFailedToast(): void {
        useToastStore.setState({toasts: []});
        useToastStore.getState().show('예약을 불러오지 못했습니다.', 'error', {label: '다시 시도', onClick: () => {}, key: MONTH_LOAD_FAILED_TOAST_KEY});
        useToastStore.getState().show('다른 안내', 'info');
    }
    const failedToastShown = () => useToastStore.getState().toasts.some((t) => t.action?.key === MONTH_LOAD_FAILED_TOAST_KEY);

    it('보이는 달을 다른 길로 받아 성공하면 닫힌다(다른 토스트는 둔다)', async () => {
        setTarget(new Date(2033, 2, 10), ViewType.Month);
        showFailedToast();
        vi.stubGlobal('fetch', respond({reservations: []}));

        await ensureDateMonths(['2033-03-10']);
        expect(failedToastShown()).toBe(false);
        expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual(['다른 안내']);
    });

    it('보이지 않는 달만 받았으면 그대로 둔다', async () => {
        setTarget(new Date(2033, 2, 10), ViewType.Month);
        showFailedToast();
        vi.stubGlobal('fetch', respond({reservations: []}));

        await ensureMonths('2034-01', '2034-01');
        expect(failedToastShown()).toBe(true);
    });
});
