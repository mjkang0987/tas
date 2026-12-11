import {groupByDate, type Reservation, type ReservationMap} from './model';

/** 달 키 `YYYY-MM`. 날짜키(`YYYY-MM-DD`)의 앞 7자. */
export function monthOf(dateKey: string): string {
    return dateKey.slice(0, 7);
}

/** `YYYY-MM` 에 달을 더한다(음수면 뺀다). */
export function addMonths(month: string, delta: number): string {
    const [y, m] = month.split('-').map(Number);
    const index = y * 12 + (m - 1) + delta;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** from~to 사이 달(양끝 포함, 오름차순). from 이 뒤면 빈 배열. */
export function monthsBetween(from: string, to: string): string[] {
    const months: string[] = [];
    for (let m = from; m <= to; m = addMonths(m, 1)) months.push(m);
    return months;
}

function lastDayKey(month: string): string {
    const [y, m] = month.split('-').map(Number);
    return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

/** 받을 달들을 이어진 묶음으로 — 묶음 하나가 `GET ?from=&to=` 한 번이다. */
export function monthRuns(months: readonly string[]): Array<{from: string; to: string; months: string[]}> {
    const sorted = [...new Set(months)].sort();
    const runs: string[][] = [];
    for (const month of sorted) {
        const last = runs[runs.length - 1];
        if (last && addMonths(last[last.length - 1], 1) === month) last.push(month);
        else runs.push([month]);
    }
    return runs.map((run) => ({from: `${run[0]}-01`, to: lastDayKey(run[run.length - 1]), months: run}));
}

/**
 * 받은 달의 날짜키를 서버 목록으로 통째로 갈아끼운다. 다른 달은 그대로 두되, 받은 목록에 있는 번호는 다른 달에서 뺀다
 * (그 사이 다른 달로 옮겨진 예약이 옛 날짜에 남아 두 번 보이지 않게).
 */
export function replaceMonths(map: ReservationMap, months: readonly string[], reservations: readonly Reservation[]): ReservationMap {
    const replaced = new Set(months);
    const rows = reservations.filter((r) => replaced.has(monthOf(r.date)));
    const ids = new Set(rows.map((r) => r.id));
    const next: ReservationMap = {};
    for (const [dateKey, list] of Object.entries(map)) {
        if (replaced.has(monthOf(dateKey))) continue;
        const kept = list.filter((r) => !ids.has(r.id));
        if (kept.length > 0) next[dateKey] = kept.length === list.length ? list : kept;
    }
    return {...next, ...groupByDate(rows)};
}
