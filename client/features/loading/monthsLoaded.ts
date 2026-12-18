/** 그 날짜들(`YYYY-MM-DD`)의 달을 모두 받았나. 맵은 받은 달만 들고 있어, 안 받은 달의 날짜로 센 숫자는 일부다. 날짜가 없으면 false. */
export function monthsLoaded(loadedMonths: readonly string[], dateKeys: readonly string[]): boolean {
    const dates = dateKeys.filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key));
    return dates.length > 0 && dates.every((key) => loadedMonths.includes(key.slice(0, 7)));
}

/** 월 보기 날짜 칸 이름(`month` 는 1~12). 그 달을 다 받기 전(`count` null)엔 건수를 빼 '0건'으로 읽히지 않게 한다. */
export function dateCellLabel(month: number, date: number, count: number | null): string {
    return count == null ? `${month}월 ${date}일 예약 보기` : `${month}월 ${date}일 예약 ${count}건 보기`;
}
