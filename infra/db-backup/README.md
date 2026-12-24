# 운영 DB 일일 백업 (pg_dump → GCS)

운영 DB(Supabase 무료 플랜)는 자동 백업이 없다. 2026-07 전체 삭제 사고 뒤, 매일 한 번 `pg_dump -Fc` 를 떠서 GCS 에 30일 보관한다.

## 구성

| 리소스 | 이름 | 비고 |
|---|---|---|
| GCS 버킷 | `gs://tas-db-backup-8b4b4c0c` | asia-northeast3, 공개 접근 차단(enforced), uniform access, **30일 지난 객체 삭제**, 소프트 삭제 7일(기본값) |
| 이미지 | `asia-northeast3-docker.pkg.dev/project-8b4b4c0c-12be-4870-883/cloud-run-source-deploy/tas-db-backup:latest` | `postgres:18-alpine` + `backup.sh` |
| Cloud Run Job | `tas-db-backup` (asia-northeast3) | 1 CPU · 512Mi · 제한 10분 · 재시도 1, 버킷을 `/backup` 에 마운트 |
| Cloud Scheduler | `tas-db-backup-daily` | 매일 04:00 Asia/Seoul, Job 실행 API 호출 |
| 서비스 계정 | `tas-db-backup@project-8b4b4c0c-12be-4870-883.iam.gserviceaccount.com` | 시크릿 `tas-database-url`·`tas-slack-webhook-ops` accessor, 버킷 objectCreator·objectViewer, Job run.invoker. **삭제 권한 없음** |

- 접속: 앱이 쓰는 시크릿 `tas-database-url`(transaction pooler 6543)을 그대로 받고, 스크립트가 **같은 호스트의 session 모드 5432** 로 바꿔 `?pgbouncer=true` 를 뗀다. 새 시크릿 없음.
- 세션을 `default_transaction_read_only=on` 으로 열어 쓰기를 막는다.
- 덤프를 `/tmp` 에 받아 `pg_restore --list` 로 읽히는지 확인한 뒤 버킷에 복사한다. 확인·복사·크기 중 하나라도 실패하면 exit != 0.
- 실패하면 Slack ops 채널에 알린다(시도마다 1건, 첫 실패 뒤 자동 재시도 1회). 스크립트가 뜨지도 못한 실패(스케줄러·이미지·메모리 초과·시간 초과)는 알리지 못한다.
- 파일 이름: `tas-YYYYMMDD-HHMM.dump`(서울 시각).
- pg_dump 는 서버 버전 이상이어야 한다. 운영은 2026-12 기준 17.6, 이미지는 18. Supabase 가 19 로 올리면 Job 이 실패하니 `Dockerfile` 의 메이저를 올리고 다시 빌드한다.
- 비용: 덤프 약 0.5MB × 30개 + Job 하루 1회 약 10초 + Scheduler 1개(계정당 3개 무료). 사실상 0원.

## 만든 명령 (다시 만들 때)

```bash
P=project-8b4b4c0c-12be-4870-883; R=asia-northeast3; B=tas-db-backup-8b4b4c0c
SA=tas-db-backup@$P.iam.gserviceaccount.com
IMG=$R-docker.pkg.dev/$P/cloud-run-source-deploy/tas-db-backup:latest

gcloud services enable cloudscheduler.googleapis.com --project $P
gcloud storage buckets create gs://$B --project $P --location $R --uniform-bucket-level-access --public-access-prevention
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}' > lc.json
gcloud storage buckets update gs://$B --lifecycle-file=lc.json

gcloud iam service-accounts create tas-db-backup --project $P
gcloud storage buckets add-iam-policy-binding gs://$B --member serviceAccount:$SA --role roles/storage.objectCreator
gcloud storage buckets add-iam-policy-binding gs://$B --member serviceAccount:$SA --role roles/storage.objectViewer
gcloud secrets add-iam-policy-binding tas-database-url --project $P --member serviceAccount:$SA --role roles/secretmanager.secretAccessor
gcloud secrets add-iam-policy-binding tas-slack-webhook-ops --project $P --member serviceAccount:$SA --role roles/secretmanager.secretAccessor

# infra/db-backup 에서
gcloud builds submit . --project $P --region $R --tag $IMG

gcloud run jobs create tas-db-backup --project $P --region $R --image $IMG \
  --service-account $SA --set-secrets DATABASE_URL=tas-database-url:latest,SLACK_WEBHOOK_URL_OPS=tas-slack-webhook-ops:latest \
  --execution-environment gen2 --cpu 1 --memory 512Mi --task-timeout 10m --max-retries 1 \
  --add-volume name=backup,type=cloud-storage,bucket=$B --add-volume-mount volume=backup,mount-path=/backup
gcloud run jobs add-iam-policy-binding tas-db-backup --project $P --region $R --member serviceAccount:$SA --role roles/run.invoker

gcloud scheduler jobs create http tas-db-backup-daily --project $P --location $R \
  --schedule "0 4 * * *" --time-zone Asia/Seoul \
  --uri "https://run.googleapis.com/v2/projects/$P/locations/$R/jobs/tas-db-backup:run" --http-method POST \
  --oauth-service-account-email $SA --oauth-token-scope https://www.googleapis.com/auth/cloud-platform
```

