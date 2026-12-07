// 네이버 동기화의 '어디까지 처리했나' 계산. DB·fetch 없는 순수 함수라 단위 테스트한다.
import type {EmailFetchResult} from './gmail-client';

// 한 실행에서 목록 하나(예약/취소)당 받는 메일 수 상한. 몇 주치가 밀려도 한 번에 수백 통을
// 두드리지 않고 나눠서 따라잡는다. 워터마크는 다음 조회 때 1일 겹쳐 읽으므로(helpers OVERLAP_MS),
// 하루치 메일보다 커야 한다 — 작으면 매 실행이 겹침 구간만 다시 읽고 앞으로 못 나간다.
// shortcut: 고칠 수 없는 파싱 실패 메일이 막고 있으면 그 뒤 상한 너머는 못 받는다, 그런 메일이 생기면 건너뛰기 기록이 필요.
export const MAX_EMAILS_PER_LIST = 100;

// 호출 제한을 맞은 뒤엔 남은 메일을 부르지 않는다. 같은 제한을 건마다 두드려 봐야 실패만 쌓인다.
export function isRateLimitFailure(result: EmailFetchResult): boolean {
    return !result.ok && (result.failure.reason === 'rate_limited' || result.failure.reason === 'cooldown');
}

// Gmail messages.list 는 최신순으로 준다. 오래된 순으로 뒤집어 앞에서 cap 개만 이번 실행에 처리한다.
// shortcut: 최신순 정렬은 Gmail 관례(문서 보장 아님)에 기댄다, 어긋나면 id 대신 internalDate로 정렬하는 조회가 필요.
export function oldestFirst(idsNewestFirst: string[], cap: number): {ids: string[]; capped: boolean} {
    const ids = [...idsNewestFirst].reverse();
    return {ids: ids.slice(0, cap), capped: ids.length > cap};
}

// 메일을 오래된 순으로 concurrency 개씩 받는다. 호출 제한을 맞으면 그 묶음까지만 받고
// 나머지는 부르지 않고 rate_limited 로 채운다. stop 은 예약·취소 두 목록이 공유한다.
export async function fetchUntilRateLimited(
    ids: string[],
    fetchOne: (id: string) => Promise<EmailFetchResult>,
    concurrency: number,
    stop: {rateLimited: boolean},
): Promise<EmailFetchResult[]> {
    const results: EmailFetchResult[] = [];
    for (let i = 0; i < ids.length; i += concurrency) {
        const batch = ids.slice(i, i + concurrency);
        if (stop.rateLimited) {
            for (let j = 0; j < batch.length; j++) {
                results.push({ok: false, failure: {reason: 'rate_limited', detail: '앞선 호출 제한으로 미룸'}});
            }
            continue;
        }
        const settled = await Promise.allSettled(batch.map((id) => fetchOne(id)));
        for (const r of settled) {
            const value: EmailFetchResult = r.status === 'fulfilled'
                ? r.value
                : {ok: false, failure: {reason: 'network', detail: String(r.reason)}};
            if (isRateLimitFailure(value)) stop.rateLimited = true;
            results.push(value);
        }
    }
    return results;
}

// 목록 하나에서 워터마크를 어디까지 옮겨도 되는지.
//   doneAt: 오래된 순 처리 결과. 완전히 처리했으면 수신 시각(ms), 실패·미처리면 null.
//   sawWholeList: 목록을 끝까지 받았고(complete) 상한으로 자르지도 않았다.
// 'all' = 이 목록은 다 봤다. number = 앞에서부터 끊김 없이 처리한 마지막 메일 시각.
// null = 한 통도 못 나갔다(또는 목록이 잘려 가장 오래된 메일을 못 봤다).
// 실패한 메일보다 뒤로는 절대 넘기지 않는다 — 넘기면 그 메일이 다음 조회 범위 밖으로 나가 유실된다.
export function listWatermark(doneAt: Array<number | null>, sawWholeList: boolean, listComplete: boolean): number | 'all' | null {
    // 목록 자체가 잘렸으면(페이지 실패·쿨다운) 받은 것이 최신 쪽이라 가장 오래된 메일을 모른다.
    if (!listComplete) return null;
    let last: number | null = null;
    for (const at of doneAt) {
        if (at === null || !Number.isFinite(at)) return last;
        last = at;
    }
    return sawWholeList ? 'all' : last;
}

// 두 목록의 안전한 지점 중 더 이른 쪽. 둘 다 다 봤으면 실행 시작 시각.
// 취소는 예약보다 늦게 오므로, 더 이른 쪽에서 멈추면 처리 안 된 예약의 취소도 다음 범위에 남는다.
export function nextWatermark(lists: Array<number | 'all' | null>, runStartedAt: Date): Date | null {
    let at = runStartedAt.getTime();
    for (const w of lists) {
        if (w === null) return null;
        if (w !== 'all') at = Math.min(at, w);
    }
    return new Date(at);
}
