-- 전날·당일 아침 안내 알림 설정(매장 단위, 웹·앱 공용). NULL = 처음 값(켜짐 18:00 / 09:00). 가산만.
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "noticeAlertsJson" JSONB;
