-- 예약별 손님 안내 보냄 표시({종류: {at, via}}). 보내기 창 버튼을 누른 기록이고 실제 전송 확인은 아니다.
-- 컬럼 추가만: 기존 데이터 무변경. IF NOT EXISTS 로 멱등.
-- Supabase 운영에 **코드 배포 전에** 수동 선적용한다(공유 예약 select 가 이 칼럼을 읽는다).

ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "noticeSentJson" JSONB;
