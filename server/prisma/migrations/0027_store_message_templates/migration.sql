-- 예약 안내 메시지 문구 틀(매장 단위). 사장님이 고친 종류만 저장한다.
-- 컬럼 추가만 — 기존 데이터 무변경. IF NOT EXISTS 로 멱등.
-- Supabase 운영에 **코드 배포 전에** 수동 선적용한다.

ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "messageTemplatesJson" JSONB;
