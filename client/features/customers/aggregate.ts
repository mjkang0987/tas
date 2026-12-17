import type {ReservationStatus} from '../reservations/model';

/** 집계에 필요한 예약 칸만. 서버(DB 행)와 화면(예약 맵)이 같은 함수를 쓰게 최소로 둔다 */
export interface CustomerReservationRow {
    customerId: number;
    date: string;
    startTime: string;
    status?: ReservationStatus;
    service: string;
}

export interface CustomerAggregate {
    firstVisitDate: string | null;
    /** 상태 무관 전체 예약 수 */
    count: number;
    /** 오늘 이후 남은 예약(취소·노쇼·완료 아님) */
    booked: number;
    cancelled: number;
    /** 결제완료 + 날짜가 지난 진행·확정대기 예약(주소록 통계와 같은 규칙) */
    completed: number;
    noshow: number;
    /** 마지막 방문(취소·노쇼 제외, 날짜·시작시각 최신)의 시술. 없으면 '-' */
    recentService: string;
    lastVisitDate: string | null;
}

/**
 * 방문으로 치지 않는 상태. 화면 "신규" 표시가 써 온 규칙(옛 `syncCustomerFirstVisitDates`) 그대로 —
 * 확정대기(requested)는 방문으로 친다. 매출 신규/재방문은 `utils/revenue.ts` 의 별도 규칙이다.
 */
const NOT_VISIT: ReadonlySet<ReservationStatus | undefined> = new Set<ReservationStatus | undefined>(['cancelled', 'noshow']);

export function isVisitStatus(status: ReservationStatus | undefined): boolean {
    return !NOT_VISIT.has(status);
}

/** 고객별 첫 방문일(가장 이른 방문 예약 날짜). 방문이 없는 고객은 들어가지 않는다 */
export function firstVisitDateByCustomer(rows: Iterable<Pick<CustomerReservationRow, 'customerId' | 'date' | 'status'>>): Map<number, string> {
    const first = new Map<number, string>();
    for (const r of rows) {
        if (!isVisitStatus(r.status)) continue;
        const existing = first.get(r.customerId);
        if (!existing || r.date < existing) first.set(r.customerId, r.date);
    }
    return first;
}

/**
 * 화면 예약으로 센 첫 방문일(`counted`)을 고객 값(`current`)에 반영할 값.
 * `complete`(게스트: 맵이 전부)면 센 값이 정답이다. 서버 모드는 맵이 일부 달뿐이라 더 이른 방문이 생긴 경우만 확실하다 —
 * 그 밖에는(첫 방문 예약이 안 불러온 달에 있거나, 취소·이동됐거나) 서버 값(`refreshFirstVisitDates`)이 올 때까지 지금 값을 둔다.
 */
export function nextFirstVisitDate(current: string | null, counted: string | null, complete: boolean): string | null {
    if (complete) return counted;
    return counted && (!current || counted < current) ? counted : current;
}

/** 고객별 예약 집계. `today`(YYYY-MM-DD)보다 이른 진행 예약은 완료로 센다 — 주소록 통계 규칙 */
export function summarizeCustomers(rows: Iterable<CustomerReservationRow>, today: string): Map<number, CustomerAggregate> {
    const result = new Map<number, CustomerAggregate>();
    const lastVisit = new Map<number, CustomerReservationRow>();

    for (const r of rows) {
        let entry = result.get(r.customerId);
        if (!entry) {
            entry = {firstVisitDate: null, count: 0, booked: 0, cancelled: 0, completed: 0, noshow: 0, recentService: '-', lastVisitDate: null};
            result.set(r.customerId, entry);
        }
        entry.count++;
        if (r.status === 'cancelled') entry.cancelled++;
        else if (r.status === 'noshow') entry.noshow++;
        else if (r.status === 'completed' || r.date < today) entry.completed++;
        else entry.booked++;

        if (!isVisitStatus(r.status)) continue;
        if (!entry.firstVisitDate || r.date < entry.firstVisitDate) entry.firstVisitDate = r.date;
        const last = lastVisit.get(r.customerId);
        // 날짜·시각이 같으면 먼저 본 것을 둔다(옛 주소록의 안정 정렬과 같다)
        if (!last || r.date > last.date || (r.date === last.date && r.startTime > last.startTime)) lastVisit.set(r.customerId, r);
    }

    for (const [customerId, r] of lastVisit) {
        const entry = result.get(customerId)!;
        entry.recentService = r.service;
        entry.lastVisitDate = r.date;
    }
    return result;
}
