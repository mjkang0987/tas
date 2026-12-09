-- 예약 단건 이력(?id=)·고객별 예약(?customerId=) 조회용 인덱스. 인덱스 추가만 — 데이터 무변경. IF NOT EXISTS 로 멱등.
-- Supabase 운영에는 쓰기를 막지 않게 CONCURRENTLY 판(PR 본문)을 **코드 배포 전에** 수동 선적용한다.
-- (prisma migrate 는 트랜잭션 안에서 돌아 CONCURRENTLY 를 못 쓴다. 운영에서 먼저 만들어 두면 여기는 건너뛴다.)

CREATE INDEX IF NOT EXISTS "ReservationHistory_reservationId_idx" ON "ReservationHistory"("reservationId");

CREATE INDEX IF NOT EXISTS "Reservation_storeId_customerId_idx" ON "Reservation"("storeId", "customerId");
