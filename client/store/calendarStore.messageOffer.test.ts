// 예약 안내 제안 토스트가 언제 뜨는지 고정한다.
// 로그인(서버) 모드에선 서버 저장이 끝난 뒤에만 뜬다 — 실패한 변경을 손님에게 안내하면 안 된다.
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {useCalendarStore} from './calendarStore';
import {useToastStore} from './toastStore';
import type {Reservation} from '../features/reservations/model';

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

const base: Reservation = {id: 7, date: '2026-12-05', startTime: '14:00', endTime: '15:00', service: '커트', customerId: 1, assigneeId: 1, status: 'active'};

function offers(): string[] {
    return useToastStore.getState().toasts.filter((t) => t.action).map((t) => t.message);
}

// 날짜는 오늘 기준으로 계산한다(지난 날짜는 권하지 않으므로 고정 날짜를 쓰면 시간이 지나 깨진다)
function dayKey(offsetDays: number): string {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const created: Reservation = {...base, id: 20, date: dayKey(1)};

async function settle(): Promise<void> {
    for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
}

function seed(deleted = false): void {
    useCalendarStore.setState({
        reservationMap: {[base.date]: [base]},
        customerMap: {1: {id: 1, name: '김민지', tel: '010-1234-5678', deleted}},
        reservationHistory: [],
    });
}

describe('안내 제안 시점', () => {
    beforeEach(() => {
        vi.stubGlobal('sessionStorage', memoryStorage());
        vi.stubGlobal('localStorage', memoryStorage());
        useToastStore.setState({toasts: []});
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('로그인', () => {
        beforeEach(() => sessionStorage.setItem('takeaseat.authenticated', '1'));

        it('취소 저장이 성공하면 제안한다', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', {status: 200})));
            seed();
            useCalendarStore.getState().cancelReservation(base);
            expect(offers()).toEqual([]);
            await settle();
            expect(offers()).toEqual(['예약을 취소했어요']);
        });

        it('취소 저장이 실패하면 제안하지 않는다', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', {status: 500})));
            seed();
            useCalendarStore.getState().cancelReservation(base);
            await settle();
            expect(offers()).toEqual([]);
        });

        it('시간 변경 저장이 성공하면 변경 안내를, 실패하면 아무것도 제안하지 않는다', async () => {
            const moved = {...base, startTime: '16:00', endTime: '17:00'};
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({reservation: moved}), {status: 200})));
            seed();
            useCalendarStore.getState().updateReservation(base, moved);
            await settle();
            expect(offers()).toEqual(['예약을 바꿨어요']);

            useToastStore.setState({toasts: []});
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', {status: 500})));
            seed();
            useCalendarStore.getState().updateReservation(base, moved);
            await settle();
            expect(offers()).toEqual([]);
        });
        it('새 예약은 서버 저장이 성공한 뒤 서버 번호로 제안한다', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({reservation: {...created, id: 99}}), {status: 200})));
            seed();
            useCalendarStore.getState().addReservation(created);
            expect(offers()).toEqual([]);
            await settle();
            expect(offers()).toEqual(['예약을 저장했어요']);
            useToastStore.getState().toasts.find((t) => t.action)?.action?.onClick();
            expect(useCalendarStore.getState().messageSheet).toEqual({reservationId: 99, kind: 'confirm'});
        });

        it('지난 날짜 새 예약은 저장이 성공해도 제안하지 않는다', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({reservation: {...created, id: 22, date: dayKey(-1)}}), {status: 200})));
            seed();
            useCalendarStore.getState().addReservation({...created, id: 22, date: dayKey(-1)});
            await settle();
            expect(offers()).toEqual([]);
        });

        it('저장 응답 전에 취소한 새 예약은 취소 안내만 제안한다', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({reservation: {...created, id: 23}}), {status: 200})));
            seed();
            useCalendarStore.getState().addReservation({...created, id: 23});
            useCalendarStore.getState().cancelReservation({...created, id: 23});
            await settle();
            expect(offers()).toEqual(['예약을 취소했어요']);
        });

        it('새 예약 저장이 실패하면 제안하지 않는다', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', {status: 500})));
            seed();
            useCalendarStore.getState().addReservation({...created, id: 21});
            await settle();
            expect(offers()).toEqual([]);
        });
    });

    describe('게스트', () => {
        it('새 예약은 바로 제안하고, 번호 없음·지난 날짜·지운 고객·네이버 예약은 제안하지 않는다', () => {
            seed();
            useCalendarStore.getState().addReservation({...created, id: 30, date: dayKey(0)});
            expect(offers()).toEqual(['예약을 저장했어요']);

            useToastStore.setState({toasts: []});
            useCalendarStore.getState().addReservation({...created, id: 31, date: dayKey(-1)});
            useCalendarStore.getState().addReservation({...created, id: 32, naverBookingId: 'N1'});
            useCalendarStore.setState({customerMap: {1: {id: 1, name: '김민지', tel: ''}}});
            useCalendarStore.getState().addReservation({...created, id: 33});
            seed(true);
            useCalendarStore.getState().addReservation({...created, id: 34});
            expect(offers()).toEqual([]);
        });

        it('바로 제안하고, 지운 고객에게는 제안하지 않는다', () => {
            seed();
            useCalendarStore.getState().cancelReservation(base);
            expect(offers()).toEqual(['예약을 취소했어요']);

            // 같은 문구라도 다른 예약이면 따로 띄운다(뒤 예약의 안내를 잃지 않게)
            const other = {...base, id: 8, startTime: '17:00', endTime: '18:00'};
            useCalendarStore.setState((s) => ({reservationMap: {[base.date]: [...s.reservationMap[base.date], other]}}));
            useCalendarStore.getState().cancelReservation(other);
            expect(offers()).toEqual(['예약을 취소했어요', '예약을 취소했어요']);

            // 같은 예약·같은 종류는 한 장만
            useCalendarStore.getState().offerReservationMessage(8, 'cancel');
            expect(offers()).toHaveLength(2);

            useToastStore.setState({toasts: []});
            seed(true);
            useCalendarStore.getState().cancelReservation(base);
            expect(offers()).toEqual([]);
        });
    });
});
