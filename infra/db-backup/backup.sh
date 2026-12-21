#!/bin/sh
# 운영 DB 를 pg_dump -Fc 로 떠서 GCS 마운트(/backup)에 올린다. 읽기만 한다.
# DATABASE_URL: Secret Manager tas-database-url (transaction pooler 6543).
# pg_dump 는 transaction 모드에서 못 도니 같은 호스트의 session 모드(5432)로 바꾸고 ?pgbouncer=true 를 뗀다.
set -eu

: "${DATABASE_URL:?DATABASE_URL 없음}"
OUT_DIR="${OUT_DIR:-/backup}"
URL=$(printf '%s' "$DATABASE_URL" | sed -e 's#:6543/#:5432/#' -e 's#?.*$##')
NAME="tas-$(TZ=Asia/Seoul date +%Y%m%d-%H%M).dump"
TMP="/tmp/$NAME"

# 쓰기를 세션 단위로 막아 둔다(pg_dump 는 원래 읽기만 하지만 이중 안전장치).
PGOPTIONS='-c default_transaction_read_only=on' pg_dump -Fc --no-owner --no-privileges -f "$TMP" "$URL"

# 덤프가 읽히는지 확인하고 나서 올린다. 실패하면 set -e 로 exit != 0.
ENTRIES=$(pg_restore --list "$TMP" | grep -c '^[0-9]')
[ "$ENTRIES" -gt 0 ] || { echo "pg_restore --list 항목 0개" >&2; exit 1; }

cp "$TMP" "$OUT_DIR/$NAME"
SIZE=$(wc -c < "$OUT_DIR/$NAME")
[ "$SIZE" -gt 0 ] || { echo "업로드된 파일 크기 0" >&2; exit 1; }
echo "backup ok: $NAME size=${SIZE}B toc_entries=$ENTRIES"
