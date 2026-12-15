// 안내 보냄 표시(setReservationNotice): 화면엔 바로, 서버 값으로 맞추고, 실패하면 그 종류만 되돌린다.
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {useCalendarStore} from './calendarStore';
import {useToastStore} from './toastStore';
import type {Reservation} from '../features/reservations/model';
import {findReservationInMap} from '../features/reservations/lookup';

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

const AT = '2026-12-08T05:02:00.000Z';
const base: Reservation = {
    id: 7, date: '2026-12-05', startTime: '14:00', endTime: '15:00', service: '커트', customerId: 1, status: 'active',
    noticeSent: {confirm: {at: AT, via: 'sms'}},
};

const current = () => findReservationInMap(useCalendarStore.getState().reservationMap, base.id);
const errors = () => useToastStore.getState().toasts.filter((t) => t.type === 'error').map((t) => t.message);

describe('setReservationNotice', () => {
    beforeEach(() => {
        vi.stubGlobal('sessionStorage', memoryStorage());
        vi.stubGlobal('localStorage', memoryStorage());
        useToastStore.setState({toasts: []});
        useCalendarStore.setState({reservationMap: {[base.date]: [base]}, reservationHistory: []});
    });
    afterEach(() => vi.unstubAllGlobals());

    describe('로그인', () => {
        beforeEach(() => sessionStorage.setItem('takeaseat.authenticated', '1'));

        it('바로 표시하고, 서버가 돌려준 기록 전체로 맞춘다', async () => {
            const serverValue = {confirm: {at: AT, via: 'sms'}, remind: {at: AT, via: 'kakao'}, change: {at: AT, via: 'copy'}};
            const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({noticeSent: serverValue}), {status: 200}));
            vi.stubGlobal('fetch', fetchMock);

            const pending = useCalendarStore.getState().setReservationNotice(base.id, 'remind', 'kakao');
            expect(current()?.noticeSent?.remind?.via).toBe('kakao');
            await expect(pending).resolves.toBe(true);

            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe('/api/reservations/notice');
            expect(init.method).toBe('POST');
            expect(JSON.parse(init.body)).toEqual({id: 7, kind: 'remind', via: 'kakao'});
            // 다른 직원이 남긴 변경 안내도 들어온다
            expect(current()?.noticeSent).toEqual(serverValue);
        });

        it('되돌리기는 DELETE, 다 지워지면 noticeSent 가 빠진다', async () => {
            const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({noticeSent: null}), {status: 200}));
            vi.stubGlobal('fetch', fetchMock);

            await expect(useCalendarStore.getState().setReservationNotice(base.id, 'confirm', null)).resolves.toBe(true);
            expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
            expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({id: 7, kind: 'confirm'});
            expect(current()).not.toHaveProperty('noticeSent');
        });

        it('실패하면 그 종류만 되돌리고 오류 토스트', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', {status: 500})));
            await expect(useCalendarStore.getState().setReservationNotice(base.id, 'remind', 'sms')).resolves.toBe(false);
            expect(current()?.noticeSent).toEqual(base.noticeSent);
            expect(errors()).toEqual(['보냄 표시를 저장하지 못했어요. 다시 시도해 주세요.']);

            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
            await expect(useCalendarStore.getState().setReservationNotice(base.id, 'confirm', null)).resolves.toBe(false);
            expect(current()?.noticeSent).toEqual(base.noticeSent);
        });

        it('같은 종류를 잇달아 눌러 둘 다 실패하면 처음 값으로 돌아간다(저장 안 된 표시가 남지 않는다)', async () => {
            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
            const first = useCalendarStore.getState().setReservationNotice(base.id, 'remind', 'copy');
            const second = useCalendarStore.getState().setReservationNotice(base.id, 'remind', 'kakao');
            await Promise.all([first, second]);
            expect(current()?.noticeSent).toEqual(base.noticeSent);
        });

        it('먼저 온 응답이 보내는 중인 다른 종류 표시를 지우지 않는다', async () => {
            let releaseRemind: (r: Response) => void = () => {};
            vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
                const {kind} = JSON.parse(String(init.body));
                if (kind === 'remind') return new Promise<Response>((resolve) => { releaseRemind = resolve; });
                // 확정 응답엔 아직 전날 안내가 없다
                return Promise.resolve(new Response(JSON.stringify({noticeSent: {confirm: {at: AT, via: 'copy'}}}), {status: 200}));
            }));
            const remind = useCalendarStore.getState().setReservationNotice(base.id, 'remind', 'sms');
            await useCalendarStore.getState().setReservationNotice(base.id, 'confirm', 'copy');
            expect(current()?.noticeSent?.remind?.via).toBe('sms');
            releaseRemind(new Response(JSON.stringify({noticeSent: {confirm: {at: AT, via: 'copy'}, remind: {at: AT, via: 'sms'}}}), {status: 200}));
            await remind;
            expect(current()?.noticeSent).toEqual({confirm: {at: AT, via: 'copy'}, remind: {at: AT, via: 'sms'}});
        });

        it('예약 수정 응답이 보내는 중인 표시를 옛 값으로 덮지 않는다', async () => {
            let releaseNotice: (r: Response) => void = () => {};
            vi.stubGlobal('fetch', vi.fn((url: string) => {
                if (url === '/api/reservations/notice') return new Promise<Response>((resolve) => { releaseNotice = resolve; });
                // PUT 응답은 표시를 누르기 전 DB 값
                return Promise.resolve(new Response(JSON.stringify({reservation: {...base, memo: '수정'}}), {status: 200}));
            }));
            const notice = useCalendarStore.getState().setReservationNotice(base.id, 'remind', 'sms');
            useCalendarStore.getState().updateReservation(base, {...base, memo: '수정'});
            for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
            expect(current()?.memo).toBe('수정');
            expect(current()?.noticeSent?.remind?.via).toBe('sms');
            releaseNotice(new Response(JSON.stringify({noticeSent: {...base.noticeSent, remind: {at: AT, via: 'sms'}}}), {status: 200}));
            await notice;
        });
    });

    it('게스트는 서버에 안 보내고 기기 시각으로 남긴다', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        await expect(useCalendarStore.getState().setReservationNotice(base.id, 'cancel', 'copy')).resolves.toBe(true);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(current()?.noticeSent?.cancel?.via).toBe('copy');
        expect(current()?.noticeSent?.confirm).toEqual(base.noticeSent?.confirm);
    });
});
