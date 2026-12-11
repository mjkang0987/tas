// 서버 모드 새 예약의 임시 번호 — 서버가 번호를 정하기 전까지 화면에서만 쓴다.
// 서버 번호(양수)와 겹치지 않게 음수로 준다: 맵이 일부 달만 들고 있으면 "맵 최댓값+1" 이 안 불러온 달의 진짜 번호와 겹쳐,
// 저장 뒤 번호를 옮길 때(mapReservationIds) 엉뚱한 예약을 건드린다.
// 세션 안에서 다시 쓰지 않는다 — 저장 뒤에도 옛 번호의 대기 줄·실패 기록(calendarStore)이 남아 있을 수 있다.
let lastTempId = 0;

export function nextTempReservationId(): number {
    lastTempId -= 1;
    return lastTempId;
}