스크립트를 바꾸면 `gcloud builds submit` 만 다시 하면 된다(Job 이 `:latest` 를 매 실행마다 받는다). 이 디렉터리는 `main` 의 Cloud Build 배포 트리거와 무관하다.

## 확인

```bash
gcloud run jobs execute tas-db-backup --project $P --region $R --wait     # 수동 실행
gcloud run jobs executions list --job tas-db-backup --project $P --region $R
gcloud storage ls -l gs://$B/
```

로그에 `backup ok: tas-...dump size=...B toc_entries=...` 가 찍히면 성공이다.
실패 알림 시험(운영 DB 는 읽기만, 파일은 남지 않음): `gcloud run jobs execute tas-db-backup --project $P --region $R --update-env-vars OUT_DIR=/no-such-dir --wait`

덤프에는 손님 개인정보가 들어 있다. **개인 PC 로 내려받지 않는다.**

## 복구

> ⚠️ **운영 DB 에 바로 `pg_restore` 하지 않는다.** `--clean` 은 운영 테이블을 지우고, 실패하면 반쯤 덮인 채로 남는다.
> 항상 **새 빈 DB** 에 먼저 복구해 내용을 확인한 뒤, 운영으로 옮길지(새 프로젝트로 전환 또는 필요한 행만 옮기기)를 사람이 정한다.
> CLAUDE.md 의 DB Safety 를 먼저 읽는다.

1. 새 빈 DB 를 만든다. 예: Supabase 새 프로젝트(같은 PG 메이저) 또는 Cloud SQL 임시 인스턴스. 그 DB 의 **direct 5432** URL 을 `RESTORE_URL` 로 둔다.
   대상이 운영 호스트가 아닌지 눈으로 확인한다: `psql "$RESTORE_URL" -XAtc 'select inet_server_addr(), current_database()'`.
2. 개인 PC 를 거치지 않도록 GCP 안(Cloud Shell 또는 같은 이미지)에서 받는다:

   ```bash
   gcloud storage cp gs://tas-db-backup-8b4b4c0c/tas-YYYYMMDD-HHMM.dump .
   pg_restore --list tas-YYYYMMDD-HHMM.dump | head          # 읽히는지
   pg_restore --no-owner --no-privileges --schema=public -d "$RESTORE_URL" tas-YYYYMMDD-HHMM.dump
   ```

   - pg_restore 는 덤프를 만든 pg_dump(18) 이상이어야 한다. Cloud Shell 버전이 낮으면 `docker run --rm -v $PWD:/d --entrypoint pg_restore postgres:18-alpine ...` 로.
   - `--schema=public` 은 앱 테이블만 복구한다. Supabase 내부 스키마(auth·storage 등)는 새 Supabase 프로젝트에 이미 있어 충돌하므로 뺀다.
3. 행 수·최근 예약 날짜를 확인하고 나서 다음 단계를 정한다. 다 쓴 덤프 파일은 지운다.

복원 시험: 2026-12-24 `tas-20261224-0400.dump` 를 Cloud Run 임시 Job 안의 빈 Postgres 18 에 복구, 오류 0건·테이블 35개. 앱 연결과 새 Supabase 프로젝트로의 복구는 아직 해 보지 않았다.
