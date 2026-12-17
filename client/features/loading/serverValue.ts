/** 서버에서 받아야 맞는 값의 화면 상태. `loading` 이면 로딩 표시, `error` 면 "불러오지 못했어요" + 다시 시도. */
export type ServerValue<T> = {status: 'loading'} | {status: 'error'} | {status: 'ready'; value: T};

/**
 * 서버 모드(`remote`)에선 받은 값(`fetched`)만 낸다. 받아 둔 달(맵)로 센 숫자는 일부라 맞는 숫자처럼 보이면 안 된다.
 * 받기 전이면 `loading`, 받은 값 없이 실패했으면 `error`. 다시 받다 실패하면 전에 받은 값을 둔다(그때는 전부를 센 값).
 * 게스트는 기기 데이터가 전부라 `local()` 을 바로 낸다.
 */
export function resolveServerValue<T>(remote: boolean, fetched: T | undefined, failed: boolean, local: () => T): ServerValue<T> {
    if (!remote) return {status: 'ready', value: local()};
    if (fetched !== undefined) return {status: 'ready', value: fetched};
    return failed ? {status: 'error'} : {status: 'loading'};
}

/** 받은 값, 아직 없으면(받기 전·실패) `fallback`. 계산에만 쓴다. 화면 숫자는 `status` 로 로딩·오류를 따로 그린다. */
export function readyValueOr<T>(state: ServerValue<T> | undefined, fallback: T): T {
    return state?.status === 'ready' ? state.value : fallback;
}
