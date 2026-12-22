# pg_dump 는 서버보다 같거나 높아야 한다(낮으면 덤프 거부, Job 이 실패로 끝난다).
# 운영 Supabase 는 2026-12 기준 17.6. 18 을 써서 Supabase 메이저 업그레이드에도 버틴다.
# 복구할 때도 이 이미지(pg_restore 18)를 쓴다.
FROM postgres:18-alpine
COPY backup.sh /backup.sh
ENTRYPOINT ["/bin/sh", "/backup.sh"]
