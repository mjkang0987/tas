/** 그 날짜들(`YYYY-MM-DD`)의 달을 모두 받았나. 맵은 받은 달만 들고 있어, 안 받은 달의 날짜로 센 숫자는 일부다. 날짜가 없으면 false. */
export function monthsLoaded(loadedMonths: readonly string[], dateKeys: readonly string[]): boolean {
    const dates = dateKeys.filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key));
    return dates.length > 0 && dates.every((key) => loadedMonths.includes(key.slice(0, 7)));
}
