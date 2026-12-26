# 작업 계획

> 진행 중인 작업의 배경·범위·구현 항목·리스크를 적는다. 완료되면 비운다.
> 완료된 작업 기록은 git 히스토리에서 확인한다 (`git log -p -- plan.md`).

---

## PR 대기: 약관·방침 변경 안내를 페이지 맨 위에 표시 (`fix/policy-change-notice`, v0.80.7)
- 배경: 약관 제3조는 변경 30일 전 공지를 약속하는데 전체 사용자 공지 기능이 없다(`StoreNotice` 는 매장 → 손님용). 시행일 2027-01-27 이라 2026-12-28 까지 배포해야 한다.
- 구현: `client/content/policies/{terms,privacy}.ts` 맨 위 안내 문단(기존 blockquote). 페이지·레이어·풀페이지에 함께 나온다.
- 한계: 페이지를 연 사람만 본다. 로그인 화면 안내 띠·메일 공지는 하지 않았다.
- 남은 것: 2027-01-27 이후 약관 안내 문단과 부칙의 v1.0 문장을 뺀다.

## PR 대기: 이용약관을 실제 동작에 맞춤 (`fix/terms-login-info`, v0.80.6)
- 배경: 약관 v1.0 제5조는 이름·닉네임을 수집하지 않는다고 적어 개인정보처리방침·실제 동작(`syncAuthUser` 가 이메일·이름·프로필 이미지 저장)과 다르고, Apple 로그인이 빠져 있다. 스토어 심사 전에 맞춘다.
- 구현(`client/content/policies/terms.ts` v1.1): 제2조·제5조·제12조에 Apple 로그인, 제5조 수집 문구를 방침 준용으로, 게스트 저장 위치에 앱 추가, 개정 이력·부칙.
- 시행일 2027-01-27: 제3조가 불리하거나 중대한 변경은 30일 전 공지를 약속한다. 그 전까지는 v1.0 이 적용된다고 부칙에 적는다. **공지사항 등록은 사용자가 2026-12-28 까지.**
- 재동의: `CURRENT_TERMS_VERSION` 은 올리지 않았다(결정 필요). 제3조 3항의 계속 이용 동의로 처리.
- 범위 밖: 제2조 5호·제7조의 예약 손님 정보는 메일 연동만 적어 직접 입력·온라인 예약이 빠졌다. 책임 범위가 달라지는 조항이라 따로 정한다.

## PR 대기: 개인정보처리방침에 앱 네이버 로그인 추가 (`fix/privacy-app-naver-login`, v0.80.5)
- 배경: App Store 심사 제출 준비 중 발견. 방침 제2조는 앱 로그인을 카카오·구글(+iOS Apple)로만 적는데, iOS·안드로이드 앱 모두 네이버 로그인을 제공한다.
- 구현: `client/content/policies/privacy.ts` 제2조 첫 문장, 버전 v1.2 · 시행일 2026-12-27 · 개정 이력. 받는 정보 항목은 이미 네이버를 포함해 그대로다.
- 재동의 없음: `CURRENT_TERMS_VERSION` 은 올리지 않는다(수집 항목·목적 변화 없음).
- 범위 밖: `terms.ts` 도 Apple 로그인이 빠져 있고, 이름·닉네임을 수집하지 않는다고 적어 방침과 다르다.

## PR 대기: 스테이징 환경 (`feature/staging-env`, v0.80.1)
- `staging` 브랜치 → 트리거 `tas-staging` → Cloud Run `tas-staging`(Neon 무료 DB, min 0). 코드 변경은 `SITE_NOINDEX` 로 robots.txt 전체 차단뿐. 쓰는 법은 `index.md` 환경 설정 "스테이징". 남은 것: 카카오·구글 콘솔에 스테이징 리디렉트 주소 등록(사용자).

## 머지 완료 #380: 운영 DB 일일 백업 (`feature/db-daily-backup`)
- 후속(`feature/db-backup-alert`, v0.80.3, PR 대기): 백업이 실패하면 Slack ops 채널로 알린다. 복원 시험은 2026-12-24 성공(README). 남은 것: Job 이 아예 뜨지 못한 실패는 못 알림.
- 매일 04:00 Asia/Seoul Cloud Scheduler → Cloud Run Job `tas-db-backup` 이 `pg_dump -Fc` 를 `gs://tas-db-backup-8b4b4c0c` 에 올리고 30일 뒤 삭제. GCP 리소스는 이미 만들어 첫 실행 성공(2026-12-22), PR 은 `infra/db-backup/`(스크립트·Dockerfile·README) 기록용이라 머지해도 앱 배포 내용은 같다.

## PR 대기: iOS 네이티브 Apple 로그인 API (`feature/mobile-apple-signin`, v0.80.0)
- 배경: iOS 앱이 카카오·구글만 있어 App Store 4.8(동등한 개인정보 보호 로그인) 대응. 앱 쪽은 다른 세션이 이 계약으로 만든다. 웹 로그인 화면 Apple 버튼은 범위 밖.
- 구현: `server/auth/apple.ts`(identityToken 검증·client secret·교환·철회, `node:crypto`), `server/api/mobile-auth/apple.ts`(+`client/pages/api/mobile-auth/apple.ts`), `server/api/account/delete.ts`(삭제 뒤 Apple 철회). 사용자 처리는 `syncAuthUser` 그대로. 응답은 `exchange.ts` 와 같은 `{accessToken, expiresAt}`.
- 환경변수: `APPLE_BUNDLE_ID`(선택)·`APPLE_TEAM_ID`·`APPLE_KEY_ID`·`APPLE_PRIVATE_KEY`. 없으면 교환·철회만 건너뛰고 경고. 스키마 변경 없음(`AuthAccount.refreshToken` 사용).
- 확인: `features/account/apple-signin.test.ts`(검증 거절 사례·응답 모양·환경변수 유무·철회 실패) · vitest · tsc · eslint · next build. 실제 Apple 공개키(`/auth/keys`)가 `createPublicKey` 로 읽히는 것 확인. 진짜 Apple 토큰으로 끝까지는 앱이 붙은 뒤에 확인.

## PR 대기: 달을 받기 전 부분 맵 숫자 3건 (`claude/fix-load-states`, v0.79.6)
- PM 요청(2026-12-17). #369·#370 과 같은 규칙: 서버 모드에서 그 날의 달을 받기 전·실패면 맵으로 센 숫자·빈 상태를 보이지 않는다. 받는 중은 0.3초 지연 스피너, 실패면 `LoadError`(다시 시도). 게스트 그대로.
- 공용: `hooks/useDateMonths.ts` — 그 날짜들의 달을 `ensureDateMonths` 로 받고 `loading | error | ready` + `retry`. 판정은 `resolveServerValue`, "달을 받았나"는 순수 `features/loading/monthsLoaded.ts`(테스트). 한 번 받은 뒤 재조회(탭 복귀)가 `loadedMonths` 를 비워도 ready 유지(맵엔 옛 전체 값).
  1. `ReservationListSection`: 고른 날·달을 받기 전엔 '0건 · 0원'·'예약이 없습니다' 대신 스피너, 실패면 `LoadError`.
  2. `NaverSyncConflictModal`: 지금 값의 두 예약 날짜 달을 받고, 맵에 없는 쪽은 `lookupReservation` 으로 새 값. 그 전엔 스피너·확인 버튼 막음, 실패면 `LoadError`. 카드 클릭은 `openReservationById` 로 열어 옛 사본을 맵에 넣지 않는다(`rememberReservation(옛 사본)` 이 문제였다).
  3. `NoticeListLayer`·`useRemindAlert`: `!reservations` 대신 달을 받았는지로. 배너·알림 종은 받기 전·실패면 안 띄운다(전과 같이 다음 재조회 때 다시).
  4. 충돌 창: 다른 날로 옮겨진 예약을 겹침 계산 seed 에서 뺀다(그 시각으로 이 날 다른 예약을 겹친다고 잡았다). 옮겨진 카드엔 중복 배지 안 붙임.
  5. 공용 `StyledActionButton:disabled` 흐리게(확인 창 막힌 버튼도 같이).
- 확인: vitest 58파일 588 · tsc · eslint(오류 0) · `takeaseat_perf` 로컬(`[::1]:3100`)에서 지연·실패 주입: 목록(스피너 → 오류 → 다시 시도 → 값), 안내 목록(오류 → 다시 시도 → 지연 스피너 → '8건 중 0건'), 충돌 창(옛 사본 15:00 → 지금 13:00 + 겹친 4건, 실패·다시 시도, 다른 달로 옮겨진 예약은 번호로 받아 그 달까지 받음, 카드 클릭이 지금 값 상세). DB 쓰기 없음. 네이버 노출은 로컬에서만 허용 슬러그를 잠깐 고쳐 확인(커밋 안 함).
- 게스트는 브라우저로 못 봤다(세션 쿠키가 httpOnly 로 다시 써져 JS 로 못 지움). 코드상 `resolveServerValue` 의 게스트 분기라 요청 없이 바로 `ready`.
- 남은 것(범위 밖): 월 보기 칸의 'N일 예약 0건 보기'(aria)·칸 내용도 달을 받기 전엔 맵 기준. 충돌 창에서 담당자가 바뀐 예약도 seed 로 남아 '미해결'로 볼 수 있다(전부터).

## PR 대기: 받기 전·부분 맵 숫자 후속 3건 (`claude/fix-partial-counts`, v0.79.5)
- #369 후속. 서버 모드에서 부분 맵으로 센 값을 맞는 값처럼 보이지 않게.
  1. 예약 상세 '변경 이력 (n)': 받기 전 지연 스피너, 실패면 `LoadError`(다시 시도). 게스트 그대로. (`useReservationHistory` → `{history, count, retry}`)
  2. '신규' 배지: 서버 모드 `withFirstVisitDates` 는 더 이른 방문만 반영(`nextFirstVisitDate`, 테스트), 나머지는 `refreshFirstVisitDates` 까지 지금 값.
  3. `_app.tsx`: 세션 확인 중엔 `setAuthenticated` 를 부르지 않는다 → 새로고침 직후 '총 매출 0원' 없음.
- 확인: tsc · eslint(오류 0) · vitest · `takeaseat_perf` 로컬 구동(이력 느림·실패·다시 시도, 저장 대기 중 첫 방문일 유지, 새로고침 전후 대조, 게스트·로그인·로그아웃). DB 쓰기 없음.
- 남은 것: 로그인 직후 첫 로드(플래그가 원래 없던 탭)는 세션 확인 동안 여전히 게스트 계산이 돈다. 플래그를 아직 모르는 경우라 이번 범위 밖.

## PR 대기: 서버 모드에서 받기 전·실패 숫자 정리 (`claude/fix-map-fallback-loading`, v0.79.4)
- PM 요청(2026-12-17): 서버 모드에서 서버 응답 전에 받아 둔 달(맵)로 센 숫자를 보이지 않는다. 받기 전 로딩(0.3초 지연 스피너), 받은 뒤 실제 값, 실패면 "불러오지 못했어요" + 다시 시도. 게스트는 지금처럼 바로.
- 원인 확인(코드 기준, 아래 "남은 것" `shortcut:` 문구는 9번 뒤 일부 낡음)
  - 주소록 배지: `useServerCustomerSummaries` 받기 전·실패면 `{}` → 모든 행이 `예약(0)·취소(0)·완료(0)·노쇼(0)`.
  - 매출: 받기 전 "불러오는 중"(맵은 이미 안 씀). 실패면 계속 "불러오는 중".
  - 연 보기: 받기 전·실패면 빈 칸(예약 0건과 구분 안 됨).
  - 담당자 예약 수: 받기 전 "(건수 확인 중)". 실패면 계속 확인 중.
  - 고객 상세·주소록 펼친 행·병합 제안(#367): 처음 받기 실패면 맵 값만 → 받아 둔 달만 센 숫자.
  - 수동 병합 기준 고객(`loadCustomerReservations`): 실패면 맵 값만으로 기본 기준 고객을 고름.
  - 네이버 충돌 알림 열기: 이미 `lookupReservation`(9번에서 바뀜). 할 일 없음.
- 구현
  - 순수 판정 `features/loading/serverValue.ts` `resolveServerValue(remote, fetched, failed, local)` → `loading | error | ready`. 다시 받다 실패하면 이전 값 유지. 테스트.
  - `useServerJson` 이 `{data, failed, retry}` 를 낸다. 매출·연 보기·담당자 건수·주소록 집계가 이걸로 판정.
  - `customerReservationsResult` 가 실패한 고객을 `failed` 로 낸다(맵 값 안 냄). 테스트 갱신.
  - 오류 표시는 공용 `LoadError`(문구 + 다시 시도 버튼, `role="alert"`).
- 검증: 타입체크·단위 테스트 57파일 581개·`next build` 통과. 로컬 `takeaseat_perf` 에서 느린 응답·실패 응답을 만들어 연 보기·주소록·매출·담당자 건수·고객 상세·수동 병합·병합 제안을 눌러 확인(스크린샷 24장은 세션 노트 폴더, 커밋 안 함). 게스트는 요청 없이 바로.
- 같은 종류로 찾았지만 이번에 안 고친 것(후속): 아래 `claude/fix-partial-counts` 에서 3건 고침.
- 영향 파일: `client/features/loading/serverValue.ts`(+test), `client/features/customers/customerReservations.ts`(+test), `client/hooks/{useServerJson,useRevenueReservations,useCustomerReservations}.ts`, `client/components/ui/LoadError.tsx`, 매출·연 보기·담당자·주소록·고객 상세·병합 제안 화면, `client/package.json`.

## PR 대기: Dependabot 경고 20건 정리 (`claude/dependabot-alerts`, v0.79.3)
- PM 요청(2026-12-16): main 의 열린 경고 20건(critical 2·high 10·medium 6·low 2). client·루트 lock 양쪽.
- 고친 것(패키지별 커밋)
  - xlsx 0.18.5 → SheetJS 공식 CDN 0.20.3 tarball(npm 에 패치본 없음). 매출 내보내기와 같은 API 로 만든 시트 XML 이 0.18.5 와 같고, 실제 내보내기 파일이 엑셀에서 열림.
  - cross-spawn 7.0.6 → 7.1.2(client eslint 경유, 루트 prisma 개발 도구 경유). 상위 ^ 범위라 lock 만.
  - semver 6.3.1·7.8.5 → 6.3.2·7.8.6(client). lock 만.
  - minimatch 10.2.4 → 11.0.13: 패치가 11 에만 있어 메이저 넘는 override 대신 typescript-eslint 8.57 → 8.76(eslint-config-next ^8.56 범위 안). 린트 경고 56·오류 0 그대로.
  - effect 3.20.0 → 3.22.6: @prisma/config 7.10.1(최신)이 정확히 고정 → 양쪽에 `'effect@3': '>=3.22.1 <4'` override.
  - fast-uri 3.1.8 → 3.1.9(루트): ajv 가 ^3.0.1 이라 낡은 override 를 지우고 lock 만.
- lock 은 임시 override 로 그 패키지만 올린 뒤 override 를 지워 갱신(`pnpm update` 는 rolldown 등 무관한 패키지까지 다시 풀었다).
- 확인: pnpm audit 양쪽 0 · tsc · eslint · vitest 573 · next build · pnpm 10(CI) frozen install · Docker 빌드(이미지에 xlsx 0.20.3, /login 200) · takeaseat_perf dev 서버에서 캘린더·매출·엑셀 다운로드.
- 남은 것(별건): 낡아 보이는 override: client `postcss@8`(next 16.4.6 이 8.5.23 고정이라 같음)·루트 `mysql2@3`·`deepmerge-ts@7`(@prisma/config 7.10.1 이 이제 8.0.2). 지워도 되는지 따로 확인.

## PR 대기 — 고객 상세 숫자 깜빡임 + 지난 예약 안내 보내기 무반응 (`claude/fix-customer-flash-old-send`, v0.79.2)
- PM 이 0.79.1 검증 중 로컬에서 재현(고객10·고객2906, 2026-09-18 예약).
- 1. 원인: `useCustomerReservations` 가 `?customerId=` 응답 전에도 받아 둔 달(맵)만으로 고객 예약을 냈다 → '예약 내역 (0)'·'등록된 데이터가 없습니다'(이번 달 예약이 있으면 '(1)')가 먼저 보임.
  고침: 서버 모드는 처음 받기 전 고객을 결과에서 뺌(undefined) → 고객 상세(예약 내역·노쇼·비슷한 고객 건수)·주소록 펼친 행·병합 제안이 기존 `Spinner`. 받기 전엔 고객 삭제 확인 버튼도 막음(문구가 예약 건수에 달림). iOS tas-ios#106 과 같은 원칙.
  스피너는 0.3초 늦게 보인다(`Spinner` 의 `$delay`, `SPINNER_DELAY_MS`, 타이머는 순수 모듈 `features/loading/delayedReveal.ts`). 테스트: `delayedReveal.test.ts` 4개, `customerReservationsResult` 5개. 그동안은 숫자 없는 제목·빈칸, 높이는 그대로. 응답이 빠르면 스피너가 아예 안 보인다(세 플랫폼 공통 규칙, 사용자 승인).
- 2. 원인: `ReservationMessageLayer` 가 맵에서만 예약을 찾고 없으면 바로 닫음. 주소록 화면(`pages/address.tsx`)은 예약 상세를 열 때 맵에 넣지 않아 지난 예약이 무반응(캘린더·알림 경로는 `rememberReservation` 으로 넣는다).
  고침: 맵에 없으면 `lookupReservation` 으로 받아 맵에 넣고 연다. 못 찾음·실패는 토스트.
- 확인: tsc · eslint · vitest 564 · next build · takeaseat_perf 실제 클릭(전·후 스크린샷, `?customerId=` 4초 지연·`?id=` 404 주입). 0.3초 지연: 4초 지연에서 0.3초 전 숨김·빈 제목·같은 높이 → 뒤에 스피너 → '(10)', 지연 없음(요청 71~514ms)에서 스피너 안 보이고 바로 '(10)'. vitest 573.
- 안드로이드는 같은 깜빡임이 남아 있을 것으로 보임(iOS 노트, 미확인).

## 완료(배포 v0.79.1, #366) — 보내기 창 쌓임·게스트 이전 알림 설정 (`claude/fix-send-sheet-guest-alerts`)
- **버그 1 보내기 창이 뒤에 깔림**: 고객 상세 → 예약 상세 → 안내 보내기. 원인은 `styles/globalStyle.ts` 형제 순서 규칙
  (`customer-detail-layer ~ reservation-detail-layer` 150, 매출 화면 뒤면 170·190)이 예약 상세를 올리는데, `_app` 의 보내기 창은 140 고정.
  같은 원인으로 예약 상세 안 '보냄 취소' 확인 창(`ConfirmDialog`, 140)도 깔렸다(리뷰 1회차에서 찾음).
  - 고침: `ModalStyles.ts` 에 `useStackAbove(base)`(열 때 `#modal-root` 의 `aria-modal` 창 중 가장 높은 z-index 와 같은 값, 최소 base. 같으면 나중에 붙은 창이 위). `ConfirmDialog`·보내기 창·고객 상세의 병합 제안(`overDetail`)에 적용.
    처음엔 +1 이었는데, 매출 → 고객 상세(190) → 병합 제안(191)에서 예약을 누르면 새 예약 상세(190)가 그 아래 깔려 같은 값으로 바꿨다.
    캘린더에서 바로 연 경로는 그대로 140.
- **버그 2 게스트 → 로그인 이전에 알림 설정 빠짐**: `_app`·`GuestMigrationLayer` 가 `noticeAlerts` 를 보내고, `migrate-local` 이
  매장 `noticeAlertsJson` 이 NULL 일 때만 채운다(`updateMany` + `DbNull` 조건, 트랜잭션 안). 문구 틀(매장이 고친 종류 우선)과 같은 원칙. 올바르지 않은 값은 버린다.
- 영향: `ModalStyles.ts` · `ReservationMessageLayer.tsx` · `ui/ConfirmDialog.tsx` · `modals/CustomerMergeSuggestionModal.tsx` · `server/api/migrate-local.ts` · `pages/_app.tsx` · `modals/GuestMigrationLayer.tsx` · `index.md`(횡단 규칙 14 등) · `client/package.json`. 스키마 변경 없음.
- 검증(로컬 `takeaseat_perf`, 127.0.0.1:3300): 고친 전 보내기 창 140 < 예약 상세 150(스크린샷) → 고친 뒤 맨 위(같은 값 + 나중에 붙음), '보냄 취소' 확인 창도 맨 위, 캘린더 경로 140 그대로, Esc 는 맨 위만 닫음.
  병합 제안(로그인 시험 매장): 매출 → 고객 상세 190 → 비슷한 고객 → 병합 제안 190 맨 위(예전 값 140 이면 가려짐) → 창 안 예약 → 예약 상세 190 맨 위 → 보내기 창 190 맨 위, Esc 한 겹씩.
  게스트(`eve` 꺼짐 19:30 · `morning` 08:15) → 시험 계정 로그인 자동 이전 → DB `noticeAlertsJson` 에 같은 값, 설정 화면에도 표시.
  매장 값이 있을 때(20:00/07:00) 병합 이전 → 그대로 유지. 깨진 값(25:30) → NULL 그대로.
- 남은 것: 앱(iOS·안드로이드)의 게스트 이전이 `noticeAlerts` 를 보내는지는 확인 안 함.

## PR 대기 — 웹 당일 아침 안내 알림 (안내 12단계, `claude/issue-notify12-morning`, v0.79.0)
- 기획: `claude/plan-free-notify-b2e87d` "사장님이 깜빡했을 때 보완"(결정 4). 9단계(#363) 설정 `noticeAlerts.morning`(처음 값 켜짐 09:00)에 동작을 붙인다. DB 변경 없음.
- 대상 규칙(순수 모듈 `features/messages/remindList.ts`, 앱이 그대로 이식):
  `morningTargets(예약, 고객, now)` = `remindTargets`(오늘 active·번호 있음·네이버 아님·지운 고객 아님) 중 **시작 시각 > 지금 'HH:MM'**
  (10:00 예약은 09:59 까지 대상, 10:00 부터 빠짐). 안 보낸 수 = 그중 `noticeSent.remind` 없는 것.
  띄울지 = 켜짐 && 지금 >= 설정 시각 && 안 보낸 수 > 0(`shouldAlertRemind` 재사용). 문구 "오늘 예약 중 안내 안 한 N건, 안내 보내기 ›".
- 화면: 달력 위 배너(`RemindBanner` 에 종류 prop, 닫음 기록은 종류별 따로), 알림 종 "당일 아침 안내" 칸(전날 안내 칸 위), 누르면 `NoticeListLayer` 오늘 날짜
  (제목 "오늘 예약 안내" 이미 있음, 목록도 시작 전 예약만).
- 문구 종류: 새 종류를 만들지 않는다. 보냄 기록은 `remind`(대상 규칙이 "전날 안내 안 보냄"이라 같은 표시를 써야 전날·아침이 겹쳐 안 보낸다).
  글은 `remind` 문구 틀을 쓰되 **예약 날짜가 오늘이면 '내일' 을 '오늘' 로 바꾼다**(`remindTextForDay`). 목록 안내 줄에 그렇게 바꾼다고 적는다.
- 전날·아침 배너 동시: 둘 다 "시각 이후 그날 끝까지"라 저녁(전날 시각 이후)에 오늘 남은 예약이 안 보낸 채 있으면 둘 다 뜬다. 날짜·할 일이 달라 **둘 다 보인다, 오늘(아침) 것을 위에.** 닫기는 따로.
- 영향: `features/messages/remindList.ts`(+test) · `hooks/useRemindAlert.ts` · `components/layout/{RemindBanner,NotificationCenter}.tsx` ·
  `components/calendar/overlays/{NoticeListLayer,ReservationMessageLayer}.tsx`(보내기 창 전날 안내 탭도 오늘 예약이면 '오늘', 리뷰 1에서 추가) · `pages/index.tsx` · `package.json` · `index.md`.
- 검증: tsc · eslint · vitest · 게스트 미리보기에서 아침 배너·종·목록·복사 글·닫기.
- 결과(2026-12-15): tsc · eslint(바뀐 파일 0, 전체 경고 56·오류 0) · vitest 564 · next build. 게스트 미리보기(14:4x): 배너 둘(아침 2건·전날 1건, 끄는 곳 안내 위 하나만),
  오늘 목록(시작한 13:47 빠짐·번호 없음·네이버 빠짐), 복사 글 '오늘 예약을 … 오늘 뵐게요', 전날 목록 글은 '내일' 그대로, 보내기 창 전날 안내 탭도 '오늘', 아침 배너 닫기 뒤 전날 배너 남음,
  14:55 시작 예약이 시작 뒤 숫자에서 빠짐. 리뷰 3회(직접 1·QA 1·직접 1): 보내기 창 '오늘' 적용, 분 경계 타이머, 테스트 보강.
  못 본 것: 실기기 휴대폰(문자·카톡 열기), 로그인 서버 모드(달 받기 경로, 9단계와 같은 코드), 미리보기 창이 숨겨져 분 경계 순간 관찰은 불안정.

## PR 대기: 전날 안내 목록·배너·설정 웹 (`claude/issue-notify9-tomorrow-list`, 안내 기획 #338 단계 9, v0.78.0)
> 기획 "안 2"·"사장님이 깜빡했을 때 보완"·결정 3·4. 앱(10~11단계)·당일 아침 동작(12단계)은 이후. 당일 아침은 이번엔 설정 값만 저장.

- **요구**: (1) 날짜를 받는 안내 목록(이번엔 내일): `active`·전화번호 있음·네이버 아님·지운 고객 아님. 줄마다 손님·시간·서비스 + [문자][카톡](PC는 [복사]), 누르면 `remind` 문구로 보내고 `POST /api/reservations/notice` 로 기록, "보냄 ✓ 18:42" + [보냄 취소](확인 창, DELETE). 맨 위 "N건 중 M건 보냄", 문자 한도·스팸 한 줄, PC 는 "휴대폰에서 열면 바로 보낼 수 있어요". 확정 안내가 없으면 "확정 안내도 안 보냄". (2) 설정 시각 이후 달력 위 배너 "내일 예약 N건, 안내 보내기 ›"(대상 0건·모두 보냄·그날 닫음이면 안 뜸), 알림 종에 같은 항목, 누르면 목록. 첫 배너에 "설정에서 끌 수 있어요". (3) 설정 > 안내 메시지에 "전날 안내 알림 [켜기] 시각"·"당일 아침 알림 [켜기] 시각", 처음 값 켜짐·18:00 / 켜짐·09:00.
- **저장 위치**: 새 칼럼 `Store.noticeAlertsJson Json?`(마이그레이션 `0030_store_notice_alerts`, `ADD COLUMN IF NOT EXISTS`). 모양 `{eve:{enabled,time}, morning:{enabled,time}}`, NULL = 처음 값.
  - 왜 새 칼럼: 매장 단위 JSON 은 `messageTemplatesJson` 뿐인데, PATCH 가 값이 문자열 아니면 400·`parseMessageTemplates` 가 종류 키만 남기고·앱(안드로이드·iOS)이 모르는 키를 문자열로 보존하는 규칙이라 섞으면 세 곳이 깨진다. `StoreBookingSettings` 는 온라인 예약 켠 매장에만 행이 있다.
  - GET `/api/store` 는 문구 틀처럼 따로 읽고 실패하면 처음 값(칼럼 없어도 부팅). 다만 `prisma.store.update`(PATCH·온보딩)는 select 없이 모든 칼럼을 돌려주므로 **0030 이 운영에 먼저 없으면 매장 저장·온보딩이 500**(0027 과 같음). 수동 선적용 뒤 머지.
  - 게스트: 로컬 스냅샷 `noticeAlerts`. 게스트 이전(`migrate-local`)은 옮기지 않는다(처음 값으로 시작). → v0.79.1 에서 매장 값이 NULL 일 때만 옮기도록 바뀜(맨 위 항목).
- **순수 모듈** `features/messages/remindList.ts`(+test): 설정 파싱·검사·처음 값, 날짜 더하기, 대상 고르기(시간순), 보냄 집계, 배너를 띄울지(켜짐·시각 지남·안 보낸 대상 있음·그날 닫지 않음). 앱이 같은 규칙을 옮겨 쓴다.
- **화면**: 보내기 창의 값 채우기·복사·문자·카카오톡 처리를 훅(`useMessageSend`)으로 빼 보내기 창과 목록이 같이 쓴다. 목록은 `_app` 에 하나 있는 레이어(`NoticeListLayer`, 스토어 `noticeList: {date}`), 배너는 달력 위(`pages/index.tsx`), 알림 종은 `NotificationCenter` 에 칸 하나. 목록·배너는 그 날짜의 달을 `ensureMonths` 로 받는다.
- **영향 파일**: `server/prisma/{schema.prisma, migrations/0030_*}`, `server/api/store.ts`, `client/features/messages/remindList.ts`(+test), `client/features/local-db/storage.ts`, `client/store/{calendarStore,calendarStoreHelpers}.ts`, `client/pages/{_app,index}.tsx`, `client/hooks/useMessageSend.ts`, `ReservationMessageLayer.tsx`, 새 `NoticeListLayer.tsx`·`RemindBanner.tsx`, `NotificationCenter.tsx`, `MessageTemplateSection.tsx`, `index.md`, `client/package.json`(minor).
- **예상 결과**: 18:00 이후 달력 위 배너 → 목록에서 줄마다 보내고 보냄 표시가 남는다. 설정에서 끄거나 시각을 바꾸면 배너·종 항목이 따른다.
- **배포 순서(PM)**: 운영 Supabase 에 `ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "noticeAlertsJson" JSONB;` 먼저, 확인 뒤 머지. 거꾸로면 매장 설정 저장·온보딩 500(조회는 처음 값으로 버팀).
- **검증 결과**: 게스트(내일 예약 7건 시드: 번호 없음·지운 고객·네이버·취소 포함)에서 배너 "내일 예약 3건" → 목록 3줄, PC 복사 → "보냄 ✓"·진행 1/3·다음 줄 포커스, 보냄 취소 확인 창 → 지움 토스트, 360px 아래 시트에 문자·카톡(공유 API 없는 환경은 복사로 대신하고 표시), 알림 종 칸 → 목록, 배너 닫기 → 새로고침 뒤 안 뜸, 설정 끄기 → 종 칸 사라짐·켜기 → 다시. 서버 모드는 `/api/store` 핸들러를 `takeaseat_perf` 실DB로(세션만 목): NULL → 처음 값, PATCH 저장·재조회 일치, 시각 25:00·한 칸 빠짐 400. 테스트 558·타입체크·빌드 통과.
- 확인 못 한 것: 로그인 화면 클릭(쿠키 로그인 없음), 실기기 `sms:` 본문·카카오톡 공유 창, 게스트 → 로그인 이전.

## PR 대기: 안내 보냄 표시 서버 저장 (`feature/notice-sent-server`, 안내 기획 #338 단계 7, v0.77.0)
> 기획 결정 2: 보냄 표시는 서버에 둔다(기기·직원 사이 공유). 9단계 "내일 예약 목록"이 아직 안 보낸 사람을 거르는 데 쓰고, 8단계 앱도 같은 API 를 쓴다.

- **스키마**: `Reservation.noticeSentJson Json?` 가산(마이그레이션 `0029_reservation_notice_sent`, `ADD COLUMN IF NOT EXISTS`). 모양 `{종류: {at: ISO, via: 'sms'|'kakao'|'copy'}}`(기획 "여지": 보낸 길을 담는다). 기존 행 NULL 그대로.
  - 공유 `reservationSelect`·`reservationSelectWithNames` 에 넣는다 → **운영 수동 선적용이 머지보다 먼저**(안 하면 예약 조회 500).
- **API** `POST /api/reservations/notice {id, kind, via}` = 그 종류 기록(서버 시각), `DELETE {id, kind}` = 되돌리기. staff, 자기 매장(storeId+legacyId)만, 없으면 404. 응답 `{noticeSent}`(남은 기록 전체, 없으면 null).
  - JSONB `||`·`-` 한 줄 UPDATE 로 종류 하나만 바꾼다 → 두 직원이 다른 종류를 동시에 눌러도 서로 덮지 않는다. 예약 수정이 아니라 이력·`updatedAt`·Slack 은 건드리지 않는다.
  - 조회 응답(기간·단건·고객별)은 매퍼가 `noticeSent` 로 싣는다. PUT 은 이 칼럼을 쓰지 않아 예약 저장이 기록을 덮지 않는다.
- **웹 보내기 창**: 복사·문자·카카오톡이 성공한 뒤 그 종류를 기록(복사 실패·공유 창 닫음은 안 남김). 토스트는 "보냈어요" 대신 "문자 앱을 열었어요 · 보냄 표시" 식(위험 2).
- **예약 상세**: "손님에게 안내 보내기" 아래 줄마다 "확정 안내 보냄 12/8 14:02 [보냄 취소]". 다가오는 활성 예약(네이버 아님)은 확정·전날 안내가 없으면 "아직 안 보냄". 보냄 취소는 확인 창 한 번 뒤, 결과는 토스트.
- **게스트**: 같은 스토어 동작이 맵을 바꾸고 `syncReservationState` 로 로컬 스냅샷에 쓴다(기기 시각). SNS 연동 이전(`migrate-local`)이 기록을 서버로 옮긴다.
- **배포 순서(PM)**: 운영 Supabase 에 `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "noticeSentJson" JSONB;` 먼저, 확인 뒤 머지. 거꾸로면 예약 조회·저장 500.
- **영향 파일**: `server/prisma/{schema.prisma, migrations/0029_*}`, `server/db/{prisma-includes,mappers}.ts`, `server/api/reservations-notice.ts`(+ `client/pages/api/reservations/notice.ts`), `server/api/migrate-local.ts`, `client/features/messages/noticeSent.ts`(+테스트), `client/features/reservations/model.ts`, `client/store/calendarStore.ts`, `ReservationMessageLayer.tsx`, `ReservationViewSection.tsx`.

## PR 대기: 예약 조회 전체 응답 제거 (`feature/resv-11-remove-full-response`, #358, v0.76.0)
> 아래 "예약을 보고 있는 달만 불러오기" 기획의 구현 순서 11번. 웹(9번)·iOS 0.44.0(달 단위는 0.43.0부터)·안드로이드 v0.18.0 이 달 단위로 옮겼다. 결정 7: 실사용 앱 사용자 없음. 스키마 변경 없음.

- **요구**: 파라미터 없는 `GET /api/reservations`(예약 전부 + 이력 전부)를 없애고 400(`{error}`, 기존 형식 오류와 같은 모양). 전체 응답에만 쓰던 코드·테스트·주석 정리.
- **구현**: `parseReservationListQuery` 의 `'all'` 종류를 없애고 조회 키가 하나도 없으면 `invalid`. 라우트의 전체 조회 분기(이력 `include` 조회 포함) 삭제.
- **호출처 확인**: 웹 `client/` 무파라미터 GET 없음(쓰기 메서드만 무파라미터). iOS `origin/main` e0fbf38·안드로이드 29e43f7 도 없음(읽기만).
- **영향 파일**: `client/features/reservations/listQuery.ts`(+test), `server/api/reservations.ts`, `index.md`, `plan.md`, `client/package.json`.
- **예상 결과**: 무파라미터 400, from/to·id·customerId 그대로. 옛 앱(iOS 0.42.0 이하, 안드로이드 v0.18.0 전)은 첫 화면 예약을 못 받는다(사용자 없음).
- **검증 결과**(로컬 `takeaseat_perf`, `default-store`, curl): 무파라미터·모르는 키만 400 `{"error":"from, id or customerId is required"}`, 비로그인 401, `from=2026-12-01&to=2026-12-31` 200 565건(DB 같음), `from=2026-12-14` 200 136건, `id=10` 200 이력 9건(DB 같음), 없는 id 404, `customerId=1` 200 6건(DB 같음), 섞음 400. 웹 달력 첫 로드는 `?from=&to=`·`?from=` 만 부르고 모두 200.
- 범위 밖 발견: `client/pages/api/hello.ts` 가 인증 없이 `default-store` 예약·이력 전부를 돌려준다(호출처 없음). #359(파일 삭제, v0.75.1)에서 처리, 이번 PR 은 손대지 않음.

---

## PR 대기 — 안내 문구 새 종류 "전날 안내"(`remind`) 웹 (`claude/issue-notify6-remind`, v0.75.0)
> 기획(`claude/plan-free-notify-b2e87d` plan.md "예약 안내를 무료로 두고 덜 깜빡하게")의 단계 6 중 웹. 앱(안드로이드·iOS) 설정 탭은 다음 단계. 스키마 변경 없음(`Store.messageTemplatesJson` 그대로).

- **요구**: 문구 틀에 `remind` 추가, 서버 GET·PATCH·게스트 스냅샷·게스트 이전이 버리지 않게, 설정 > 안내 메시지에 "전날 안내" 카드, 예약 상세 보내기 창 종류 탭에서 고를 수 있게(자동 제안 없음, 전날 목록은 9단계).
- **구현**: 순수 모듈 `features/messages/template.ts` 의 `MessageKind`·`MESSAGE_KINDS`·`DEFAULT_MESSAGE_TEMPLATES` 에 `remind` 추가. 서버(`server/api/store.ts`, `migrate-local.ts`)·게스트(`_app` 로컬 불러오기)는 모두 `parseMessageTemplates`(`MESSAGE_KINDS` 기준)를 거치고, 설정 카드(`MessageTemplateSection`)·보내기 창 탭(`ReservationMessageLayer`)은 `MESSAGE_KINDS` 를 돌므로 새 컴포넌트·새 분기 없이 따라온다.
  - 기본 문구: 확정·변경과 같은 틀(일시·서비스·담당·예약 조회 링크 줄). 링크는 손님이 내일 일정을 바꿀 때 쓰므로 넣는다.
- **앱 호환**: iOS 0.41.1·안드로이드 v0.15.1 부터 모르는 종류를 보존(위험 1, 배포됨). 서버 PATCH 는 통째로 덮어쓰므로 그보다 옛 앱이 저장하면 `remind` 가 지워진다(실사용자 없음).
- **영향 파일**: `client/features/messages/template.ts`(+test), `client/package.json`, `index.md`.
- **예상 결과**: 설정에 카드 4개, 보내기 창 탭 4개. `messageTemplatesJson` 에 `remind` 저장·유지.
- **검증 결과**(로컬 `takeaseat_perf`, `default-store`): 설정에서 전날 안내 고쳐 저장 → DB `messageTemplatesJson` = `{"remind": …}`, `GET /api/store` 응답에도 남음. 예약 상세 보내기 창 "전날 안내" 탭이 고친 문구로 채워짐(360px 폭에서도 탭 4개 한 줄). 기본 문구로 되돌리기 → 저장값 비워짐. 게스트: 고쳐 저장 → localStorage 스냅샷에 `remind`, 새로고침 뒤 유지. 테스트 523개·타입체크·빌드 통과.
- 확인 못 한 것: 게스트 → 로그인 이전(`migrate-local`)은 OAuth 가 없어 화면으로 못 돌림(같은 `parseMessageTemplates` 를 거침). 배포 직후 옛 번들을 연 탭이 다른 종류를 저장하면 `remind` 가 지워질 수 있다(새로고침 전 잠깐).
- 남은 것: 앱(안드로이드·iOS) 설정 탭(단계 6 앱), 문구의 "내일" 은 전날 목록(9단계) 전까지는 사장님이 고르는 때에 따라 맞지 않을 수 있다(보내기 창에서 고쳐 보냄).

---

## PR 대기 — 예약을 보고 있는 달만 불러오기 전환 (`claude/issue-resv-step9`, v0.74.0)
> 기획(PR #338 plan.md "예약을 보고 있는 달만 불러오기")의 구현 순서 9번. 1~8번은 배포됨. 서버의 파라미터 없는 전체 응답은 그대로 둔다(앱이 씀, 11번). 스키마 변경 없음.

- **요구**: 첫 로드를 전체 조회 대신 `ensureMonths(보이는 달 ±1 + 오늘 달)`, 달 이동 시 ±1 미리 받기, 받은 달은 날짜키 통째 교체(저장 대기 중 예약은 덮지 않음), 다른 달로 옮기는 수정·새 예약은 그 달 먼저 보장 후 겹침 검사, 재조회 경로는 달 무효화, 탭 복귀 재조회, 게스트는 전체 유지 + 서버 모드 부분 맵이 스냅샷으로 못 가게.
- **구현**
  - 순수 모듈 `features/reservations/monthLoad.ts`: 달 더하기·사이 달·안 받은 달을 이어진 묶음(`from`~`to`)으로·받은 달 날짜키 통째 교체. 테스트.
  - 스토어: 상태 `loadedMonths`(받은 `YYYY-MM`), 함수 `ensureMonths(from, to)`(이미 받은 달·받는 중인 달은 다시 안 받음, 묶음당 `GET ?from=&to=` 1회), `ensureVisibleMonths()`(보이는 달 = 일·월·연은 그 달, 주·3일은 걸친 달, 오른쪽 목록이 고른 달 → 앞뒤 ±1 + 오늘 달), `reloadVisibleMonths()`(받은 달 비우고 보이는 달만 다시), `ensureDateMonths(날짜들)`(겹침 검사 전 그 달 보장 후 최신 맵).
  - 저장 대기와 섞임: 받기 전에 저장 대기(`reservationSavesSettled` + 서비스 일괄 반영)가 끝나길 기다리고, **받는 사이 새 저장이 시작됐으면 그 응답을 버리고 다시 받는다**(최대 3번, 그래도 못 받으면 그 달을 안 받은 채로 둬 다음에 다시). 받는 사이 무효화(재조회)가 일어났으면 옛 응답은 버린다.
  - `_app` 서버 모드 첫 로드: `/api/reservations`(전체+이력) → `ensureVisibleMonths()`. 이력은 받지 않는다(상세가 그 예약 것만 받는다, 6번). 게스트는 그대로.
  - 보이는 달이 바뀌면(달 이동·보기 바꾸기·목록 필터) `ensureVisibleMonths`, `visibilitychange` 로 보이게 되면 `reloadVisibleMonths`.
  - 재조회 경로(네이버 동기화 뒤 `reloadStoreData`, 고객 병합 2곳)의 `GET /api/reservations` 전체 → `reloadVisibleMonths()`. 네이버 동기화 직후 겹침 감지는 들어온 예약 날짜의 달을 먼저 보장.
  - 겹침 검사 진입점: 새 예약 저장(`useReservationCreateForm`), 예약 수정(`ReservationDetail`), 드래그 이동(`useTimelineDrag`), 네이버 동기화 감지 → 대상 날짜 달 보장 후 검사. 새 예약·수정은 날짜를 고르면 그 달을 미리 받는다.
  - 게스트 보호: 서버 모드에서 달 단위로 받은 뒤엔 `syncReservationState` 가 로컬 스냅샷을 쓰지 않는다(지금의 `shouldUseLocalDb` 검사 + 부분 맵 표식 이중 차단). 테스트로 고정.
  - 남은 전체 맵 의존 정리: 매출·연 보기·담당자 예약 수·주소록 건수의 "받기 전엔 스토어 맵" fallback(`shortcut:`)을 서버 모드에선 로딩/빈 값으로. 네이버 충돌 알림 열기의 맵 찾기는 단건 조회(`lookupReservation`)로. → 해결(v0.79.4, 받기 전 로딩·실패 다시 시도).
  - 맵이 바뀌면 다시 받는 서버 조회(`useReservationsSettledTick`)가 **달 불러오기로 바뀐 맵엔 반응하지 않게**(안 그러면 달 넘길 때마다 매출·고객 조회가 다시 돈다).
- **영향 파일**: `client/features/reservations/monthLoad.ts`(+test), `client/store/calendarStore.ts`, `client/store/calendarStoreHelpers.ts`(+test), `client/pages/_app.tsx`, `client/hooks/{useNaverBookingSync,useCustomerMergeSuggestion,useCustomerReservations,useRevenueReservations}.ts`, `client/components/calendar/overlays/{CustomerDetail,ReservationDetail}.tsx`, `client/components/calendar/overlays/useReservationCreateForm.ts`, `client/components/calendar/views/useTimelineDrag.ts`, `client/components/settings/AssigneeManageSection.tsx`, `client/components/settings/revenue/RevenueSection.tsx`, `client/pages/address.tsx`, `client/package.json`.
- **예상 결과**: 첫 화면 예약 요청 1개(`?from=전달1일&to=다음달말일`, 이력 없음). 한 달씩 넘기면 새 달 1개만 받음. 게스트 동작·로컬 스냅샷 변화 없음.
- **검증 결과**(성능 DB `takeaseat_perf`, 예약 3만 건 매장): 첫 로드 예약 요청 1개 9.38MB·약 1초(예약 30,074 + 이력 10,045) → 1개 0.40MB·약 0.1초(예약 1,555, 이력 없음). 달 넘기기는 새 달 1개만, 주 보기 달 경계는 걸친 두 달 ±1 한 요청, 다른 달로 옮긴 예약의 겹침 막힘, 탭 복귀 재조회, 게스트(요청 없음·스냅샷 유지) 구동 확인. 단위 테스트 521개 통과, 타입체크 통과.

---

## PR 대기 — 오늘 이후 전체가 필요한 곳 전환 (`claude/issue-352-resv-from-today`, #352, v0.73.0)
> 아래 기획의 구현 순서 8번. 전체 맵·초기 로드는 그대로(9번). 게스트는 지금처럼 로컬 전체 맵. 스키마 변경 없음.

- **서비스 일괄 반영 — 클라가 `from=오늘` 로 받아 계산**(서버 직접 반영 안 씀). 근거:
  - 계산 함수 `buildServiceCatalogReservationUpdates` 와 일괄 PUT(`{updates}`, 한 트랜잭션 + 이력)이 이미 있다. 입력만 "스토어 맵" → "`GET /api/reservations?from=오늘` 응답" 으로 바꾸면 끝.
  - 서버가 하려면 옛/새 카탈로그를 서버가 알아야 하는데 카탈로그 저장(`syncServiceSettings`)은 별도 요청이라 순서를 묶어야 하고, 화면 맵에 반영할 바뀐 예약도 응답으로 돌려줘야 한다. "오늘" 도 서버 시간대에 기댄다. 더 크고 새 위험이 생긴다.
  - 흐름(서버 모드): 카탈로그는 바로 저장 → 대기 중인 예약 저장이 끝나길 기다림(`reservationSavesSettled`) → `from=오늘` 조회 → 같은 함수로 계산 → 화면 맵에서 같은 번호만 갈아끼움(안 불러온 건 건너뜀) → 일괄 PUT. `updateService` 는 건수를 Promise 로 돌려주고 토스트는 반영 뒤. 조회 실패는 지금 PUT 실패와 같은 오류 토스트.
  - 게스트: 지금 그대로(로컬 맵 계산·스냅샷).
- **네이버 담당자 겹침 감지 — `from=오늘` 조회로.** 감지 본문을 순수 함수 `features/reservations/assigneeOverlaps.ts` 로 옮기고 테스트. 첫 감지(오너 세션 1회)와 알림 클릭 시 큐가 비었을 때의 재감지 둘 다 같은 조회.
  - 바뀌는 점: 오늘 전 날짜 겹침은 더는 새로 감지하지 않는다. 그래서 "감지 안 됨 = 해소" 로 자동 처리하던 미해결 충돌 알림 중 **오늘 전 날짜 것은 자동 해소하지 않는다**(범위 밖이라 해소 여부를 모름). 조회 실패면 이번 감지를 건너뛴다(부분 결과로 자동 해소하지 않게).
  - 네이버 동기화 직후 감지(`detectConflicts(synced)`)는 그 날짜만 보므로 "그 날만" 분류 — 9번에서 대상 달 보장.
  - 오너 전용이라 게스트는 해당 없음.
- **담당자 예약 수 — 서버 건수.** `GET /api/reservations/summary?assigneeReservationCount=<번호>` → `{count}`(상태 무관 전 기간, 지금 계산과 같음). 영구 삭제 확인창이 열릴 때만 묻는다. 받기 전 로딩, 실패면 다시 시도, 게스트만 스토어 맵 계산(v0.79.4 해결). 파서는 `parseReservationSummaryQuery` 에 추가 + 테스트.
- **임시 예약 번호 음수화.** 서버 모드 새 예약은 `-1, -2, …`(세션 안에서 계속 줄어드는 번호, 맵 안 음수 최솟값보다도 작게) — 서버 번호(양수)와 절대 겹치지 않는다. 서버 POST 는 번호가 양의 정수가 아니면 처음부터 DB 최대+1(`createWithFreeLegacyId` 의 `preferredFree=false`). 게스트는 번호가 최종이라 지금처럼 맵 최댓값+1. 앱(양수 전송)은 그대로.
  - 저장 뒤 번호 옮기기(`mapReservationIds`)·저장 대기 줄은 이미 번호가 바뀌는 걸 전제로 돈다(지금도 겹치면 바뀜). 음수 번호는 화면에 표시되지 않는다(키로만 씀).
- 더 찾은 "오늘 이후 전체" 의존: 없음. 맵 전체를 도는 나머지(`findReservationInMap` 류 찾기, 패치·알림 이름 보정, 날짜 하나 보기, 첫 방문일 즉시 표시 등)는 "예약 하나 찾기"·"그 날만"·"쓰기" 분류로 6·9번 범위.
- 영향 파일: `client/store/calendarStore.ts`, `client/store/calendarStoreServiceHelpers.ts`, `client/components/settings/ServiceManageSection.tsx`, `client/components/settings/AssigneeManageSection.tsx`, `client/hooks/useNaverBookingSync.ts`, `client/components/calendar/overlays/useReservationCreateForm.ts`, `client/features/reservations/{assigneeOverlaps,tempId,revenueSummary}.ts`(+test), `server/api/reservations.ts`, `server/api/reservations-summary.ts`, `client/package.json`.
- 리뷰 반영
  - 오늘 전 날짜 겹침 알림: 처음엔 "자동 해소 안 함" 으로 했으나, 그러면 한쪽을 취소해 풀린 지난 충돌이 영영 미해결로 남는다(전엔 자동 해소). → 오늘 전은 **불러온 예약에서 한쪽이 취소·노쇼로 확인될 때만** 해소(`isOverlapGone`, 테스트). 지난 날짜에서 시간만 바꿔 풀린 경우는 더는 자동 해소되지 않는다(드묾).
  - 서비스 수정을 빠르게 두 번 하면 두 번째 `from=오늘` 조회가 첫 일괄 PUT 보다 먼저 돌아 옛 가격으로 계산해 덮을 수 있었다 → 일괄 반영을 차례대로(`serviceApplyChain`), 토스트 건수는 PUT 성공 뒤(실패면 0 + 오류 토스트).
  - 정리: `fetchReservationList(query)` 하나(고객별 조회·겹침·일괄 반영), 오늘 키 `localTodayKey`(model.ts) 하나.
- 검증(로컬 `takeaseat_perf`, `default-store` 예약 30,074, `next dev` 127.0.0.1:3100)
  - 전후 대조(앱 Bearer, 임시 vitest 스크립트, 같은 데이터): (1) 일괄 반영 — 카탈로그 27개 + 시드 시술명 '커트'(대조용으로만 카탈로그에 넣음) × 두 가지 변경(가격·시간 / 이름): 옛(전체 맵) vs 새(`from=오늘`) 대상·결과값 전부 같음(커트 223건, 취소 12건 제외, 60분 예약은 소요시간 수동이라 종료시각 유지). (2) 겹침 — 옛 전체 36,922쌍 중 오늘 이후 285쌍 = 새 285쌍(같음). 오늘 전 36,637쌍은 새 감지 대상이 아님(저장된 쌍에서 계속 복원됨). (3) 담당자 6명 건수 옛 맵 = 서버(30,017/15/16/0/12/5).
  - 화면(사장 세션): 첫 로드에 `?from=2026-12-11` 로 감지. 새 예약 저장 → POST 본문 `id: -1` → 서버 31001, 안내 제안 토스트. 서비스 관리 남성커트 18,000→19,000 → `PUT /api/services` → `GET ?from=` → 일괄 PUT 1건, "예정된 예약 1건에 반영". 되돌림도 같은 경로. 담당자 영구 삭제 창 "예약 16건"(`summary?assigneeReservationCount=3`), 취소로 닫음.
  - 게스트(이 탭 로그인 표식만 잠깐 빼고, localStorage 백업·복구): 담당자 창 16건·요청 0, 서비스 수정 "1건 반영"·요청 0, 새 예약 번호 31002(맵 최댓값+1, 양수)·요청 0.
  - 오늘 전 알림 해소는 브라우저 패널이 숨겨져 페이지가 느려(타이머 지연) 화면으로 확인 못 함 → `isOverlapGone` 단위 테스트로 확인.
  - perf DB: 시험 예약 31001·그 이력 지움, 남성커트 18,000 복구. 예약 300,074·이력 100,045 원래대로.
- 남은 것: 담당자 건수 받기 전 맵 fallback 은 v0.79.4 에서 해결. 다른 "맵 최댓값+1"(고객·담당자 번호)은 그 맵이 계속 전부라 해당 없음. 오늘 날짜를 손으로 조립하는 기존 코드(약 10곳)는 이번에 안 바꿈.

---

## PR 대기 — 매출·연 보기 전환 (`claude/issue-350-resv-revenue-year`, #350, v0.72.0)
> 아래 기획의 구현 순서 7번. 전체 맵·초기 로드는 그대로(9번). 게스트는 지금처럼 로컬 전체 맵.

- 기획에 없던 의존: 매출 **신규/재방문**(`getRevenueInsights`·`RevenueSection` 의 `firstVisitByCustomer`·`prevVisitByCustomer`)이 기간 밖 **전 기간** 맵을 본다. 기간 조회만으로는 모두 "신규"가 된다.
  - 규칙을 풀면: 기간 안에 대상 예약이 있는 고객은 **기간 시작 전 대상 예약(같은 담당자·모드 규칙)이 없으면 신규, 있으면 재방문**이고, 재방문 목록의 "이전 방문"은 **시작 전 마지막 대상 날짜**다. 그래서 고객별 "시작 전 마지막 방문일" 하나면 지금 숫자와 같다.
  - 서버가 같은 순수 함수로 계산해 준다: `GET /api/reservations/summary?priorVisitsBefore=<from>&to=<to>&mode=booked|completed[&assigneeId=]` → `{priorVisits: {고객번호: 날짜}}`(기간에 예약이 하나라도 있는 고객만).
- 연 보기(결정 3): `GET /api/reservations/summary?year=YYYY[&assigneeId=]` → `{year, months: [{count, revenue}] ×12}`. 건수 = 담당자만 거른 전체 상태, 매출 = `getMonthlyRevenue(..., 'booked')`(지금 `Year` 계산 그대로). `assigneeId=0` 은 미지정.
- 순수 모듈: `utils/revenue.ts` 본문을 `features/reservations/revenueStats.ts` 로 옮기고 utils 는 재수출(`utils/reservations.ts` 와 같은 방식, 서버가 import). 새 `features/reservations/revenueSummary.ts`: `summarizeYear`, `getPriorVisitDates`, `parseReservationSummaryQuery` + 테스트.
- 화면
  - 매출(`RevenueSection`): 훅 `useRevenueReservations(from, to, assigneeId, mode)` — 서버 모드는 `/api/reservations?from=&to=`(맵에 섞지 않고 화면 안에서만) + 이전 방문일, 게스트는 스토어 맵과 맵에서 계산한 이전 방문일. 받기 전·실패는 스토어 맵(지금은 전부라 같은 값). 맵이 바뀌면 저장이 끝난 뒤 다시 받는다(`useCustomerReservations` 의 신호 재사용). `getRevenueInsights` 는 이전 방문일을 인자로 받는다.
  - 엑셀: 같은 기간 맵을 넘긴다(계산 그대로).
  - 하루 상세(`RevenueDailyDetailModal`)도 같은 기간 맵.
  - 연 보기(`Year`): 서버 모드는 요약 API(맵 바뀌면 저장 뒤 재조회), 게스트는 `summarizeYear` 로컬.
- 리뷰 반영: 맵이 바뀌면 다시 받는 조회를 `hooks/useServerJson.ts` 하나로(매출 2개·연 보기), 연 보기 조회는 `useYearSummary` 훅으로. `getRevenueInsights` 의 이전 방문일은 필수 인자(맵 전체를 도는 숨은 기본값 제거). 이전 방문일 조회는 판정 칸만 select(1년 기간 로컬 450~550ms → 255~300ms).
- 검증(로컬 `takeaseat_perf`, `default-store` 예약 30,074, `next dev` 127.0.0.1:3100)
  - 전후 대조(앱 Bearer, 임시 스크립트): 전환 전 `main` 의 `utils/revenue.ts` 를 전체 응답 맵에 돌린 값 vs 새 기간 조회 + 이전 방문일. 기간 5개(이번 달·1년·분기·첫 달·하루) × 담당자 4(전체·1·미지정·3) × 모드 2 = 40건에서 매출 추이·담당자·결제·채널·신규/재방문 수·운영 지표·하루 상세·신규/재방문 목록(이전 방문일 포함)·**엑셀 행**이 전부 같음. 연 4년 × 담당자 4 = 16건도 같음. 게스트 경로(로컬 맵 + 맵에서 계산한 이전 방문일)도 같은 스크립트에서 같음. 예: 1년(2025-12-11~2026-12-10) 예약매출 344,138,000원·11,501건·신규 17·재방문 2,850.
  - 화면(사장 세션): 매출 12/1~12/11 10,320,000원·344건·신규 0·재방문 344·결제완료 7,530,000원, 요청은 `?from=&to=` + `summary?priorVisitsBefore=`. 연 보기 2026 달별 건수·매출이 전환 전 계산과 같고, 미지정 필터 → `assigneeId=0`(2월 1·3월 6·4월 2건).
  - 게스트: 이 탭의 로그인 표식만 잠깐 빼고 매출·연 보기 진입 → `/api/reservations*` 요청 0건, 같은 숫자. 표식 복구.
  - 응답(dev, 로컬): 전체 응답 738ms, 연 요약 127~231ms, 1년 이전 방문일 255~300ms.
  - `develop` 통합: `origin/develop` + `origin/main` + 이 브랜치 머지 충돌 없음, 타입체크 0·테스트 488 통과(임시 worktree). `main` 은 분기 뒤 안 움직임.
- 받기 전 맵 계산은 v0.79.4 에서 로딩·실패 다시 시도로 해결. 첫 화면에서 전체 맵이 도착하면 한 번 더 받는다(고객 화면 훅과 같은 동작). 엑셀 다운로드 버튼은 파일을 내려받아야 해 누르지 않음(행 입력은 스크립트로 대조).

## PR 대기 — 예약 하나 찾기 전환 (`claude/issue-resv-find-one`, #348, v0.71.1)
> 아래 기획의 구현 순서 6번. 전체 맵은 그대로(9번에서 끊음). "맵에 있으면 맵, 없으면 `GET /api/reservations?id=`" 라 어느 단계에서 멈춰도 안전. 게스트는 서버 요청 없이 지금 계산 그대로.

- 한 것
  - 순수 모듈 `features/reservations/lookup.ts`(맵에서 번호로 찾기·없을 때만 넣기·상세 이력 합치기) + 테스트. 훅 `hooks/useReservationLookup.ts`: `lookupReservation`(맵 → 서버 모드면 `?id=` → 맵에 넣기), `openReservationById`(못 찾으면 알림 문구), `useReservationHistory`.
  - 맵에 넣는 곳은 store 동작 `rememberReservation` 하나(서버 모드만, 이미 있으면 맵 값 우선). 상세를 여는 `openReservationDetail`·`FromCustomer`, 헤더의 상세 열기(알림·병합 제안·네이버 충돌)가 이걸 쓴다. 페이지(`index·settings·mypage`)는 선택 번호를 맵에서 찾으므로(`resolveReservationsByIds`) 고칠 것이 없었다 — 여는 쪽이 맵에 넣는다. 9번에서 고객 상세의 서버 목록(맵 밖 예약)을 눌러도 열린다.
  - 알림: `NotificationCenter` 예약 요청(맵에 없으면 **전체 재조회 → 단건**), `NaverSyncNotification`(맵에 없으면 아무 일 없음 → 단건, 못 찾으면 알림 문구).
  - 적립금 이력의 관련 예약: `CustomerDetail`, `PointManageSection`, 같은 패턴인 주소록 펼친 행 `AddressCustomerRecharge` 까지. `CustomerDetail`·`AddressCustomerRecharge` 의 예약 prop(`reservationMap`·`customerReservations`)은 마지막 사용처가 없어져 지웠다.
  - 안내 메시지: `ReservationMessageLayer` 의 새로고침 뒤 남겨 둔 제안이 맵에 없으면 버리던 것을 단건으로 찾아 띄운다.
  - 예약 상세 이력: 열 때 그 예약 것만 `?id=`(서버 모드). 받기 전·실패·게스트는 스토어 이력. 이 예약 이력이 늘면(수정·취소 등) 저장이 끝난 뒤 다시 받고, 그 사이엔 요청 이후 생긴 스토어 이력을 덧붙인다. 방금 단건 조회로 연 예약은 그 응답의 이력을 10초 안에 한 번 재사용(요청 1번).
- 검증(로컬 `takeaseat_perf`, `default-store` 예약 30,074, `next dev` 127.0.0.1:3100, 브라우저 창에 남아 있던 사장 세션)
  - 맵에서 예약 3번을 빼고 고객 상세 → 적립금 이력 클릭: `?id=3` **1건만**, 상세·"변경 이력 (2)"(DB 2건) 열림, 맵에 다시 들어감.
  - 화면 로드 뒤 DB에 온라인 신청(900001)을 넣고 알림 종 → 요청 클릭: `?id=900001` **1건만**(전체 재조회 없음), 상세 열림, 달력 12/20 에도 표시. 확정 → 새로고침 뒤 "안내 보내기" 제안. 상세에서 가격·담당자 변경 → "변경 이력 (1)", 저장 뒤 `?id=` 한 번 다시 받고 중복 없음.
  - 게스트: 로그아웃하지 않고 이 탭의 게스트 판정 플래그만 잠깐 빼서 상세 열기 → `?id=` 요청 0건, 맵 밖 예약을 열어도 맵에 안 섞임, 이력은 스토어 값.
  - 확인 못 함: 네이버 알림 클릭(같은 `openReservationById` 경로, 시드에 네이버 확정 알림 없음), 남겨 둔 안내 제안의 "맵에 없는" 경우(새로고침 뒤 맵이 전부라 재현 불가), 실제 게스트 세션.
- 알려진 한계
  - 맵에 넣은 예약은 9번의 달 단위 맵에서 "안 불러온 달의 낱개" 로 남는다(그 달을 받으면 통째로 갈아끼워져 사라짐). 알림 재조회가 하던 "다른 새 예약도 함께 들어옴" 은 없어진다(9번 무효화 규칙이 맡음).
  - 지운 예약이 저장이 끝나기 전(약 300ms + 저장) 고객별 서버 목록에 남아 있을 때 누르면 맵에 다시 들어갈 수 있다.
- 발견(이번 범위 밖)
  - `ReservationDetail` 의 `latestKnownAssigneeId`("이전 담당자 복원")는 main 에서도 아무 데서도 안 쓰는 죽은 코드다(그래서 이력만 받으면 됐다).
  - 주소록 고객 상세 위에 연 예약 상세(z-index 150)에서 "예약전환"·확인창(140)이 상세 아래에 깔려 안 보인다. z-index 는 이번에 안 건드렸다.

## PR 대기 — 새 예약 저장 직후 안내 보내기 제안 (`claude/issue-notify-offer-on-create-405433`, v0.70.0)
> 기획 "예약 안내를 무료로 두고 덜 깜빡하게"(`claude/plan-free-notify-b2e87d`) 단계별 구현 2번. 안 1·위험 4·결정 1·5.

- 요구: 새 예약을 저장하면 변경·취소와 같은 토스트("예약을 저장했어요 [안내 보내기]")를 띄우고, 버튼은 확정 문구가 채워진 보내기 창(`ReservationMessageLayer`)을 연다. 새 창·새 설정 없음.
  - 로그인: `addReservation` 의 POST 성공 뒤(서버 번호로)만. 실패하면 권하지 않는다. 게스트: 바로.
- 권하지 않는 경우: 고객 전화번호 없음, 지난 날짜(오늘 이전), 지운 고객, 네이버 예약, 확정대기(`requested`) 등 확정이 아닌 상태.
- 구현:
  - `features/messages/template.ts` 에 순수 함수 `shouldOfferConfirmOnCreate(reservation, customer, today)` (지운 고객은 기존 `offerReservationMessage` 가 거른다).
  - `offerReservationMessage(id, kind, message?)` 에 토스트 문구를 넘길 수 있게(새 예약은 "예약을 저장했어요").
  - `addReservation`: 게스트는 저장 직후, 로그인은 POST 성공 뒤 `savedId` 로 제안.
  - PC 보내기 창 안내 글: "PC에서는 문자·카카오톡 버튼이 글을 복사해요. 휴대폰에서 열면 바로 보낼 수 있어요." (QR 없음, 결정 5)
- 영향 파일: `client/features/messages/template.ts`(+test), `client/store/calendarStore.ts`, `client/store/calendarStore.messageOffer.test.ts`, `client/components/calendar/overlays/ReservationMessageLayer.tsx`, `client/package.json`.
- 위험 4(iPhone 사파리 `sms:` 본문 `?body=` vs `&body=`): 코드는 `sms:번호?body=` 로 고정(테스트 있음). 최신 iOS 에서 본문이 채워지는지는 실기기 확인 필요, 이번 PR 에선 코드만 본다.
- 예상 결과: 새 예약 저장 → 토스트 → [안내 보내기] → 확정 탭·확정 문구가 채워진 보내기 창.
- 리뷰 반영: 저장 응답 전에 취소한 새 예약에 늦은 확정 토스트가 뜨던 것을 `offerReservationMessage` 에서 막음(테스트 추가).
- 검증: 단위 테스트(변형 주입으로 실패 확인), 빌드·lint(0 error), 게스트 모드 브라우저(오늘 예약 → 토스트 → 확정 문구 창·PC 안내 글 / 지난 날짜 예약 → 토스트 없음). 로그인 모드 서버 경로는 단위 테스트로만 확인. 새 고객은 입력 폼이 연락처를 요구해 '번호 없음' 은 단위 테스트로만.

---

## PR 대기 — 첫 화면 SSR 중복 전체 조회 제거 (`feature/ssr-dedupe-reservations`, #334, v0.69.4)
> 기획 PR #333 "예약을 보고 있는 달만 불러오기" 구현 순서 1번. 지시자 결정 8: 먼저 단독 배포.

- 문제: `index`·`settings`·`address` 의 `getServerSideProps` 가 `loadPageData` 로 예약 전부·이력 전부·고객 전부를 읽어 `__NEXT_DATA__` 에 싣고,
  `_app.tsx` 가 같은 것을 `/api/reservations`·`/api/customers` 로 또 받는다. 첫 화면 전체 조회 2번 + 그만큼 큰 HTML. 화면 사이 이동마다(`/_next/data`) 또 전체 조회.
- 구현: `loadPageData` 를 지우고 세 페이지는 세션·권한(설정은 owner 만)·`storageMode` 만 SSR 로 판단. 데이터는 `_app` 이 채운 스토어만 본다.
  - **고객도 뺀다**: `_app` 이 `/api/customers` 로 같은 조회(같은 include)를 하고, 부팅 오버레이가 예약·고객이 다 들어올 때까지 화면을 가린다. 남기면 같은 중복이 그대로 남는다.
  - 페이지가 마운트 때 props 로 스토어를 덮던 effect 제거(이제 덮을 것이 없다. 전엔 `_app` 결과와 경합).
  - 주소록: 고객·예약·이력을 전부 스토어에서. 스토어가 채워지기 전엔 빈 목록(부팅 오버레이가 가림, 사용자 결정으로 허용).
- 바뀌는 동작: 화면 사이 클라 이동(달력→설정 등)이 더는 서버 전체를 다시 받지 않는다. 새로고침·병합 후 리로드는 그대로 `_app` 이 받는다.
  다른 기기에서 생긴 변경은 새로고침 전까지 안 보인다(탭 복귀 재조회는 기획 9번).
- 첫 조회 실패: 전엔 SSR 데이터가 남아 화면이 찼지만 이제 빈 화면이 된다 → 새로고침 버튼 토스트(8초). 실패를 화면에 계속 붙잡는 배너·쓰기 차단은 넣지 않았다.
  SSR 과 API 가 같은 DB 를 같은 쿼리로 읽어 한쪽만 실패하는 경우가 드물고, 전에도 SSR 이 실패하면 페이지 자체가 500 이었다.
- 게스트(로컬 모드): SSR 은 원래 빈 배열이었고 `_app` 이 로컬 스냅샷으로 채운다 → 영향 없음 확인.
- 측정(로컬 `takeaseat_perf`, 10매장·예약 30만, 측정 매장 예약 3만·이력 1만·고객 3천, `next start`, 10회 중앙값):
  첫 HTML `/` 11.6MB(gzip 385KB)·747ms → 41KB(gzip 9KB)·9ms, `/address` 같음, `/settings/revenue` 1273ms → 8ms. 화면 이동 데이터 요청 71B·5ms.
  `/api/reservations`(601ms)·`/api/customers`(104ms)는 그대로 — 기획 2번 이후 과제.
- 남은 위험(낮음): 첫 조회 실패 뒤 토스트를 무시하고 빈 화면에서 예약을 만들면 고객 매칭이 안 돼 같은 번호 고객이 새로 생길 수 있다(서버는 번호 중복을 막지 않음).

## PR 대기 — 예약 조회 파라미터 (`claude/issue-resv-query-params`, #337, v0.70.0)
> 아래 기획의 구현 순서 2번. 서버 가산만, 클라 화면·인덱스는 안 바꿨다.

- `GET /api/reservations` 에 `from`/`to`(history 없음, `to` 생략=끝 없음, 형식 오류·400일 초과 400), `id`(예약 + 그 이력, 없거나 남의 매장 404), `customerId`(그 고객 전 기간, 같은 매장, 없는 고객은 빈 목록).
- 쿼리 해석은 순수 함수 `client/features/reservations/listQuery.ts`(테스트). 섞으면 400, 같은 키 두 번 400, 모르는 키는 무시(=전체). 번호는 Postgres int 범위.
- 기간 끝은 `to` 다음 날 자정 **미만**. 처음엔 `lte <to>T00:00` 로 했다가 성능 DB(시드가 UTC 자정=KST 09:00 으로 들어감) 하루 조회가 0건 → 고침. 앱이 저장한 KST 자정 행도 맞는 날에 들어오는 것 확인.
- 파라미터 없는 호출은 코드 그대로, 변경 전(main 빌드)·후 응답 바이트 동일(웹 쿠키·앱 Bearer 둘 다).
- 측정(로컬 `takeaseat_perf`, 예약 3만·이력 1만 매장, `next start`, 10회 중앙값): 전체 746ms·9.9MB → 한 달 63ms·274KB, 석 달 91ms·707KB, 오늘 이후 42ms, 단건 28ms, 고객별 63ms(인덱스 없음, 3번에서).

## PR 대기 — 예약 조회 인덱스 (`claude/issue-resv-indexes`, #340, v0.70.1, #339 위에 쌓음)
> 아래 기획의 구현 순서 3번. 스키마 인덱스 2개 + 마이그레이션 `0028_reservation_lookup_indexes`(멱등). 코드 변경 없음.

- 넣은 것: `ReservationHistory @@index([reservationId])`(단건 `?id=` 이력), `Reservation @@index([customerId])`(고객별 `?customerId=`).
  - 기획 후보는 `(storeId, customerId)` 였는데 `customerId` 단독으로 바꿨다. 고객 병합(`customers-merge`·`unmerge`)·고객 삭제·손님 예약 조회(`book/[slug]/lookup`)가 `customerId` 만으로 예약을 찾는데, 앞 열이 `storeId` 인 인덱스는 그 조회를 못 받친다(로컬 PG18 은 skip scan 으로 받쳤지만 운영 버전에서 되는지는 확인 안 함). 고객 id 는 cuid 라 매장 조건이 없어도 좁혀진다. 고객별 조회 쿼리 시간은 둘이 같았다(0.5ms).
- 측정(로컬 `takeaseat_perf`, 매장 예약 3만·이력 1만, 전 매장 예약 30만·이력 10만):
  - `EXPLAIN ANALYZE` 7회 중앙값: 단건 이력 15~19ms → 0.13ms(이력 전체 Seq Scan → 예약 유니크 + 새 인덱스 Nested Loop), 고객별 25~39ms → 0.57ms(매장 예약 3만 Bitmap Scan + Hash Join → 고객 10명 × 새 인덱스), 전체 예약·전체 이력·한 달은 **계획 동일**(새 인덱스를 안 탄다).
  - API(`next start`, 앱 Bearer, 10회 중앙값, 인덱스 없음/있음을 같은 시간대에 3번 번갈아): 전체 716·620·615ms ↔ 690·611·624ms(차이 없음, 지난번처럼 느려지지 않음), 고객별 57·43·44ms ↔ 28·31·34ms, 단건 47·26·18ms ↔ 29·22·23ms(이 크기에선 고정 비용이 대부분이라 잡음 범위), 한 달 68·43·44ms ↔ 50·47·47ms(계획 동일, 잡음). 측정 중 머신 부하(load 25~49)가 높아 API 수치는 흔들렸다.
  - 단건 이력 Seq Scan 은 **전 매장** 이력 수에 비례해 늘므로 운영에서 데이터가 쌓일수록 차이가 커진다.
- 넣지 않은 것: 전체 조회용 `ReservationHistory(storeId, createdAt)` — 이력 1만 정렬 10~20ms 로 전체 600ms 중 작은 몫이고, 전체 응답은 앱 전환 뒤 없앨 예정(11번). 자식 테이블 FK 인덱스는 지난번 결과대로 안 건드림.
- 운영: PM이 사용자 허락 뒤 `CREATE INDEX CONCURRENTLY IF NOT EXISTS` 2줄(PR 본문)을 Supabase 에 선적용. 인덱스가 없어도 코드는 동작(느릴 뿐).

## PR 대기 — 고객 화면 전환 (`claude/issue-resv-customer-screens`, #345, v0.70.3, #343 위에 쌓음)
> 아래 기획의 구현 순서 5번. 고객 상세·주소록·병합 제안이 달력 스토어의 전체 예약 맵에 기대지 않게 한다. 전체 맵은 아직 그대로(9번에서 끊음), 게스트는 서버가 없어 지금 계산 그대로.

- 손댈 곳(grep `reservationMap`·`summarizeCustomerReservations`·`customerStats`)
  - `components/calendar/overlays/CustomerDetail.tsx`: 예약 내역·노쇼 수(맵 전체 훑기), 비슷한 고객 카드의 건수·최근 예약(`summarizeCustomerReservations`), 병합 레이어로 맵 넘김. 적립금 이력의 관련 예약 찾기는 6번(예약 하나 찾기)이라 그대로.
  - `components/modals/CustomerMergeSuggestionModal.tsx`: 카드별 건수·최근 예약(`reservationMap` prop).
  - `hooks/useCustomerMergeSuggestion.ts`: 자동 제안의 기준 고객 기본값(`selectMergeTarget` 에 맵 요약, 후보 1명이라 실제론 불필요), 안 쓰는 `countReservations`. 병합 뒤 전체 재조회는 9번.
  - `components/layout/Header.tsx`: 위 훅이 내주던 `reservationMap` 을 모달에 넘김.
  - `components/address/AddressContent.tsx`: 수동 병합 기준 고객 기본값(맵 요약), 모달에 맵 넘김. 행마다 `reservationsByCustomer`.
  - `components/address/AddressCustomerRow.tsx`(→ `AddressCustomerReservations`·`AddressCustomerRecharge`): 펼친 행의 예약 목록.
  - `pages/address.tsx`: `customerStats`(건수·최근 시술, 맵 전체), `reservationsByCustomer`. 예약 상세에 넘기는 맵·이력은 6번.
  - `features/customers/merge-suggestion.ts`: `summarizeCustomerReservations` 가 맵을 받음 → 예약 목록을 받게.
- 방식
  - 고객별 예약: 서버 모드는 `GET /api/reservations?customerId=` 로 받고, **화면에 불러온 예약(맵)이 있으면 그 예약은 맵 값이 이긴다**(저장 전 낙관적 변경이 바로 보이게). 서버 목록 중 맵에 없는 예약만 덧붙인다 — 지금은 맵이 전부라 결과가 바뀌기 전과 같고, 9번에서 맵이 일부가 되면 안 불러온 달을 서버 목록이 채운다. 맵이 바뀌면 저장 대기가 끝난 뒤 다시 받는다(삭제·고객 변경이 서버 목록에 남지 않게). 순수 함수 `features/customers/customerReservations.ts` + 테스트.
  - 주소록 건수·최근 시술: 서버 모드는 `GET /api/customers/summary`(같은 규칙, #342 테스트로 고정), 맵이 바뀌면 저장 대기 뒤 다시 받음. 게스트는 같은 순수 함수 `summarizeCustomers` 로 로컬 예약을 센다(옛 루프 대신).
  - 병합 기준 고객 기본값: `selectMergeTarget` 은 "상태 무관 마지막 예약 날짜"를 쓰는데 summary 의 `lastVisitDate` 는 취소·노쇼를 뺀다 → 결과가 달라질 수 있어 summary 를 쓰지 않고 고객별 예약 조회로 센다. 수동 병합은 버튼을 누를 때 고른 고객들만 받는다. 자동 제안은 그룹 후보가 늘 1명(`candidateIds: [number]`)이라 예약을 볼 필요가 없었다 — 맵 요약을 지우고 그 1명을 기준으로 둔다(결과 동일).
  - 첫 방문일("신규")은 #342 에서 이미 서버 값.
- 검증(로컬 `takeaseat_perf`, `default-store` 예약 30,074·고객 3,020, `next dev`)
  - 옛 계산(전체 맵) vs 새 경로: 주소록 통계(`summary`) **다른 고객 0명/3,019명**, 고객별 예약 목록(`?customerId=`, 예약 많은 40명 + 고른 표본 59명) **다른 고객 0명/99명**. 화면 주소록 3,018행 숫자도 옛 계산과 같음.
  - 화면: 고객 상세(예약 내역 4·노쇼 1회 = 주소록 행 합과 같음), 자동 병합 제안(카드 건수·취소 포함 최근 예약), 수동 병합 기본 기준 고객 — 시험 고객으로 "상태 무관 마지막 예약이 더 이른 쪽" 이 골라짐(서버 `lastVisitDate` 를 썼다면 다른 고객이 골라졌을 경우). 노쇼 처리 → 상세·통계가 즉시 바뀌고, 저장(PATCH) 뒤 `?customerId=`·`summary` 를 다시 받음. 시험 고객·예약은 지움.
  - 게스트 모드는 브라우저로 못 봄(서버 조회를 안 하고 맵만 쓰는 분기, 주소록은 같은 순수 함수 `summarizeCustomers`).
- 남은 것: 고객 상세의 적립금 이력 → 관련 예약 찾기, 주소록·상세에서 여는 예약 상세의 맵·이력은 6번. 병합 뒤 전체 재조회는 9번.
- 알려진 낭비(작음): 주소록 첫 진입 때 `summary` 가 두 번(마운트 + 부팅 데이터 도착), 상세에서 연 병합 레이어가 같은 고객을 한 번 더 받음.

## PR 대기 — 고객 집계 + 첫 방문일 서버 계산 (`claude/issue-resv-customer-agg`, #342, v0.70.2, #341 위에 쌓음)
> 아래 기획의 구현 순서 4번. 화면 전환(5번~)은 하지 않았다. 스키마 변경 없음.

- 전: 첫 방문일은 클라 `syncCustomerFirstVisitDates` 가 예약 맵 전체로 계산해 **예약이 바뀔 때마다 고객 전부를 새로 만들고**, 바뀐 고객을 `PUT /api/customers` 로 DB 칼럼에 저장했다. 앱은 그 칼럼을 읽었다.
- 규칙: 결정 4가 가리킨 `getFirstVisitDateByCustomer`(cancelled·noshow·requested 제외)는 **아무도 안 부르던 코드**였고, "신규" 판정에 실제로 쓰이던 값은 `syncCustomerFirstVisitDates`(cancelled·noshow만 제외 — 확정대기도 방문)였다. "판정 불변" 조건대로 후자를 옮겼다(PM 확정 2026-12-10). 죽은 함수는 사용처 0을 grep 으로 확인하고 지웠다 — 규칙이 둘 남아 있으면 다시 헷갈린다.
- 한 것
  - 순수 함수 `features/customers/aggregate.ts` + 테스트(옛 클라 규칙·주소록 통계와 난수 20벌 대조).
  - `GET /api/customers`: `firstVisitDate` 를 매장 예약으로 계산(앱도 같은 값). 칼럼은 그대로(아무도 안 읽음).
  - `GET /api/customers/summary[?customerId=]`: 고객별 집계. 오늘은 KST.
  - 클라: `syncCustomerFirstVisitDates`·첫 방문일 PUT 제거, 죽은 `getFirstVisitDateByCustomer`·`isFirstVisitReservation` 삭제. 서버 모드는 예약 쓰기 때 **그 고객만** 화면에서 즉시 다시 세고, 저장이 끝나면 `summary` 값으로 맞춘다(여럿이면 한 번에, 늦게 온 옛 응답은 버림). 예약만 다시 받는 경로(알림 등)는 지금 값보다 이른 방문이 들어온 고객만 서버 값으로 맞춘다. 게스트는 같은 순수 함수로 맵 전체를 센다.
- 검증(로컬 `takeaseat_perf`, `default-store` 예약 30,074·고객 3,020)
  - 서버 첫 방문일 vs 옛 클라 계산: **다른 고객 0명**(첫 방문일 있는 고객 2,867). summary 와 `/api/customers` 도 0명, summary 건수·최근 시술 vs 옛 주소록 통계 0명. 저장 칼럼과는 3,003명이 달랐다(시드가 칼럼을 안 맞춤 — 칼럼을 안 읽게 한 이유).
  - 화면: 새 고객 예약 추가→"신규" 표시·새로고침 뒤 유지, 취소→사라짐, 예약전환→다시 표시, 날짜 변경→옮긴 날에 표시, 삭제. 쓰기마다 `summary?customerId=` 한 번, 고객 PUT 없음. 게스트 모드는 브라우저로 못 봄(같은 순수 함수·옛 동작과 같은 전체 재계산).
  - 응답(앱 Bearer, `next start`, 10회 중앙값, 전/후 번갈아 4번, **머신 load 300~770 으로 흔들림**): 전 `/api/customers` 117~357ms + 클라 계산에 필요한 `/api/reservations` 805~1758ms(9.2MB) → 후 `/api/customers` 190~564ms, `/api/customers/summary` 99~335ms(475KB), `summary?customerId=` 5~12ms. `/api/customers` 는 예약 3만 행을 더 읽어 수십~백 ms 늘었다(DB 쿼리만은 ~30ms, 나머지는 Prisma 행 변환). 그룹 집계 SQL 로 바꾸면 줄일 수 있으나 서버·게스트 규칙이 둘로 갈려 미룸.
- 남은 것(5번 이후): 주소록·고객 상세·병합 제안을 `summary`·`?customerId=` 로 옮기기. 9번에서 부분 맵이 되면 쓰기 직후 화면 즉시 값이 잠깐 틀릴 수 있다(저장 뒤 서버 값으로 맞춰짐).

## 기획: 예약을 보고 있는 달만 불러오기 (`claude/plan-reservations-range`, 기획만·코드 변경 없음)
> 2026-12-09 성능 점검 후속. `GET /api/reservations` 가 기간 구분 없이 매장 예약 전부 + 변경 이력 전부를 내려준다. 예약 3만 건 매장에서 로컬 620~830ms(관계 6개마다 id 3만 개 IN 목록, `perf/web-bottlenecks` 측정). 데이터가 쌓일수록 느려진다.
> 기준안(지시자): **기본은 보고 있는 달만 불러온다.** 달 단위로 안 되는 곳은 아래 API 안과 구현 순서로 메운다.

### 지금 불러오는 것
- 서버 `server/api/reservations.ts` GET: `reservation.findMany({where:{storeId}})`(조건 없음) + `reservationHistory.findMany({where:{storeId}})`(조건 없음). 응답 `{reservations, history}`.
- **같은 전체 조회가 SSR에서도 한 번 더 돈다.** `server/page-data/index.ts` `loadPageData` 를 `pages/index.tsx`·`settings.tsx`·`address.tsx` 의 `getServerSideProps` 가 부르고(예약·이력·고객 전부), 결과가 HTML(`__NEXT_DATA__`)에 실린다. 그 뒤 `_app.tsx` 가 `/api/reservations` 를 또 부른다. 첫 화면에서 전체 조회 2번 + 그 크기만큼의 HTML.
- 전체 재조회 경로: 네이버 동기화 뒤(`useNaverBookingSync.ts` `reloadStoreData`), 고객 병합 뒤(`CustomerDetail.tsx`, `useCustomerMergeSuggestion.ts`), 알림에서 맵에 없는 예약을 열 때(`NotificationCenter.tsx`).
- 클라는 전부 zustand `reservationMap`(날짜키→예약 배열)·`reservationHistory` 한 덩어리에 넣고 모든 화면이 여기서 계산한다. 탭 복귀·주기 재조회는 없다(네이버 자동 동기화 1시간 주기 뒤 재조회만).

### 사용처 분류 (달 단위로 바꿨을 때)
| 분류 | 사용처 | 달 단위로 되나 |
|---|---|---|
| 보이는 기간 | 일·3일·주 타임라인(`Timeline`, `Calendar`), 월(`Month`), 오른쪽 예약 목록(`ReservationListSection`, 일·월 합계), 매출 하루 상세(`RevenueDailyDetailModal`) | 됨. 주·3일이 달 경계를 걸치면 두 달 |
| 그 날만 | 시간 겹침 검사 `findOverlap`(생성·수정·드래그·네이버 충돌 확인), 오늘 곧 시작하는 예약(`features/notifications/upcoming.ts`) | 됨. 대상 날짜의 달을 보장하면 됨. 오늘이 속한 달은 항상 불러둔다 |
| 1년 | 연 보기(`Year`, 달별 건수·매출) | 안 됨 → 서버 요약 |
| 고른 기간(최대 365일) | 매출 화면·엑셀(`RevenueSection`, `utils/revenue*.ts`, `REVENUE_MAX_RANGE_DAYS=365`) | 안 됨 → 기간 조회 |
| 고객 전 기간 | 고객 상세 방문 이력·노쇼 수(`CustomerDetail`), 주소록 고객별 건수·최근 시술(`pages/address.tsx`), 병합 제안 요약(`merge-suggestion.ts`, `useCustomerMergeSuggestion`, `CustomerMergeSuggestionModal`, `AddressContent`), **첫 방문일 `syncCustomerFirstVisitDates`**(맵이 바뀔 때마다 모든 고객 값을 덮어씀, "신규" 표시에 쓰임 — 매출 신규/재방문은 `utils/revenue.ts` 별도 규칙. #342 에서 서버 계산으로 옮김) | 안 됨 → 고객별 조회·서버 집계 |
| 오늘 이후 전부 | 서비스 카탈로그 수정 시 예약 일괄 반영(`calendarStoreServiceHelpers.ts`, 오늘 이후 active·미결제만), 네이버 담당자 겹침 감지(`detectConflictsFromStore`, 지금은 전 날짜) | 안 됨 → `from=오늘` 조회 또는 서버로 |
| 예약 하나 찾기 | 알림 클릭(`NotificationCenter`, `NaverSyncNotification`), 안내 메시지(`ReservationMessageLayer`), 적립금 이력의 관련 예약(`CustomerDetail`, `PointManageSection`), 선택된 예약 id(`pages/index·settings·mypage`) | 맵에 없으면 단건 조회 |
| 매장 전 기간 건수 | 담당자 영구 삭제 확인창의 예약 수(`AssigneeManageSection`) | 서버 건수 |
| 변경 이력 | 예약 상세의 이력 레이어·이전 담당자 복원(`ReservationDetail.tsx`)만 씀 | 상세를 열 때 그 예약 것만 |
| 쓰기 | 낙관적 갱신(`calendarStore.ts`, `calendarStoreReservationHelpers.ts`), 고객 삭제·담당자 삭제 시 맵 전체 익명화·미지정화 | 불러온 범위만 고치면 됨(서버가 실제 처리) |
- 헤더 검색은 고객만 찾는다(예약 안 봄). 네이버 중복 판정은 서버가 DB 전체 `naverBookingId` 로 한다(영향 없음).
- 함정: 새 예약 임시 번호가 `맵 전체 최댓값+1`(`useReservationCreateForm.ts`). 부분 맵이면 안 불러온 달의 진짜 번호와 겹칠 수 있고, 저장 뒤 `mapReservationIds` 가 그 번호를 바꿀 때 엉뚱한 예약을 건드릴 위험. 임시 번호를 음수 등 서버 번호와 겹칠 수 없는 범위로 바꾼다.
- 게스트 모드(로그인 전, `localStorage` 스냅샷)는 서버 조회가 아니다. 쓸 때마다 맵 전체로 스냅샷을 다시 쓴다(`calendarStoreHelpers.ts` `syncReservationState`). **게스트는 지금처럼 전체를 유지하고, 서버 모드에서 부분 맵이 스냅샷 쓰기로 흘러가지 않게 막는다**(흘러가면 게스트 데이터 유실).

### 앱(iOS·안드로이드) 하위 호환
- iOS `TASService.fetchReservations()`(`api/reservations`, 파라미터 없음)를 달력·고객·매출·서비스 화면이 각자 부르고 `history` 도 쓴다. 안드로이드 `ServerStore.load()` 도 파라미터 없이 받아 `reservations`·`history` 를 통째로 스냅샷에 둔다.
- **파라미터 없는 호출은 앱이 달 단위로 옮길 때까지만 지금 응답(전체 + 이력) 그대로 둔다.** 실사용 앱 다운로드 사용자가 없으므로 두 앱의 달 단위 판이 올라가면 제거한다(결정 7). 새 동작은 파라미터가 있을 때만. 앱 전환은 각 저장소 별도 작업(웹 서버가 먼저 배포된 뒤).

### API 안 (전부 가산, 기존 호출 무변경)
- `GET /api/reservations?from=YYYY-MM-DD&to=YYYY-MM-DD`: `date` 가 그 사이(양끝 포함)인 예약만, **`history` 없음.** `to` 생략 시 끝 없음(오늘 이후 전부 용). 날짜 형식 틀리면 400, 기간 상한(안: 400일) 넘으면 400. 날짜 비교는 저장 규칙과 같게 ``new Date(`${d}T00:00:00`)``(횡단 규칙 1).
- `GET /api/reservations?id=<번호>`: 예약 하나 + 그 예약의 이력. 없으면 404. 알림·메시지·적립금 이력에서 맵에 없는 예약을 열 때, 예약 상세 이력 레이어를 열 때.
- `GET /api/reservations?customerId=<번호>`: 그 고객 전 기간 예약(고객 상세·병합 화면).
- 연 보기 요약(결정 3): `GET /api/reservations/summary?year=YYYY` → 달별 건수·매출(지금 `Year` 가 쓰는 계산을 서버로). 매출 계산 규칙이 클라 `utils/revenue.ts` 에 있으므로 순수 함수로 `features/` 에 두고 양쪽이 같이 쓴다.
- 고객 집계(#342 에서 구현): `GET /api/customers` 의 `firstVisitDate` 는 서버 계산. 건수(예약·취소·완료·노쇼)·마지막 방문·최근 시술은 `/api/customers` 에 싣지 않고 `GET /api/customers/summary[?customerId=]` 로 뺐다(고객 조회가 오늘(KST) 기준 계산까지 지지 않게, 앱 응답 모양도 그대로). 클라의 `syncCustomerFirstVisitDates` 덮어쓰기는 없앴다.
- 담당자 예약 수: `GET /api/assignees` 에 건수 추가 또는 삭제 확인창이 따로 묻기.
- 셀렉트는 계속 `reservationSelect`(횡단 규칙 2).

### 클라 캐시·재조회 규칙 (달 단위)
- 스토어에 `loadedMonths`(불러온 `YYYY-MM` 집합)와 `ensureMonths(from, to)` 하나. 화면은 보이는 기간을 넘기기만 한다.
  - 일·월: 그 달. 주·3일: 걸친 달 모두(최대 2개). 오늘이 속한 달은 항상(곧 시작하는 예약·겹침 검사).
  - 보이는 달 앞뒤 한 달씩(±1) 미리 받는다(결정 2). 이미 받은 달은 다시 받지 않는다.
  - 날짜를 다른 달로 옮기는 수정·새 예약 날짜 선택 시 그 달을 먼저 `ensure` 하고 겹침 검사.
- 받은 달은 그 달의 날짜키를 통째로 갈아끼운다(낙관적으로 넣어둔 것과 섞여도 서버 값이 이김). 쓰는 중(저장 대기) 예약은 덮지 않는다: 안드로이드 `ServerStore` 가 하는 "받는 동안 생긴 변경은 새 데이터 위에 다시" 와 같은 방식.
- 무효화: 네이버 동기화 뒤·고객 병합 뒤·알림 재조회는 지금의 "전체 다시 받기" 대신 **불러온 달을 비우고 보이는 달만 다시** 받는다.
- 탭 복귀(`visibilitychange` 로 보이게 될 때) 보이는 달을 다시 받는다(결정 5). 지금은 없는 동작.
- 매출 화면 기간 조회는 달력 맵에 섞지 않고 화면 안에서만 들고 있는다(1년치가 달력 맵에 쌓이면 다시 전체가 된다).

### DB 인덱스
- 기간 조회: `Reservation @@index([storeId, date])` 이미 있음. 추가 불필요.
- 이력: 예약별 이력 조회용 `ReservationHistory @@index([reservationId])` 추가(#340). `storeId` 전체 조회는 여전히 Seq Scan(넣지 않은 이유는 위 #340 절).
- 고객별 조회: `Reservation @@index([customerId])` 추가(#340, 후보였던 `(storeId, customerId)` 대신. 이유는 위 #340 절).
- `perf/web-bottlenecks` 에서 FK 인덱스가 전체 조회의 IN 목록 쿼리를 오히려 느리게 했다(0.6s→1.4s). 그래서 **로컬 성능 DB(`takeaseat_perf`)에서 바뀐 조회 기준으로 `EXPLAIN ANALYZE` 전후를 재고 넣는다.** `takeaseat`(실제 매장 복사본)는 쓰지 않는다.
- 운영 적용은 가산만: `CREATE INDEX CONCURRENTLY IF NOT EXISTS` 를 Supabase 에서 수동 선적용 → 코드 배포. 인덱스가 없어도 코드는 동작(느릴 뿐)하므로 배포 순서 사고 위험은 낮다.

### 구현 순서 (이슈 단위, 각각 `main` 에서 분기·PR 하나)
> 원칙: **서버 가산 → 화면을 하나씩 "전체 맵이 없어도 되게" 옮김 → 마지막에 초기 로드를 달 단위로 전환.** 전환 전까지는 전체 맵이 그대로 있으므로 중간 배포가 어느 단계에서 멈춰도 안전하다.
1. **SSR 중복 전체 조회 제거**(먼저 단독 배포, 결정 8): `index`·`settings`·`address` 의 `loadPageData` 가 예약·이력을 싣지 않게(`_app` 조회와 겹침). 단독으로도 첫 화면이 빨라진다. 주소록은 6번 전까지 `_app` 맵을 기다리게.
2. **서버: 기간·단건·고객별 조회 파라미터**(`from`/`to`/`id`/`customerId`) + 입력 검증. 검증 함수는 `features/` 순수 모듈로 두고 테스트.
3. **인덱스 측정·마이그레이션**(`ReservationHistory.reservationId`, `Reservation(storeId, customerId)` → 실제로는 `Reservation(customerId)`, #340). 로컬 `takeaseat_perf` 로 전후 수치. 빨라질 때만 넣는다. 운영은 PM이 수치를 보여주고 사용자 허락 뒤 `CREATE INDEX CONCURRENTLY IF NOT EXISTS`(결정 9).
4. **서버: 고객 집계 + 첫 방문일 서버 계산**(#342), 클라 `syncCustomerFirstVisitDates` 제거. 첫 방문일 규칙은 지금 클라 규칙을 순수 함수로 옮겨 양쪽 같은 결과(테스트). 실제로 화면이 쓰던 건 `getFirstVisitDateByCustomer` 가 아니라 `syncCustomerFirstVisitDates` 규칙이었다(위 #342 절).
5. **고객 화면 전환**: 고객 상세·주소록·병합 제안을 고객별 조회·서버 집계로.
6. **예약 하나 찾기 전환**(#348): 알림·메시지·적립금 이력·선택된 예약을 "맵에 없으면 단건 조회"로. 이력은 상세를 열 때 받는다.
7. **매출·연 보기 전환**(#350): 매출 화면·엑셀은 기간 조회, 연 보기는 서버 요약. 기획에 없던 의존 — 매출 신규/재방문이 전 기간을 봐서 `summary?priorVisitsBefore=`(고객별 기간 전 마지막 방문일)를 더했다(위 #350 절).
8. **오늘 이후 전체가 필요한 곳 전환**: 서비스 일괄 반영(`from=오늘` 조회 후 계산, 또는 서버가 직접), 네이버 담당자 겹침 감지(`from=오늘`), 담당자 예약 수(서버 건수). 임시 예약 번호 음수화.
9. **전환**: `_app` 초기 로드를 `ensureMonths(보이는 달 ±1 + 오늘 달)` 로, 재조회 경로를 달 무효화로, 탭 복귀 시 보이는 달 재조회. 게스트 모드는 그대로 전체, 스냅샷 쓰기 경로에 서버 모드 차단.
10. **앱**: iOS·안드로이드가 달 단위 호출로 옮김(각 저장소).
11. **전체 응답 제거**(PR 대기, #358): 두 앱의 달 단위 판이 올라간 뒤 서버의 파라미터 없는 전체 응답(예약 전부 + 이력 전부)을 없앤다. 웹·앱 어디에도 무파라미터 호출이 남지 않았는지 확인 뒤.

### 위험
- **첫 방문일·"신규" 표시가 틀어짐**: 부분 맵에서 클라가 첫 방문일을 계산해 서버에 저장까지 하면(고객 PUT) 잘못된 값이 DB에 남는다. 4번이 9번보다 반드시 먼저.
- **게스트 스냅샷 유실**: 부분 맵이 스냅샷 쓰기로 흘러가면 로컬 데이터가 지워진다. 9번에서 서버 모드 차단을 테스트로 고정.
- **임시 번호 충돌**: 위 함정. 8번에서 처리, 9번보다 먼저.
- **안 불러온 달 예약이 겹침 검사에서 빠짐**: 다른 달로 옮길 때 `ensure` 를 빠뜨리면 겹침을 못 잡는다. 겹침 검사 진입점(`findOverlap` 호출 4곳)에서 대상 달 보장을 강제.
- **달 이동마다 로딩**: 앞뒤 한 달을 미리 받으므로(결정 2) 한 달씩 넘길 때는 즉시. 여러 달을 건너뛰면 그 달은 받는 동안 로딩.
- **앱 하위 호환**: 11번 전까지 파라미터 없는 응답 모양을 바꾸면 앱이 깨진다. 2번에서 무파라미터 경로를 테스트로 고정하고 11번에서 테스트와 함께 지운다.
- 측정 한계: 운영 데이터 분포(매장당 예약 수)는 이번에 보지 않았다(운영 DB 접근 안 함). 근거는 `perf/web-bottlenecks` 의 운영 요청 로그 p50(웹 328ms, 앱 232ms)과 로컬 성능 DB 수치뿐.

### 결정됨 (지시자, 2026-12-09)
1. **기간 단위**: 보고 있는 달. 주·3일이 달 경계를 걸치면 두 달.
2. **이웃 달 미리 받기**: 보이는 달 앞뒤 한 달씩(±1) 미리 받는다.
3. **연 보기**: 서버 요약 API(`/api/reservations/summary?year=`).
4. **첫 방문일·신규 판정**: 서버 계산값이 정답. 규칙은 화면 "신규" 표시가 쓰던 그대로 — **취소·노쇼만 방문이 아니고 확정대기(requested)는 방문**(`features/customers/aggregate.ts`). 처음엔 `getFirstVisitDateByCustomer`(requested 도 제외)를 옮긴다고 적었으나 그 함수는 아무도 안 부르던 코드였다(#342 에서 삭제, PM 확정 2026-12-10). 매출 신규/재방문은 `utils/revenue.ts` 의 별도 규칙.
5. **탭 복귀 재조회**: 추가. 탭으로 돌아오면 보이는 달을 다시 받는다.
6. **매출 최대 기간**: 365일 유지.
7. **옛 앱용 전체 응답**: 실사용 앱 다운로드 사용자가 없다. 파라미터 없는 전체 응답은 iOS·안드로이드 달 단위 판을 올릴 때까지만 두고 그 뒤 제거(구현 순서 11번).
8. **SSR 중복 제거(1번)**: 먼저 단독 배포.
9. **인덱스**: 로컬 `takeaseat_perf` 에서 측정해 빨라질 때만 넣는다. 운영 적용은 PM이 측정 결과를 보여주고 사용자 허락을 받은 뒤 `CREATE INDEX CONCURRENTLY IF NOT EXISTS` 실행.

---

## PR 대기 — 웹 느린 곳 (`perf/web-bottlenecks`, v0.69.3)
> 지시자 2026-12-08 "세 플랫폼 실제로 느린 곳 찾아 개선". 웹만. 근거: Cloud Run 요청 로그 7~14일 + 로컬 테스트 DB(`takeaseat_perf`, 10매장·예약 30만).

- **미들웨어가 `/api/*`에도 `auth()`**: 같은 API가 운영에서 앱 75~90ms·웹 300~370ms(p50). `proxy.ts`가 `/api/*`는 바로 통과. 세션 확인을 한 요청에 두 번 → 한 번.
- **jwt 콜백 순차 조회 3번**(멤버십→매장 온보딩→약관): 약관 조회를 같이 보내 왕복 3→2.
- **`GET /api/store` 4단계 순차**: 예약 설정·문구 틀·네이버 노출 판정을 첫 조회와 함께. 응답 같음.
- **설정 화면 JS에 xlsx 통째로**: 매출 엑셀 내보내기를 누를 때만 받는다. 실패하면 토스트.
- 안 고친 것: 예약·고객 전체 조회(Prisma가 관계마다 id 수만 개 IN 목록), FK 인덱스(로컬에서 오히려 느려짐), 네이버 동기화(Gmail 호출이 대부분) — PR 본문에 수치.

---

## PR 대기 — 네이버 동기화 호출 제한 악순환 (`fix/naver-sync-rate-limit`, v0.69.1)
> 2026-12-07 운영: 한 매장에서 메일 조회 97건이 403 rateLimitExceeded. 한 번 실패로 워터마크가 멈추고, 넓어진 범위를 매번 한꺼번에 받다 또 막히는 악순환.

- 호출 제한은 지수 백오프(1/2/4/8초) 뒤 그 실행의 남은 메일을 부르지 않고 다음 폴링으로. 알림은 한 줄 요약.
- 오래된 순·목록당 100통 상한, 끊김 없이 처리한 데까지만 워터마크 전진(뒤로는 안 감). 동시 조회 10→5.
- 테스트: `client/features/naver-sync/sync-progress.test.ts`.
- 알려진 한계: 고칠 수 없는 파싱 실패 메일이 있으면 그 뒤 100통 너머는 못 받는다(예전엔 범위만 넓어지다 호출 제한). 운영 알림 🛑로 드러난다.

---

## PR 대기 — 앱(Bearer)으로 SNS 연동·멤버 관리·별명 수정 (`feature/mobile-bearer-account-apis`)
> iOS 에 빠진 세 기능(웹 `/settings/sns`·`/settings/member`·`/mypage` 별명)을 붙이려고 서버 API 가 앱 토큰도 받게 한다.

- `members`·`invites`: `getApiSession`(Bearer 우선, 없으면 쿠키 — 다른 API 와 같은 방식).
- Bearer 경로는 역할을 토큰(30일)이 아니라 **요청마다 DB 멤버십**에서 읽는다(웹 jwt 가 `resolveUserMembership` 로 매번 읽는 것과 같게). 내보내졌거나 강등된 사람의 남은 토큰으로 오너 API(멤버 제거·오너 초대)를 쓰지 못한다. 멤버십이 없으면 401. `getApiUserId` 도 사용자가 없으면(탈퇴) 401. 단, 탈퇴(`account/delete`)·동의(`consent`)는 멤버십이 없어진 토큰도 사용자만 있으면 된다(내보내진 직원이 앱에서 탈퇴할 수 있게, 매장은 건드리지 않음).
- `account/linked`·`account/unlink`·`user/nickname`: 새 `getApiUserId`(사용자만 필요. 웹은 매장 없는 사용자도 쓰므로 매장을 요구하지 않는다 — `account/delete` 와 같은 이유).
- SNS 연결(앱): 웹은 그대로 연결 쿠키(`tas-link-user`)를 심고 OAuth 콜백이 바로 붙인다. 앱은 PKCE 처럼 **연결을 시작한 앱에 묶는다**.
  1. 앱이 비밀값(verifier)을 만들고 `POST /api/account/link {provider, app, challenge=base64url(sha256(verifier))}` → 시작 주소 `/api/mobile-auth/link?code=<link 표, 5분>&app=…`.
  2. 그 주소(app 라우트)가 표를 `tas-mobile-link` 쿠키에 담고 서버에서 `signIn(provider)` 로 OAuth 시작(POST + CSRF 라 pages API 로는 못 한다).
  3. OAuth 콜백(jwt)은 이 쿠키가 있고 SNS 가 같으면 **붙이지도, 로그인 세션을 만들지도 않고** 결과 표(`linkres`: 사용자·SNS·providerSub·challenge, 2분)를 요청 문맥에만 둔다.
     콜백 라우트(`[...nextauth]/route.ts`)가 NextAuth 가 쓰려던 **세션 쿠키를 버리고** 결과 표를 완료 주소에 싣는다. 앱 인증창은 Safari·Chrome 과 쿠키를 같이 써서, 세션을 쓰면 그 브라우저의 웹 로그인이 덮였다(리뷰 2회차).
  4. `/api/mobile-auth/complete?link=1&link_result=…` → 서명 확인 → `tasios|tasandroid://auth/callback?link_result=…`.
  5. 앱이 `POST /api/account/link-confirm {result, verifier}`(Bearer) — 표의 사용자 = Bearer 사용자, sha256(verifier) = challenge 일 때만 붙인다. 다른 사용자 SNS 면 409 `already_linked`.
  - 왜: 처음 설계(주소를 열면 연결 쿠키를 심고 콜백이 바로 붙임)는 공격자가 자기 표 주소를 피해자 브라우저에서 열게 하면 피해자 SNS 가 공격자 계정에 붙었다(로그인 CSRF, 리뷰에서 발견).
  - 같이 막은 것: 병합 대기 세션(남은 연결 쿠키로 남의 SNS 로그인)엔 앱 로그인 code 를 주지 않는다(`error=already_linked`).
- 앱의 계정 병합(웹 '계정 병합' 창)은 범위 밖: 앱은 409 를 받으면 안내만 한다.
- 알려진 한계: 연결을 중간에 그만두면 `tas-mobile-link` 쿠키가 5분 남는다. 그 사이 같은 SNS 로 웹 로그인하면 그 한 번은 로그인되지 않는다(콜백에서 쿠키는 지워져 다음 시도는 된다). 그때 결과 표는 웹 주소에 싣지 않는다(완료 주소에만).
  웹 연결 쿠키(`tas-link-user`, 10분)가 남아 다음 로그인이 연결로 처리되는 것은 원래 있던 웹 동작이다(이번 범위 밖).
- 안드로이드 앱도 이 순서를 따라야 한다(challenge 필수).
- 남은 것(범위 밖): 앱은 401 을 받아도 다시 켤 때까지 로그아웃하지 않는다. 역할을 DB 에서 읽게 되면서 내보내진 사람이 이 상태를 더 자주 본다 → iOS·안드로이드 전역 401 처리를 따로.
- 테스트: `client/features/account/mobile-bearer.test.ts`(진짜 서명 토큰 + auth·prisma 흉내), `mobile-link-flow.test.ts`(jwt 연결 분기·콜백 라우트 쿠키·시작 주소, NextAuth 흉내).
---

## PR 대기 — 손님 예약 링크 미리보기 카드 (`feat/book-og`, v0.68.2)
> PM 결정 A안(2026-12-03). 카톡·문자로 보낸 예약 링크 카드에 사장님용 소개 문구가 나오고 매장 이름이 없던 것.

- 제목 `매장 이름 · 온라인 예약`(언어별 `BOOK_STRINGS.onlineReservation`, 매장 이름은 번역 있으면 그 언어), 설명은 그 언어 `metaDescription`, `og:locale`·`og:url`(공개 예약 주소)도 언어별.
- `pages/book/[slug].tsx` `getServerSideProps` 가 `findBookableStore`(이름 번역 칸 select 추가)로 매장 이름만 읽어 `bookOgMeta` 결과를 `og` 로 넘기고, `_document` 가 예약 경로에서만 공통 og·twitter 제목/설명을 이 값으로 바꾼다(태그는 한 벌). 조회 실패·없는 매장은 일반 예약 문구.
- 브라우저 안 이동(탭·언어 전환의 `_next/data` 요청, `x-nextjs-data` 헤더)엔 카드가 안 쓰이므로 매장 조회를 건너뛴다(탭 전환마다 DB 왕복 방지). hreflang slug 도 소문자로 맞춤.
- 검증: `features/booking/og-ssr.test.ts`(언어 4개·없는 매장·조회 실패·데이터 요청·`/r/[token]`), 빌드 후 클라 번들에 Prisma 없음. 개발 서버 curl 은 원격 접속이라 승인 못 해 못 함, 운영 배포 뒤 PM 확인.
- 예약 관리 링크(`/book/[slug]/r/[token]`)는 범위 밖이라 사이트 공통 카드 그대로.

## PR 대기 — 예약 안내 메시지 후속 (`claude/notice-followup`)
> 예약 안내 메시지 본편(#323, 0.68.0)은 2026-12-03 머지·배포 끝. 운영 DB 0027 적용됨. 아래는 PM 결정으로 남긴 원래 있던 문제 두 가지.

### 1. 게스트 → 로그인 이전에 문구 틀 싣기
- `_app.tsx`·`GuestMigrationLayer.tsx` 가 `/api/migrate-local` 에 `messageTemplates` 를 함께 보낸다.
- 서버(`server/api/migrate-local.ts`)는 `parseMessageTemplates` 로 정리한 뒤, 같은 트랜잭션 안에서 **매장이 이미 고친 종류는 두고 빈 종류만 게스트 것으로** 채운다(빈 매장·기존 매장 둘 다. 담당자·서비스가 없어 '빈 매장'으로 보는 매장도 설정에서 문구만 고쳤을 수 있어서).
- 알려진 한계: 409 인데 게스트에 고객·예약·서비스·담당자가 하나도 없으면(온보딩 건너뛰고 문구만 고친 게스트가 이미 설정된 매장으로 로그인) 문구 틀은 버려진다. `hasRealData` 에 넣으면 병합 경로가 기본 담당자 '원장'을 하나 더 만들어 넣지 않았다. 드문 경우라 둔다.

### 2. 창 안에서 누른 버튼이 사라지면 포커스가 body 로 떨어지던 것
- 예: 예약 상세에서 변경·취소를 누르면 화면(모드)이 바뀌며 그 버튼이 사라져 포커스가 body 로 갔다(WCAG 2.4.3).
- 공통 `useDialogAccessibility`(`ModalStyles.ts`)에서 한 번에 고침: 창 안에서 마지막으로 포커스가 있던 칸이 DOM 에서 빠지고 포커스가 body 면 창 안 첫 칸(대개 헤더 닫기)으로 옮긴다. `preventScroll`(줄 지우기로 스크롤이 튀지 않게), 위에 다른 `aria-modal` 창이 떠 있으면 가려진 창으로 가져오지 않는다.
- 맨 위 창은 DOM 순서가 아니라 z-index(자기 또는 가까운 조상)로 정한다. 같으면 뒤에 붙은 것.
- 리뷰 중 발견해 같이 고침(원래 있던 버그): 예약 변경 이력 창(`ReservationHistoryLayer`)은 닫힌 채 먼저 마운트돼 `useDialogAccessibility` 가 창을 못 잡았다(Esc·Tab 가두기·첫 칸 포커스 전부 안 됨) → 열릴 때 마운트.
- 범위 밖(원래 동작): React 가 같은 자리 버튼 노드를 재사용하면(편집 → 취소 뒤 첫 버튼이 '결제완료'로 바뀜) 포커스는 그 노드에 남는다. 사라진 게 아니라 이번 수정이 끼어들지 않는다.

### 검증
- 로컬 DB 임시 통합 테스트(커밋 안 함): 빈 매장 싣기·잘못된 값 무시·빈 매장에서 매장 문구 유지·기존 매장 병합 4건 통과, 임시 매장 정리 확인.
- 브라우저(게스트, 로컬 3011): 상세 변경 → 닫기에 포커스, 예약 취소 단계 → 닫기, 스크롤 0 유지, 위에 창을 하나 더 띄운 상태에선 아래 창이 포커스를 안 가져감(예약 상세 → 고객 이름으로 띄운 고객 창 포함), 변경 이력 창 열면 닫기에 포커스·Esc 로 이력만 닫히고 '변경 이력' 버튼으로 복귀.

---

## PR 대기: 손님 예약 페이지 다국어 빈틈 (`claude/book-i18n-gaps`, v0.66.7)
- 배경: 2026-12-03 손님용 실제 예약 페이지를 여는 방향. 예약 페이지는 이미 한·영·일·중(#134)인데 아래가 비어 있었다.
- 한 것
  1. 브라우저 언어 자동 선택: 주소에 언어가 없을 때만, **손님이 고른 언어(쿠키 `tas-book-lang`) > 브라우저 언어(Accept-Language, q 순) > 한국어**.
     미들웨어(`proxy.ts`)가 307(`Vary`, `Cache-Control: private, no-store`)로 언어 주소로 보낸다. 화면 깜빡임 없음. 언어 바에서 고르면 쿠키를 쓰고 이동.
     판단 로직 `features/booking/routing.ts`(`preferredBookLang`·`bookLangRedirectPath`) + 테스트.
  2. 예약 관리(`/r/토큰`)·조회 목록·예약 완료 화면의 서비스명·담당자명·매장명을 번역(없으면 한국어). 관리 화면 변경 요청 폼의 서비스·담당자 칩, 변경 요청 대기 문구도.
     서버가 예약 요약을 서비스 이름별로 쪼개 번역을 붙여 내고(`splitServiceSummary`), 화면이 `serviceSummaryL` 로 고른다.
  3. 서버 첫 HTML `lang` 을 주소 언어로(`_document.tsx`).
  4. 예약 페이지에 언어별 `hreflang`(+ x-default = 한국어 주소)과 언어별 meta description. 로딩 분기(= 서버 HTML)에도 싣는다.
- 안 한 것: 개인정보 안내 **전문** 2종 번역(법률 검토 필요). 지금 외국어 화면에서 '전문 보기' 레이어는 본문이 전부 한국어이고 매장명만 번역 이름으로 들어간다(예: "Preview Salon(이하 '매장')").
  폼 안 요약문은 번역돼 있다. 레이어 본문에 `lang="ko"` 가 없어 영어 화면의 낭독기가 한국어를 영어로 읽는다(WCAG 3.1.2, 작은 수정 가능).
- 결정 필요: 브라우저 첫 언어가 영어인 한국 손님(`en-US,en;q=0.9,ko;q=0.8`)은 오너가 보낸 한국어 링크가 영어로 열린다(언어 바로 한 번 고르면 고정).
  "목록에 ko 가 있으면 한국어 유지"로 완화할지. og/twitter 설명은 여전히 한국어 고정. 번체(zh-TW·zh-HK)도 간체로 간다.
- 확인: tsc · eslint(경고 58 = main) · vitest 336 · next build · 리뷰 3회 · develop 통합(테스트·타입·구동) ·
  미리보기(로컬 DB)에서 Accept-Language·쿠키별 이동(curl), 서버 HTML lang·hreflang·설명 4개 언어, 영어로 실제 예약 → 완료·조회·관리(4개 언어)·변경 요청 폼·변경 대기 문구.
  ⚠️ 미리보기 브라우저는 Accept-Language 를 바꿀 수 없어 브라우저 언어 이동은 curl 로, 쿠키 우선은 브라우저로 확인. Cloudflare Worker 캐시는 저장소 밖이라 미확인.

## 진행 — 설정 다국어 칸 "자동 번역" (`claude/auto-translate`, v0.67.0)

### 요구 (지시자 2026-12-03)
- 사장님이 한국어로 쓴 이름·문구를 en/ja/zh 칸에 채워 주는 버튼. 무료 유지라 유료 API·앱 온디바이스 번역 없음.
- Chrome 내장 Translator API(데스크톱 Chrome 138+, Edge 148+)만. 그 밖(휴대폰 웹·사파리·파이어폭스)은 버튼 대신 안내 한 줄.
- 누를 때만 채운다(저장 때 덮어쓰지 않음). 채운 뒤 직접 고칠 수 있다. 내려받는 중·실패는 토스트. 앱(안드로이드·iOS)은 이번에 안 함.

### 조사 결과
- DB 칸은 이미 있다(`nameI18nJson`·`noticeI18nJson`·`doneI18nJson`·`confirmI18nJson`·`cancelI18nJson`·공지 `titleI18nJson`·`bodyI18nJson`). 스키마 변경 없음.
- 입력 칸 자리: 매장명(`StoreManageSection`), 담당자명(`AssigneeManageSection`), 서비스명 수정·추가(`ServiceManageSection`), 예약 안내문구 4종·공지 제목·본문(`LocalizedMessageField` 공용).

### 구현
- 순수 모듈 `features/translation/autoTranslate.ts`: 지원 감지(`'Translator' in scope`), ko→en/ja/zh 한 번에 번역(availability → create → translate → destroy).
- 훅 `hooks/useAutoTranslate.ts`: 지원 여부(`useSyncExternalStore`, SSR 은 null), 진행 중 상태, 결과 토스트.
- 버튼은 기존 `ButtonSquare`(type="button"), 미지원은 각 자리의 기존 안내 글자 스타일로 한 줄(매장 정보 카드만 맞는 스타일이 없어 `StyledAutoTranslateHint` 를 그 파일 안에 둠).
- 덮어쓰기: 버튼을 누르면 세 칸을 번역 결과로 바꾼다(명시적 동작). 저장은 기존 흐름 그대로.

### 검증
- 단위 테스트 10개(Translator 모킹): 감지·채우기·내려받기·unavailable(한 언어만 포함)·실패·빈 결과·availability 시간 제한·타이머 정리.
- 실제 Chrome 158: `Translator` 있음, ko→en/ja/zh `downloadable` 확인(모델 내려받기는 실행 안 함). 채우기 흐름은 내장 브라우저에서 모킹으로 확인(서비스 추가·담당자·안내문구 칸), 미지원은 `Translator` 지워 안내 한 줄 확인.
- 리뷰 1회차: 매장 정보 취소 시 번역 남음·진행 중 포커스 유실·닫힌 창에 채움·버튼 이름 모호·활성화 시간·타이머 → 반영. 2회차: 빈 결과·가짜 타이머 복구·테스트 보강 → 반영.
- 문구 변경(사용자 결정 2026-12-03): 미지원 안내와 unavailable·실패 토스트를 "자동 번역은 PC의 크롬·엣지에서 사용해 주세요" 하나로. 스크린샷 다시 찍음.
- 남은 것(범위 밖): `ToastContainer` 가 새 토스트마다 포커스를 가져간다(앱 전체 기존 동작).

## PR 대기 — 태블릿 크기 점검 (`claude/tablet-layout`, #317, v0.66.6)
- 세 플랫폼 동시 점검(안드로이드·iOS 도 같은 크기로). 크기: 768×1024 · 1024×768 · 1024×1366 · 1366×1024 · 800×1280 · 1280×800, 641px 경계.
- 고친 것
  1. 주 보기 제목이 달을 걸친 주에서 다음 해 1월로 나오던 것 → 제목도 칸과 같은 `getRangeDates` 를 쓴다(`CalendarHeading.tsx`, 테스트 `utils/weekDates.test.ts`).
  2. 주·3일 좁은 예약 카드: 화면 폭(640px)만 보고 줄이던 탓에 태블릿 주 뷰(겹친 날 한 칸 40~100px)가 데스크톱 모양 그대로 → **카드 내용 폭** 컨테이너 쿼리로
     88px 이하 이름 한 줄 말줄임·신규 배지 뺌, 72px 이하 손잡이 뺌, 48px 이하 시술 칩 뺌(`ui/Buttons.tsx`).
  3. 왼쪽 메뉴를 편 좁은 태블릿(641~700px)에서 날짜 제목이 담당자 필터를 덮던 것 → 모자라면 필터 줄이 아래로 내려가 오른쪽에 붙음(`Header.styles.ts`).
  4. 월 칸이 좁을 때(메뉴+목록을 편 768px 에서 칸 약 42px) 시간이 잘리고 이름이 안 보이던 것 → 칸 폭 64px 이하면 모바일처럼 이름만(`ReservationList.tsx`).
- 결정 필요(안 고침): 태블릿 전용 배치(월 뷰 목록을 좁은 폭에서 아래로 내리기), 손가락용 터치 크기(닫기 30px·버튼 32px), 가로 화면 광고 띠 높이,
  72~88px 카드에서 손잡이가 긴 이름 끝을 덮는 것.
- 확인: tsc · eslint(경고 58 = main 과 같음) · vitest 318 · next build · 게스트 미리보기 6개 크기 + 641/700px, develop 통합 구동.

## PR 대기 — 세 플랫폼 공통 UX 세 가지 (`claude/ux-sort-labels-align`, v0.66.4)
- Play 스토어 캡처를 보다 찾은 것. 안드로이드·iOS 도 같은 기준으로 동시에 고친다(문구·정렬 방향 같게).
- A. 고객 상세 예약 내역을 **최신 순**(날짜 내림차순, 같은 날은 시작시각 내림차순). 5건씩 더보기 그대로.
  순서에 기대던 곳: 네이버 예약 링크 찾기(가장 최근 예약 것) → 앞에서 찾도록 맞춤. 노쇼 수·삭제 요약은 순서 무관.
  고객 명단 쪽 예약 목록(`AddressCustomerReservations`)은 원래 최신 순이라 이제 둘이 같다.
- B. 매출 담당자 줄 첫 버튼 "전체" → "담당자 전체"(보기 탭 "전체"와 헷갈림). 보기 탭은 그대로.
- C. 일·3일·주 타임라인 예약 카드 내용이 **세로 가운데**였다(네이티브 버튼 기본값) → 세로 flex 위 정렬(`ui/Buttons.tsx` `StyledReserveButton`).
  확정대기 배지는 원래대로 카드 가운데(절대 위치).
- 확인: tsc · eslint(새 경고 없음) · vitest · 게스트 미리보기(데스크톱·375px)로 고객 상세 순서·더보기, 매출 버튼, 일·3일·주 카드.
- 범위 밖(따로): 주 보기 제목이 2026-11-29 주에서 "2026 / 11 - 2027 / 1" 로 나옴(`CalendarHeading`).

## PR 대기 — 어두운 화면 매출 차트 색 (`claude/dark-trend-bar`, v0.66.3)
- 기간별 매출 추이 막대가 `--brand-fill`(흰 글자용, 모드 고정 #6526d9) 이라 어두운 바탕 대비 2.3:1(차트 보라 바탕 1.8:1) → `--brand-color`(어두운 #A57BFF, 5.6:1·4.4:1). 밝은 화면은 같은 색.
- 같이: hover 막대 `--trend-bar-hover` 토큰(어두운 화면은 막대보다 밝은 hsl(261,40%,78%) — 선택 칸 바탕 5.3:1), 눈금선 고정 검정 6% → 글자색 6%(안드로이드와 같게), 빈 도넛 #E5E7EB → `--light-gray-color`.
- 안드로이드 같은 수정 tas-android#36. iOS 는 AccentColor(어두운 #A57BFF)라 해당 없음.
- 남은 것: 차트 팔레트 일부(#7C3AED 온라인예약 등)가 어두운 화면 3:1 경계 — 범례 글자가 함께라 별건.

## 완료(배포 v0.66.2) — 캘린더 담당자 '미지정' 합계가 0원이던 것 (`claude/calendar-unassigned-revenue`, #312)
- 안드로이드 담당자 필터 이식(tas-android#34) 중 대조로 발견. 캘린더 담당자 필터 '미지정'(`calendarAssigneeId` 0)에서
  카드·건수는 담당자 없는 예약을 보여주는데, 합계(연 보기 달별 매출·`ReservationListSection` 머리줄)는 0원.
- 원인: `utils/revenue.ts` `matchAssignee` 가 `assigneeId === 0` 으로만 비교 → 담당자 null 예약이 빠짐.
- 조치: target 0 이면 `!assigneeId`(null·0) — 카드 거르기와 같은 기준. 매출 화면은 '전체'(null)·실제 담당자 id 만 넘겨 영향 없음.
- 확인: `utils/revenue.test.ts` 신규(전체·담당자·미지정, 고치기 전 코드에선 미지정 실패) · tsc · eslint · vitest 314.

## PR 대기 — 의존성 보안 패치: next 16.4.3 외 (`claude/security-next-16-4`)
- Dependabot(지시자 2026-10-26 알림): **next ≤16.4.0 치명**(인증 없이 원격 코드 실행 — `use cache` 타입 배열 · 이미지 최적화 SVG, 서버 액션 서비스 거부),
  zod <4.6.6(높음, 개발 도구 경유) · fast-uri <3.1.9(prisma 경유) · vite ≤8.1.5 · @vitest/mocker <4.1.12(개발 도구).
- 조치: next·eslint-config-next 16.3.8 → 16.4.3(같은 16 메이저 최신 패치, 24시간 정책 지남), 나머지는 상위 범위 안에서 lock 만 갱신
  (zod 4.6.7 · fast-uri 3.1.9 · vite 8.3.5 · @vitest/mocker 4.1.12). override 추가 없음.
- eslint-config-next 16.4 의 react-hooks 규칙이 더 엄격해져 **기존 코드** 20곳(setState-in-effect 19 · purity 1)이 새로 잡힘 →
  기존 위반 기준선(`eslint-suppressions.json`)에 고정(8d16502 방침 — 새로 들어오는 위반만 막는다). 코드 변경 없음.
- 확인: tsc · lint · vitest 311 · `next build` · 미리보기(next 16.4.3 dev) 캘린더 화면·콘솔 에러 없음.

## PR 대기 — 어두운 화면(시스템 테마 따라) (`claude/dark-mode`)
- 지시자 2026-10-24 "웹도 테마 넣는 방향" · "시스템 테마 따라가면 좋을 듯" · 2026-10-26 "다음은 웹이랑 안드로이드 다크모드".
  세 플랫폼 같은 값 — iOS `TAS/Core/UI/Theme.swift`(v0.21.0) 의 어두운 값을 그대로 옮긴다(글자 7:1 이상, 배지 바탕이 카드와 구분).
- 범위: 로그인 뒤 앱 화면(캘린더·고객·매출·설정·레이어). **고객 공개 예약(`pages/book/**`)·정책 문서는 밝은 화면 그대로**(손님 화면이라 따로 다룬다).
- 방식(토큰 한 곳 — `styles/globalStyle.ts`):
  1. `@media (prefers-color-scheme: dark)` 에서 `:root` 색 토큰을 어두운 값으로. `color-scheme: light dark` 로 기본 입력칸·날짜 고르기·스크롤바도 어둡게.
  2. 같은 토큰이 두 뜻으로 쓰이던 것을 나눈다: `--white-color` 는 **흰 글자**(색 채움 위) 그대로, **바탕**으로 쓰던 86곳은 새 `--surface-color` 로.
     `--brand-color` 는 채움 그대로, **글자**로 쓰던 곳은 `--brand-text`(어두운 화면에서 밝은 보라 #A57BFF). 검정 바탕 + 흰 글자 조합은 `--inverse-*`.
  3. 컴포넌트에 직접 적은 글자·바탕색(#0f172a·#111827·#fff 등)을 토큰으로. 사장님이 고른 색(담당자·카테고리)·로고 색은 그대로.
  4. 상태 배지(`RESERVATION_STATUS_BADGE_STYLES` 등)는 iOS `BadgeTone` 의 어두운 값.
  5. 공개 예약·정책 화면은 `data-theme="light"` 로 밝게 고정.
- 영향: `styles/globalStyle.ts` · 색을 직접 쓰던 컴포넌트들 · `features/reservations/model.ts`(배지 표) · `pages/book/**` 래퍼.
- 검증: tsc·eslint·vitest · 미리보기 브라우저 어두운/밝은 두 벌로 캘린더(일·주·월)·예약 상세·고객 명단·매출·설정·알림 종·로그인 — 밝은 화면이 그대로인지도.
- 다음: 안드로이드(`isSystemInDarkTheme`, 같은 값) → 폴드·듀오(큰 화면·접는 화면) 대응(지시자 2026-10-26).
- 결과(2026-10-26): tsc·eslint·vitest 311(어두운 배지 7·글자색 토큰 13·밝게 고정 화면 2 추가) · 미리보기 어두운 화면으로 일·월 캘린더·예약 상세·결제·
  고객 명단·매출·설정·알림 종 · 밝은 화면 그대로 · 이용약관은 어두운 시스템에서도 밝게. 리뷰 1회: 오류 알림 바탕·드래그 안내 알약·옅은 바탕 6곳·
  진한 글자 5곳·정책 화면 자체 어두운 변수·온보딩 점·채움 테두리 5곳 고침.
  밝은 화면에서 조금 달라진 것: 화면에 직접 적힌 비슷한 색을 가까운 토큰으로 합침(예 #0f172a·#111827 → #212121, 적립금 알약 #f5efe3 → #FEF3C7,
  매출 숫자 카드 그라데이션 → 단색, 고객명 링크 호버 색 없음, 기본 글자 #000 → #212121).
  ⚠️ `color-mix()`(사장님 색 칩 어두운 글자) — iOS 16.2·Chrome 111 미만은 무시되고 원래 색으로 보인다.

## 완료(배포 v0.65.0 release/2026-10-23) — 알림(토스트)에 종류 아이콘 (`claude/toast-icons`)
- 지시자 2026-10-21 "맞춰서 넣으면 될 것 같은데" — 안드로이드 알림 아이콘 이야기에서. 웹 알림은 종류(성공·오류·안내)를 바탕색으로만 구분했다
  → 문구 앞에 ✓ · ! · i 아이콘(18, 흰 선 2, 동그라미 안). 색을 못 구분해도 결과를 안다(WCAG 1.4.1). 낭독은 문구가 하므로 아이콘은 aria-hidden.
- 안드로이드도 같은 모양의 앱 안 알림으로 맞춘다(tas-android 13-1 위).
- 영향: `components/ui/ToastContainer.tsx` 만.
- 검증: tsc·eslint 통과, 게스트 미리보기에서 서비스 저장(성공 ✓ 초록)·삭제(안내 i 짙은 색) 알림 확인(시험 데이터 되돌림). 오류(!)는 같은 경로라 화면으론 못 봄.
## 완료(배포 v0.65.0 release/2026-10-23) — 해가 걸친 주·3일 제목에 연도가 두 번 나오던 것 (`claude/heading-cross-year`)
- "2025 2025 / 12 - 2026 / 1" → 범위 글자가 연도를 이미 안으면 앞 연도를 쓰지 않는다(`CalendarHeading.tsx`).
- 리뷰에서: 휴대폰(375·360px)에서 두 줄로 꺾여 → 한 줄(nowrap) + 이때만 글자 한 단계 작게. 미리보기로 주·3일 확인.

## 완료(배포 v0.65.0 release/2026-10-23) — 적립금 수동 차감 이력 잔액이 음수로 남던 것 (`claude/point-subtract-history`)
- 리뷰에서 추가: 잔액보다 많이 차감하면 "잔액 N원만 차감했습니다", 잔액 0이면 "차감할 적립금이 없습니다" 알림(조용히 줄이거나 무시하던 것). 미리보기로 확인.
- 안드로이드 적립금 관리(13-4) 이식 중 발견(2026-10-22). 설정 > 적립금 관리 > 적립에서 잔액보다 많이 차감하면 잔액은 0 으로 막지만
  이력엔 친 금액(-9,000)을 적어 이력의 잔액이 -4,000원처럼 남았다(appendPointHistories 가 현재 잔액 + delta 로 계산). → 실제로 바뀐 만큼만, 0 이면 아무것도 안 함.
- 영향: `components/settings/PointManageSection.tsx` 만.
- 검증: tsc·eslint 통과, 게스트 미리보기 잔액 5,000 에서 9,000 차감 → 잔액 0·이력 -5,000·이력 잔액 0, 잔액 0 에서 다시 차감 → 이력 안 늘어남(시험 데이터 되돌림).
## 완료(배포 v0.65.0 release/2026-10-23) — 알림 종 하나로 합치기 + 곧 시작하는 예약 + 쿠폰·회원권 만료 임박 (`claude/server-sync-notifications`, PR #308 — 같은 배포)
- 지시자 2026-10-22: 알림 서버 저장(아래 항목)과 **같은 배포**로, 범위는 **쿠폰·회원권까지**. iOS·안드로이드는 다음 순위.
- **종**: 헤더 둘째 줄 검색 옆 하나(게스트 포함). 처리할 것(안 읽은 네이버·대기 요청·확인 안 한 만료 임박) 있으면 **빨간 숫자**,
  곧 시작하는 예약만 있으면 **보라 점**. 모바일은 화면에 띄우지 않고 종으로만(푸시는 앱 단계).
- **레이어**(지시자 요청): 다른 레이어와 같은 공통 모양(`ModalStyles`) — 데스크톱 가운데(480px), 휴대폰 아래 시트, 머리 × 닫기.
  **종류 탭**: 전체 · 요청 · 네이버 · 곧 시작 · 쿠폰/회원권(네이티브 라디오 세그먼트, 건수는 숫자만). 쓸 수 있는 탭만.
- **칸 순서**(지시자 지정):
  1. **고객 예약 요청** — 온라인 예약을 켠 매장(비어 있어도 칸). 목록·수락/거절은 옛 요청 벨 그대로. **거절은 확인 창 한 번**(신규는 "예약이 취소됩니다", 변경·취소 요청은 "예약은 그대로", 2026-12-07 세 플랫폼).
  2. **네이버 알림** — 오너 + 연동 매장. 목록·모두 읽음·전체 보기·중복예약 그대로(서버 저장분).
  3. **곧 시작하는 예약** — 1시간 안 **최대 3개**, 없으면 오늘 다음 예약 하나("다음 예약"). 누르면 예약 상세.
  4. **쿠폰/회원권 만료 임박** — **매장에서 켠 기능만**(서버·화면 둘 다 거름), 7일 안(사용 가능분, 남은 횟수 0 회원권 제외):
     손님·D-day·[전화]·☐확인. 확인 = "안내했다" 표시, **매장 공유**(`BenefitExpiryCheck`), 숫자에서 빠지고 만료까지 흐리지 않게 남음.
- 고객 이름을 누르면 **종이 직접 고객 상세**를 띄운다(페이지 이동 없음).
- 서버: `GET/POST /api/expiring-benefits`(직원 이상). 8일 넘은 확인 기록은 확인을 바꿀 때 정리(혜택 FK 없음).
- DB: `0026_benefit_expiry_check` — **운영 수동 적용 완료(2026-10-22)**.
- 확인: tsc·eslint(0 error)·vitest, 로컬 DB 통합(7일 창·확인/해제·다른 매장 404·켠 기능만·오래된 확인 정리),
  미리보기 임시 페이지(커밋 안 함)로 모든 경우(전부·보라 점·다음 예약·빈 상태)·휴대폰/데스크톱. ⚠️ 진짜 로그인 화면은 미확인.

## 완료(배포 v0.65.0 release/2026-10-23) — 네이버 예약 알림이 PC에만 보이고 휴대폰엔 안 보이던 것 (`claude/server-sync-notifications`)
- 지시자 2026-10-22 "PC에서는 알림 리스트 뜨는데 모바일은 안 뜸 · 전체알림보기 버튼도 모바일만 없음 → 알림부터 고쳐줘".
- **원인**: 동기화는 서버(`syncNaverBookingsForStore`)가 하지만, 그 결과로 알림을 만드는 건 **동기화를 부른 브라우저**이고 그 브라우저의
  localStorage(`sync-notifications`)에만 저장한다. PC 가 먼저(로그인·매 정시) 동기화하면 새 예약을 PC 가 가져가 알림도 PC 에만 남고,
  나중에 연 휴대폰은 바뀐 게 없어 0건 → 패널 "새 알림이 없습니다", '전체알림보기'(알림 1건 이상일 때만)도 사라진다.
  읽음도 기기마다 따로. 게다가 **고객 공개 예약 흐름이 서버에서 부르는 동기화**의 알림은 받을 브라우저가 없어 통째로 버려졌다.
- **수정**: 확정·취소 알림을 서버가 동기화하면서 **매장 단위로 저장**(`SyncNotification`), 읽음은 **사람별**(`SyncNotificationRead`).
  - `server/api/naver-booking-sync.ts` — 동기화 결과(synced·cancelled)를 저장(실패해도 동기화는 그대로 — 알림만 빠진다). 30일 지난 건 지운다.
  - `server/api/sync-notifications.ts`(+ `pages/api` 재수출) — GET: 최근 30일 + 내 읽음 여부(같은 예약의 취소가 뒤에 오면 확정 알림은 읽음 취급 — 예전 화면 규칙).
    POST: `{ids}` 또는 `{all: true}` 읽음. 오너만(네이버 연동이 오너 전용 — `canUseSync`).
  - 화면: 동기화 뒤·처음 열 때 서버 목록을 받아 합친다. 중복예약(conflict) 알림은 지금처럼 기기에서 계산(해결 여부는 이미 서버 `ConflictResolution`).
    이전에 기기에 쌓인 확정·취소 알림은 그 기기에 그대로 둔다(서버로 못 옮김 — 서버엔 없던 기록).
  - 탈퇴(매장 삭제)·사용자 삭제 때 함께 지워지게 FK cascade.
- **DB(운영 수동 선적용 필요)**: `0025_sync_notifications` — 새 테이블 2개 추가만(기존 데이터 무변경, IF NOT EXISTS 로 멱등).
  → **2026-10-22 운영 Supabase 에 적용 완료**(지시자가 SQL Editor 에서 실행, 두 테이블 생성 확인). 이제 머지(배포)해도 된다.
- 같은 날: 운영 Supabase **Data API 끔**(지시자) — RLS 가 없어 anon key 로 테이블을 읽고 쓸 수 있던 상태. 앱은 전부 Prisma 직접 접속이라 영향 없음
  (끈 뒤 운영 첫 화면 200, 공개 예약 API DB 조회 정상 확인).
- 영향: `server/prisma/schema.prisma`, `server/prisma/migrations/0025_sync_notifications`, `server/api/naver-booking-sync.ts`, `server/api/sync-notifications.ts`,
  `client/pages/api/sync-notifications.ts`, `client/hooks/useNaverBookingSync.ts`, `client/store/calendarStore.ts`(+ 순수 합치기 함수·테스트).

## 완료(배포 v0.64.10 #304) — 재방문 간격 28~29일이 '0달전'으로 보이던 것 (`claude/visit-gap-month`)
- 안드로이드 매출 지표 상세(11-2) 이식 중 발견(2026-10-21). 매출 > 재방문 고객 수 > 상세의 간격 배지 `formatVisitGap` 이
  28일부터 달 단위로 바꾸면서 30으로 나눠 버려 28·29일이 '0달전'. → 최소 1달.
- 영향: `components/settings/revenue/RevenueMetricModal.tsx` 만.
- 검증(리뷰 3회 + 기능): tsc·eslint·vitest 281·운영 빌드 통과. `next start` 게스트에서 간격 27·28·29·30·364·365일 →
  3주전·1달전·1달전·1달전·12달전·1년전(시험 데이터는 되돌림). iOS(`RevenueStats.visitGapLabel`)는 이미 1달로 올리고 있었다.

## 완료(배포 v0.64.9 #303) — 게스트 401·게스트 병합 숨김·개발 서버 슬랙 알림 정리 (`claude/guest-noise-fixes`)
- 게스트가 고객 상세를 열면 로그인 전용 `/api/customers/merge-history` 를 불러 401 이 콘솔에 남았다 → 로컬 모드면 부르지 않는다(병합 제안 `canMergeSimilar` 와 같은 조건).
- 개발 서버(next dev)의 브라우저 오류도 슬랙으로 가 운영 알림처럼 보였다(2026-10-20, Claude 미리보기의 HMR 오류) → `NODE_ENV !== 'production'` 이면 서버 로그에만 남기고 202 skipped.
- 게스트에 고객 명단 선택 체크박스·'병합' 버튼이 보였지만 병합은 서버 API 라 실패했다 → 지시자 2026-10-21 "게스트는 병합 숨김": 로컬 모드면
  `onMerge` 를 안 넘겨 체크박스·버튼을 그리지 않는다(안드로이드도 병합 안 넣음).
- 지시자 2026-10-21 "아예 완벽하게" — 병합 레이어가 뜨는 나머지 입구도 게스트면 막는다: 고객 상세 '비슷한 고객' 목록은 숨기고,
  저장 시 번호 중복은 병합 레이어 대신 '다른 고객으로 저장 / 취소' 확인창(`ConfirmDialog`). `mergeIntoCustomer`·`handleMerge` 도 로컬 모드면 바로 돌아간다.
  (헤더 자동 제안은 원래 게스트 제외.)
- 리뷰 중 발견: 레이어(확인창 등)를 Esc·취소로 닫으면 포커스가 body 로 떨어졌다 → 공통 `useDialogAccessibility` 가 닫힐 때 연 자리로 포커스를 돌려준다(WCAG 2.4.3).
- 영향: `components/calendar/overlays/CustomerDetail.tsx`, `components/calendar/overlays/ModalStyles.ts`, `server/api/client-errors.ts`, `components/address/AddressContent.tsx`, `pages/address.tsx`.

## 완료(배포 v0.64.8 #302, #301) — 고객 명단 적립금이 모바일에서 두 줄로 깨지던 것 (`claude/customer-points-nowrap`)
- 지시자 2026-10-20 "웹도 확인해주라" — 안드로이드 이식 중 찾은 같은 버그. 320px(또는 7자리 적립금)에서 '적립 / 금', '171,850 / 원'.
  모바일(≤840) 블록 줄은 nowrap 이라 적립금 칸이 줄어들며 글자가 쪼개졌다 → `StyledPrice` 에 flex-shrink 0 + nowrap, 블록 줄에 wrap — 배지 4개가 한 덩어리로 다음 줄(지시자: "4개짜리가 아예 다음줄로").
- 영향: `components/address/AddressCustomerSummary.tsx` 만.

## 완료(배포 v0.64.8 #302, #300) — 적립금 이력 시각이 UTC로 보이던 것 (`fix/point-history-local-time`)
- 지시자 2026-10-20: 적립금 이력 `createdAt`(ISO UTC, 예 `2026-10-20T05:58:18.166Z`)을 `.slice(0, 16).replace('T', ' ')` 로 잘라
  보여줘, 한국 시각 14:58 충전이 05:58 로 보였다.
- 같은 방식이 4곳: 고객 명단 충전(`AddressCustomerRecharge` 최신 카드·전체 이력 모달), 고객 상세 `PointHistoryItem`
  (`CustomerDetailSections`), 설정 적립금 `PointHistoryTab`. 같은 버그라 고객센터 문의 내역(`pages/inquiry.tsx`)도 함께.
- 수정: 예약 이력이 쓰던 `formatTimestamp`(로컬 시각 `YYYY-MM-DD HH:mm`)를 `reservationDetailUtils.ts` 에서
  `features/reservations/model.ts`(`toDateKey` 옆, 순수 모듈)로 옮기고 위 5곳이 같이 쓴다. 테스트는 `dateKey.test.ts`(KST 고정)에.
- 영향: 위 컴포넌트 5개 + `ReservationDetail.tsx` import, `features/reservations/model.ts`·`dateKey.test.ts`.
- 확인: 게스트 미리보기 375·1280 — 이력 `05:58:18Z`·`16:05Z` 를 심어 고객 명단 충전 카드·전체 모달, 고객 상세 이력·더보기,
  설정 적립금 내역 모두 `2026-10-20 14:58`·`01:05`(가로 스크롤 없음). 문의 내역은 로그인 전용이라 화면 확인 못 함(같은 헬퍼).
  tsc·eslint(오류 0)·vitest 280·next build 통과.

## 완료(배포 v0.64.7 #299, #296) — 모바일 고객 명단 헤더에 '＋고객' (`claude/mobile-customer-add`)
- 지시자 2026-10-20: "iOS 처럼 모바일 고객 페이지 진입 시 + 예약 > + 고객". 모바일에선 고객 추가가 메뉴(설정 탭 → /menu) 안에만 있어
  고객 명단에서 바로 못 했다. `/address` 모바일 헤더 오른쪽에 캘린더 '＋예약'과 같은 알약(`StyledMobileAddPill`) '＋고객' →
  기존 `CustomerAddModal`. 데스크톱은 그대로(알약은 640px 이하에서만 보인다, aside 고객추가 유지). 안드로이드도 같게(tas-android #11).
- 영향: `components/layout/Header.tsx` 만(＋ 아이콘은 두 알약이 같이 쓰게 묶음).

## 완료(배포 v0.64.7 #299, #297) — 헤더 안 오버레이가 모바일 탭바 아래로 깔리던 것 (`claude/header-overlay-layer`)
- 지시자 2026-10-20: 헤더(`StyledHeader` relative + z-index 20)가 쌓임 맥락을 만들어, 그 안에 그린 fixed 레이어가 모바일 탭바(z-index 40) 아래로
  깔린다는 의심 — 고객검색·헤더에서 연 예약 상세·병합 제안·네이버 충돌 레이어.
- 조사(main 기준): 위 네 레이어는 **이미 각자 `createPortal(…, #modal-root)`** 로 헤더 밖에 그려진다. 375px 게스트에서 고객검색을 열면
  탭바 중앙의 최상단 요소가 검색 스크림(modal-root 안)이고 탭바는 딤 처리된다 — 재현 안 됨. #296 의 포털은 `CustomerAddModal` 이
  스스로 포털하지 않아서 필요했던 것.
- 실제로 갇혀 있던 것: **Google 인증 만료 토스트**(`StyledTokenExpiredToast`, fixed bottom 24px) — 헤더 안이라 모바일에선 탭바가 덮는다
  (같은 스타일 요소를 헤더 안/ modal-root 에 넣어 탭바 위치 elementFromPoint 로 확인: 헤더 안 → 탭바, modal-root → 토스트).
- 수정: 토스트만 `#modal-root` 로 포털(#296 과 같은 호출 방식). 헤더 z-index 20 은 그대로 — 데스크톱 알림 드롭다운이 본문 위에 뜨는 데
  필요하고, 40 위로 올리면 타임라인 hover 카드(fixed z-index 30)가 헤더 밑으로 들어간다. `globalStyle.ts` 레이어 순서 규칙과 무관.
- 영향: `components/layout/Header.tsx` 만.
- 확인: 375·1280 게스트 미리보기(고객검색 스크림이 탭바를 덮음), tsc·eslint 통과. 실제 토스트는 게스트에선 띄울 수 없어 위 주입 방식으로만 확인.

## 완료(배포 v0.64.7 #299, #298) — 보안 업데이트(Dependabot) (`claude/dep-security-1020`)
- 지시자 2026-10-20 "다 올리면?" → "검증 해줘". 열린 경고 정리:
  - client: next 16.2.10 → **16.3.8**(critical 다건, sharp 0.35.5·postcss 8.5.23+ 같이), eslint-config-next 16.3.8,
    nodemailer 9 → **10.1.7**(high). 10.0.0 의 깨지는 변경은 Node 20+ 요구뿐(배포 이미지 Node 24).
  - 루트(server/ 메일·prisma CLI): nodemailer 10.1.7, prisma·@prisma/* 7.8 → 7.10.1, 강제 지정 정리 —
    fast-uri 3.1.7 고정 핀 → `>=3.1.8 <4`, mysql2·deepmerge-ts 는 client 와 같은 하한, hono 계열은 prisma 7.10 부터 안 끌어와 뺐다.
  - next-auth 5.0.0-beta.30 → **beta.32**(@auth/core 0.41.3, critical 2·high 1) — 설정 오류 때 세션 응답이 오류 객체로 와서
    `!!auth` 검사가 통과해 버리던 것(fail open)을 막는다. 그 밖엔 OAuth 확인 쿠키를 공급자에 묶는 것·Bearer 오류 처리·이메일 NFKC. 깨지는 API 없음.
  - braces(≤3.0.3)·xlsx(SheetJS, npm 패치본 없음)는 고칠 버전이 없어 남김.
  - 릴리스 리뷰: @types/nodemailer 제거(nodemailer 10 이 타입을 갖고 있음), client prisma 도 7.10.1 로 맞춤.
- 검증: 잠긴 lockfile 설치(배포와 동일), prisma generate·validate, tsc, vitest 278, eslint 오류 0(경고 +9 는 next 16.3 새 규칙
  `no-location-assign-relative-destination` — 기존 `window.location.href` 내부 이동, 동작 변화 없음), `next build` 통과.
  게스트 미리보기: 캘린더·고객 명단·매출·고객센터 화면 기존과 같음(콘솔 오류는 미리보기에 AUTH 비밀키가 없어 나는 기존 500 뿐).
  nodemailer 10: 실제 발송 없이 gmail 설정 해석(smtp.gmail.com:465 보안)·문의 메일 생성(jsonTransport) 확인.

## 완료(배포 v0.64.6 #295) — 월 칸 카드에 시작시간 다시 표시 (`claude/month-cell-time`)
- 지시자 2026-10-19: "시간 나오게 해줘 — 한 줄 말줄임, 모바일에선 시간 삭제". 10/15 `3474933` 에서 칸이 좁아 이름이 잘린다는 이유로
  시간을 통째로 뺐던 것을 되돌린다 — 이번엔 시간 + 이름 한 줄, 넘치면 이름이 말줄임(시간은 줄지 않는다).
- 640px 이하(모바일)에선 시간 숨김(지금 모바일 월 뷰는 칸에 카드가 아니라 건수를 그려 실제로 보이는 곳은 없다 — 바뀌어도 안전하게).
- 신규 배지 접는 칸 폭은 시간 몫만큼 다시 110px. 리뷰: 버튼 낭독 이름에 보이는 "신규"도 넣음(음성 조작 WCAG 2.5.3).
- 확인(게스트 미리보기): 1280 — 칸 135px 시간·이름·신규 모두, 900 — "14:30 남궁…" 한 줄 말줄임·신규 접힘, 760 — 69px 칸도 한 줄(높이 24).

## 완료(배포 v0.64.5 #294) — 예약 변경에서 예약경로가 저장되지 않던 것 (`claude/edit-keep-channel`)
- 안드로이드 변경 화면 이식 중 발견: `buildDraftReservation` 이 `channel` 을 빠뜨려, 변경 확인 화면(getChangedFields)엔 "예약경로 전화예약 → 현장방문"이
  나오는데 저장되는 예약은 예전 경로였다. 초안에 `channel: form.channel` 추가 + 테스트(`reservationDetailUtils.test.ts`).
- 같이: 경로가 없던 옛 예약은 변경 확인에서 빈 값과 비교돼, 안 바꿔도 "예약경로 → 전화예약"이 잡혔다 → 없으면 전화예약으로 비교.
- 리뷰 1회차: **서버 PUT 이 channel 을 아예 저장하지 않았다**(만들 때 POST 만) — 로그인 사용자는 화면만 바뀌고 새로고침하면 예전 경로.
  `server/api/reservations.ts` 단건 수정에 `channel` 추가(열은 이미 있음, 마이그레이션 없음). 변경 이력(getHistoryDiffs)도 옛 예약을
  전화예약으로 비교 — 초안에 경로가 실리면서 안 바꾼 경로가 이력에 남을 뻔했다.

## 완료(배포 v0.64.4 #293) — 파랑·경고 빨강·색 바탕·흐린 회색 글자 대비 4.5:1 (`claude/contrast-blue-warning`, 안드로이드·iOS 함께)

### 요구 (지시자 2026-10-19 — "다 바꿔줘 컬러 안맞는건")
- 안드로이드 이식 중 찾은 대비 미달: `--blue-color`(가격·예약 전환 문구 등, 2.7), `--warning-color`(노쇼 확인 문구·경고 버튼, 3.9),
  고객 자동완성 '검색 결과 없음'(`--gray-color`, 1.4).

### 구현
- `--blue-color` hsl(196, 100%, **32%**) → 흰 5.0 / #F7F7F7 4.65. `--warning-color` **#C5221F**(노쇼 배지 글자와 같은 색) → 5.8.
  토큰 하나만 바꿔 쓰는 곳 전부(글자·흰 글자 버튼 바탕·테두리)에 적용. '검색 결과 없음' → `--dark-gray-color2`.
- `badgeContrast.test.ts` 에 '글자색 토큰 대비'(globalStyle.ts 를 읽어 blue·warning·danger·info·caution 을 흰·#F7F7F7 위 4.5 검사) — 예전 값이면 실패 확인.
- iOS 는 이 두 토큰을 안 쓴다(시스템 .red/.blue) — 바꿀 곳 없음.

### 추가 (지시자 "같이 진행해줘")
- **색 바탕 위 글자**: 메모 태그·담당자 라벨(`ColorTag`·상세 `StyledMemoTag`)은 바탕이 사장님이 고른 색 → 흰 글자는 그대로 두고,
  흰 글자가 4.5 가 안 되는 밝은 색만 **같은 색을 진하게**(`features/colors/contrast.ts` `backgroundForWhiteText` — 색상·채도 유지, 밝기만 내림.
  노랑 #FBBC04 → #926D02, 초록 #34A853 → #298542, 보라 등 진한 색은 그대로). 처음엔 흰·검 글자 고르기였는데 지시자 "메모 색 최악" → 바꿈.
- **흐린 회색 글자** `--gray-color`(1.4) → `--dark-gray-color2`: 예약 카드 담당자 줄, 지우기 아이콘 버튼, 입력 placeholder, 빈 카드,
  정보 표 항목명, 월 뷰 이전·다음 달 날짜, 검색 결과 연락처·없음, 온보딩 placeholder. 장식(구분점 ·, 화살표 ›, 테두리)은 그대로.
- `--dark-gray-color2` 45% → **43%**(옅은 회색 바탕 4.43 → 4.8). 고객명 링크 #4285F4(3.6) → #1967D2, 로그인 인앱 안내 버튼 #f59e0b
  위 흰 글자(2.2) → 바탕 #b45309, 예약 페이지 공지 '안내' 초록 #16a34a(3.0) → #137333.

### 검증
- tsc·vitest 266(새 색 모듈 19 — 회색 0~255 전부 4.5 이상 포함). 게스트 미리보기: 메모 태그 8색·담당자 라벨 글자색 확인(노랑·초록·빨강 등 검정, 보라 흰).

## 완료(배포 v0.64.3 #292) — 오류 문구가 화면 밖이면 그 자리로 스크롤 (`claude/scroll-to-error`)

### 요구 (지시자 2026-10-19 — "웹 오류 스크롤 고쳐줘")
- 모바일 예약 추가에서 겹침·시간 오류가 시트 아래(안 보이는 곳)에 떠서 저장 버튼이 먹통처럼 보인다.

### 구현
- 공용 `components/ui/FieldError.tsx` 가 나타날 때(문구가 바뀔 때) `scrollIntoView({block: 'nearest'})` — 이미 보이면 움직이지 않는다.
  화면마다 고치지 않고 41곳 공용에서 한 번에. jsdom 엔 scrollIntoView 가 없어 있을 때만 부른다.
- 같은 오류로 다시 저장(문구 그대로)은 다시 스크롤하지 않는다 — 사이에 칸을 고치면 오류가 지워져 다음엔 스크롤된다.
- `scroll-margin: 24px` — 딱 붙여 멈추면 스크롤 영역 아래 흐림(scrollHint)에 오류가 반쯤 가렸다.

### 검증 (2026-10-19)
- 모바일 375 게스트: 예약 추가에서 겹침 오류 → 시트가 오류 칸까지 내려가 오류가 흐림 위로 24px 띄워져 보임. 칸 고친 뒤 재저장 → 다시 스크롤.
- tsc·eslint·vitest(components·features 240) 통과.
- 코드리뷰 3회차: ① 오류가 한 번에 여러 개(예약 페이지 이름·연락처)면 마지막 것으로 스크롤돼 첫 오류가 밀려났다 → 한 번에 첫 오류만(이펙트가
  문서 순서로 돌아 맨 위가 잡는다). ② 위쪽 오류(고객명)로도 올라가는지 확인(위 24px 여유). ③ 개발 모드 이중 이펙트·숨은 칸·문구 같은 재표시 점검 — 문제 없음.

## 진행 — 상태 배지·예약경로·네이버 글자 대비 4.5:1 (`claude/badge-contrast`, 웹·iOS·안드로이드 함께)

- 지시자 결정(2026-10-19): 대비 미달 색을 세 저장소 함께 바꾼다. 배경은 그대로, 글자색만 진하게.
- booked #4285F4→#1967D2, cancelled #999→#666, completed #34A853→#137333, noshow #EA4335→#C5221F, requested #a88417→#806600,
  `--info-color` #2d7ff9→#1660cc, `--naver-color` #2DB400→#208200(흰 글자 바탕), 네이버 바로가기 글자 #03C75A→#00803C, `--caution-color` 도 #806600.
- 네이버 로고·네이버 로그인 버튼은 브랜드 규정 색이라 그대로. `badgeContrast.test.ts` 가 다시 옅어지지 않게 지킨다.

---

## 진행 — 예약 상세 결제 표시 정리 + 결제 저장 안내 문구 (`claude/detail-payment-ui`)

### 요구 (지시자 2026-10-19)
- 예약 상세 레이어의 결제 종류 부분 UI 정리.
- 결제 수정에서 쿠폰만 넣고 결제 종류를 안 고르면 "결제 금액 합계(5,000원)가 서비스 금액(20,000원)과 일치하지 않습니다"라고 떠 이해하기 어렵다.

### 구현
- 상세 '결제': 결제완료/미결제 배지는 위 한 줄, 아래에 결제 종류(왼쪽)·금액(오른쪽, 줄바꿈 없음) 목록(ul, role=list).
  미결제면 배지만('미입력'은 같은 말이라 뺌), 결제완료인데 줄이 없는 옛 데이터만 '미입력'. 네이버 예약금 줄이 같은 금액으로
  이미 있으면 별도 예약금 줄은 숨긴다(다르면 네이버 확정 금액을 남긴다).
- 결제 저장 안내: 금액은 있는데 종류를 안 고른 줄 → "결제 종류를 선택하지 않은 금액(N원)이 있습니다. 결제 종류를 선택(하거나 그
  줄을 삭제)해 주세요."(예전엔 그 줄이 합계에서 조용히 빠졌다). 합계가 다르면 "결제 금액이 N원 부족합니다/많습니다.
  (입력 X / 서비스 금액|실결제 금액 Y)". 안내는 role=alert, 결제 줄 select·금액·삭제에 줄 번호 이름표.

### 검증
- 리뷰 3회차(지적 반영), tsc·vitest(242)·lint 0·빌드. 게스트 프리뷰(375px)에서 목록·긴 결제명/큰 금액 한 줄·'미입력'·
  두 안내 문구·이름표 확인.

---

## 완료(배포 v0.64.0 #289) — 배포분(v0.61.0→v0.63.0) 코드리뷰 3회차 수정 + 예약 취소 시 반환 (`claude/review-fixes-1019`)

> #280~#285 를 리뷰 사이클 없이 머지·배포했다(지시자 지적 2026-10-19). 배포분 전체를 3회 리뷰·수정·검증한다.

### 요구
- 리뷰에서 나온 버그 수정(아래). 지시자 결정: **예약 취소·삭제 시 쓴 쿠폰·회원권·적립금을 돌려준다**(노쇼는 그대로).

### 고친 것
- 설정 탭(쿠폰·회원권·예약 설정·공지·네이버) 헤더 제목이 '매출'로 보이던 것 — PageHero 제목을 걷어낸 뒤 헤더가 유일한 제목.
- 회원권 발급: 판매 금액 int4 상한, 없는 날짜(2026-02-31·13월)·지난 만료일 거부, 기간권은 만료일 필수(화면·서버).
- 결제의 쿠폰·회원권: 같은 예약 재사용은 성공(중간 실패 뒤 재저장), 되돌리기는 그 예약에 연결된 것만, 회원권 차감·복원은
  조건부 갱신(동시 처리로 한 번만 깎이던 것), 복원은 횟수 먼저·연결 해제 나중(실패 때 반쯤 커밋 방지).
- 결제 레이어: '네이버 예약금' 줄이 있으면 합계 = 서비스 금액 전체, 없으면 실결제(5월부터 기본 줄로는 저장이 막혀 있었다).
  예약금 줄 금액은 실제 예약금과 같아야. 0원 줄의 쿠폰·회원권은 쓰지 않는다.
- 번호 확정 전 쓰기 금지: 고객 저장 실패면 화면에서 빼고 예약도 안 만든다, 고객 추가 창은 저장 끝날 때까지 안 닫힌다,
  예약 요청은 예약별로 차례대로·서버 번호로(만드는 중이면 기다림), 실패한 번호로는 안 보낸다, 번호가 바뀌면 선택·이력도 옮긴다.
- 서버: 번호 매기기 nulls last(모든 곳), 예약 번호 충돌 409, 고객 POST 입력 검증·재시도 판정(연락처 있을 때만), 충전 매출 값 검증.
- **예약 취소·삭제 반환**(`server/db/reservation-benefits.ts`): 취소·삭제와 같은 트랜잭션에서 쿠폰(다시 사용 가능)·회원권(횟수 복원)·
  적립금(쓴 것 반환, 쌓인 것 회수)을 돌려주고, 취소면 결제를 비운다(복원하면 결제 전 예약 → 다시 결제). 예약 행을 잠그고 모든
  변경을 "아직 그 상태일 때만" 해서 두 번 불려도 한 번. 매장 취소·삭제, 온라인 취소 요청 수락, 네이버 취소 메일 모두 적용.
  화면은 서버가 돌려준 잔액·이력을 반영한 뒤 고객을 저장한다(고객 PUT 이 적립금을 절대값으로 써서 먼저 보내면 반환을 덮는다).

### 검증
- 회차마다 tsc·vitest(242)·순수 모듈 게이트·lint 0·프로덕션 빌드.
- 로컬 DB 임시 테스트(핸들러 직접 호출, 끝나고 삭제): 쿠폰·회원권 재사용 멱등, 되돌리기 연결 확인, 발급 검증, 고객 POST,
  취소/삭제 반환(쿠폰·회원권·적립금 +2000, 결제 비움, 두 번 취소·복원 후 재취소에도 한 번만).
- 로그인 화면 흐름(결제 레이어·번호 대기)은 코드로만 확인 — 운영에서 확인 필요.

### 남은 것(이번에 안 함)
- 엑셀 내보내기에 회원권 판매·충전분 없음. 회원권만으로 결제한 예약의 금액을 바꾸면 회원권 줄이 새 금액을 다 받는다.
- 다른 탭에 열린 옛 고객 데이터가 저장하면 적립금을 덮는 예전 문제(고객 PUT 절대값)는 그대로.

---

## 완료(배포 v0.63.0 #288) — 고객·예약 번호를 서버가 정한다 (`claude/server-assigned-ids`, #130 재작업)

### 배경
고객·예약 번호(legacyId)를 **화면은 받아 둔 목록의 최대+1**, 네이버 동기화·고객 온라인 예약은 **DB 최대+1**로 따로 매긴다.
화면을 켜 둔 사이 서버가 같은 번호로 고객을 만들면, 매장이 추가한 새 고객이 고객 POST 의 `upsert`로 **다른 고객을 덮어쓴다**(데이터 섞임).
예약은 같은 번호면 `create` 가 P2002 로 500 → 화면엔 있다가 새로고침 시 사라짐. #130(2026-07)이 고쳤지만 머지되지 않았고 지금 코드와 어긋나 새로 만든다.
새로고침·사전 조회는 조회~저장 사이 틈·여러 기기 동시 추가를 못 막는다 → **저장하는 그 요청 안에서 서버가 번호를 정한다**(온라인 예약 `reserve.ts`와 같은 방식).

### 구현
- 고객 POST: 더는 `upsert` 하지 않는다(생성 전용). 화면이 보낸 번호가 비어 있으면 그 번호, 이미 다른 고객이면 DB 최대+1 로 만들고 P2002 면 재시도. 실제 번호를 응답.
  같은 요청 재시도(같은 번호·이름·연락처의 살아 있는 고객)는 그대로 성공 처리.
- 예약 POST: 같은 방식(번호 충돌 시 최대+1 로 재시도), 저장된 예약(실제 번호) 응답.
- 화면: `addCustomer`가 서버가 정한 번호를 돌려주고 다르면 고객 맵의 번호를 옮긴다. 예약 추가는 응답 번호가 다르면 그 예약 번호를 옮긴다.
- 예약 추가 폼: 추천을 누르지 않고 기존 고객 **이름+연락처가 둘 다 같으면** 그 고객을 쓴다(#130 두 번째 수정, #129). 연락처만 같으면 가족 공유번호라 새 고객(#98 방침 유지).

### 영향 파일
`server/api/customers.ts`, `server/api/reservations.ts`, `client/store/calendarStore.ts`, `client/store/calendarStoreHelpers.ts`,
`client/components/calendar/overlays/useReservationCreateForm.ts`, `client/features/customers/model.ts`(+test).

### 검증
- tsc · 테스트 228(신규 `findExactCustomer` 4) · 순수 모듈 게이트 · lint 신규 경고 0.
- 임시 DB(`takeaseat_preview`)에서 이미 쓰는 고객 번호로 생성 시도 → **새 번호로 만들어지고 기존 고객 이름·연락처는 그대로**(임시 테스트, 커밋 안 함).
- ⚠️ 화면 → API 실제 흐름(번호가 바뀐 고객으로 예약 생성)은 로그인 세션 필요 — 미확인.

---

## 완료(배포 v0.63.0 #288) — 회원권 판매·적립금 충전을 매출로, 결제완료에서 회원권 사용 (`claude/membership-recharge-revenue`, #281 위)

### 요구 (지시자 2026-10-16, 방법 3)
- 회원권: **판매(발급) 때 매출**(금액·결제수단), 결제완료에서 쓸 때는 **1회 차감만**(그 금액은 매출 제외).
  **기존 회원권 등록**(시스템 이전 판매분)은 매출 없이 남은 횟수·만료일만 입력.
- 충전식 적립금: **충전할 때 매출**(받은 금액·결제수단). 쓸 때(결제 '적립금')는 이미 매출 제외(#281). 결제 적립·수동 추가는 매출 무관.
- 같이: 적립금 정책 '충전 기준'의 **기준 추가**가 위 카드 [수정]을 눌러야만 켜져 "안 눌린다"(지시자 보고) → 누르면 바로 수정 모드로.

### 스키마 (0024, 가산·멱등 — 운영 선적용 필요)
- `PaymentMethod`에 `membership`(화면 '회원권') 추가.
- `CustomerMembership.salePrice INT?`·`salePaymentMethod PaymentMethod?` — null 이면 기존 등록(매출 없음).
- `CustomerPointHistory.paidAmount INT?`·`paymentMethod PaymentMethod?` — 충전 때 받은 돈(보너스 포함 적립액 delta 와 다름). 예전 충전은 null(받은 돈 모름 → 매출 없음).

### 구현
- 회원권 발급 API: `mode: 'sale' | 'carryover'`. sale = 금액(기본 상품가)·결제수단 필수. carryover = 남은 횟수·만료일 입력, 매출 없음.
- 회원권 사용 API: `reservationId`로 예약 연결, 만료 확인. 무제한 회원권도 결제에선 사용 기록(횟수 변화 없음).
- 예약 조회에 그 예약에서 쓴 회원권(`usedMembership`)을 싣는다(쿠폰 `usedCoupon`과 같은 방식).
- 결제 레이어: 회원권 select → '회원권' 줄(남은 금액 전부, 고정). 저장 시 새 회원권 사용 → 예전 것 되돌리기.
  '회원권'은 매출·적립 제외(`NON_REVENUE_PAYMENT_METHODS`).
- 충전 UI(`AddressCustomerRecharge`): 결제수단 선택, 충전 이력에 받은 금액(기준금액)·결제수단 기록.
- 매출: 순수 함수 `buildStoreSales(customers, memberships)` → 날짜·금액·결제수단·종류 목록. 매출 화면 기간 합계·일별 그래프·결제수단 분포에 더한다(담당자별엔 넣지 않음 — 담당자가 없는 매출).
- 회원권 목록 API 가 판매 금액·결제수단을 내린다.
- 매출 일별 목록을 펼치면 예약 아래에 그날 판매분(회원권 판매·적립금 충전 — 고객·결제수단·금액)도 보인다(헤더 합계와 맞춤).
- 고객 삭제(익명 처리)도 **받은 금액이 기록된 충전 이력은 남긴다** — 지우면 지난 매출이 사라진다. 판매된 회원권은 취소돼도 매출에 남는다.

### 검증 (2026-10-16)
- tsc·vitest(23 파일 235 테스트)·순수 모듈 게이트·lint 에러 0·프로덕션 빌드 통과.
- 로컬 DB 임시 테스트(핸들러 직접 호출, 끝나고 삭제): 판매 발급(금액·결제수단 저장) / 기존 등록(남은 횟수·만료일 23:59:59 KST, 매출 없음) / 남은 횟수 초과 거부 / 예약 연결 사용 → 되돌리면 연결 해제.
- 프리뷰(게스트): 충전 기준 추가 → 저장 → 고객 충전 select 에 반영, 현금 충전 시 이력에 받은 금액 50,000·결제수단 기록,
  매출 총 70,000원(예약 20,000 + 충전 50,000)·'회원권·충전 50,000원 포함'·결제완료 50,000원, 일별 펼침에 충전 줄.
- 미검증: 로그인 화면(회원권 발급 폼·결제 레이어 회원권 select)은 세션 쿠키 발급이 막혀 코드·DB 테스트로만 확인. 엑셀 내보내기엔 판매분 미포함.

### 배포 전 (운영 Supabase, 가산·멱등)
`server/prisma/migrations/0024_membership_recharge_sales/migration.sql` 을 코드 배포 **전에** 적용.

---

## 완료(배포 v0.62.2 #283) — 페이지 큰 제목 제거 (`claude/remove-pagehero-title`)

### 배경
각 페이지 위 `PageHero` 큰 제목(h1)이 헤더 제목(`Header`의 h1)과 같은 글자로 겹쳐 보였다(지시자 2026-10-16). h1 도 두 개였다.

### 구현
- `PageHero`에서 제목을 기본으로 빼고 eyebrow·설명만. 16개 화면 호출부에서 title 제거.
- 예외: 정책 문서(`PolicyPage` — 헤더 제목이 없고 로그아웃 상태엔 헤더 자체가 없음)는 제목 유지(`title` 선택 prop).
- 고객센터(`/inquiry`)는 헤더 제목이 'TAS'였어서 `PAGE_TITLES`에 '고객센터' 추가.

---

## 완료(배포 v0.62.1 #282) — 레이어 등장 애니메이션 (`claude/layer-enter-animation`)

### 배경
레이어가 떠도 움직임이 없어 "새로 뜬 건지" 구분이 잘 안 된다(지시자 2026-10-16).

### 구현
- 공통 `ModalStyles`: 오버레이(`StyledOverlay`)는 0.18초 페이드 인, 레이어(`StyledDetail`)는 0.22초 살짝 떠오르며 나타남,
  모바일 바텀시트는 0.26초 아래에서 올라옴. `prefers-reduced-motion: reduce`면 끈다(접근성).
- `StyledDetail`을 확장한 레이어 전부에 자동 적용. 화면에 붙어 있는 예약 목록 패널(`ReservationListSection`)만 애니메이션 끔.
- 같은 레이어 안에서 화면만 바뀌는 경우(예약 상세 → 결제)는 다시 마운트하지 않아 애니메이션이 없다 — 포커스 관리가 깨질 수 있어 이번엔 제외.

---

## 완료(배포 v0.62.0 #281) — 결제완료 레이어에 쿠폰 + 할인·적립금은 매출에서 차감 (`claude/payment-coupon`)

### 요구 (지시자 2026-10-16)
- 결제완료 레이어에서 그 고객의 쿠폰을 골라 쓴다 → 할인 적용, 저장하면 쿠폰 자동 사용 처리(이 예약과 연결).
- 매출: **할인만큼 매출 차감**, **적립금 결제분도 매출 차감**(매장이 돌려준 돈이라 받은 돈이 아님).
- (다음 브랜치) 회원권: 판매(발급) 때 매출 기록, 결제 때는 1회 차감만 — 방법 3, 지시자 선택.
  - 발급 화면에서 **판매**(금액·결제수단 → 그날 매출) / **기존 회원권 등록**(매출 없음, 남은 횟수·만료일 직접 입력 — 시스템 이전 판매분) 구분.
  - **충전식 적립금도 회원권처럼**(지시자): 충전할 때 금액·결제수단을 기록해 매출에 넣고, 쓸 때(결제 '적립금')는 매출 제외.
    결제 적립(보상)·수동 추가·기존 이관은 받은 돈이 아니라 매출과 무관. 지금은 충전(`recharge`)이 매출에 안 잡혀 쓸 때 빠지면 매출에서 사라진다.

### 구현
- 매출 순수 함수(`features/reservations/model.ts`): `NON_REVENUE_PAYMENT_METHODS = ['할인', '적립금']`,
  `getReservationRevenue(price, entries)` = 서비스 금액 − 그 결제분(0 미만 안 됨). `utils/revenue.ts`의 일·월·기간·담당자 합계,
  결제 합계(paidTotal)·결제수단 분포가 이 기준을 쓴다(할인·적립금 제외). 엑셀 내보내기 '금액'도 같은 기준.
- 쿠폰 할인 계산 순수 함수 `computeCouponDiscount(coupon, amount)` — 정액은 금액 한도, 정률은 내림·최대 할인액, 최소 결제금액 미달이면 null.
- 서버: 예약 조회에 그 예약에서 쓴 쿠폰(`couponsUsed`)을 실어 `usedCoupon`으로 내린다. `/api/coupon-use`가 `reservationId`(프론트 id)를 받아 사용 시 연결, 되돌리면 연결 해제.
- 결제 레이어: 쓸 수 있는 쿠폰(+이 예약에 이미 쓴 쿠폰) 네이티브 select. 고르면 '할인' 줄(쿠폰 표시, 금액 고정)을 넣고, 다른 결제 줄이 하나면 남은 금액으로 맞춘다.
  저장 시 쿠폰이 바뀌었으면 새 쿠폰 사용 → 예전 쿠폰 되돌리기 순서로 서버 호출(새 쿠폰 사용이 실패하면 저장 중단).
- 적립 자동 계산 기준에서 할인도 뺀다(지금은 적립금만 빠짐 — 할인받은 금액에 적립이 붙고 있었다).
- 기존 버그: 예약 PUT 이 결제 내역을 지우고 다시 쓰기 **전에** 예약을 select 해 돌려줘, 화면이 옛 결제 내역으로 덮였다 → 결제 내역 쓰기 후 select.

### 영향 파일
`client/features/reservations/model.ts`(+test), `client/features/coupons/model.ts`(+test), `client/utils/revenue.ts`, `client/utils/revenue-export.ts`,
`components/settings/revenue/revenueChartUtils.ts`, `server/db/prisma-includes.ts`, `server/db/mappers.ts`, `server/api/reservations.ts`, `server/api/coupon-use.ts`,
`ReservationDetail.tsx`, `ReservationDetailPaymentLayer.tsx`, `reservationDetailTypes.ts`, `reservationDetailUtils.ts`.

---

## 완료(배포 v0.61.1 #280) — 쿠폰 코드형 폐지 (`claude/coupon-remove-code`)

### 배경
쿠폰 상품에 "코드"를 넣으면 고객이 코드를 입력해 받는 코드형이 되는데, 그 입력 화면이 없고 직접 발급 API 는 코드형을 거부했다.
그래서 코드를 넣은 쿠폰은 **아무 방법으로도 고객에게 줄 수 없었다**(운영에서 "발급이 안 된다"로 드러남, 2026-10-16).
지시자 결정: 매장에서 직접 주는 쿠폰이라 코드형은 필요 없다(쇼핑몰이 아님) → 폐지.

### 구현
- 상품 추가·수정 폼과 상품 정보에서 "코드" 제거, 저장 시 code 를 보내지 않는다. 쓸모없어진 중복 코드 409 처리 제거.
- 직접 발급 API 의 코드형 거부 가드 제거 → 예전에 코드를 넣어 만든 쿠폰도 바로 발급된다.
- `isDirectIssuable`: 보관되지 않은 상품이면 발급 대상(코드 무시) — 테스트 갱신.
- DB `CouponProduct.code` 컬럼은 그대로(마이그레이션 없음, 남은 값은 무시).

### 다음 후보
- 고객정보 레이어에서 바로 쿠폰·회원권 발급(지시자 언급).
- 여러 고객에게 한 번에 발급.

---

## 완료(배포 v0.61.0 #270) — 묶음 배포 `release/2026-10-batch` (묵은 PR 정리)

---

## 진행 — 시간축 라벨을 정시선에 맞추기 (#286, `feature/timeline-label-align`, PR 대기)

### 배경
정시선·카드는 `blockOffsetOf`(일 55 · 주/3일 25)에서 시작한다. 시간축 라벨은 목록 `margin-top: 30px` 뒤
칸(`hourHeight / (60/unit)`)의 중앙에 그려져 중심이 `30 + 칸/2` — unit 30(칸 50)일 때만 정시선(축 기준 55)과 맞는다.
unit 20 → 8px 위, unit 10 → 15px 위, unit 60 → 25px 아래. 기본 카탈로그(20분 '남자 드라이')가 unit 20이라 실제로 보인다.
30분 눈금(`half`, 칸 `top: 50%`)도 같은 이유로 :30 선에서 어긋난다.

**실측으로 하나 더 나왔다 — 주·3일은 unit 30에서도 6px 어긋나 있다.** 일 뷰는 타임라인이 시간축과 같은 높이에서
시작하지만, 주·3일은 날짜 머리줄(`StyledDayHeading`, 24px)이 각 칸 **안에** 있어 타임라인이 축보다 24px 아래에서 시작한다.
그래서 축 기준 정시선은 `24 + 25 = 49`인데 라벨은 55에 그려진다. 934017b(머리줄 두 줄 21+30 → 한 줄 24)가
요일 줄(축 위 공통 행)을 없애고 칸 머리줄을 30 → 24로 줄이면서 생긴 회귀다(실측: unit 30 주 뷰 라벨 +5.5px, 30분 눈금 +6px).

### 방식
- 라벨 칸 크기·스타일은 그대로 두고 **목록 위 여백만** 바꾼다: `margin-top = 정시선(축 기준) − 칸/2`.
  정시선(축 기준) = 일 `0 + 55`, 주·3일 `24(머리줄) + 25`. 오프셋은 `Timeline.tsx`의 `blockOffsetOf`를 export 해 같이 쓴다.
- 머리줄 높이 24는 상수(`TIMELINE_WEEK_HEADING`)로 빼 `Week.tsx` 머리줄과 시간축이 같은 값을 쓰게 한다.
  `min-height`라 글꼴에 따라 커지면 다시 어긋나므로 `height`로 고정한다(현재 렌더 높이와 같은 24px).
- 아래 여백은 `90 − 위 여백`으로 같이 움직여 축 전체 높이를 지금과 같게 둔다.
- 30분 칸도 같은 격자라 칸 중앙 = :30 선 → `top: 50%` 그대로 맞는다.
  unit 20·60은 :30 칸이 없어 30분 눈금이 원래 안 그려진다(변경 없음).

### 영향 파일
`client/components/calendar/views/TimelineTitle.tsx`(여백), `Timeline.tsx`(`blockOffsetOf` export),
`Week.tsx`(머리줄 높이 상수), `client/utils/constants.ts`(`TIMELINE_WEEK_HEADING`).

### 검증 (구현 완료 · PR 대기)
게스트 모드 `takeaseat.local-db.v1`의 `services`를 바꿔 일·주·3일 뷰에서 실측.
값 = 라벨 중심 Y − 정시선(1px 선의 윗변) Y. 선 두께 안(0~1px)이면 선 위에 있는 것이다.

| 단위 | 칸 | 수정 전 (일 / 주·3일) | 수정 후 (일 · 3일 · 주) | 30분 눈금 − :30 선 |
|---|---|---|---|---|
| 30 | 50px | 0 / **+6** | 0 · 0 · 0 | 0 (수정 전 주 +6) |
| 20 | 33.3px | **−8.3** / **−2.4** | −0.2~0 (서브픽셀 누적) | 칸 없음(원래 안 그림) |
| 10 | 20px | (계산상 −15 / −9) | 0 · 0 · 0 | 0 |
| 60 | 100px | (계산상 +25 / +31) | 0 · 0 · 0 (주 위 여백 −1px, 축 박스 위치 변화 없음) | 칸 없음 |

축 전체 높이는 수정 전과 같다(`90 + 시간수 × hourHeight`, 예: 1190 / 1410). 주 머리줄 실측 24px 그대로.
tsc ✓ · vitest 224 ✓ · 변경 파일 eslint ✓.

---

## 진행 — 묶음 배포 `release/2026-10-batch` (묵은 PR 정리)

> **2026-10-16 갱신** — 묵은 PR 정리분에 이번 작업(#272·#273·#275·#276·#277·#278·#279)까지 합쳐 **v0.61.0 하나로 배포**한다(지시자).
> 합치면서 충돌 3곳 해결(plan.md, `MembershipManageSection` 고객 목록 → 공용 훅이 삭제 고객 제외, `CustomerDetail` 삭제 요약+회원권·쿠폰 표시 둘 다 유지).
> 코드리뷰 3회차: ① 삭제 시 회원권·쿠폰 취소 처리, 쿠폰 되돌리기 만료·고객당 1장 규칙, 삭제 요약을 고객별 조회로 통일 ②
> 삭제 고객 쿠폰·회원권 사용·복원 거부, 쿠폰 되돌리기 한 트랜잭션(Serializable), 삭제 창이 토글 무관 전부 표시·받는 동안 잠금 ③ 삭제 창 재오픈 시 옛 결과 비움.
> 매 회차 tsc·테스트·순수 모듈 게이트·lint 에러 0·프로덕션 빌드·`next start` 구동 확인. #130 은 제외(재현 확인 후).

### 배경
승인을 못 받고 잊힌 PR들이 `main`보다 348~492 커밋 뒤처져 전부 충돌한다. 지시자 요청으로
**이번만** 묶어서 배포한다(평소 규칙은 건별 `main` 배포 — `CLAUDE.md`는 그대로 둔다).
Cloud Build 트리거는 `^main$`뿐이라 release 브랜치 머지는 배포를 띄우지 않는다.

### 방식
- release 브랜치는 `origin/main`에서 땄다. 각 작업은 **`origin/main`에서 새 브랜치**를 따서
  옛 PR의 **의도만** 다시 적용하고, PR base는 release 브랜치로 한다.
  옛 브랜치를 rebase/merge 하지 않는다 — `package.json` 버전·lint 스크립트 등이 퇴행한다.
- 마지막에 release → `main` PR 하나. `main` + 묶음 전체 조합으로 재검증 후 **지시자 승인 시** 머지(배포 1회).
  `client/package.json` 버전은 그 PR에서 한 번만 올린다.

### 항목
| | 원 PR | 상태 |
|---|---|---|
| 문서 — 월 칸 카드 이름만 | #269 | ✅ release에 머지 |
| 개발 도구 경유 취약점 정리 (`pnpm-workspace.yaml` 고정 핀 → 하한 + 메이저 스코프) | #201 | ✅ #271 release에 머지 (82 → 37) |
| 공지 '공개'·'상단 고정' → '노출' 체크 하나 (최대 3개) | #148 대체 | 🟡 진행 — 옛 PR은 닫음(아래) |
| legacyId 충돌 · 이름 직접 입력 시 고객 중복 생성 방지 | #130 | ⬜ **재현부터** — 안 나면 닫는다 |
| 휴무 캘린더 표시 | #200 | 이미 `main`에 있음 → superseded로 닫기 (테스트는 `model.test.ts`가 대신함) |

### #201 재작업 — 개발 도구 경유 취약점
- **기준선(`client`, 2026-10-15 실측): 82건** (2 low · 37 moderate · 37 high · 6 critical). 옛 PR의 "45 → 19"는 8월 수치.
- **범위 = 개발·빌드 도구 경로만**: eslint(`brace-expansion`·`js-yaml`·`@humanfs/node`),
  prisma CLI(`deepmerge-ts`·`hono`·`@hono/node-server`·`mysql2`·`valibot`·`fast-uri`),
  vitest, postcss 체인(`postcss`·`nanoid`·`source-map-js`·`browserslist`·`baseline-browser-mapping`).
- **방식**: 직접 의존성은 같은 메이저 안의 최신 패치로(`prisma`·`@prisma/*` `^7.10.0`, `eslint` `9.39.5`,
  vitest는 기존 범위 안에서 lock 갱신). 고정 핀 override(`brace-expansion@1` 1.1.12·`postcss` 8.5.13·`fast-uri` 3.1.7)를 걷었다.
- **override는 3개만 남았다** — 하나씩 빼서 audit을 다시 세 보니, 상위가 `^` 범위인 패키지는 lock 갱신만으로
  패치본이 들어와 override가 필요 없었다(옛 PR이 제안한 brace-expansion·js-yaml·fast-uri 등). 남긴 것은
  **상위가 정확한 버전을 고정한** 것뿐: `postcss@8`(next 16.2.10 → 8.4.31), `mysql2@3`(prisma → 3.15.3),
  `deepmerge-ts@7`(@prisma/config → 7.1.5, 패치본이 8뿐이라 메이저 강제). 모두 '하한 + 메이저 상한' 형태.
  prisma 7.10에서 hono 계열이 빠져 스코프 없던 `@hono/node-server: '>=1.19.13'`도 제거.
- **결과(실측)**: `client` audit **82 → 37**. 남은 37 = next 17 · nodemailer 7 · next-auth 4 · sharp 3 · @auth/core 3 ·
  xlsx 2 · braces 1. 런타임 패키지 버전 변화 없음(lock diff로 확인 — prisma 런타임 7.10 제외).
- **검증**: `prisma validate` ✓ · `tsc --noEmit` ✓ · 테스트 202 ✓ · lint 에러 0 ✓ · `pnpm build` ✓ ·
  standalone 서버(`node client/server.js`, 로컬 DB)로 `/login`·`/`·`/settings/store`·`/book/<slug>`·`/api/book/<slug>`·
  `/api/auth/{session,providers,csrf}` 전부 200, 서버 로그 에러 0. peer 경고는 main과 동일.
- **함정**: standalone 폴더엔 `client/.env`(**운영 Supabase**)만 복사되고 `.env.local`은 없다. 로컬에서 standalone을
  그냥 띄우면 운영 DB에 붙는다 — `.env.local`을 환경변수로 먼저 주입해야 한다(Next는 이미 있는 env를 덮지 않는다).
- **범위 밖(운영 런타임, 별건)**: `next`·`next-auth`·`@auth/core`(인증 경로)·`sharp`·`nodemailer`·`xlsx`(기존 수용 결정).
  `braces` 3.0.3은 권고상 `>=3.0.4`이나 **npm에 패치본이 없다**(eslint-config-next → fast-glob 경유, dev 전용).
  루트 `/pnpm-lock.yaml`(서버용 prisma·nodemailer, 24건)도 이번 범위 밖.
- **검증**: `pnpm audit` 전/후 · 빌드 · `tsc --noEmit` · 테스트 · `prisma validate` · lint(main과 대조) · 프로덕션 빌드 구동.

### 공지 '노출' 단일 체크 (#148 대체)
- **요구**: 공지 작성 화면의 체크박스 둘('공개'·'상단 고정')을 **'노출' 하나**로. 체크한 공지만 고객 예약 페이지에 보인다. **최대 3개.**
- **옛 #148과 다른 점 — `pinned`가 아니라 `visible`에 건다.** 옛 PR은 '노출'=`pinned`라, 배포 순간
  `visible=true, pinned=false`인 기존 공지(기본값)가 전부 고객 페이지에서 사라진다. `visible`에 걸면 지금 보이는 공지가
  그대로 보이고 데이터 이관(수동 SQL)이 필요 없다. 스키마 변경 없음.
- **한도 3은 '꺼짐 → 켜짐' 전환 때만 검사**(POST는 visible로 만들 때, PUT은 기존 행이 숨김일 때). 이미 4개 이상 공개 중인
  매장(레거시)의 기존 공지 수정을 막지 않기 위해서다. 공개 API는 `take: 3`(최신순)이라 레거시 초과분은 고객에게 안 보인다.
  409 코드는 `visible_limit`.
- **`pinned`**: 웹은 더 이상 쓰지 않는다(정렬·배지 제거). 단 iOS 앱이 아직 `pinned`를 보내고 응답에서 non-optional로
  디코드하므로 **API 응답·수신·기존 pin 한도 검사는 그대로 둔다**(앱 호환). 컬럼도 유지.
- **영향 파일**: `server/api/book/[slug].ts`(where visible + take 3, 정렬 최신순), `server/api/notices.ts`(한도 검사·목록 정렬),
  `client/components/settings/NoticeManageSection.tsx`(체크 하나·배지), `client/features/notices/model.ts`(상수 이름),
  `index.md` [^25].
- **iOS**(`tas-ios` `NoticeFormView`)는 별건 — 앱의 '공개' 토글은 계속 맞게 동작하고 '상단 고정'은 웹 기준으로 효과가 없어진다.
- **검증**: tsc · 테스트 · 빌드 · 로컬 DB로 `/settings/notice` 조작(체크 3개 상한·레거시 4개 수정) + `/book/<slug>` 노출 확인.

### 리스크
- 배포·롤백 단위가 묶음 전체다. 한 건이 문제면 전부 되돌린다.
- 스키마 변경이 끼면 마이그레이션 수동 선적용 순서를 지켜야 한다(#148·#130 확인 전).

---

## 완료 — 월 칸 카드는 이름만, 우측 예약목록 폭은 유동으로 (#267, PR #268, v0.60.3)

### 한 일
- **월 칸 카드에서 시작시간을 뺐다.** 칸 폭이 68~163px이라 시간을 넣으면 어느 폭에서든
  이름이 `이...`로 잘린다. iOS 월 칸도 `날짜 + 건수/금액`뿐이고 예약 카드가 없다 —
  몇 시인지는 오른쪽 예약목록과 상세가 말한다. 시간은 버튼 `aria-label`로 남겨
  스크린리더는 계속 듣는다.
- **우측 예약목록을 `고정 340px → 30% / 200~280px`.** 월·연 뷰가 같은 컴포넌트를 쓴다.
- 신규 배지 임계값 `110px → 78px` — 110은 `시간 32 + 간격 6 + …`로 계산된 값이라,
  시간이 빠지면 자리가 남는데도 배지가 숨는다.

### 리뷰에서 잡은 것 — 기준 축이 틀렸다
처음엔 `@media (max-width: 1000px)`로 좁을 때만 접었다. **창 폭은 칸 폭이 아니다**
(`칸 폭 = (창 − 사이드바 − 목록) / 7`). 실측:

| 창 | 사이드바 | 칸 폭 | 시간 | 이름 잘림 |
|---|---|---|---|---|
| 1000 | 접힘 | 100px | 숨김 | 0/14 |
| 1200 | **펼침** | **100px** | **노출** | — |
| 1010 | **펼침** | **79px** | **노출** | **13/14** |

같은 100px 칸인데 창 폭이 다르다고 반대로 동작했다. `Month.tsx`에 *"창 폭이 아니라
칸이 좁아지는 게 문제라 뷰포트 미디어쿼리로는 맞출 수 없다"*고 **이미 적혀 있었고**
그 아래 `container-type: inline-size`까지 깔려 있었는데 안 읽고 창 폭으로 갔다.

컨테이너 쿼리로 한 번 고쳤다가, 결국 **조건 자체를 걷어냈다** — 어느 폭에서도 시간이
들어갈 자리가 없으니 가를 이유가 없었다. 19줄 삭제 / 6줄 추가.

> 교훈: 칸 폭에 반응하는 규칙은 `@container`. 그리고 임계값을 둘지 고민하기 전에
> **모든 구간에서 같은 답이 나오는지** 먼저 본다 — 그러면 조건이 통째로 사라진다.

### 검증 (잘림 0 · 가로넘침 0)
| 창 / 사이드바 | 칸 폭 | 이름 | 신규 배지 | 우측 패널 |
|---|---|---|---|---|
| 700 / 접힘 | 68px | 온전 | 숨김 | 206px |
| 1010 / **펼침** | 79px | 온전 | 숨김 | 243px |
| 1440 / 접힘 | 163px | 온전 | 노출 | 280px (상한) |

연 뷰도 직접 띄워 확인. 빌드 · `tsc --noEmit` · 테스트 202 · lint 에러 0 · CI 그린.

### 메모
앞서 모바일 중단점을 일괄 치환으로 옮기려다 무관한 중단점(매출 차트 900px, 담당자 800px)까지
쓸어가 롤백했다(#266). 이번엔 지정한 곳만 고쳤다.

## 완료(배포 대기, v0.61.0 묶음 #270) — 고객 병합 시 회원권·쿠폰 소실 수정 (`claude/merge-keep-coupons`, #276)

### 배경
병합은 합쳐지는 고객(source) 행을 지운다(`customers-merge.ts`). 회원권(`CustomerMembership`)·쿠폰(`CustomerCoupon`)은
고객 FK 가 `onDelete: Cascade`라 **source 가 가진 회원권·쿠폰이 경고 없이 사라지고, 분리해도 돌아오지 않았다.**
예약·적립금 이력은 옮기는데 이 둘만 빠져 있었다. 쿠폰 발급 화면(`claude/coupon-issue-ui`) 점검 중 발견, 지시자 지시로 수정(2026-10-16).

### 구현
- 병합: source 를 지우기 전에 회원권·쿠폰을 target 으로 `updateMany`. target 이 같은 상품을 이미 가져도 둘 다 남긴다(돈 받고 준 것).
- 분리: 옮긴 id 를 병합 이력 `sourceCustomerJson`에 `movedMembershipIds`·`movedCouponIds`로 담고, 분리 때 source 로 되돌린다.
  전용 컬럼 대신 스냅샷 JSON 에 둬서 **마이그레이션 없음**. 이 수정 전 이력엔 필드가 없어 빈 배열로 본다(이미 사라진 건 복구 불가).
- 영향 파일: `server/api/customers-merge.ts`, `server/api/customers-unmerge.ts`.

### 리스크
- 이 수정 전에 병합으로 이미 사라진 회원권·쿠폰은 되살릴 수 없다(백업 없음).

---

## 완료(배포 대기, v0.61.0 묶음 #270) — 고객 삭제를 하드 삭제 → 익명 처리로 (`claude/customer-delete-anonymize`, #278)

### 배경
`DELETE /api/customers`가 `Customer` 행을 실제로 지우면서 cascade로 **예약·결제 내역이 같이 사라져 과거 매출이 소급해 빠졌다**
(매출 화면은 예약에서 계산 — `RevenueSection` `getRangeRevenue(reservationMap)`). 선불 회원권·쿠폰도 함께 지워졌다.
개인정보는 지워야 하므로(매장 고객 방침 제4·9조, DPA 제9조 — 삭제 요청 시 지체 없이·복구 불가 파기)
**개인정보·메모는 지우고 시술 내역만 남기는 익명 처리**로 바꾼다(지시자 결정 2026-10-16).
익명 처리가 법상 "파기"로 충분한지는 법률 검토 대상 — 미확인.

### 남긴다
- 예약(날짜·시간·서비스·담당자·금액·상태·결제 내역) → 매출 유지.
- 회원권·쿠폰 — 돈을 받은 거래 기록이고 고객이 익명화되면 그 자체로 개인정보가 아니다.
- `Reservation.naverBookingId` — 지우면 다음 네이버 동기화가 같은 예약을 새 고객으로 다시 가져와 개인정보가 되살아난다.

### 지운다 / 비운다
- `Customer`: name → "삭제된 고객", tel → "", firstVisitDate → null, points → 0, **`deletedAt` = now()** (신규 컬럼).
- 고객 메모 태그, 적립금 이력 삭제.
- 그 고객 예약의 `memo`·`naverBookingUrl`·`publicToken`(고객 관리 링크)·`pendingPayloadJson`(변경 요청에 이름·연락처)·`decisionReason` 비움.
- 예약 변경 이력(`ReservationHistory`, 전후 스냅샷에 메모 등) 삭제.
- 병합 이력(`CustomerMergeHistory`, 이름·연락처 스냅샷) 삭제 → 이 고객은 분리 불가.
- 병합 건너뛰기·삭제 예약 흔적은 기존대로 삭제.

### 숨긴다
- 고객 목록·검색·자동완성·병합 제안·비슷한 고객 등 **고르는 목록**에서 제외. 예약 카드 등 id로 찾아 보여주는 곳은 "삭제된 고객"으로 표시.
- 이름만으로 구분하면 진짜 동명 고객과 섞이므로 `deletedAt`으로 판정.

### 검증 (임시 DB `takeaseat_preview`)
- tsc · 테스트 206(신규 `features/customers/anonymize.test.ts` 4) · 순수 모듈 게이트 · lint 신규 경고 0.
- 김영희(예약 8건·195,000원·적립금 12,000·메모 태그 1·예약 메모 2·변경 이력 8) 삭제 →
  이름 "삭제된 고객"·연락처/첫방문/적립금 비움·`deletedAt` 기록, **예약 8건·195,000원 유지**, 예약 메모·링크 0, 태그·적립 이력·변경 이력 0.
- 고객명단·병합 제안에서 빠짐, 3월 캘린더에 "삭제된 고객"으로 표시, 고객정보는 수정·삭제 버튼 없이 시술 내역만.
- 함정: 개발 서버가 **스키마 바꾸기 전 Prisma 클라이언트를 메모리에 들고 있으면** `Unknown field deletedAt`로 500 — `prisma generate` 후 서버 재시작.

### 코드리뷰 반영 (2026-10-16)
- 수정: 게스트 모드 번호 중복 레이어에 병합 버튼이 떠서 누르면 401 — `onMerge` 없으면 버튼 숨김(게스트에서 확인: 취소·다른 고객으로 저장만).
- 수정: 네이버 동기화가 링크 없는 기존 예약에 `naverBookingUrl`을 채워 넣어 **삭제된 고객의 링크가 되살아났다** — 삭제 고객 예약은 건너뜀.
- 지시자 결정(2026-10-16) → 아래 "후속" 작업으로 진행:
  1. 잔액이 있으면 삭제 창에서 **경고**(차단은 안 함).
  2. 삭제된 고객의 지난 예약은 **결제·변경 막기**.
  3. 삭제 고객 필터를 **공용 함수로** 모은다.
  4. `schema.prisma` 무관 정렬 변경(공백만, 약 140줄)은 그대로 둔다 — 되돌리면 또 140줄 churn.

### 후속 — 잔액 경고 · 결제 막기 · 공용 함수
- **요구**
  - (1) 고객 삭제 창: 남은 적립금(>0원)·사용 가능한 회원권·미사용 쿠폰이 있으면 "삭제하면 더 이상 쓸 수 없다"고 경고. 삭제는 막지 않는다.
  - (2) 삭제된 고객의 예약 상세: 결제완료/결제수단 변경·변경(수정) 버튼을 숨긴다. 예약완료·취소·노쇼·삭제는 그대로(매출 금액이 바뀌지 않음).
  - (3) `getSelectableCustomers(customerMap)` 하나로 "삭제 고객 뺀 고객 배열"을 얻는다.
- **구현**
  - 순수 함수 `summarizeCustomerBalance(customer, memberships, coupons)` → `{points, memberships, coupons}` (`features/customers/model.ts`, 테스트 추가).
    회원권은 `status==='active'`이고 남은 횟수가 있거나(null=무제한) 만료 전인 것, 쿠폰은 `status==='active'`.
  - `CustomerDetail` 삭제 창을 열 때 서버 모드에서만 `/api/memberships`·`/api/coupons`를 받아 이 고객 것만 센다(게스트는 적립금만). 받는 동안 경고 줄은 생략.
  - `ReservationDetailFooterActions`에 `isCustomerDeleted` — view 모드 기본 분기에서 결제·변경 버튼 숨김.
  - `getSelectableCustomers` — HeaderSearch·Membership·Point·CustomerDetail(비슷한 고객)·useCustomerMergeSuggestion이 사용.
    맵이 아니라 배열을 거르는 곳(address 목록, useReservationCreateForm의 정렬된 배열)은 `isSelectableCustomer` 필터 유지.
- **영향 파일**: `features/customers/model.ts`(+test), `CustomerDetail.tsx`, `ReservationDetail.tsx`, `ReservationDetailFooterActions.tsx`, 위 목록 호출부.
- **예상 결과**: 잔액 있는 고객 삭제 시 경고 문구, 삭제 고객 예약에서 결제 버튼 없음, 필터 누락 위험 감소.
- **검증**: tsc · 테스트 209(신규 `getSelectableCustomers` 1·`summarizeCustomerBalance` 2) · 순수 모듈 게이트 · lint 신규 경고 0.
  게스트 모드 화면: 삭제 고객 예약 상세 = 취소·노쇼만, 일반 고객 = 결제완료·취소·노쇼·변경.
  잔액 경고 문구는 고객 삭제가 오너 전용이라 로그인 세션 없이 화면 확인 못 함(로직은 단위 테스트).
- **지시자 피드백 반영**: 경고 문장 대신 창 하단에 **"남는 정보"(예약 내역 N건) / "삭제되는 정보"(적립금·회원권 N개·쿠폰 N장)** 카드 두 개.
  회원권·쿠폰은 이름을 3개까지, 나머지는 "외 N개/장". 본문은 "이름·연락처·메모가 삭제되고, 고객명은 삭제된 고객으로 표시됩니다." + 빨간 줄만.
  `summarizeCustomerBalance`는 개수 대신 이름 배열을 낸다.
- 가운데 정렬 확인 창이 최대 높이(80~90vh)를 넘으면 `overflow: hidden`에 **버튼이 잘렸다** → 본문만 스크롤(`StyledAlertScroll`), 버튼 고정.
  쿠폰 14장 예시(임시 코드, 커밋 안 함)로 확인 — 3개 제한 후 휴대폰(375px)에서 스크롤 없음.
- 참고: 쿠폰은 지금 **고객에게 발급하는 화면이 없어**(API만 있음) 실제로는 쿠폰 칸이 나오지 않는다 → 별도 브랜치에서 쿠폰 발급 화면 작업.
- 회원권·쿠폰 발급 API가 삭제된 고객도 받아 주던 것 → `deletedAt`이면 400(화면 목록에서 빠진 것과 서버를 맞춤).

### 배포 순서 (⚠️ 스키마 변경)
- ✅ **0023 운영 Supabase 적용 완료**(지시자, 2026-10-16). 컬럼만 추가돼 지금 운영 코드에는 영향 없음 — 이제 코드 배포 가능.
1. **Supabase에 마이그레이션 수동 선적용**(`ADD COLUMN IF NOT EXISTS`, 가산) → 2. 코드 배포.
2. iOS도 고객 목록에서 숨김 필요 — 별도 PR.

## 완료(배포 대기, v0.61.0 묶음 #270) — 글자만 있는 레이어 점검 (지시자와 하나씩 띄워 보며 결정)

### 1. 고객정보 수정 → 병합 확인 ✅
- 글자만 있던 `ConfirmDialog`("고객 병합")가 누가 남고 누가 정리되는지 안 읽혔다 →
  **자동 제안과 같은 카드형 `CustomerMergeSuggestionModal`**로 교체(방향 고정: 지금 고객 → 비슷한 고객, suggestion 모드).
- 입구 두 곳 모두 이 레이어를 거친다: 입력 중 "비슷한 고객" 클릭, **저장 시 번호 중복 경고의 [○○ 고객과 병합]**
  (전엔 확인 없이 바로 병합했다).
- 고객정보 레이어(childDetail 130) 위에서 열리므로 `overDetail` — 레이어를 confirm(140)으로 올리고 고객명 링크를 끈다
  (링크로 여는 고객정보는 130이라 아래에 깔린다). 버튼은 `skipLabel="취소"`.
- "저장하지 않은 수정 내용은 반영되지 않습니다" 문구는 뺐다 — 정리될 고객의 수정분은 남을 자리가 없고,
  안내 박스가 이미 "기준 고객의 이름·연락처가 유지"된다고 말한다(지시자 판단).
- **저장 시 번호 중복은 레이어로 묻는다**(인라인 노란 박스 → 병합 레이어). 노란 박스는 한 번 지웠다 되돌렸고,
  떠 있는 동안 상단 [저장]을 다시 누르면 같은 검사가 같은 박스를 다시 띄울 뿐이라 헛돌았다 → 레이어로 화면을 막는다(지시자 결정).
  제목 "이미 등록된 번호입니다", 버튼 [취소] [다른 고객으로 저장] [병합] (`heading`·`secondaryAction` 옵션).
  버튼 문구는 "다른 분 — 그대로 저장" → "다른 고객으로 저장"(지시자 선택).
  미결: 번호를 안 바꿔도 저장마다 묻는다(가족 공유번호 고객을 고칠 때마다).
  버튼 동작(지시자 확인): [다른 고객으로 저장] 입력 그대로 저장·같은 번호의 별개 고객으로 둘 다 남음 /
  [병합] 지금 고객의 예약·적립금·메모가 상대에게 옮겨지고 지금 고객은 정리(이름·번호는 상대 것, 분리로 복원) /
  [취소]·[×] 레이어만 닫고 수정 화면 유지.
- 공용 `CloseIconButton`에 `flex-shrink: 0` — 헤더 설명이 길면 닫기 버튼이 가로로 눌려 17px까지 줄었다(21곳 공통).
- **"비슷한 고객"은 이름·연락처 칸에 포커스가 있을 때만** 뜬다(입력 자동완성처럼). 목록 `onMouseDown` preventDefault로
  클릭하는 순간 입력칸 포커스가 빠져 목록이 먼저 사라지는 것을 막고, Tab으로 목록에 들어가면 `relatedTarget`으로 유지한다.

### 레이어 점검 결과 (2026-10-16 완료)
- 공통(`ConfirmDialog`): danger 또는 `centered`면 가운데 정렬 레이아웃(아이콘 → 질문형 제목 → 본문 → 같은 너비 버튼).
  아이콘은 브랜드 컬러 원 배경 32px 고정, 안 글리프만 조절(`warning`=원+느낌표, `trash` 1.2배, `logout`, `download`).
  좁은 화면에서 좌우 8px만 남김(오버레이 패딩에 눌리지 않게 `flex-shrink: 0`), 버튼 위 여백 22px.
- 2 고객 삭제: "기존 예약(N건)은 매출 기록으로 남습니다." + 빨간 "되돌릴 수 없습니다. 삭제하시겠습니까?"
- 3 담당자 퇴직: 아이콘 "!" · 4 담당자 영구 삭제: 제목 "{이름} 삭제할까요?", 버튼 "삭제"(목록 버튼 "영구 삭제"는 유지)
- 5 게스트 로그아웃: 이전 커밋에서 완료
- 6 네이버예약 연동 해제: "자동으로 동기화되지 않습니다." 굵게(빨강 없음 — 삭제가 아니고 재연동 가능)
- 7·8 이전 데이터 불러오기(login·`_app`): `centered` + 다운로드 아이콘, 줄바꿈.
  미결: "아니오"는 새 온보딩 완료 시 기존 게스트 데이터를 폐기하는데 문구에 안내가 없다.
- 9 약관 동의 안 함: 제목 "약관에 동의해야 이용할 수 있어요", 본문 "동의하지 않으면 (로그아웃되고) **로그인 화면으로 돌아갑니다.**"
- 10 온보딩 건너뛰기: `centered`, "**서비스·담당자**는 나중에 설정에서\n추가할 수 있어요."
- 11 이미 설정된 매장: **삭제** — `1558af3`에서 409 처리가 "세션 갱신 후 홈으로"로 바뀐 뒤 여는 곳이 없던 죽은 코드
- 12 레이어 표시 오류: `centered`만(화면 미확인 — 로그인 세션 필요)
- 13 중복예약 해결 내역: 유지 — 질문이 아닌 정보 표라 가운데 정렬이 맞지 않음(화면 미확인)

## 완료 — 고객 병합 레이어: 고객명 → 고객정보 레이어 링크

### 요구
고객 병합 레이어(`CustomerMergeSuggestionModal`)의 고객명이 글자로만 떠 있다. 눌러서 고객정보 레이어를 열 수 있게 한다
(지시자 2026-10-16). 자동 제안(마스킹 고객·기준 고객)과 수동 병합 모두.

### 구현
- `StyledCustomerName`(span) → 네이티브 `<button type="button">`, `useCalendarStore.openCustomerDetail(id)` 호출
  (다른 화면과 같은 진입점 — `ReservationListSection`·`HeaderSearchLayer`·포인트 탭).
- 모양은 포인트 탭 `StyledCustomerNameButton`과 같게: 평소 그대로, hover 시 파란색. 포커스 링 유지.
- 기준 고객 선택 행은 라디오 `<label>` 안에 이름이 있다 — 이름이 버튼이 되면 이름 클릭은 라디오가 아니라
  고객정보를 연다(라벨 안 인터랙티브 요소는 라벨 활성화를 일으키지 않는다). 선택은 라디오로.
- 고객정보 레이어가 병합 레이어 **위에** 뜨는지 확인(z-index).

### 검증 (완료)
- tsc ✓ · 테스트 202 ✓ · lint 에러 0 ✓
- 임시 DB(`takeaseat_preview`)로 띄운 로컬 서버: 자동 제안 레이어에서 `김*희`·`김영희` 클릭 → 고객정보 레이어가 병합 레이어
  **위에** 열림, 닫으면 병합 레이어 그대로.

### 로컬 미리보기 방법 (재사용)
- 로그인은 OAuth라 앱 내장 브라우저에서 못 한다(`dev.takeaseat.co.kr` 하위 리소스가 차단돼 화면도 안 뜬다). 대신
  `localhost:3000`에 `DATABASE_URL`·`DIRECT_URL`=임시 DB, `AUTH_URL=http://localhost:3000`, `AUTH_TRUST_HOST=true`로 띄우고,
  `.env.local`의 `AUTH_SECRET`으로 `next-auth/jwt` `encode`(salt `authjs.session-token`, 토큰에 `userId`)한 쿠키를 넣는다.
  매장·권한은 jwt 콜백이 DB 멤버십에서 채운다.
- ⚠️ `scripts/setup-test-db.sh`는 `DATABASE_URL`만 바꾸는데 `prisma.config.ts`는 `DIRECT_URL`(.env = **운영**)을 먼저 쓴다 —
  그대로 돌리면 `migrate deploy`가 운영을 향한다. 임시 DB 마이그레이션은 두 변수를 모두 지정하고 대상을 출력해 확인한 뒤 한다.


## 완료(배포 대기, v0.61.0 묶음 #270) — 고객의 회원권·쿠폰을 예약·고객 화면에 표시 (`claude/customer-benefits-view`, #279)

### 요구 (지시자 2026-10-16)
1. 매장: **예약 상세**와 **고객정보** 레이어에 그 고객이 쓸 수 있는 회원권·쿠폰을 보인다.
2. 고객: 예약 관리 링크(`/book/[slug]/r/[token]`) 페이지에 **본인** 회원권·쿠폰을 보인다.

### 구현
- 서버 공용 조회 `server/db/customer-benefits.ts` `loadCustomerBenefits(storeId, customerId, now)`:
  쓸 수 있는 것만 — 회원권 `active`·남은 횟수 있음(무제한 포함)·만료 전, 쿠폰 `active`·만료 전.
  매장 기능 토글(`useMembershipSystem`·`useCouponSystem`)이 꺼져 있으면 그 종류는 빈 배열.
- 매장: `GET /api/customer-benefits?customerId=<프론트 id>`(staff). 훅 `useCustomerBenefits(customerId)` — 게스트·토글 둘 다 꺼짐이면 요청 안 함.
  고객정보 정보 목록·예약 상세 정보 목록의 **적립금 다음 줄**에 "회원권"·"쿠폰" 행(없으면 행 생략).
- 고객: `GET /api/book/reservation/[token]` 응답에 `benefits` 추가. 토큰이 곧 본인 확인이라 본인 것만 낸다.
  삭제된 예약 흔적 응답은 고객 연결이 없어 `benefits: null`. 요약 표 아래 "내 회원권·쿠폰" 블록, 4개 언어 문구.
  (이름+연락처 조회 목록에는 넣지 않는다 — 목록은 예약 링크만, 상세는 링크 안에서)
- 표시 문구 순수 함수: `features/customers/benefits.ts` — 회원권 "펌 5회권 · 남은 3/5회 · ~2026-12-31", 쿠폰 "첫 방문 · 5,000원 할인 · ~…" (+테스트).

### 영향 파일
`server/db/customer-benefits.ts`(신규), `server/api/customer-benefits.ts`+`client/pages/api/customer-benefits.ts`(신규),
`server/api/book/reservation/[token].ts`, `server/api/book/booking-helpers.ts`(select 에 customerId),
`client/features/customers/benefits.ts`(+test), `client/hooks/useCustomerBenefits.ts`,
`CustomerDetail.tsx`, `ReservationViewSection.tsx`, `client/pages/book/[slug]/r/[token].tsx`, `client/features/booking/i18n.ts`.

### 검증
- tsc · 테스트 216(신규 benefits 3·benefits-i18n 4) · 순수 모듈 게이트 · lint 신규 경고 0.
- 임시 DB(`takeaseat_preview`)에 회원권 2(1개 소진)·쿠폰 3(1개 만료) 넣고 고객 페이지 확인:
  API `benefits`에 쓸 수 있는 회원권 1·쿠폰 2만, 만료일 한국 날짜(2026-11-30T15:00Z → ~2026-12-01).
  처음엔 긴 줄 때문에 휴대폰에서 카드가 넘침 → 라벨 위·항목 아래로 바꿔 375px에서 가로 넘침 없음.
- **미확인**: 매장 쪽 예약 상세·고객정보 행(로그인 세션 필요), 다른 언어 화면(문구는 단위 테스트).

---

## 완료(배포 대기, v0.61.0 묶음 #270) — 쿠폰 고객 발급 화면 (`claude/coupon-issue-ui`, #277)

### 배경
쿠폰은 상품 CRUD 화면만 있고 **고객에게 발급하는 화면이 없다.** 발급 API(`/api/coupon-issue` POST 발급·DELETE 취소, #156)는
2026-07-27에 만들어졌지만 화면 연결이 빠졌다. `index.md`는 `CouponManageSection`에 "직접 발급은 구현"이라 적혀 있으나
**구현된 건 API뿐**(문서·코드 불일치 — 이 작업으로 해소). 지시자 요청(2026-10-16): 쿠폰 발급 만들기.

### 범위
- 포함: 쿠폰 관리에 **상품 / 발급** 탭(회원권 관리와 같은 구조). 발급 폼(고객 검색 + 쿠폰 선택 → 발급), 발급 내역(고객·쿠폰·할인·만료·상태), 미사용 쿠폰 **취소**.
- 제외(후속): 쿠폰 **사용 처리**(지금 `used`로 바꾸는 곳이 없음), 코드형 발급(고객이 코드 입력), 결제 자동 차감(`PaymentMethod.coupon`).
- 발급 대상 상품: 활성 + **코드 없는 상품만**(API가 코드형 직접 발급을 거부). 없으면 안내 문구.

### 구현
- 회원권 발급의 고객 검색 상태(검색어·선택·제안 열림·blur 타이머)를 훅으로 추출해 두 화면이 공유: `components/customers/useIssueCustomerPicker.ts`.
  (컴포넌트가 아니라 훅 — 기존 `CustomerAutocomplete`를 그대로 쓴다)
- 탭 버튼 스타일(`StyledTabRow`·`StyledTabButton`)을 `settings-styles.ts`로 옮겨 공유.
- `CouponManageSection`: `tab` 상태, `/api/coupons` GET 의 `coupons`(이미 내려옴)를 받아 발급 내역 표시, POST/DELETE `/api/coupon-issue`.
  서버 에러 메시지(고객당 1장 등)를 그대로 토스트.
- 순수 함수(할인 설명·발급 가능 상품 필터)는 `features/coupons/model.ts` + 테스트.

### 영향 파일
`CouponManageSection.tsx`, `MembershipManageSection.tsx`(훅·탭 스타일 공유), `settings-styles.ts`, `components/customers/useIssueCustomerPicker.ts`(신규 훅),
`features/coupons/model.ts`(+test), `index.md`.

### 예상 결과
쿠폰 관리 → 발급 탭에서 고객에게 쿠폰을 발급·취소할 수 있고, 고객 삭제 창(별도 브랜치)의 쿠폰 칸이 실제로 쓰인다.

### 범위 추가 (지시자 2026-10-16 — 점검에서 찾은 문제 모두 수정)
- 만료된 '고객당 1장' 쿠폰이 재발급을 영원히 막음 → 서버 보유 확인에 "만료 전" 조건.
- 쿠폰 **사용 처리**: `/api/coupon-use`(POST `{couponId, action: 'use'|'restore'}`) + 발급 내역 [사용]/[복원] 버튼. 조건부 updateMany 로 원자적.
- 발급·사용·취소 버튼 **처리 중 막기**(쿠폰·회원권). 서버 count→create 경합은 남는다(고객당 1장 유니크 제약 없음) — 버튼 잠금으로 실사용 경로는 막힘.
- 만료일 표시가 UTC 날짜라 하루 이르게 보임 → `toLocalDateKey(iso)`(브라우저 로컬=한국 시간)로. 회원권도.
- 발급 내역 페이징: 20건씩 **더 보기**(쿠폰·회원권). 목록은 API가 한 번에 내려 주는 걸 화면에서 나눈다 — shortcut, 수천 건 단위가 되면 API 페이징.
- 별도 브랜치: 고객 병합 시 쿠폰·회원권 소실(병합 API·마이그레이션) / 삭제 고객 발급 거부(익명화 브랜치).

### 진행 기록
- 구현 완료: 발급 탭·취소·내역, 공용 훅·탭 스타일, `describeCouponDiscount`·`isDirectIssuable`·`couponDisplayStatus`(+테스트 5).
- tsc · 쿠폰 테스트 5 · lint 통과. **화면 구동 확인은 로그인 세션 필요**(쿠폰은 로그인 전용) — 미확인.
- ⚠️ 고객 삭제 익명화 브랜치(`claude/customer-delete-anonymize`)와 합칠 때 `MembershipManageSection`의 고객 목록 줄이 충돌한다.
  그 브랜치는 삭제 고객을 빼는 `getSelectableCustomers`를 쓰므로, 합칠 때 **`useIssueCustomerPicker`에서 삭제 고객을 빼야 한다.**

---

## 완료(배포 대기, v0.61.0 묶음 #270) — `setup-test-db.sh`가 운영 DB로 마이그레이션하던 문제 (`fix/setup-test-db-direct-url`, #275)

### 문제
`client/scripts/setup-test-db.sh`는 `DATABASE_URL`만 테스트 DB로 바꾸는데, `prisma.config.ts`는
`DIRECT_URL ?? DATABASE_URL`을 쓰고 `dotenv/config`로 `.env`를 읽는다. `.env`의 `DIRECT_URL`은 **운영 Supabase(direct 5432)**라
`prisma migrate deploy`가 **운영**을 향한다. 시드(`seed.mjs`)는 `DATABASE_URL`(PrismaPg)이라 테스트 DB로 가서 둘이 갈라지기까지 한다.

### 구현
- `setup-test-db.sh`: `DIRECT_URL`도 `DATABASE_URL`과 같은 로컬 URL로 export(dotenv는 이미 있는 env를 덮지 않는다).
  `migrate-local.sh`와 같은 host 가드(대상 host 출력, `localhost`/`127.0.0.1` 아니면 중단)를 migrate 전에 둔다.
  검증용으로 `DB_NAME`을 env로 덮을 수 있게 한다(기본 `takeaseat_test`).
- `dev-test.sh`: `next dev`만 돌리고 런타임은 `DIRECT_URL`을 안 읽어 지금은 안전. 그래도 `.env`를 source해 운영 `DIRECT_URL`이
  남으므로 같은 로컬 URL로 덮어 둔다(한 줄).

### 검증
- ✓ `DB_NAME=takeaseat_tmpcheck`: `Datasource "db": ... database "takeaseat_tmpcheck" ... at "localhost:5432"`, 22개 마이그레이션 적용·시드 성공,
  재실행 시 `No pending migrations`. 확인 후 임시 DB 삭제.
- ✓ `DB_USER='x@db.example.supabase.co'` → 가드가 거부(exit 1). 가드는 `createdb`보다 앞에 둬 아무것도 실행되기 전에 막는다.
- 기존 `takeaseat_test`는 마이그레이션 이력이 낡아(옛 이름 2개) 건드리지 않는다 — 리셋은 사용자 확인 후.

## 완료 — 타임라인 카드에 시작시간 + 예약 상태 표기 정리 (웹·앱 동시)

### 한 일
- **시작시간을 카드 맨 윗줄에** 두고 차례를 앱과 맞췄다 — `시작시간 / 고객명 / 시술`.
  누가 오는지가 무엇을 받는지보다 먼저 읽혀야 하고, 전엔 시간을 알려면 눈금을 되짚어야 했다.
- **상태 글자를 전부 걷었다.** 결제완료는 정상 종착점이라 알릴 게 없고, 취소·노쇼·확정대기는
  각자 제 장치(빗금·딤)가 있다. `(확정대기)` 글자도 배지로 대체했다.
- **노쇼를 붉은 빗금으로** 갈랐다(취소는 회색). 처음엔 교차 빗금으로 했으나 나란히 두지
  않으면 구별이 어렵고 촘촘해져 글자를 가렸다 — 색이 훨씬 빨리 읽힌다.
- **확정대기는 딤 + 배지.** 고객이 신청만 하고 사장님이 아직 수락하지 않은 건이다.
- 3일 뷰는 주 뷰처럼 이름만 남겼다(칸을 셋으로 나누면 시술까지 넣을 폭이 없다).

### 막혔던 지점 — 픽셀을 두 번 잘못 계산했다
시작시간이 한 줄 늘면서 `full` 단계 최소 높이를 올려야 했는데, 자식 높이를 더해 49px로 봤다가
실제로는 **줄 사이 라인박스 여백** 때문에 54px이었다. 그 사이 30분 예약(대부분의 매장에서
정확히 50px)이 넘쳤다. 결국 브라우저에서 직접 재서 **카드 세로 패딩을 4 → 2px** 로 줄여
세 줄이 50px 안에 들어가게 했다. 30분은 가장 흔한 길이라 여기서 한 줄로 떨어지면 시술 칩을
통째로 잃는다(테스트가 이를 강제한다).

> 교훈: 줄 수가 늘면 **자식 높이의 합이 아니라 브라우저에서 잰 값**을 기준으로 삼는다.

### 리뷰에서 잡은 것
- **배지가 좁은 칸에서 고객명을 덮었다.** 겹친 확정대기 3겹을 심어 보고 발견. 내용을 위로
  붙여 해결했고, 배지 위치는 사장님 판단으로 가운데를 유지한다(눌러보면 이름이 보이므로).
- **같은 노쇼가 한 화면에서 빨강과 회색으로 갈렸다.** 빗금 문자열이 타임라인·목록·월 칸에
  복사돼 있어 타임라인만 고친 탓이다. `features/reservations/inactiveHatch.ts` 한 곳으로 모았다.
- **`name` 단계 계약을 깼다.** `timeline-scale.ts` 가 "고객명만"이라고 못박은 단계에 시작시간을
  넣고 있었다. 20px 미만 카드에서 시간이 폭을 반 먹는다 — `compact` 이상에서만 보인다.
- **배지를 직접 만들어 혼자 겉돌았다.** 이 저장소의 배지는 전부 `연한 배경 + 진한 글자`인데
  혼자 `진한 배경 + 흰 글자`였다. 이미 있는 `LabelBadge`(앱은 `ToneBadge`)로 갈아끼웠다.
- **확정대기에 네 겹이 쌓여 있었다** — 점선 테두리 + 노란 배경 + 딤 + 배지. 앞의 둘을 걷었다.

### 검증
웹 테스트 198 + lint, 앱 테스트 184. 라이트·다크·모바일·데스크톱에서 네 상태(평상·확정대기·
취소·노쇼)를 실제 화면으로 확인했고, 딤·배지가 클릭을 통과하는지는 히트 테스트로 쟀다
(드래그 핸들 자리는 핸들이, 배지 자리는 카드 본문이 이벤트를 받는다).

---

## 완료 — 다섯 갈래를 한 브랜치로 묶고 4회차 리뷰 (PR 통합)

월/연 UI 7건 + 게스트 storeSettings 버그 + 레이어 에러 경계 + 브라우저 크래시 알림 + lint 게이트를
`claude/web-ops-batch` 하나로 합쳤다. 건별 revert 가 필요한 종류(데이터 손실·보안)가 없고
모두 **고쳐서 앞으로 가는** 식으로 대응 가능하며, 나눠 머지하면 프로덕션 배포가 5번 일어난다.

### `main` 이 움직여 있었다 (재동기화에서 잡힘)
브랜치를 딴 `de533c8` 이후 `main` 이 `c3dbf88` 까지 갔고 PR #259 가 들어와 있었다.

- **`ServiceLegend`(범례)가 삭제**돼 있었다 → `index.tsx` 충돌의 정체. 되살리지 않고 삭제를 유지했다.
- **버전이 이미 0.59.6** → 계획했던 0.59.6~0.59.9 가 전부 죽은 번호였다. 묶음에 새 기능이 있어 **0.60.0**.
- **`ConfirmDialog` 가 공용 부품으로 정리**됐다 → 에러 경계가 그걸 쓴다. 호환 확인 결과 문제 없었고,
  오히려 "짧은 확인창은 가운데 카드로" 규칙이 **자동 적용**됐다(직접 그리지 않고 재사용한 덕).

### 리뷰 4회차에서 고친 것
1회차(병합 해소)·3회차(통합 회귀)는 지적 없음. 2회차에서 둘, 4회차에서 하나.

- **경로에 비밀이 섞일 수 있었다.** `reportClientError` 가 `pathname` 을 통째로 보내는데
  `/book/<slug>/r/<token>` 의 토큰은 **로그인 없이 예약을 변경·취소하게 해주는 자격 증명**이다.
  지금은 그 페이지에 경계가 없어 당장 새지 않지만 함수가 범용이라 다음 사용자가 모르고 흘린다.
  → `redactPath` 로 `/r/` 뒤를 가린다.
- **총량 상한이 없었다.** 이슈에는 "IP당 제한"을 쓴다고 적어놓고 코드엔 없었다. 쿨다운이
  `레이어|메시지` 키 단위라 **메시지를 매번 바꾸면 무제한 전송**된다(공개 엔드포인트라 누구나).
  IP 추적은 프록시 뒤에서 부정확하고 개인정보이기도 해서, **창당 20건 총량 상한**으로 막았다.
  실측: 서로 다른 메시지 30건 → 20 발송, 10 차단.
- **`index.md` API 표에 새 엔드포인트가 빠져 있었다.** 구조의 SSOT 이므로 추가.

### 알고 두는 것
`error.message` 가 이론상 고객 정보를 품을 수 있다(예: 코드가 고객명을 끼워 throw 하는 경우).
현재 그런 코드는 없고, 내부 ops 채널로만 가며 500자 상한이 걸려 있다. 필터링은 넣지 않았다.

### 검증 (합친 상태 기준)
- `tsc --noEmit`, 테스트 198, lint 통과
- 운영 빌드에서: 상세 레이어 정상 개방 / 크래시 시 경계 폴백 + 달력 생존 / `POST /api/client-errors` 202
- 동시 요청 20건 전부 202, 비정상 입력(빈 본문·깨진 JSON·숫자 message) 전부 400
- 월 뷰 3달 연속 이동 — 문서 높이 900 고정, 우측 목록 계속 보임(제보된 버그 재발 없음)

---

## 검증 완료(PR 대기) — 레이어 팝업(모달) 디자인 정리 (`claude/vigilant-hopper-el6vnz`)

### 배경
디자인 검수(게스트 모드로 실제 렌더 — 데스크톱 1280 / 모바일 390)에서 나온 항목 8개를 한 번에 정리한다.
1~3은 코드·`docs/design-spec.md`로 근거가 확인된 결함, 4~8은 렌더 화면을 보고 낸 디자인 판단(지시자 승인).

### 구현 항목
1. **예약 취소 확인 버튼 문구** — 「취소 / 확인(보라)」→「취소 / 예약 취소(빨강 `$danger`)」.
   같은 파일의 삭제(「삭제」)·거절(「거절」) 확인과 같은 규칙. `ReservationDetailFooterActions.tsx`
2. **예약 상세 헤더 제목** — 18px(`--big-font`)·위쪽 정렬 → `--modal-title-font`(16px)·세로 가운데.
   공용 `StyledHeaderTitle`(29곳)과 일치. `ReservationDetailHeader.tsx`
3. **폼 그룹 라벨(「서비스」)** — `StyledFieldRow > strong`(13px·500)을 `StyledForm label > strong`(12px·600)과 통일.
   `ModalStyles.ts` (서비스 관리 폼도 같은 스타일 사용 → 함께 맞춰짐)
4. **딤 강화** — `StyledOverlay` 배경 `rgba(15,23,42,.1)` → `.4`. 팝업 뒤 화면이 섞여 보이던 문제.
5. **모달 여백** — 헤더 `4px 8px`, 본문 `8px 6px 30px` → 푸터(좌우 14px)와 좌우를 맞춤. 토큰(`globalStyle.ts`)만 변경.
6. **모바일 바텀시트** — ≤640px 에서 `StyledOverlay`/`StyledDetail` 을 화면 아래 붙는 전체 폭 시트로.
   하단 안전영역(`env(safe-area-inset-bottom)`) 포함. 하단 탭바(z 40)는 오버레이(z 100) 아래라 가리지 않음.
7. **예약 상세 하단 버튼 위계** — 채운 색은 주 동작 하나(결제완료/예약완료)만. 변경은 기본(테두리),
   노쇼는 위험 테두리(`$dangerOutline`), 취소는 기존 위험 테두리 유지.
8. **결제 처리의 삭제 버튼** — 모바일에서 한 줄 전체 빨간 블록 → 금액 입력 옆 작은 버튼(결제종류는 윗줄 전체).

### 영향 파일
`client/styles/globalStyle.ts` · `client/components/calendar/overlays/{ModalStyles.ts,ReservationDetailHeader.tsx,ReservationDetailFooterActions.tsx,ReservationDetailPaymentLayer.tsx}` · `docs/design-spec.md`(토큰 값 갱신)

### 리스크
- 4~6은 공용 프리미티브라 `StyledOverlay`/`StyledDetail` 을 쓰는 모달 ~15종 전체에 반영된다. 렌더로 대표 화면을 확인한다.
- 6은 확인창(`StyledConfirmModal`)도 시트가 된다(같은 `StyledDetail` 상속) — 의도된 일관성.

### 이어서 반영 (지시자 결정)
- **모바일 B안** — 바텀시트는 폼·상세 레이어만. 짧은 확인창(`StyledConfirmModal`/`StyledConfirmOverlay`, `ConfirmDialog` 15곳 포함)은
  모바일에서도 가운데 카드. 기본 프리미티브의 `&&` 를 확인창에서 `&&&` 로 덮는다. 예약 상세 안의 취소·노쇼 확인은
  별도 확인창이 아니라 상세 레이어의 모드 전환이라 시트로 남는다.
- **서비스 색깔 안내표(`ServiceLegend`) 삭제** — 서비스 색은 모든 화면에서 시술 칩 글자와 함께 나와 중복이었다.
- 전/후 비교: 게스트로 열 수 있는 레이어 13종(데스크톱)·11종(모바일). 로그인 전용(멤버·SNS·네이버·매장 전환·회원 탈퇴·
  게스트 이관)은 렌더 확인 불가 — 모두 `StyledConfirmOverlay/Modal` 이라 로그아웃 확인창과 같은 모양으로 그려진다(코드 확인).

- **서비스 다국어 이름 라벨**(English·日本語·中文)이 맨 `<span>` 이라 본문 기본 크기로 커 보였다 → `StyledI18nLabel`(12px·600).
  추가·수정 두 폼 모두(`ServiceManageSection.tsx`). `LocalizedMessageField` 는 이미 스타일 라벨이라 해당 없음.
- **헤더 「닫기」 글자 버튼** → 공용 `CloseIconButton`(×): 고객 추가(`CustomerAddModal`)·매장 전환(`StoreSwitcher`).
  푸터의 「닫기」 액션 버튼(매출 상세 등)은 하단 버튼 규칙대로 두었다.
- **고객 병합 레이어 확인** — 자동 제안(`useCustomerMergeSuggestion`)은 게스트에서 꺼져 있어, 렌더 확인용 사본에서만
  게스트 가드를 끄고 `/api/customer-merge-skip` 을 빈 응답으로 가로채 띄웠다(저장소 코드 무변경). 수동 병합(고객 명단 체크 → 병합)은 그대로 확인.

### 머지 전 코드리뷰·검증 3회차 (지시자 요청)
- 1회차: **회귀 발견** — 캘린더 예약 목록 패널(`ReservationListSection` 의 `styled(StyledDetail)`, 모달 아님)에 모바일 시트 규칙이 새
  위쪽 둥근 모서리(12px)·높이 제한(90dvh)이 생겼다. 계산된 스타일로 main(0px/none) → head(12px·759px) → 수정 후(0px/none) 확인. `&&&` 로 되돌림.
- 2회차: 짧은 확인창 2개(예약 전환·병합 분리)가 `StyledDetail` 기반이라 모바일에서 시트가 되던 것(B안 위반) → 공용 확인창 부품으로. 화면으로 가운데 카드 확인.
- 3회차: confirm z-index 를 쓰는 나머지(적립금 이력·충전 이력)는 목록이라 시트가 맞음 — 변경 없음. 디자인 명세에 확인창·비모달 재사용 규칙 추가.
- 매 회차 `tsc` 통과 · `pnpm test` 194 통과.

### 코드리뷰에서 같은 클래스로 함께 고친 것
- 예약 상세의 다른 확인 버튼도 「확인」→ 하는 일 이름: 수정 확인 「저장」, 완료 「예약완료」, 노쇼 「노쇼 처리」(빨강), 예약 전환 「예약전환」.
- `--big-font` 로 제목을 키우던 모달 2곳(고객 병합 제안·네이버 중복 안내)도 `--modal-title-font`.

### 남은 것(이번 범위 밖 · 훑은 결과)
- `ConfirmDialog` 기본 confirmLabel 이 「확인」 — `confirmLabel` 없이 쓰는 호출부가 여럿. 화면별 판단이 필요해 별도 작업.
- 네이버 중복 모달(`NaverSyncConflictModal.tsx:341,370`)의 「확인」은 단계 진행 버튼이라 의미가 달라 두었다.
- 딤을 자체 지정하는 레이어: 예약 변경 이력(`ReservationHistoryLayer` .24)·헤더 검색(`HeaderSearchLayer` .45, 공용 오버레이 아님).

### 검증 결과
- 변경 전/후 같은 시드·같은 동작으로 스크린샷 비교(데스크톱 1280·모바일 390, 5화면씩) — 의도대로 반영 확인.
  「서비스」 라벨은 계산된 스타일로도 확인(다른 라벨과 동일 12px/600).
- `pnpm test` 194 통과 · `pnpm build` 성공.
- `pnpm lint` 실패(26 errors)는 전부 이번에 안 건드린 파일의 기존 문제. 변경 파일에는 기존 미사용 변수 경고만.
## 완료 — 브라우저 크래시를 ops 슬랙으로 (#256)

### 배경
#254 로 레이어 크래시가 페이지를 날리는 건 막았지만, **크래시가 났다는 사실 자체는 여전히
아무에게도 도달하지 않았다.** 사용자 브라우저 안에서 생기고 사라진다.
서버 500 은 이미 `notifySlackOpsError` 로 ops 채널에 들어오고 있었다 — 브라우저만 사각지대였다.

### 왜 제품에 대시보드를 만들지 않았나
처음엔 DB 테이블 + 설정 탭을 검토했다. 그러나 **설정 화면은 매장 사장님이 보는 곳**이다.
스택 트레이스는 사장님이 보고 할 수 있는 게 없다. 운영자용 화면을 따로 두려면
**역할 체계부터 새로 만들어야** 한다 — 현재 역할은 매장 단위 `owner/manager/staff` 뿐이고
서비스 운영자 개념이 없다. 에러 로그 때문에 치를 값이 아니다.

Google Cloud Logging 도 검토했으나, **이미 쓰고 있는 ops 슬랙 채널**이 정확히 그 자리였다.
새로 들일 것이 없다.

### 구현
- `server/api/client-errors.ts` — POST 만 받아 검증 후 `notifySlackOps` 로 전송.
- `client/pages/api/client-errors.ts` — 재export + `config`(bodyParser 16kb).
  **`config` 는 재export 가 안 된다** — Next 가 정적으로 읽어야 해서 라우트 파일에 직접 둬야 한다.
- `client/utils/reportClientError.ts` — 전송 함수. 보고 실패가 화면을 또 깨뜨리지 않게 전부 삼킨다.
  `keepalive: true` 로 사용자가 곧바로 떠나도 전송이 끊기지 않게 한다.
- `LayerErrorBoundary` 의 `componentDidCatch` 에서 호출.

### 보호 (공개 엔드포인트다)
로그인 없이도 크래시는 나므로 인증을 걸 수 없다. 대신:
- 본문 16kb 상한, 필드별 길이 상한
- 같은 `레이어|메시지` 는 10분 쿨다운 → 크래시 루프가 채널을 덮지 않는다
- 쿨다운은 인스턴스 메모리. Cloud Run 인스턴스 수만큼 중복될 수 있으나 그 정도는 받아들이고
  공유 저장소(DB·Redis)를 들이지 않는다.

### 개인정보
**고객 데이터는 애초에 들어가지 않는다.** 에러 경계가 들고 있는 건 레이어 이름·에러 메시지·
스택·경로뿐이다. 마스킹 코드가 필요 없는 이유다.

### 스택은 짧게 (실제 출력을 보고 고친 것)
처음엔 `info.componentStack` 을 800자까지 보냈는데, 받아 보니 **난독화된 컴포넌트 이름 12줄**이라
읽히지도 않으면서 알림만 길어졌다. `error.stack` 400자로 바꾸니 실제 throw 위치
(청크·오프셋)가 찍혀 배포 빌드와 대조할 수 있고 길이도 절반이 됐다.

### 검증
- 엔드포인트 직접 호출: GET→405, message 누락→400, 정상→202 `sent`,
  같은 에러 재전송→202 `skipped`, 다른 에러→202 `sent`
- 운영 빌드 + 로컬 가짜 웹훅으로 **실제 수신 문구 확인**(사장님 ops 채널은 건드리지 않았다)
- 브라우저에서 진짜 크래시(#252) → `POST /api/client-errors` 202

### 남은 것
`server/` 에는 테스트 환경이 없어(vitest 루트가 `client/`) 쿨다운 단위 테스트를 붙이지 못했다.
테스트를 붙이자고 server→client 역방향 import 를 만들지는 않았다. 엔드포인트 직접 호출로 대신했다.

---

## 완료 — 레이어 렌더 실패를 그 자리에 가둔다 (#254)

### 배경
게스트 모드에서 "예약 상세가 안 뜬다"는 제보(#252)를 쫓다가, 레이어가 **안 뜨는 게 아니라
열리다 죽는다**는 걸 알았다. 개발 서버에서는 Next 의 dev 오버레이가 받아내 증상이 가벼워 보였다.

운영 빌드로 재현해 보니 훨씬 나빴다. 레이어 하나가 렌더 중 throw 하면:

- **달력이 통째로 사라지고** 영문 `Application error: a client-side exception has occurred` 로 대체된다.
  상단 바·하단 탭바(레이아웃 껍데기)만 살아남는다. 예약 하나 보려다 그날 일정 전체를 잃는다.
- 브라우저 탭 제목까지 `Application error…` 로 바뀐다.
- 안내대로 콘솔을 열어도 **난독화된 스택**뿐이라 읽을 수 없다(소스맵을 올리는 곳이 없다).

원인은 단순하다 — 앱 코드에 `componentDidCatch`/`getDerivedStateFromError` 구현이 **0건**이었다.
경계가 없으니 레이어의 예외가 페이지 루트까지 올라간다.

### 구현
- `components/calendar/overlays/LayerErrorBoundary.tsx` (신규) — 훅으로는 렌더 에러를 잡을 수 없어
  **클래스 컴포넌트**여야 한다. 폴백 UI 는 새로 그리지 않고 기존 `ConfirmDialog` 를 재사용해
  외피·포커스 트랩·접근성을 그대로 가져왔다.
- `pages/index.tsx`, `pages/settings.tsx`, `pages/mypage.tsx` — `ReservationDetail`/`CustomerDetail`
  렌더 자리를 감쌌다.

### 함정 — 검증이 두 번 헛돌았다
`next start` 는 `output: 'standalone'` 과 맞지 않아 빌드 경고가 뜬다. 그걸 흘려보낸 데다
서버를 `pkill -f "next start"` 로 죽이려 했는데 **실제 프로세스명은 `next-server`** 라 안 죽었다.
그래서 재빌드해도 **첫 빌드를 물고 있는 옛 서버가 계속 응답**했고, "경계가 작동하지 않는다"는
잘못된 결론에 두 번 도달했다. 포트 점유 프로세스를 `lsof -nP -iTCP:3000 -sTCP:LISTEN` 로
확인하고 PID 로 죽인 뒤에야 제대로 검증됐다.

> 교훈: 운영 빌드 검증 때는 **서빙되는 번들에 내 변경이 들어 있는지** 먼저 확인한다
> (`curl` 로 청크를 받아 문자열 grep). 화면만 보고 판단하지 않는다.

### 검증
이 브랜치는 `origin/main` 에서 떠서 #253 수정이 없다. 그래서 **합성 프로브가 아니라 실제 버그
(#252)** 로 검증됐다 — 예약 카드를 누르면 달력은 살아 있고 레이어 자리에만 한국어 안내가 뜬다.
'닫기' 후 다른 날짜를 눌러 목록이 정상 동작하는 것까지 확인.

### 남은 것
난독화 스택 문제는 이 범위 밖이다. 외부 리포팅 도입 시 소스맵과 함께 다룬다 —
미용실 서비스라 **고객명·연락처가 에러 페이로드로 나가지 않게** 하는 게 전제다.
## 완료 — lint 게이트를 켠다 (#260)

### 배경
CI 의 lint 단계에 `continue-on-error: true` 가 붙어 있어 **에러 26건이 쌓인 채로 모든 PR 이 그린**이었다.
내용도 사소하지 않았다 — 23건이 React Compiler 가 "이 컴포넌트는 최적화 못 하겠다"고 포기한 자리
(`set-state-in-effect` 16, `purity` 2, `refs` 1, `preserve-manual-memoization` 2)다.

### 방침
26건을 지금 다 고치는 게 아니라 **새 에러가 더는 들어오지 않게** 막는다.
ESLint 9.39 의 bulk suppressions(`--suppress-all`)로 현재 위반을 `client/eslint-suppressions.json`
(14개 파일, 26건)에 기준선으로 고정하고 `continue-on-error` 를 뗐다. 커스텀 스크립트는 쓰지 않았다.

### `--pass-on-unpruned-suppressions` 를 붙인 이유 (실측)
기본 동작으로 두면 **기존 에러를 고쳤을 때 lint 가 exit 2 로 실패**한다
("There are suppressions left that do not occur anymore"). 실제로 재현해 확인했다.
개선을 벌주는 실패 모드라 플래그로 막았다. 기준선을 줄이려면 `pnpm lint:prune`.

- 트레이드오프: 기준선을 안 줄이고 두면, 고친 자리에 같은 규칙 위반이 다시 들어와도
  옛 count 안쪽이라 조용히 넘어갈 수 있다. 가끔 prune 하면 된다.

### 검증 (세 가지 다 실측)
| 경우 | 기대 | 결과 |
|---|---|---|
| 현재 상태 | 통과 | ✅ exit 0 |
| 새 에러 추가 | 막힘 | ✅ exit 1 |
| 기존 에러 수정 | 통과 | ✅ exit 0 |

---

## 완료 — 모바일 주별 보기: 칼럼 폭 확보 + 가로 스크롤 (#234, PR #235)

### 배경
모바일 주 뷰는 7칼럼을 화면 폭에 욱여넣어 하루가 약 47px 였다. 세 글자 이름부터 말줄임되고
겹침 묶음의 `2건예약`이 두 줄로 접혔다. 칸을 화면에 맞추는 대신 **읽히는 폭을 먼저 주고
가로로 스크롤**한다.

### 구현
- `globalStyle.ts` — 모바일 `:root` 에 `--week-col: 64px`.
- `Calendar.tsx` — 주 뷰 + 모바일 한정으로 `overflow-x: auto`,
  `grid-template-columns: var(--timeline-col) calc(var(--week-col) * 7)`
  (1fr 은 컨테이너를 넘지 못해 스크롤이 안 생긴다. 폭이 확정돼 있으므로 `max-content` 로
  브라우저에 재측정시키지 않고 계산식으로 못박는다), `> ul` 을 `repeat(7, var(--week-col))`.
  시간축(`> div`)은 `position: sticky; left: 0` + `z-index: 14`(요일 헤더 13 위).
- `pages/index.tsx` — `StyledSection` 에 `min-width: 0`.
- `Week.tsx` — 열 때 오늘 칸을 가운데로: `scrollIntoView({block:'nearest', inline:'center'})`.

### 왜 min-width: 0 이 필요했나 (막혔던 지점)
`overflow-x: auto` 만 줬을 때 grid 가 스크롤되지 않고 **자기 폭을 492px 로 늘렸다.**
flex 아이템 기본값 `min-width: auto` 가 내용보다 작아지길 거부해, 캘린더 섹션이 같이 늘어나고
스크롤은 상위 `main` 이 가져갔다. 그러면 sticky 시간축은 제 컨테이닝 블록(492px)이
스크롤포트(375px)보다 넓어 **왼쪽 경계에 닿지 못하고 그대로 흘러갔다**(실측: `left: -117px`).
`min-width: 0` 으로 섹션을 375px 에 묶으니 grid 가 제 안에서 스크롤하고 sticky 가 먹는다.

### 검증 (실측)
- grid 가 스크롤: 375px 창 / 492px 내용, `main` 은 넘치지 않음
- **시간축 고정**: 117px 스크롤 후에도 `left: 0`
- 요일 헤더는 칼럼과 함께 이동(44 → −73) — 정렬 유지
- 일 뷰 무변경(`min-width:0` 전후 모두 섹션 375px, `main` 넘침 없음 — 회귀 아님)
- 월 뷰 무변경, 데스크톱 주 뷰 무변경(`overflow-x: hidden`, 시간축 `static`, 칼럼 1fr)

### 제스처 (게이트가 둘이라 정확히 적어둔다)
- **예약 이동 드래그** — `.drag-handle`(`TimelineReservationCard`, a11y "예약 이동",
  `onTouchStart={onTouchDragStart}`)이 `Buttons.tsx` 의 `@media (max-width: 640px)` 에서
  `display: none`. **폭 기준**이라 새 가로 스크롤(같은 640px 기준)과 정확히 같은 구간에서 꺼진다.
- **배경 드래그·탭으로 예약 생성** — `Timeline.tsx` 의 `isTouchDevice`(`pointer: coarse`)로 차단.
  **입력수단 기준**이라 폭 기준과 갈린다. 좁은 데스크톱 창(<640px, fine pointer)에서는
  가로 스크롤이 켜진 채 드래그-생성도 살아 있다 — 다만 마우스 드래그는 스크롤 제스처가
  아니라 충돌하지 않는다.

### 리팩토링 (검증 > 리팩토링 > 검증 사이클)
4각도 리뷰(재사용·단순화·효율·고도)에서 나온 지적 반영:
- **오늘로 스크롤 18줄 → 1줄.** 조상을 훑으며 `getComputedStyle(el).overflowX === 'auto'` 로
  스크롤 컨테이너를 찾던 루프를 `scrollIntoView({block:'nearest', inline:'center'})` 로 바꿨다.
  그 루프는 데스크톱·3일 뷰에서 `StyledDaysWrap` 을 지나쳐 **앱 전역 `StyledMain` 을 잡고 있었고**,
  `scrollWidth <= clientWidth` 가드 덕에 우연히 무해했을 뿐이다.
  `block:'nearest'` 가 세로를 건드리지 않는 것은 실측으로 확인했다 — 현재시각 바가
  자기 `scroll-margin-top` 과 같은 72px 에 그대로 있고 오늘 칸은 정중앙(offset 0).
- **deps `[dates]` → `[]` (실제 버그 수정).** `setTargetFromDate` 가 매번 새 `target` 객체를
  만들어 `WeekWrap` 의 `useMemo([target, type])` 가 같은 주에서도 새 배열을 냈다. 그래서
  미니 달력으로 같은 주의 다른 날을 고르면 가로 스크롤이 오늘로 되돌아가 **방금 고른 날이
  화면 밖으로 밀렸다.** 뷰를 열 때 한 번만 돌게 고쳤다.
- `max-content` → `calc(var(--week-col) * 7)` — 폭이 확정돼 있는데 브라우저에 intrinsic
  패스를 한 번 더 돌게 할 이유가 없다.
- 주석 축약 — 신규 26줄 중 20줄이 주석이었다. 설계 근거는 여기(plan.md)에 두고 코드엔 한 줄씩만.

### 넘긴 지적 (근거)
- **`min-width: 0` 을 `StyledMain > *` 로 올리기** — `settings`·`address`·`inquiry`·`menu`
  네 페이지의 같은 잠재 결함을 한 번에 닫는다는 지적은 맞다. 다만 검증하지 않은 4개 페이지의
  레이아웃을 건드리게 되어 이 이슈 범위를 넘는다. 별도 건으로 남긴다.
- **`ViewType.Week` 분기 대신 `minmax(--day-col-min, 1fr)`** — 뷰 이름이 아니라 치수로
  조건을 쓰자는 지적은 타당하나, 3일·일 뷰 동작을 다시 구동 검증해야 한다. 지금 형태는 실측으로
  확인된 상태라 유지한다.
- **`backdrop-filter` 가 매 프레임 비싸다** — 맞지만 기존 sticky 날짜 헤더 7개가 이미 같은
  처리를 쓰고 있어 이 변경이 새로 들인 부담이 아니다. 대안으로 제시된 `rgba(...,.85)` 는
  "흰 배경 삭제" 요청과 정면으로 어긋난다.
- **`.drag-handle` 이 리사이즈 핸들이라는 지적은 사실이 아니다** — a11y 텍스트가 "예약 이동"
  이고 `onTouchStart={onTouchDragStart}` 가 붙은 **이동** 핸들이다. 다만 배경 드래그-생성의
  게이트가 폭이 아니라 `pointer: coarse` 라는 구분은 맞아서 아래에 정확히 적었다.

### 이어서 반영한 두 가지 (같은 브랜치)
- **시간축 흰 배경 제거** — 불투명 흰색이 캘린더 바탕을 시간축에서만 끊어놨다.
  완전 투명으로 두니 이번엔 스크롤돼 지나가는 날짜 숫자가 시각 뒤로 비쳐 겹쳐 읽혔다
  (`10:00` 옆에 13일의 `3`). 저장소가 이미 쓰는 sticky 처리
  (`Days`·`Week` 날짜 번호의 `rgba(255,255,255,.1)` + `--sticky-backdrop`)로 맞췄다 —
  바탕은 비치고 뒤 글자는 흐려진다.
- **오늘 칸으로 가로 스크롤** (`Week.tsx`) — 그대로 두면 늘 일요일부터 열려, 주 후반이면
  오늘을 보려고 매번 밀어야 했다. 오늘 칸을 가운데로 놓는다.
  `scrollIntoView` 를 쓰지 않는다 — 세로도 함께 움직여, 같은 시점에 현재시각으로 스크롤하는
  `Timeline` 의 효과와 싸운다. `scrollLeft` 만 건드린다.
  스크롤이 없는 폭(데스크톱)에서는 조기 반환한다.

### 알게 된 기존 문제(이번 범위 밖)
일 뷰는 모바일에서 내용이 412px 인데 컨테이너가 375px 라 37px 이 잘린다. 이번 변경 전부터
그랬다(`min-width` 를 되돌려도 동일).
## 완료 — 모바일 하단 탭바를 알약 스타일로 (#226, PR #227)

### 배경
iOS 앱과 웹 모바일을 같은 시드로 나란히 띄워 비교했다. 둘 다 같은 하단 탭바 관용구를
쓰는데 인상만 갈렸다 — 앱은 떠 보이는 반투명 알약, 웹은 가장자리에 붙은 불투명 흰 막대.

### 구현
`MobileTabBar` 를 **흐름 자식으로 둔 채** 알약으로 만든다 — 좌우 12px·아래 10px 여백,
`--chip-radius`(기존 토큰), 반투명 배경(`--glass-bg`), `--white-color-60` 테두리,
`--shadow-md`. safe-area 는 탭바 자신의 아래 여백이 받는다.

### 처음 시도했다가 되돌린 것 (중요)
탭바를 `position: absolute` 로 **콘텐츠 위에 띄워** 반투명 뒤로 예약 카드가 비치게 했다.
코드리뷰가 치명 결함 2건을 잡아 접근을 되돌렸다.

1. **월 캘린더 마지막 주 행이 영구히 가려졌다.** `MonthWrap` 은 `overflow: hidden` 이라
   스크롤 자체가 없다. 보정으로 넣은 `StyledMain` 의 `padding-bottom` 은 닿지 못했고,
   탭바가 터치까지 먹어 **그 날짜를 누를 수도 없었다.** 앱 기본 진입 화면이다.
2. **그 `padding-bottom` 자체가 작동하지 않았다.** 전역 `box-sizing` 리셋이 없어
   `<main>` 은 content-box 인데 `height: 100%` 가 함께 걸려, 패딩이 요소를 키우고
   초과분은 `StyledContent` 의 `overflow: hidden` 에 잘렸다. 여백이 화면 밖에 생겼다.
   설령 box-sizing 을 고쳐도, `display:flex` + stretch 자식 조합에서는 컨테이너
   `padding-bottom` 이 스크롤 끝에 더해지지 않는다(측정으로 확인).

덤으로 둘 더 있었다 — 탭바가 `currValue.full !== null` 안으로 들어가 **로딩 중 사라졌고**,
`position: relative` 래퍼가 스택 순서를 바꿔 **드래그 고스트가 탭바 밑으로 숨었다.**

**교훈:** 떠 있는 바의 "뒤가 비친다"와 "아무것도 가리지 않는다"는 동시에 성립하지 않는다.
비치게 하려면 콘텐츠를 덮어야 하고, 안 가리려면 자리를 비워야 하는데 그러면 비칠 것이 없다.
iOS 는 스크롤 콘텐츠에 inset 을 줘서 푸는데, 웹에선 페이지마다 스크롤 컨테이너가 달라
한 곳에서 줄 자리가 없다. 비치는 효과를 포기하고 흐름 배치를 택했다.

### 리팩토링에서 함께 정리한 것
- `--glass-border` 는 기존 `--white-color-60` 과 **같은 색**이었다(rgba vs hsla 표기만 다름) → 삭제
- `--radius-pill` 은 기존 `--chip-radius` 와 같은 999px → 삭제, 기존 토큰 사용
- `@supports` 폴백과 `--glass-bg-opaque` 삭제 — 저장소의 다른 `backdrop-filter` 13곳은
  전부 폴백 없이 쓴다. 여기만 규약이 달랐다
- `--mobile-tabbar-space`, `StyledMainArea` 래퍼 삭제 — 흐름 배치라 필요 없다

### 검증 (실측)
- 월 캘린더: 마지막 날짜 셀 하단 666px / 탭바 상단 741px — **가림 없음**
- 알약: `border-radius: 999px`, `margin: 0 12px 10px`, `rgba(255,255,255,.72)`
- 데스크톱은 계속 `display: none`
## 완료 — 모바일 주별 보기: 예약 카드에 고객명만 (#231, PR #233)

### 배경
모바일 주 뷰는 7칼럼이라 하루가 약 47px다. 이 폭에 시술명·상태·고객명을 다 넣으니
글자가 쪼개졌다 — 실제로 `남성커트 (결제완료) N 최민준`이 네 줄로 접혔다.
좁은 칸에서는 **누가 오는지**만 읽히면 된다. 담당자는 카드 왼쪽 색 막대가 이미 말해주고,
시술명은 일 뷰나 상세에서 본다.

### 왜 렌더 분기(JS)인가 — 제약이 아니라 선택이다
카드는 높이로 표시 단계를 정한다(`cardDetailForHeight`). `full`은 시술 칩이 별도 요소라
CSS로 숨길 수 있지만, `compact`는 `고객명 · 시술명 (상태)`가 한 텍스트 노드라 못 쪼갠다.
**다만 그건 지금 그렇게 써 놨기 때문이지 나눌 수 없어서가 아니다** — span 셋으로 쪼개면
CSS(컨테이너 쿼리)가 닿는다. 그 편이 3일 뷰·태블릿 주 뷰·좁은 데스크톱 창까지 폭이라는
진짜 치수로 한 번에 잡고, 첫 페인트 깜빡임도 구조적으로 없앤다.
이번엔 범위를 좁게 두려고 JS 분기를 택했다. 같은 문제가 또 나오면 그때는 컨테이너 쿼리로 갈 것.

### 구현
- `TimelineReservationCard` — `nameOnly` 옵션. 켜지면 높이와 무관하게 `name` 단계로 내리고
  상태 접미사를 뺀다. **신규 `N` 배지도 뺀다** — 배지(15px)+간격이 들어가면 47px 칸에서
  정작 이름이 잘린다(실측으로 확인).
- `TimelineCluster` — `hideAssignees` 옵션. 담당자 이름표가 칸을 넘겨 `2건예약`까지
  세로로 쪼갰다.
- `Timeline.tsx` — `isNarrow && type === ViewType.Week` 일 때만 둘 다 켠다.
  (`isNarrow`는 #229가 이미 추가한 구독을 그대로 쓴다.)

### 검증
- 모바일 주 뷰: 카드 `최민준` 한 줄, 시술명·상태·N 배지 없음. 묶음은 담당자 배지 없음
- 모바일 일 뷰: 무변경 — 시술 칩·상태·N 배지 그대로, #229 겹침 분할도 살아 있음
- 데스크톱 1024px 주 뷰: 무변경 — `남성커트 (결제완료) N 최민준`, 묶음에 담당자 배지 유지

### 의존
**#229 위에 쌓았다.** #229가 `Timeline.tsx`에 모바일 폭 판정을 추가하는데 같은 파일에
같은 코드를 따로 넣으면 머지 때 충돌한다. **#229 머지 후 이 PR을 머지할 것.**

### 남은 것
묶음의 `2건예약` 글자는 담당자 배지를 뺀 뒤에도 47px 칸에서 두 줄로 접힌다. 이번 범위 밖.

---

## 완료 — 모바일 일별 타임라인: 2건 겹침 나눠 보이기 (#228, PR #229)

### 배경
앱과 웹을 같은 시드로 비교하니 겹침 처리가 정반대였다. 앱(`DayTimelineView.positioned`)은
좌우 컬럼으로 **나란히** 놓고, 웹(`timelineEntries.ts`)은 `N건예약` 하나로 **접어** 눌러야
목록 모달이 열린다. 같은 데이터인데 화면이 완전히 다르다.

### 결정된 규칙
| 화면 | 겹침 2건 | 3건 이상 |
|---|---|---|
| 모바일(≤640px) 일 뷰 | 좌우 분할 | 기존 묶음 |
| 그 외(데스크톱·주 뷰) | 기존 묶음 | 기존 묶음 |

3건을 안 나누는 이유 — 375px에서 3분할이면 칸 하나가 110px 아래로 떨어져 고객명도 잘린다.
주 뷰를 제외하는 이유 — 하루가 이미 7칼럼 중 하나다.

### 구현
- `timelineEntries.ts` — `splitUpTo` 옵션(기본 0 = 기존 동작). 이하로 겹친 묶음은 접지 않고
  `lane({index,count})`을 붙인 `single`들로 낸다. 묶음은 겹침으로 이어져 있으므로 칸 수 = 묶음 크기.
- `Timeline.tsx` — `useMediaQuery('(max-width: 640px)')`. 일 뷰 + 좁은 화면일 때만 `splitUpTo: 2`.
- `Buttons.tsx` — `StyledReserveButton` 이 `$lane` transient prop 으로 `left`/`width` 를 계산한다.
  그 컴포넌트는 `$top`/`$height`/`$color` 를 이미 같은 방식으로 받으므로 좌표계를 두 층에서
  관리할 이유가 없다. `TimelineReservationCard` 는 `$lane` 을 넘기기만 하고,
  **드래그 중에는 칸을 푼다**(끌고 가는 곳의 겹침은 아직 계산되지 않았다).

### 검증 (실제 구동 + 기하 측정)
- 모바일 2건: 좌 3px / 사이 3px / 우 3px, 각 161px — 전폭 카드(좌우 3px)와 끝선 일치.
  문서 가로 넘침 없음. 시술 칩·N·이름 모두 읽힘
- 모바일 3건(임시 데이터 주입): `3건예약` 묶음으로 접힘 — 확인 후 데이터 원복
- 데스크톱 1024px: `2건예약` 묶음 유지, 분할 카드 0개
- 단위 테스트 6개(`timelineEntries.test.ts`)

### 리팩토링 (2차 패스까지)
- **2px 어긋남 수정.** `LANE_INSET` 을 8(= left 3 + right 5)로 잡았는데, 절대배치에서
  left·width·right 가 모두 지정되면 LTR 은 `right` 를 무시한다(CSS 2.1 §10.3.7).
  실효 여백은 3/3 = 6px 이라 분할 카드 오른쪽 끝이 전폭 카드보다 2px 짧았다.
  lane 기하를 `StyledReserveButton` 으로 내리면서 함께 해소.
- **도달 불가 코드 제거.** `assignLanes` 의 그리디 칸 재사용 분기는 `splitUpTo=2` 에서
  실행될 수 없다 — 묶음 편입 조건(`start2 < end1`)이 재사용 조건(`end1 <= start2`)의 부정이다.
  무작위 14.5만 건으로 확인했고 테스트 5개 중 이 분기를 지나는 것도 없었다.
  `splitUpTo` 를 3 이상으로 올릴 때 되살리라는 근거를 `ponytail:` 주석으로 남겼다.
- **중복 구독 제거.** `Timeline` 안에 14줄짜리 동일 `matchMedia` 구독이 두 벌 있어
  `hooks/useMediaQuery.ts` 로 뺐다. 2차 패스에서 `enabled` 인자는 다시 걷어냈다 —
  true→false 전환 시 `matches` 가 stale 로 남는 잠복 버그가 있었고, 아끼는 리스너 6개는
  같은 파일이 `pointer: coarse` 로 이미 7개를 만들고 있어 명분이 없었다.

### 넘긴 지적
- `Timeline.tsx` 의 `reservations` 가 매 렌더 새 배열이라 하류 `useMemo` 가 사실상 메모하지
  않는다 — **이 PR 이전부터 그랬다.** 드래그 중 초당 60~120회 재계산이라 값어치는 크지만 별도 건.
- hover 확장(`(hover: hover) and (pointer: fine)`)이 좁은 데스크톱 창에서 분할 카드와 동시에
  걸릴 수 있다. 실제 폰(`pointer: coarse`)은 무관하고, 기존 hover 동작을 건드리게 되어 범위 밖.

### 리스크
`splitUpTo` 기본값이 0이라 이 옵션을 넘기지 않는 모든 호출부는 기존 동작 그대로다(무회귀).

---

## 완료 — fast-uri SSRF/host-confusion 취약점 패치 (#223, PR #224)

### 배경
Dependabot이 `fast-uri` 관련 high 등급 SSRF/host-confusion 알림을 6건 열었다(8월 host-confusion 건 +
어제 SSRF 건 포함). 두 lockfile(`pnpm-lock.yaml`, `client/pnpm-lock.yaml`) 모두 `ajv@8.20.0` 경유
transitive dependency로 `fast-uri@3.1.2`를 물고 있었고, 이 버전대가 GHSA-f65p-4m7j-42xc·
GHSA-jqff-g426-hqxp·GHSA-fph4-wmhf-6fwf·GHSA-7p8r-x3mc-p8w7·GHSA-v2hh-gcrm-f6hx·GHSA-4c8g-83qw-93j6
전부에 해당했다.

### 구현
- 루트/`client` 양쪽 `pnpm-workspace.yaml` `overrides`에 `fast-uri: 3.1.7` 추가(기존
  `@hono/node-server` 보안 override와 동일 패턴).
- `pnpm install --lockfile-only`로 양쪽 lockfile 갱신. diff는 `fast-uri` 버전·integrity 두 줄뿐,
  다른 패키지 변동 없음(확인 완료).
- `client/package.json` 버전 0.56.1 → 0.56.2(patch).

### 검증
- 양쪽 `pnpm install` 정상 완료, supply-chain 정책(`minimumReleaseAge`) 통과.
- `client`: `npm run build` 성공(Next.js 전체 라우트). 루트는 별도 build 스크립트 없음.
- PR #224 CI(`static-analysis`) 통과 확인 후 지시자 승인받아 `main` 머지.

### 배포
DB 스키마 변경 없음, lockfile/의존성 버전만 — 코드 배포(Cloud Build)만으로 반영된다.

---

## 완료 — 고객 검색에 초성 검색 추가 (`claude/customer-search-initial-consonant-lli2i9`)

### 요구사항
사용자 요청: "고객검색 초성검색 추가해줘. 고객명단 + 고객레이어 둘 다." 대상은 둘.
- **고객명단** (`/address`, `pages/address.tsx`의 `filteredCustomers`)
- **고객레이어** (헤더 돋보기로 여는 검색 모달, `components/layout/HeaderSearchLayer.tsx`)

둘 다 이름 완전/부분 문자열 일치만 지원했다 — "김민수"는 걸리지만 초성 "ㄱㅁㅅ"로는 못 찾았다.

### 구현
- `client/features/customers/chosung.ts` **(신규 순수 모듈)** — `getChosung`(한글 음절 → 초성 변환,
  비한글 문자는 그대로 통과) · `isChosungQuery`(입력이 초성 자모로만 구성됐는지) ·
  `matchesChosung`(초성 질의를 이름의 초성열에 부분일치, 초성 질의가 아니면 항상 false).
- `pages/address.tsx` `filteredCustomers` — 기존 `c.name.toLowerCase().includes(term)` 뒤에
  `matchesChosung(c.name, term)` OR로 추가. 연락처·메모태그 매칭은 그대로(초성 대상 아님).
- `components/layout/HeaderSearchLayer.tsx` — 기존 `c.name.includes(query)` 뒤에
  `matchesChosung(c.name, query.trim())` OR로 추가.
- **두 파일의 기존 대소문자·트림 규칙은 그대로 뒀다** — 이미 서로 달랐다(주소록은 소문자화 비교,
  레이어는 원문 그대로). 초성 매칭 능력만 얹고 그 차이는 통일하지 않았다.
- 매칭 규칙은 **연속 부분일치**다 — "ㄱㅅ"는 "김민수"(초성열 `ㄱㅁㅅ`)에 안 걸린다(중간 `ㅁ`을 건너뛰지 않음).
  카카오톡 등 널리 쓰는 초성검색과 같은 규칙이라 그대로 채택.

### 범위 밖
- `components/customers/CustomerAutocomplete.tsx`(예약 생성·회원권 발급 자동완성) 등 이름/전화
  필터가 인라인으로 있는 곳이 이미 6곳 더 있다(`Footer.tsx`·`MembershipManageSection.tsx`·
  `PointManageSection.tsx`·`useReservationCreateForm.ts` 등). 요청 범위(명단+레이어 둘)에 없어 손대지 않았다.
- **`components/layout/Footer.tsx`의 `SearchLayer`는 `HeaderSearchLayer.tsx`와 거의 동일한
  고객검색 모달을 갖고 있지만, `Footer` 컴포넌트 자체가 저장소 어디서도 import되지 않는 죽은
  코드다**(`pages/`·`components/layout/LayoutComponent.tsx` 전수 확인, 대체제는 `MobileTabBar.tsx`로 보임).
  도달 불가능해 이번 기능 대상이 아니라 손대지 않았다 — 별도 정리 과제로 제안.

### 코드리뷰 · `/simplify`
- 횡단 규칙 위반 없음(날짜 컬럼·`include`·`legacyId`·정책문서·`font-size` 전부 무관 변경).
- **같은 패턴 전수 점검**에서 위 `Footer.tsx` 죽은 코드를 발견(범위 밖 절 참고).
- `/simplify` 4관점(재사용·단순화·효율·깊이) 병렬 리뷰: 재사용·효율·깊이는 "없음". 단순화만
  두 호출부의 매칭 predicate를 `matchesCustomerName` 류로 묶자고 제안했으나, **깊이 리뷰가 같은
  자리를 보고 정반대 결론**(저장소 관행상 이런 인라인 predicate가 이미 6곳 더 있고 한 번도 공용화된
  적이 없음)을 냈고, 두 호출부는 애초에 대소문자·트림 규칙이 다르다는 위 설계 판단과도 부딪혀 **스킵**했다.

### 검증
- `pnpm test` — 165건 통과(기존 152 + 신규 13). 신규 테스트는 소스를 일부러 깨뜨려(초성 인덱스를
  0으로 고정) 4건이 실제로 실패하는 것을 확인한 뒤 원복 — 회귀를 잡는 테스트임을 확인.
- `pnpm build`(prisma generate + next build) 통과. `pnpm lint` — 80건(26 errors·54 warnings)으로
  `origin/main` 베이스라인과 **바이트 단위 동일**(신규 지적 0건).
- **실제 구동**: `next dev` + 헤드리스 Chromium(게스트 로컬DB에 고객 4명 시드: 김민수·김진수·이지은·박서준).
  - `/address` 검색창: "ㄱㅁㅅ" → 김민수만(김진수 제외, 정상) / "김민수" 완전검색 정상 / "ㄱㅅ" → 0건(정상, 연속 부분일치 규칙).
  - 헤더 돋보기 → 고객 검색 레이어: "ㅇㅈㅇ" → 이지은만 / "ㅂㅅㅈ" → 박서준만.

### 배포
DB 스키마 변경 없음(순수 프론트 변경) — 마이그레이션 선적용 불필요, 코드 배포만으로 반영된다.

---

## 완료 — 검색 매치 하이라이트 + 메모 검색 시 메모 노출 (같은 브랜치, 대화 중 추가 요청)

### 요구사항
초성 검색 작업 도중 사용자가 이어서 요청: "하이라이트 추가해줘 검색에서 걸린부분" +
"메모 검색도 가능한거면, 고객명 아래에 메모도 노출 할 수 있게 해줘."
대상은 위와 같은 두 화면(고객명단·고객레이어).

### 구현
- `client/features/customers/search-highlight.ts` **(신규 순수 모듈)** — `findMatchRange(text, query,
  {caseInsensitive})`. 일반 부분일치를 먼저 보고, 없으면 초성 부분일치(`chosung.ts`)를 본다 — 두 화면의
  매칭 규칙(이름 OR 초성)과 정확히 같은 순서라 실제 매칭과 하이라이트가 어긋나지 않는다.
- `client/components/ui/HighlightMatch.tsx` **(신규 컴포넌트)** — 매치 구간을 `<mark>`로 감싼다.
  **신규 사유(Front-End Standards)**: 기존에 검색 결과 하이라이트를 표시하는 컴포넌트가 없었고,
  사용처가 고객명단·고객레이어 두 곳이라 인라인 반복 대신 공용 컴포넌트로 뺐다.
- `pages/address.tsx` — `filteredCustomers`를 만들 때 메모 매치 태그도 **한 번에** 산출해
  `matchedTagsByCustomer`로 함께 낸다(고객별 매치 근거를 행마다 다시 계산하지 않게).
- `components/address/{AddressContent,AddressCustomerRow,AddressCustomerSummary}.tsx` — `searchTerm`·
  `matchedTagsByCustomer`를 내려받아 이름에 하이라이트, 메모로 걸린 경우 접힌 요약 행에 그 메모 태그를
  노출(기존 `ColorTag` 재사용). 색 배지 자체가 매치 근거라 태그 글자 안에는 다시 마킹을 얹지 않는다.
- `components/layout/HeaderSearchLayer.tsx` — 결과 행 이름에 하이라이트만 추가(이 레이어는 원래
  메모를 검색 대상으로 하지 않아 메모 노출은 대상 아님).

### 코드리뷰에서 고친 것
- **필터와 별개로 행이 메모 매치 predicate를 다시 구현하고 있었다.** 처음엔 `AddressCustomerRow`가
  `useMemo`로 자체적으로 매치 태그를 계산했는데, `address.tsx`의 필터가 이미 같은 판정을 한다.
  같은 규칙을 두 곳에 심으면 나중에 한쪽만 고쳐 어긋나는 사고가 난다 → 필터 계산 지점 한 곳
  (`matchedTagsByCustomer`)에서 산출해 행은 조회만 하도록 옮겼다.
- 정확성 리뷰에서 지적된 것: `caseInsensitive` 옵션에서 `toLowerCase()`가 일부 로케일 문자(터키어 İ 등)
  에서 글자 수를 바꿔 인덱스가 밀릴 수 있는 이론적 결함 — 한글/영문 고객명 위주인 이 앱에서 실사용
  영향이 없어 **스킵**(근거를 남김).

### 2라운드 코드리뷰에서 고친 것 (사용자 요청으로 리뷰 사이클 재실행)
- **`HeaderSearchLayer.tsx`의 게이트·매치 판정이 서로 다른 문자열을 봤다.** `trimmedQuery`로
  게이트를 열고 초성·하이라이트도 그걸 쓰는데, 정작 이름·전화 `.includes()`는 트림 안 한 원본
  `query`를 썼다 — 끝에 공백이 남는 모바일 IME 입력에서 게이트는 통과하는데 결과가 전멸했다.
  세 조건 다 `trimmedQuery`로 통일(대소문자 구분 규칙 자체는 안 건드림 — 그건 화면 간 기존 차이라
  이 브랜치 범위가 아니다). 헤드리스 브라우저로 "김민수 "(끝 공백) 입력 → 매치 확인.
- **`AddressCustomerSummary.tsx`의 매치 메모 태그 `key={tag.text}`가 중복 key를 낼 수 있었다.**
  `addTag`(입력 UI)는 중복 텍스트를 막지만 병합·서버 데이터 경로는 그 보장이 없다 → `${tag.text}-${index}`로.
  헤드리스 브라우저로 같은 텍스트의 태그 2개를 만들어 렌더 확인(React key 경고 0건).
- 테스트 공백 보강: `getChosung('')`·서러게이트 페어(이모지) 통과·`caseInsensitive`+초성 조합.
  이모지 테스트는 실제 인덱스 값을 손으로 검산하지 않고 `node`로 실측해 넣었다(UTF-16 코드유닛
  오프셋이라 이모지 뒤 인덱스가 코드포인트 수가 아니라 코드유닛 수만큼 밀린다 — 처음 손으로 짠 기대값이
  틀려서 재확인 후 고쳤다).
- **스킵(근거 남김)**: `<mark>`에 별도 ARIA 처리를 하지 않았다. `<mark>`가 감싸는 텍스트 자체는
  스크린리더가 정상적으로 읽고(정보 손실 없음), "왜 매치됐는지"는 시각적 부가 정보일 뿐 유일한
  전달 경로가 아니다(고객 정보 자체는 색과 무관하게 전부 노출됨) — GitHub·Google 검색 결과도 같은
  패턴. 모든 매치 행마다 "검색어와 일치"를 스크린리더로 반복 낭독하면 목록 탐색이 오히려 방해된다.

### 3라운드 최종 확인
요구사항 3가지(초성검색·하이라이트·메모 노출)가 고객명단·고객레이어 두 화면에 실제로 코드로
연결돼 있는지 처음부터 다시 훑고, `pnpm test`(176건)·`pnpm build`·`pnpm lint`를 재실행해 확인.
실질적인 남은 문제 없음 — 사이클 종료.

### 범위 밖
`Footer.tsx` 죽은 코드는 위 초성 검색 작업에서 이미 발견·제안했고, 별도 이슈(#220, PR #222)로 삭제 완료.

### 검증
- `pnpm test` — 172건 통과(신규 7건, `search-highlight.test.ts`). 소스를 일부러 깨뜨려(첫 매치를 항상
  -1로 고정) 3건이 실제로 실패하는 것을 확인한 뒤 원복.
- `pnpm build`·`pnpm lint`(80건, 베이스라인과 동일, 신규 0) 통과.
- **실제 구동**(헤드리스 Chromium, 리팩토링 전후 두 번): `/address`에서 "민수" → `<mark>민수</mark>`,
  "ㄱㅁㅅ" → 이름 전체 하이라이트, "VIP"(메모) 검색 → 행에 `VIP` 태그 노출(1건), "김민수"(이름 매치)
  검색 시엔 메모 배지 미노출(정상 — 매치 근거가 이름이라 메모 조건 불충족), 검색어 비우면 `<mark>` 0개.
  헤더 검색 레이어도 "ㅇㅈㅇ" → 이지은 이름 전체 하이라이트 확인.

---

## 검증 완료(머지 대기) — 삭제된 온라인 예약도 고객 링크에서는 조회되게 (`claude/deleted-reservation-visibility-ec70wk`)

> ⚠️ **머지 전에 마이그레이션 `0022_deleted_booking` 을 Supabase(direct 5432)에 먼저 적용할 것.**
> 테이블 없이 코드가 배포되면 **예약 삭제가 500** 난다(횡단 규칙 4).

### 배경 (코드 기준)
오너 화면의 파괴 동작은 둘이고, 고객 가시성이 서로 다르다.

| 동작 | 서버 | 고객 관리 링크(`book.takeaseat.co.kr/{slug}/r/{token}`) |
|---|---|---|
| 취소 | `status='cancelled'` (`server/api/reservations.ts` PATCH) | "취소됨" 배지 + 오너 사유 + 매장 취소 안내문구 |
| **영구 삭제** | `prisma.reservation.delete` (`reservations.ts:326`) | **404 → "예약을 찾을 수 없습니다"만** |

예약페이지로 들어온 예약(= `publicToken` 보유)을 오너가 삭제하면 **고객 링크가 조용히 깨진다.**
고객은 취소된 건지 링크가 잘못된 건지 알 수 없고, 삭제 알림은 매장 슬랙으로만 간다.
행이 사라지면서 `publicToken` 도 함께 사라지는 것이 원인이다.

### 결정 — 흔적(tombstone) 테이블
사용자 요구: **"매장에서는 안 보여도 되지만, 온라인예약으로 들어온 건은 고객에게 보여야 한다."**

- **채택 — 삭제 시 흔적만 남긴다.** 예약 행은 지금처럼 실제로 삭제하고(오너 화면·매출·슬롯 계산 전부 무변경),
  고객 조회에 필요한 최소 정보만 별도 테이블에 남겨 토큰 조회가 "취소됨"으로 응답하게 한다.
  손대는 곳이 **DELETE 핸들러 1곳 + 공개 토큰 조회 1곳**뿐이다.
- **반려 — 소프트 삭제(`deletedAt`)**: 정석이지만 예약을 읽는 모든 경로(예약 목록·타임라인·매출·
  공개 슬롯 가용성·네이버 동기화·고객 이력)에 `deletedAt: null` 필터를 넣어야 하고,
  **한 곳만 빠뜨리면 삭제한 예약이 슬롯을 막거나 매출에 되살아난다.** 위험 대비 이득이 없다.
- **반려 — 온라인 예약 삭제 금지**: 오기입·스팸 예약을 오너가 정리할 방법이 사라진다.

### 구현
- `server/prisma/schema.prisma` — `DeletedBooking` 모델 추가(가산). `publicToken` unique,
  `storeId`·`date`·`startTime`·`endTime`·`serviceSummary`·`reason`·`deletedAt`.
  **고객 이름·전화번호·customerId 는 담지 않는다** — 삭제 요청의 취지를 거스르지 않으려는 것이고,
  토큰은 무작위 문자열이라 그 자체로 신원과 연결되지 않는다.
- `server/prisma/migrations/0022_deleted_booking/migration.sql` — `CREATE TABLE IF NOT EXISTS` 만(가산·멱등).
- `server/api/reservations.ts` DELETE — `publicToken` 이 있으면 트랜잭션으로 흔적 생성 + 예약 삭제.
  **공유 `reservationSelect` 는 넓히지 않는다**(횡단 규칙 2) — `publicToken`·`decisionReason` 은 이 호출부에서만 스프레드로 더한다.
- `server/api/book/reservation/[token].ts` — 예약이 없으면 흔적을 찾아 `status:'cancelled'` 로 응답.
  `canRequest`/`canCancel` 은 false, 매장 취소 안내문구는 그대로 태운다.
- `server/api/book/booking-helpers.ts` — `findDeletedBookingByPublicToken` 추가.

### 리스크
- **마이그레이션 선적용 필수**(횡단 규칙 4). `DeletedBooking` 테이블 없이 코드가 배포되면 **예약 삭제가 500**난다.
  → 머지 전에 사용자가 Supabase(direct 5432)에서 `0022` SQL 을 먼저 적용한다.
- 이미 삭제된 예약은 토큰이 남아 있지 않아 되살릴 수 없다(이번 변경은 앞으로 삭제되는 건에만 적용).

### 검증 결과
로컬 PostgreSQL 16 를 새로 띄워(`takeaseat_verify`, 127.0.0.1:55432 — datasource 줄로 로컬 확인) `prisma migrate deploy`
전체 재생이 통과했고, **실제 핸들러를 구동**해 흐름 전체를 확인했다(next-auth 만 vitest 에서 해석되지 않아 세션 모듈만 대체).
1. 삭제 전 토큰 조회 → `active`
2. `/api/reservations` DELETE → 예약 행 사라짐
3. 삭제 후 토큰 조회 → **200 `cancelled`** + 날짜·시간·시술·매장명·슬러그·오너 사유·매장 취소 안내문구, `canRequest`/`canCancel` 둘 다 false, `customerName` null
4. 알 수 없는 토큰 → 여전히 404
5. 전화예약(토큰 없음) 삭제 → 흔적을 남기지 않음(`DeletedBooking` 0건 유지)

빌드/타입체크·단위 테스트 152개·순수모듈 테스트 게이트 모두 통과. lint 는 변경 전과 동일(80건, 신규 0건).

### 같은 패턴 전수 점검 — 남은 인스턴스 1건(판단 필요)
"온라인 예약이 사라지면 고객 링크가 죽는다"는 클래스로 저장소를 훑었다.

| 경로 | 예약이 사라지는가 | 상태 |
|---|---|---|
| `reservations.ts` DELETE | 사라짐 | **이번에 해결** |
| `customers.ts` DELETE (고객 영구 삭제, 오너) | 그 고객의 예약이 **cascade 삭제** | **해결 — 링크도 같이 없앤다**(흔적까지 삭제) |
| `customers-merge.ts` | 예약을 target 으로 **옮긴 뒤** source 고객만 삭제(`tx.reservation.updateMany`) | 흔적도 같이 이관하도록 보강 |
| `Store` cascade | 매장 자체가 사라지는 경우 | 대상 아님(매장이 없으면 링크도 의미 없음) |

**고객 영구 삭제 — 결정: 링크도 같이 없앤다**(사용자 판단, "지운 이유가 있겠지").
살아 있는 예약은 cascade 로 사라져 링크가 이미 함께 죽지만, **예전에 개별 삭제한 예약의 흔적**은
FK 가 없어 남아 그 링크만 계속 조회되는 구멍이 있었다. 이를 막으려면 흔적이 누구 것인지 알아야 하므로
`DeletedBooking.customerId`(무작위 cuid)를 담고, 고객 삭제 시 함께 지운다.
"customerId 는 담지 않는다"던 초기 판단을 뒤집은 것인데, **이 경우엔 저장하는 쪽이 삭제를 더 완전하게
이행한다**(이름·연락처는 여전히 담지 않는다). 병합 시에는 예약과 같이 target 으로 이관한다.

---

## 검증 완료(머지 대기) — 웹 오너 캘린더에 휴무(임시 휴업일·정기 휴무) 배경 표시 (같은 브랜치)

### 배경
iOS 앱에는 있고 **웹에는 없다.**

| | 임시 휴업일 | 정기 휴무 | 위치 |
|---|---|---|---|
| iOS | 적색 틴트 + 테두리 | 회색 틴트 + 테두리 | `TAS/Core/UI/StoreClosedStyle.swift`, 월 셀·일 헤더·주 헤더 |
| 웹 오너 캘린더 | **없음** | **없음** | `components/calendar/**` 는 `businessHours` 만 읽는다 |
| 웹 공개 예약 페이지 | 날짜 선택 비활성 | 날짜 선택 비활성 | `pages/book/[slug].tsx:124` |

앱 주석이 웹 `getStoreClosedKind`(`client/features/store-settings/model.ts`) 이식이라고 적고 있으나
**웹에 그 함수는 없다** — 앱에서 먼저 만든 것이다. 이번에 같은 이름·같은 규칙으로 웹에 만들어 주석을 사실로 만든다.

> 참고: "임시공휴일"(법정 공휴일) 개념은 두 저장소 어디에도 없다. 지금 있는 것은
> **임시 휴업일**(오너가 찍은 특정 날짜)과 **정기 휴무**(요일)뿐이다. 공휴일 자동 표시는 별건.

### 구현
- `client/features/store-settings/model.ts` — `getStoreClosedKind(settings, dateKey)` + `STORE_CLOSED_LABEL`.
  순수 모듈이므로 **단위 테스트 필수**(`model.test.ts`).
  규칙은 앱과 동일: 둘 다 해당하면 **임시 휴업일이 이긴다**, dayIndex 는 0=월…6=일.
- `client/components/calendar/views/storeClosedCss.ts` **(신규, 컴포넌트 아님)** — 틴트 CSS 조각 1개.
  **신규 사유(Front-End Standards)**: 붙는 대상이 월 셀 `<li>` 와 타임라인 `<div>` 로 태그·레이아웃이 달라
  공용 컴포넌트로 감싸면 기존 그리드·여백이 틀어진다. 감싸지 않고 **배경만 입히는 css 헬퍼**로 둔다.
  색은 기존 토큰만 쓴다 — 임시 휴업일 `--danger-bg`, 정기 휴무 `--gray-color2`.
- `views/Month.tsx` — 월 셀에 틴트 + 전역 `.a11y` 클래스로 "휴업일/정기휴무" 텍스트(색만으로 전달 금지).
- `views/Timeline.tsx` — 일·주·3일 뷰가 공유하는 `StyledTimelineWrap` 에 틴트 + `.a11y` 텍스트.
- 표시 전용이다 — 앱과 마찬가지로 휴무일에도 예약 생성은 막지 않는다.

> **남겨 둔 중복(의도적)**: 휴무 판정이 이제 두 곳에 있다 — 오너 캘린더의 `getStoreClosedKind`
> (`closedDates` + `closedWeekdays`)와 공개 예약 페이지의 `isDateClosed`
> (`closedDates` + `businessHours[].enabled`, `pages/book/[slug].tsx:123`). 같은 DB 사실
> (`StoreClosedDate` + `StoreBusinessHour.enabled`)에서 나오지만 **API 가 내려주는 모양이 다르다**
> (공개 API 는 7행 배열, 오너 스토어는 요일 배열). 하나로 합치려면 공개 API 응답 모양을 바꿔야 해서
> 이번 범위 밖으로 뒀다. 규칙이 갈라지면 두 곳을 함께 고칠 것.

### 리스크
- 타임라인은 카드·드래그 레이어가 겹치는 곳이라 배경만 넣고 `z-index` 는 건드리지 않는다.

### 검증 결과 — 함정 하나를 실제로 밟았다
게스트 모드로 앱을 띄워 월/주/일 뷰를 실제로 렌더해 확인했다(8/26=임시 휴업일, 매주 월=정기 휴무).

**처음엔 불투명 토큰(`--danger-bg`·`--gray-color2`)을 썼는데, 휴무 열에서만 시간축 눈금선이 사라졌다.**
눈금선은 좌측 시간축(`TimelineTitle`)의 가로 `100vw` 가상요소가 **뒤에서** 그리는 것이라 불투명 배경이 덮어 버린다.
→ 반투명 토큰(`--closed-date-bg`·`--closed-weekday-bg`)을 새로 만들어 해결. 재렌더로 눈금선 복귀 확인.

- 월 뷰: 임시 휴업일 셀 분홍, 매주 월요일 셀 회색. 예약 카드·"전체 (n)" 버튼 가독성 유지.
- 주 뷰: 해당 열 전체 틴트, 눈금선 비침, 예약 카드 가독성 유지.
- 일 뷰: 화면 전체 틴트, 동일.

---

## 완료 — 루트(`/`)를 색인 가능한 소개 페이지로 (PR #215, v0.53.0)

> Google Search Console 이 **"발견됨 – 현재 색인이 생성되지 않음"** 을 띄운다.
> 색인 대상 URL 이 `/about`·`/terms`·`/privacy` 3개뿐이고, **정작 외부 링크가 붙는 루트(`/`)가
> 색인 대상에서 빠져 있다.**

### 진단 (코드 기준)
익명 방문자가 `/` 에 오면 지금은 이렇게 흐른다.

| 단계 | 위치 | 결과 |
|---|---|---|
| 미들웨어 | `proxy.ts` | 익명은 게이트 통과 — 리다이렉트 없음 |
| SSR | `pages/index.tsx` `getServerSideProps` | 세션 없으면 `storageMode:'local'` 로 **200**, 빈 캘린더 앱 셸 |
| CSR | `pages/_app.tsx:196` | 그제서야 JS 로 `router.replace('/about')` |

크롤러가 받는 것은 **내용 없는 앱 셸 200** 이고, 리다이렉트는 렌더링 이후에야 드러난다.
루트는 사이트에서 가장 링크가 많이 붙는 URL 인데 크롤 가치가 0 이다.

**"발견됨 – 색인 생성 안 됨" 자체는 크롤링 우선순위 문제라 코드만으로는 안 풀린다**(사이트가 새롭고
외부 링크·색인 URL 이 적다). 이 작업은 "크롤이 왔을 때 색인할 것이 있게" 만드는 쪽이다.

### 선택 — 리다이렉트(A) 가 아니라 루트 렌더(B)
- **A. 루트 → `/about` 서버 리다이렉트**: 변경 1곳으로 끝나지만 **루트를 "색인할 것이 없는 URL"로
  확정**시킨다. 사이트맵에 `/` 를 넣는 것도 그때는 오히려 해가 된다(GSC "페이지에 리디렉션이 있음"으로 제외).
- **B. 루트가 소개 내용을 200 으로 응답**(채택): 발견된 루트 URL 에 색인할 내용이 생기고,
  사이트맵에 `/` 를 넣는 것이 그제야 정합적이 된다. 대신 변경 지점이 6곳이다.

### 구현
- `client/components/landing/LandingContent.tsx` **(신규 컴포넌트)** — `about.tsx` 본문·스타일 이동.
  - **신규 사유(Front-End Standards)**: 같은 소개 마크업이 `/` 와 `/about` 두 라우트에서 렌더돼야 한다.
    재사용 가능한 기존 컴포넌트가 없고, 복붙은 규칙 위반이다.
- `client/pages/about.tsx` — `SeoHead` + `LandingContent` 만 남긴다. canonical 을 **`/`** 로 지정해
  루트로 통합한다(중복 색인 방지).
- `client/pages/index.tsx`
  - `getServerSideProps`: 세션 없음 **AND** `tas-guest-terms` 쿠키 없음 → `landing: true` 로 200 응답.
    게스트 판별은 서버가 쓸 수 있는 유일한 신호가 이 쿠키다(`features/local-db/storage.ts:76`,
    `proxy.ts:44` 가 이미 같은 쿠키를 본다).
  - 렌더 분기는 **별도 컴포넌트**로 한다(`Home` 안에서 early return 하면 훅 순서가 깨진다).
  - 루트 `SeoHead` 에 `path="/"` canonical + 소개 전용 description.
- `client/lib/seo.ts` — `LANDING_DESCRIPTION` 상수 추가(`/` 와 `/about` 이 공유).
- `client/pages/_app.tsx`
  - 미인증 가드: 루트는 서버가 랜딩을 주므로 `/about` 으로 보내지 않는다.
  - `isAuthFlowPage` 에 루트 랜딩 포함 — 아니면 부팅 오버레이가 소개 화면을 덮고 데이터 로딩이 돈다.
  - `LayoutComponent` 에 랜딩 여부 전달.
- `client/components/layout/LayoutComponent.tsx` — `isBarePage` 에 랜딩 포함(앱 셸·Aside 없이).
- `client/pages/sitemap.xml.tsx` — `/about` → `/` 로 교체. 주석의 "루트는 리다이렉트되므로 제외" 갱신.

### 영향 파일
`components/landing/LandingContent.tsx`(신규), `pages/index.tsx`, `pages/about.tsx`, `pages/_app.tsx`,
`components/layout/LayoutComponent.tsx`, `pages/sitemap.xml.tsx`, `lib/seo.ts`, `index.md`.
`proxy.ts`·`robots.txt` 는 변경 없음(익명 루트는 이미 통과, `Allow: /`).

### 구동 검증에서 잡은 것 (계획대로 두면 깨졌던 것)
- **랜딩인데 URL 이 `/month/2026/8` 로 바뀌었다.** `LayoutComponent` 의 캘린더 URL 동기화 효과가
  루트 경로를 캘린더 경로로 정규화한다. 색인 대상 URL 이 주소창에서 사라지므로 이 작업의 목적이 통째로
  무너진다. 랜딩이면 효과를 건너뛴다.
- **쿠키만 지워진 게스트가 막다른 길에 갇혔다.** 처음엔 "소개 화면을 보게 되지만 로그인으로 복귀 가능"
  이라고 감수하려 했는데, **실제로 눌러 보니 복귀가 안 됐다.** `_app` 이 "이전 데이터 불러오기 → 예"를
  띄워 주긴 하는데, 앱 셸이 서버에서 오지 않았으므로 눌러도 소개 화면에 그대로 머문다.
  → `Landing` 이 게스트 데이터를 발견하면 **동의 쿠키를 되살리고 한 번만 새로고침**한다
  (`takeaseat.guest-cookie-repaired` 세션 플래그로 쿠키가 안 붙는 환경의 무한 새로고침 차단).

### 코드리뷰에서 고친 것
- **랜딩 응답에 `Cache-Control: public, s-maxage=3600` 을 붙였다가 뺐다.** 모든 트래픽이 Cloudflare
  `tas-proxy` Worker 를 지나는데(횡단 규칙 6), 거기 HTML 캐시 규칙이 있으면 익명 소개 화면이 `/` 에
  캐시돼 **로그인 사용자에게까지 돌아간다.** Cloudflare 는 `Vary: Cookie` 를 캐시 키에 넣지 않아
  쿠키로 구분되지도 않는다. 여기서 CF 설정을 확인할 방법이 없고, 15KB 페이지를 캐시해 얻는 것보다
  오너 화면이 소개 페이지로 바뀌는 쪽이 훨씬 비싸다. 지금은 Next 기본값(`private, no-store`)을 쓴다.
- **익명이 `/month/2026/8` 같은 캘린더 URL 로 직접 들어오면 소개 화면이 뜬다.** `next.config.mjs` 가
  그 경로들을 `/` 로 rewrite 하므로 `landing` 판정이 그대로 적용된다. `robots.txt` 가 이 경로들을
  Disallow 하고 canonical 이 `/` 라 색인 문제는 없다. 기존엔 앱 셸 → `/about` 이었으니 동작 변화이지만,
  내용이 같고 리다이렉트가 사라진 것이라 그대로 둔다.
- **`/about` 을 삭제했다.** 루트가 같은 내용을 응답하게 된 순간 존재 이유가 사라졌다 — UI 어디서도
  링크되지 않고, 같은 내용을 두 URL 에 두면 크롤 예산이 갈린다(이 사이트의 문제가 바로 크롤 우선순위다).
  exempt 목록 4곳(`proxy.ts`, `_app.tsx` ×2, `LayoutComponent`)의 특례도 함께 사라졌다.
  - ⚠️ **그냥 지우면 무한 리다이렉트가 난다.** `_app` 가드가 B-3(동의 쿠키 O · 로컬 데이터 X)을 루트에서
    `/about` 으로 보내고 있어서, `/about` → `/` → 앱 셸 → 가드 → `/about` 으로 돈다. 404 로 지워도
    404 페이지가 5초 뒤 홈으로 가므로 느린 루프가 된다. **가드 목적지를 `/login` 으로 먼저 바꾼 뒤** 지웠다.
  - 기존 링크는 `next.config.mjs` 의 **307**(영구 아님 — 되돌릴 여지) 리다이렉트로 살린다.

### 리다이렉트 위험 점검 (전수)
새로 넣은 것이 **서버 307 하나**(`/about` → `/`)와 **클라이언트 새로고침 하나**(B-2 쿠키 복구)라
루프·체인을 실제로 돌려 확인했다.

| 점검 | 결과 |
|---|---|
| 크롤러(쿠키 없음)가 `/` 진입 | **리다이렉트 0회** · 200 — 색인 경로에 리다이렉트가 없다 |
| `/about` 체인 | 1홉 → `/` 200. `?ref=x` 쿼리 보존, `/about/sub` 는 404(기존과 동일) |
| `Location` 헤더 | **`/` 상대경로** — `x-forwarded-host` 를 위조해도 그대로. Cloudflare Worker 뒤에서 `run.app` 호스트가 새지 않는다 |
| 307 캐시 | 307 은 기본 캐시되지 않는다 — 되돌릴 때 브라우저에 박히지 않는다 |
| B-3 (쿠키O·데이터X) | `/login` 에서 정지 (16초 관찰, 이동 4회 후 증가 없음) |
| `/about` 직접 + 쿠키O·데이터X | `/login` 정지 (13초 관찰) |
| `/month/…` + 쿠키O·데이터X | `/login` 정지 |
| **쿠키가 차단된 환경 + 게스트 데이터 O** | 복구 새로고침 **1회 후 정지** — `takeaseat.guest-cookie-repaired` 세션 플래그가 재시도를 막는다 |

### robots.txt 점검에서 고친 것
루트 색인을 손본 김에 `robots.txt` 를 실제 라우팅과 대조했다.

- **`/menu` 가 Disallow 목록에서 빠져 있었다.** 모바일 설정 허브(로그인 전용)라 `/settings` 와 같은
  성격인데 크롤이 열려 있었다. 추가.
- **`/policies/:slug` 풀페이지가 `/terms`·`/privacy` 와 본문이 같은데 색인이 열려 있었다.**
  `robots.txt` 의 `Disallow: /api/` 는 rewrite 이전 경로라 이 URL 을 덮지 않는다.
  → `renderPolicyHtml` 에 **`<meta name="robots" content="noindex">`** 를 넣었다.
  **`robots.txt` 로 막지 않은 이유** — 이 URL 은 OAuth 검수에 제출되는 주소다. 크롤을 막으면
  검수 쪽 조회까지 영향을 줄 수 있어, 크롤은 열어 두고 색인만 뺀다(noindex 가 더 정확한 도구이기도 하다 —
  Disallow 는 URL 만 남긴 색인을 막지 못한다).
  앱 안의 `/terms`·`/privacy` 는 다른 렌더 경로라 영향이 없다(`renderPolicyHtml` 의 유일한 사용처는
  `pages/api/policies/[slug].ts`). 확인함 — `/terms` 는 canonical 그대로, `robots` 메타 0건.

### 예약 서브도메인 robots (`claude/booking-host-robots` → 이 브랜치에 머지)
> 위 robots 점검에서 "범위 밖"으로 뒀던 것. 지시로 별도 브랜치에서 작업해 합쳤다(PR 은 하나).

**문제** — `public/robots.txt` 로 두면 **예약 서브도메인도 같은 파일을 받는다.** `proxy.ts` 의
`handleBookingHost` 가 확장자 있는 경로를 그대로 통과시키기 때문이다(실제로 확인함).

| # | 어긋남 | 처리 |
|---|---|---|
| 1 | `Allow: /` 라 **예약 확인 링크(`/{slug}/r/{token}`)까지 색인 대상**. 토큰이 공개되면 고객 예약 내용이 색인될 수 있다 | 페이지에 `noindex` |
| 2 | `Disallow: /month`·`/login`·`/settings` 가 **매장 슬러그를 막는다**(예약 호스트는 루트 바로 아래가 슬러그) | 호스트별 robots |
| 3 | `Sitemap:` 이 다른 호스트를 가리키고, 예약 호스트의 `/sitemap.xml` 도 메인 URL 목록을 200 으로 준다 | 예약 호스트에서 404 |

**구현**
- `client/pages/robots.txt.tsx` **(신규)** — `public/robots.txt` 를 지우고 라우트로 옮겼다
  (정적 파일이 라우트보다 먼저 서비스되므로 둘을 같이 둘 수 없다). `isBookingHost` 로 갈라
  메인/예약용 본문을 준다. 호스트 판정은 기존 단일 소스(`features/booking/routing.ts`)를 그대로 쓴다.
- `client/pages/sitemap.xml.tsx` — 예약 호스트면 `notFound`.
- `client/components/ui/SeoHead.tsx` — `noindex` prop 추가. `maintenance.tsx` 가 따로 들고 있던
  raw `<Head><meta robots></Head>` 도 이걸로 흡수했다(중복 제거).
- `client/pages/book/[slug]/r/[token].tsx` — 세 분기 전부 `noindex`.

**설계 판단 두 가지**
- **토큰 페이지를 `robots.txt` 로 막지 않는다.** 크롤을 막으면 크롤러가 `noindex` 를 읽지 못해
  오히려 URL 만 남은 색인이 생긴다. 크롤은 열고 색인만 뺀다.
- **`noindex` 는 로딩 분기에도 넣었다.** 예약을 클라이언트에서 받아오므로 **로딩 상태가 곧 서버 HTML**
  이다. 거기 빠지면 JS 를 실행하지 않는 크롤러는 태그를 못 본다. (처음엔 빠뜨렸고, 서버 HTML 을
  직접 받아 보고 발견했다.)
- 매장 예약 페이지(`/{slug}`) 자체는 **색인을 열어 뒀다** — 오너가 공개 예약을 켜서 만든 URL 이고
  매장 노출에 도움이 된다. 닫으려면 `BOOKING_ROBOTS` 한 줄이다.

**검증** (`NEXT_PUBLIC_BOOKING_HOST` 로 예약 호스트를 로컬 재현)

| 요청 | 결과 |
|---|---|
| 메인 `/robots.txt` | 기존 규칙 그대로 + `/menu` · `Sitemap:` 메인 |
| 예약 `/robots.txt` | `Allow: /` + `Disallow: /api/` 만 — 슬러그를 막는 규칙 없음 |
| 메인 `/sitemap.xml` | 200 |
| 예약 `/sitemap.xml` | **404** |
| 예약 `/{slug}/r/{token}` **서버 HTML** | `<meta name="robots" content="noindex">` |
| 예약 `/{slug}` 서버 HTML | robots 메타 0건(색인 허용, 의도) |
| `/maintenance` | `noindex` 유지(리팩토링 회귀 없음) |

### 5-1 리팩토링 (`/simplify`) — 뒤늦게 채움
> 업무 절차 5-1 을 두 번 다 건너뛰었다가 지적받고 돌렸다. CI 가 검사하지 않는 단계라 아무것도 못 잡았다.

- **재사용** — `resolveRequestHost(req.headers['x-forwarded-host'] as string | undefined, …)` 가
  SSR **4곳**에 복제돼 있었고 매번 같은 캐스팅을 했다. `resolveHostFromHeaders` 로 묶었다.
  캐스팅으로 덮고 있던 `string[]` 케이스도 실제로 처리한다.
- **단순화** — `pages/index.tsx` 미인증 분기가 `landing` 한 필드만 다른 반환 블록 둘이었다 → `landing: !isGuest`.
- **구현 깊이** — `LayoutComponent` 의 "랜딩이면 탈출" 특례를 `isCalPath` 판정에 녹였다.
  실제 규칙은 "루트 소개 화면은 캘린더 경로가 아니다" 이지 "여기서만 빠져나간다" 가 아니다.
- **군더더기** — `_app.tsx` 의 `(pageProps as {landing?: boolean})` 캐스팅 제거(`pageProps` 는 `any`).

**테스트 부채도 함께 갚았다** — `features/booking/routing.ts` 는 순수 모듈인데 **테스트가 0건**이었다.
이번 변경으로 호스트 판정이 robots·sitemap 분기의 핵심이 됐으므로 24건을 채웠다(총 147건).
변이 3종(우선순위 뒤집기 · 콤마 처리 제거 · 배열 처리 되돌리기)을 주입해 **4건이 실패**하는 것을 확인했다.

### 6-1 `develop` 통합 테스트
`origin/develop` 에 `origin/main` 을 먼저 받아 최신화한 뒤 이 브랜치를 머지했다. **충돌 없음**,
타입체크·테스트 147건·빌드 통과.

⚠️ 다만 **지금 `develop` 은 미출시분을 하나도 갖고 있지 않다** — `git diff origin/main origin/develop`
가 보여주는 차이는 develop 이 main 보다 **뒤처진** 것뿐이고, 머지 결과 트리는 이 브랜치와
**바이트 단위로 동일**했다(`git diff <feature> develop` 이 빈 출력). 즉 이번엔 통합으로 새로 검증된
조합이 없다. 부딪힐 다른 진행 건이 없다는 뜻이므로 통과로 본다. `develop` 브랜치는 **푸시하지 않았다**
(지정 브랜치 외 푸시 금지 — 필요하면 말해 달라).

### 같은 클래스 (이번 범위 밖 · 기존 결함)
- **스토리지 접근이 예외를 던지는 브라우저에서는 페이지가 죽는다.** `localStorage`/`sessionStorage`
  getter 가 `SecurityError` 를 던지면(차단 설정·일부 임베드 환경) `hasGuestData()`·
  `getGuestTermsVersion()` 이 그대로 터져 Next 클라이언트 예외 화면(본문 127자)이 뜬다.
  **`origin/main` 에서 동일하게 재현된다** — `/` 도 `/about` 도 똑같이 죽었다. 이번 변경으로
  나빠지지 않았고(루프도 아니다), 고치려면 `features/local-db/storage.ts` 의 접근자를 전부
  방어적으로 바꿔야 해 범위가 커진다. 별건으로 둔다.

### 리스크 / 감수한 것
- 쿠키 복구 경로는 **게스트 동의 버전이 localStorage 에 남아 있을 때만** 돈다. 동의 기록까지 지운
  경우는 소개 화면에 머물고 `/login` → `/consent` 로 다시 밟아야 한다(없는 동의를 만들어 낼 수는 없다).
- **`/about` 은 계속 200** 이다(기존 링크 보존). canonical 로 `/` 에 통합한다. 되돌리기 쉬운 선택이며,
  영구 리다이렉트(301)는 캐시가 남아 되돌리기 어려워 쓰지 않는다(`/book` 307 유지와 같은 판단).
- 색인 자체는 이 변경만으로 보장되지 않는다. **비코드 작업이 따로 필요**하다 — GSC 사이트맵 제출 확인,
  URL 검사 → 색인 생성 요청, 외부 링크 확보.

### 검증
- `next build`·`tsc --noEmit` 통과, `pnpm test` 123건 통과, `test:required` 통과.
  eslint 는 변경 파일 기준 **baseline(`origin/main`)과 동일**(7 errors·4 warnings, 전부 기존 것, 신규 0).
- 프로덕션 빌드를 띄워 실제 응답 확인:

| 요청 | 결과 |
|---|---|
| 익명 `/` | 200 · `<title>TAS \| 예약·고객 관리</title>` · description · `canonical https://takeaseat.co.kr/` · 소개 본문(h2 4개·CTA) SSR |
| 게스트 쿠키 `/` | 앱 셸(랜딩 아님) · `Cache-Control: private, no-store` |
| 익명 `/month/2026/8` | 소개 화면(next.config 가 `/` 로 rewrite) · canonical `/` |
| `/about` | 200 · canonical `https://takeaseat.co.kr/` |
| `/sitemap.xml` | `/`·`/terms`·`/privacy` |

- 헤드리스 Chromium 으로 하이드레이션 이후까지 확인:

| 시나리오 | 결과 |
|---|---|
| 익명 첫 방문 | `/` 에 머묾 · 리다이렉트 0 · 부팅 오버레이 없음 · 소개 화면 |
| 게스트(쿠키+데이터) | 캘린더(`/month/2026/8`) 진입 — 회귀 없음 |
| 게스트(쿠키만·데이터 없음) | `/login` — `/about` 삭제에 맞춰 목적지 변경 |
| 구 링크 `/about` 직접 진입 | 307 → `/` 소개 화면 |
| 게스트(쿠키 삭제·데이터 보유) | 쿠키 복구 후 새로고침 → 캘린더 진입 |

- **로그인 사용자 경로도 실제로 구동해 확인했다.** 로컬 Postgres 임시 클러스터(`127.0.0.1:55432`,
  `takeaseat_verify`)에 마이그레이션·시드를 넣고 오너 멤버십을 만든 뒤, 실제 세션 쿠키로 루트를 요청했다.

| 확인 | 결과 |
|---|---|
| SSR 페이로드 | `storageMode:"remote"` · 예약 57건 · 고객 12건 · `landing` 없음 |
| 응답 헤더 | `Cache-Control: private, no-cache, no-store` |
| 하이드레이션 후 | 캘린더(`/month/2026/8`) · 앱 셸(aside) 있음 · 소개 CTA 0 |

  **`origin/main` 대조군과 결과가 문자 단위로 같다**(최종 URL·aside·title·본문 길이 495자 동일).
  같은 대조군에서 **익명 경로는 기존 증상이 재현됐다** — `/` → `/month/2026/8` → `/about` 로
  JS 리다이렉트 2회를 거쳐 루트를 떠난다. 브랜치에서는 `/` 에 머문다.

---

## 완료 — 고객 병합 제안 그룹 규칙 재정의 (`feature/customer-merge-masked-rule`)

> 마스킹 이름(`김*수`) 병합 제안이 서로 다른 사람을 한 덩어리로 묶던 문제를 규칙 차원에서 고쳤다.
> UI 시안을 다듬는 대신 그룹 규칙을 바꾸자 체크박스가 통째로 사라졌다.

### 배경
- 제안 그룹을 **전이 병합**으로 만들었다. `김민수(A) ↔ 김*수 ↔ 김민수(B)` 처럼 마스킹 고객이
  다리 역할을 해서 실명 고객끼리도 한 그룹이 됐다. 전화번호가 다르면 **다른 사람일 수 있는데**
  병합하면 예약·적립금이 섞인다.
- 같은 이유로 `김민수` + `김진수` + `김*수` 가 한 카드에 떴다. `김*수` 가 누구인지 알 수 없는데
  제안을 띄우니 오너가 판단할 근거가 없다.
- 모달에 체크박스(합칠 대상)와 라디오(기준)가 동시에 있어 무엇을 고르는지 헷갈렸다.
  카드 전체가 클릭 영역이라 예약 카드를 보려다 기준이 바뀌기도 했다.

### 규칙
그룹 하나에 **마스킹 고객은 정확히 1명**, 나머지는 그와 이름 패턴이 맞는 실명 고객이다.
마스킹끼리는 묶지 않는다.

| 고객 | 제안 | 이유 |
|---|---|---|
| `김민수` + `김*수` | 1건 | 후보 1명 — 확인만 |
| `김민수`(A) + `김민수`(B) + `김*수` | 1건 (후보 2명) | 실명 이름이 1종이라 모호하지 않다. 누구인지는 라디오로 고른다 |
| `김민수` + `김민*` + `김*수` | **2건** | 마스킹 2명 → 각각 별도 제안. 기존 큐가 순차로 띄운다 |
| `김민수` + `김진수` + `김*수` | 0건 | 실명 이름 2종 — 판정 불가 |
| `김민*` + `김*수` | 0건 | 실명 후보 없음 |

### 구현
- `client/features/customers/merge-suggestion.ts` **(신규 순수 모듈)** — `detectMergeGroups`,
  `isMaskedName`, `isMaskedNameMatch`, `buildMergeGroupKey`. 그룹 키는 기존 형식(그룹 전체 ID
  오름차순 join)을 유지해 `customer-merge-reviewed` 기록이 되살아나지 않게 했다.
- `client/features/customers/merge-suggestion.test.ts` **(신규, 14건)** — 위 표의 다섯 조합을 전부 고정.
- `client/hooks/useCustomerMergeSuggestion.ts` — 전이 병합 삭제. `MergeSuggestion`이
  `{masked, candidates, targetId}` 로 바뀌었다. 병합 시 `sourceIds`는 **언제나 마스킹 고객 1명**이라
  실명 고객끼리는 어떤 경우에도 합쳐지지 않는다. `selectTarget`은 후보가 전부 실명이므로
  연락처 보유 → 오래된 단골 순으로 단순화.
- `client/components/modals/CustomerMergeSuggestionModal.tsx` — **체크박스 제거**.
  마스킹 고객 카드 ↓ `병합 기준 고객` 구획으로 나누고, 후보가 2명 이상일 때만 라디오를 띄운다
  (그때 제목은 `병합 기준 고객 선택`). **위 카드에는 구획 제목을 두지 않는다** — 헤더가 이미 그 고객을
  지목하고 화살표가 방향을 말한다. `삭제` 같은 말은 레코드 기준의 표현이라 사람을 가리킬 때 과하게 읽힌다.
  **클릭 영역은 라디오와 그 이름까지**(`StyledChoiceLabel`).
  배지는 구획 제목과 라디오가 이미 같은 말을 하므로 두지 않는다.
  예약·적립금·첫방문·메모태그는 **한 줄로 압축**(`StyledMetaLine`, 항목 사이 가운뎃점) — 항목마다
  줄을 차지하면 390px에서 두 번째 후보가 화면 밖으로 밀린다. 태그 앞에는 가운뎃점을 두지 않는다
  (줄바꿈 시 점만 홀로 남는다). **예약 카드는 공통 `ReservationInfoCard`를 그대로 쓴다.**

### 코드리뷰에서 고친 것
- **큐의 다음 제안이 감지 시점 스냅샷을 들고 있었다.** `merge()` 는 `setCustomerMap` 으로 스토어만
  갱신하고 `suggestions` 는 다시 만들지 않는다. 예약 건수는 살아있는 `reservationMap` 으로 계산되므로
  **한 카드 안에서 예약 건수만 갱신되고 적립금·첫방문은 옛 값**인 상태가 됐다. 후보를 공유하는 제안이
  연달아 뜨는 것이 새 규칙에선 정상 흐름(`김민수 + 김민* + 김*수` → 2건)이라 이 어긋남이 상시가 된다.
  `currentSuggestion` 을 `useMemo` 로 감싸 매 렌더에 `customerMap` 에서 다시 읽는다.
- **`index.md` 도메인 모델 표 누락.** 고객 병합 섹션과 훅 표만 고치고 `client/features/` 표를 빠뜨렸다.
- **키 호환성 서술 과장.** 2인 그룹은 기록이 승계되지만 한 그룹이 둘로 갈리는 경우
  (`1-2-3` → `1-2`/`1-3`)는 승계되지 않아 이미 건너뛴 제안이 한 번 다시 뜬다. 주석·테스트명을 실제에 맞췄다.

### /simplify 에서 고친 것
- **카드마다 전체 예약을 두 번씩 훑었다.** `countReservations` + `getLastReservation` 이 각각
  `reservationMap` 전체를 순회해, 카드 3장이면 렌더 한 번에 6회 전수 순회였고 라디오를 누를 때마다
  다시 치렀다. `summarizeCustomerReservations`(한 번 훑어 고객별 건수·최근 예약)로 합치고
  모달은 `useMemo` 로 한 번만 계산한다. 감지 단계도 그룹마다 훑던 것을 한 번으로 줄였다.
- **순수 함수가 훅 안에 묶여 테스트를 못 받고 있었다.** 기준 선정(`selectMergeTarget`)과 예약 집계를
  `features/customers/merge-suggestion.ts` 로 옮겼다. 모달이 훅에서 유틸(`countReservations`)을
  import 하던 이상한 의존도 사라졌다. 테스트 8건 추가(총 22건) — 연락처 우선·오래된 단골·
  예약 없는 고객·공백 연락처 등 갈림길을 전부 고정.
- **의미 없는 래퍼 정리.** 예약 카드를 감싸던 빈 `<div>` 를 프래그먼트로, 라디오 유무로 갈리던
  이름 마크업 중복을 `StyledChoiceLabel` 한 곳으로 합쳤다(`as` + `$interactive`).

**넘긴 것** — `components/address/AddressContent.tsx:97` 에 기준 고객 선정 로직이 한 벌 더 있다
(고객 목록에서 수동 병합할 때). 규칙이 달라(연락처 우선 단계 없음) 합치면 동작이 바뀌고,
이 PR 범위 밖 화면을 건드리게 된다. 별건으로 둔다.

### 같은 클래스 (이번 범위 밖)
- ~~`restoreConflictsFromPairs` 가 localStorage 에 박제된 `Reservation` 을 그대로 되돌려준다~~
  → 해결(`fix/conflict-pairs-stale-snapshot`). 로드된 예약은 `reservationMap` 의 현재 값으로 갱신하고,
  미로드 예약만 스냅샷을 폴백으로 남긴다. 구현은 `useNaverBookingSync.ts` 안에 있다
  (같은 이름의 `naverSyncConflictStorage.ts` 는 **아무 데서도 import 되지 않던 죽은 파일**이라 삭제했다).

### 남은 것 / 알려진 한계
- **동명이인이 실제로 다른 사람인 경우는 이름만으로 못 거른다.** 후보 2명을 띄우고 오너가 고르게
  하는 것이 현재 답이다. 기존 그룹핑도 이름만 봤으므로 새로 생긴 한계는 아니다.

### 검증
- 타입체크·eslint·`next build` 통과, 단위 테스트 99건 통과(신규 14건 포함).
- 헤드리스 브라우저로 위 표의 네 조합을 실제 구동해 확인:
  후보 1명(컨트롤 없음) / 동명이인 2명(라디오) / 이름 2종(제안 없음) / 마스킹 2명(건너뛰기로 두 번째 카드).
  390px 모바일 폭 포함 — 한 줄 압축 후 후보 2명이 모두 한 화면에 들어온다.
- 클릭 영역 실측: 카드 여백·전화번호·상세 행·하단 여백을 눌러도 기준이 바뀌지 않고,
  라디오 라벨과 방향키만 바뀐다. 예약 카드 클릭은 `예약 상세`를 열고 기준은 유지.
- 병합 요청 본문 확인: `{"sourceIds":[3],"targetId":2}` — 마스킹 1명만 source.

---

## 진행 중 — 중복예약이 다른 관리자에게 계속 뜨는 문제 (`feature/conflict-resolution-sync`)

### 증상
중복예약을 한 관리자가 **예약 시간 변경 없이 메모를 남기며 처리**했는데,
초대코드로 합류한 다른 관리자에게는 같은 중복예약이 계속 떴다.

### 원인
충돌 "처리 완료"가 **브라우저에만** 남는다.

| 저장소 | 위치 | 내용 |
|---|---|---|
| `sync-notifications` | `calendarStore.ts` | `conflictStatus: 'confirmed'` ← 처리 완료 표시가 여기 |
| `naver-sync-active-conflicts` | `useNaverBookingSync.ts` | 미해결 충돌쌍 |
| `naver-sync-deferred-conflicts` | `useNaverBookingSync.ts` | 나중에 보기 |

서버에 `ConflictResolution` 테이블과 `/api/conflict-resolution` 이 **이미 있었는데도** 안 쓰였다.
1. GET 이 `isActive = canUseSync && gmailConnected` 에 묶여 **Gmail 연동이 꺼져 있으면 호출조차 안 됨.**
   반면 감지는 `role === 'owner'` 만 보고 계속 돈다 — **감지는 하는데 해소 정보는 못 받는 비대칭**이 버그의 본체.
2. 받아온 값을 사유·메모 **표시에만** 쓰고, 충돌 억제(`confirmedKeys`)는 로컬 알림만 봤다.
3. POST 가 `if (trimmedReason)` 로 감싸여 있어 **사유 없이 확인하면 서버에 아무 기록도 안 남았다**
   (사유는 모달에서 "(선택)" 항목이다). 서버도 빈 사유를 400으로 거부했다.

### 구현
- `server/api/conflict-resolution.ts` — 빈 사유 허용(빈 문자열 저장). `reason` 은 non-null 컬럼이라
  **마이그레이션 불필요**.
- `client/hooks/useNaverBookingSync.ts`
  - 해결기록 GET 을 `gmailConnected` 게이트에서 떼어내 **감지와 같은 조건**(`role === 'owner'`)으로.
  - 감지 effect 는 `resolutionsLoaded` 이후에 돈다 — 안 그러면 이미 처리된 충돌이 잠깐 떴다 사라진다.
  - `confirmedKeys` = **로컬 confirmed ∪ 서버 기록**.
  - 서버 기록이 있는데 로컬에 미확인으로 남은 알림은 confirmed 로 내린다(알림 벨 배지 정리).
  - 사유가 비어도 처리 사실을 POST 한다.
- GET 실패 시에는 감지를 **막지 않는다.** 막으면 충돌을 아예 못 보게 되는데, 그건
  "이미 처리된 걸 또 보는 것"보다 나쁘다.

### 코드리뷰에서 고친 것
- **처리 기록 POST 실패를 조용히 삼키고 있었다.** 이 요청이 곧 "다른 관리자에게 다시 뜨지 않게 하는"
  경로인데 `.catch(() => {})` 였다. 실패하면 내 화면에서만 처리된 것처럼 보이고 증상이 그대로 재현된다.
  응답 상태까지 확인해 토스트로 알린다(`병합 실패`를 표면화한 `useCustomerMergeSuggestion` 과 같은 결).
  GET 실패는 그대로 조용히 둔다 — 로드마다 토스트가 뜨면 소음이고, 실패해도 옛 동작으로 퇴행할 뿐이다.
- `confirmedKeys` 를 `Set<string | undefined>` 대신 `flatMap` 으로 좁혀 `Set<string>` 으로.
- 감지 effect 본문이 **세션당 1회만 돈다**는 사실을 주석으로 명시. 의존성에 `resolvedKeys` 등이
  있어도 ref 가드에 걸려 재실행되지 않는다 — 다른 관리자가 방금 처리한 건은 새로고침해야 반영된다.

### 검증
- 타입체크·eslint(경고 4건은 변경 전과 동일, 신규 0)·`next build`·단위 테스트 85건 통과.
- **헤드리스 브라우저로 실제 클라이언트 경로를 구동해 확인**(`/api/auth/session`·`/api/store`·
  `/api/reservations` 등을 가로채 오너 세션 + 겹치는 예약 2건을 만든 하네스). 같은 담당자·같은 날
  14:00~15:30 과 15:00~16:00 → `conflictKey "1-2"`.

| 시나리오 | 수정 전 | 수정 후 |
|---|---|---|
| A. 서버에 기록 없음 (Gmail 연동 꺼짐) | GET 호출 **안 됨** · 충돌 뜸 | GET 호출됨 · 충돌 뜸(정상) |
| B. 다른 관리자가 이미 처리 | **충돌 그대로 뜸** ← 보고된 증상 | 알림 0건 · 저장쌍 0건 · 모달 안 뜸 |
| C. 사유 없이 확인 | POST **없음** | `{"conflictKey":"1-2","reason":""}` |

  수정 전 코드(`origin/main`)로 되돌려 같은 하네스를 돌린 **컨트롤에서 증상이 재현**됐다 —
  하네스가 구분력이 있음을 확인한 뒤 결과를 받았다.
- 다만 **실제 계정 2개로 도는 서버 왕복은 여기서 못 한다**(DB·세션 필요). 위 검증은 클라이언트
  판단 로직과 요청 본문까지이고, 서버 저장·조회는 배포 후 확인이 필요하다.

### 남은 것 / 같은 클래스 (범위 밖)
- `client/store/calendarStoreHelpers.ts` 의 서버 반영 경로 5곳(`/api/customers` POST, `/api/store` PATCH 등)이
  모두 `.catch(() => {})` 다. "로컬은 됐다고 보는데 서버는 모른다"는 **이번 버그와 같은 클래스**다.
  한 번에 손대면 범위가 커져 별건으로 둔다.
- ~~`restoreConflictsFromPairs` 가 박제된 `Reservation` 을 그대로 되돌려준다~~
  → 해결(`fix/conflict-pairs-stale-snapshot`).

---

## 미확인 — 로딩 화면에 걸어 다니는 공룡 (구현·검증 완료, 실기기 확인만 남음)

> 다른 저장소(`clipnote`)에 있는 로딩용 공룡을 TAS로 가져와, **로딩 중인 모든 화면**에 띄운다.
>
> **구현·자동 검증은 끝났다** — 빌드·타입체크·eslint·단위 테스트 52건 통과, 헤드리스 브라우저로
> 부팅 오버레이에서 CSS→JS 인수인계와 네 면 걷기·코너 도약 실측(아래 검증 결과). 남은 것:
> **Safari·iOS 실기기 확인**(`steps()` 스프라이트 전환·`scaleX(-1)` 뒤집기)과, 라우트 전환
> 오버레이(300ms 지연 후 노출)에서의 체감.

### 배경
`clipnote`(및 `clipnote-ios`)에는 로딩 동안 화면 테두리를 걸어 다니는 도트 공룡이 있다.
TAS의 로딩 화면은 지금 회전 스피너 + 문구뿐이라 같은 장면을 여기에도 둔다.

### 범위
- **붙이는 곳은 `LoadingOverlay` 한 곳.** 화면을 덮는 로딩은 전부 이 컴포넌트를 지나간다 —
  부팅(`_app.tsx` `isBooting`), 라우트 전환(`_app.tsx` `RouteLoading`), `/login`, `/consent`(2곳),
  `StoreSwitcher`. 여기 한 번 붙이면 **6곳**이 모두 덮인다. 화면마다 따로 넣지 않는다.
- **부분 로딩은 범위 밖.** 오버레이를 경유하지 않는 로딩 표시가 4곳 있다 —
  `GuestMigrationLayer`(`Spinner` 직접), `BookingRequestNotification`·`SNSLinkingSection`·
  `inquiry`(인라인 "불러오는 중" 행). 목록 행·패널 안의 표시라 **창 테두리를 도는 공룡을 넣는 건
  맞지 않는다.** 의도적으로 제외한다.
- 기존 `Spinner`는 **그대로 둔다.** 공룡은 장식이고 진행 표시는 스피너·문구가 계속 맡는다.

### 구현
- `client/public/dino-run.png` — 4프레임 47×45 스프라이트(clipnote/앱과 동일 파일).
- `client/components/ui/RunningDino.tsx` **(신규 컴포넌트 — 사유는 아래)**
  - 창을 상자로 삼아 네 면을 걷는다. 좌표는 `requestAnimationFrame` + DOM 직접 조작
    (초당 60회 리렌더 방지). 코너는 도약으로 돌고, 프레임은 시간이 아니라 걸은 거리로 넘긴다.
  - **JS가 붙기 전에도 보이게 한다.** 부팅 오버레이는 하이드레이션 전에도 화면에 있다.
    styled-components `keyframes`로 바닥 왕복을 기본 동작으로 깔고, effect가 뜨면
    `animation: none`으로 끄고 네 면 걷기를 이어받는다(실행 중 CSS 애니메이션이
    인라인 `transform`보다 우선하므로 반드시 꺼야 한다).
  - `prefers-reduced-motion: reduce`면 세워만 두고 걷지 않는다. `aria-hidden` + 클릭 통과.
- `client/components/ui/LoadingOverlay.tsx` — `<RunningDino />` 한 줄 추가.

### 신규 컴포넌트 사유 (Front-End Standards)
기존 재사용 대상이 없다. `Spinner`는 회전 원형 하나로 스프라이트 시트·좌표 애니메이션을
표현할 수 없고, 성격도 다르다(스피너=진행 표시, 공룡=대기 시간 장식). 오버레이 본문에
인라인으로 넣으면 `LoadingOverlay`가 200줄짜리 좌표 계산을 떠안는다.

### 영향 파일
`client/components/ui/RunningDino.tsx`(신규), `client/components/ui/LoadingOverlay.tsx`,
`client/public/dino-run.png`(신규 에셋).

### 검증 결과 (프로덕션 빌드 + 헤드리스 Chromium)
세션 응답을 붙잡아 부팅 오버레이를 유지시킨 상태에서 스프라이트 좌표를 샘플링했다.

| 시점 | 관측 | 뜻 |
|---|---|---|
| 0ms | `(0, 666)` 인라인 transform 없음 | 하이드레이션 전 — **CSS 바닥 왕복**이 돌고 있다 |
| 276~1027ms | `translate(1065px, 150→33px) rotate(270deg)` | JS 인수인계 후 오른쪽 벽을 타고 올라감 |
| 1277ms | `rotate(262.8deg)` | 코너 도약 중(각도 보간) |
| 1527ms~ | `translate(1057→982px, 0px) rotate(180deg)` | 천장을 거꾸로 매달려 왼쪽으로 |

빌드·`tsc --noEmit`·eslint(변경 파일)·`pnpm test`(52건)·`test:required` 게이트 전부 통과.

### 리스크 / 남는 것
- **Safari·iOS 미확인.** `steps()` 스프라이트 전환, `scaleX(-1)` 뒤집기, `image-rendering:
  pixelated`는 표준이지만 헤드리스 Chromium 하나로만 봤다.
- 오버레이는 `backdrop="dim"`(반투명)일 때 뒤 화면이 비친다 — 공룡이 콘텐츠와 겹쳐도
  `pointer-events: none`이라 조작을 막지는 않는다.
- 라우트 전환 오버레이는 300ms 지연 후에 뜬다(`_app.tsx`). 짧은 이동에서는 공룡도 안 뜬다 —
  의도된 동작이다.
- 순수 로직(좌표 계산)이 컴포넌트 파일 안에 있다. `client/features/**`가 아니라 단위 테스트
  의무 대상은 아니지만(`test:required` 게이트도 "변경 없음" 판정), 나중에 옮길 여지는 있다.

---

## ~~미확인 — 현재시각 바 화면 확인 (PR #197 후속)~~ → 확인 완료

- 화면으로 확인했다. **위치 계산은 맞다** — 16:58 에 열어 바가 오후 5시 눈금에 놓이는 것을 확인.
  (색은 빨강이 아니라 주황 `--orange-color` 였다.)
- 대신 다른 문제가 드러났다: **자동 스크롤이 없어** 오후에 열면 바가 화면 한참 아래(상단에서 1758px,
  스크롤러 높이 861px)에 있어 매번 손으로 내려야 했다. → **PR #213 (v0.52.0) 에서 처리 완료.**
  오늘이면 마운트 시 바를 화면 위쪽(`scroll-margin-top: 72px`)에 놓는다. 일별·주별·3일 공통.
  최초 1회만 — 30초마다 도는 `now` 갱신에 스크롤을 물리면 다른 시간대를 보는 중에도 끌려온다.

## 미확인 — 담당자관리 카드 실기기/화면 확인 (PR #186 후속)

> 구현·자동 검증은 PR #186에서 끝났다(빌드·타입·단위 테스트 11건 + 변이 검사). 화면을 직접 띄워본 확인만 남았다.

- **설정 > 담당자관리 실제 구동** — 읽기 모드에 빈 입력칸 0개 / 근무시간 요약 문구가 7행과 일치 / 편집 모드 다국어 3칸 등폭.

## 다가오는 작업 — 고객 예약 페이지 접근성 잔여분 (PR #188 후속)

> PR #188에서 지시로 보류하거나 제 손으로 못 끝낸 것들. 본 작업 기록은 git 히스토리(`git log -p -- plan.md`).

- **단계 제목 `strong` → `h2`** (`book/[slug].tsx`의 `StyledSectionLabel`, 5곳). 페이지에 `h1` 하나뿐이라 스크린리더 heading 탐색이 무용지물이다. `styled.strong` → `styled.h2` **한 글자**이고 양쪽 다 기본 스타일을 덮어써 **시각 변화 0**. "태그 변경건 제외" 지시로 보류됨.
- **`BookingPickers.tsx`의 `i { }` 태그 셀렉터** (`SlotLegend`). CLAUDE.md Front-End Standards의 "태그 셀렉터 금지" 위반. 위 건과 같은 성격이라 함께 보류됨.
- **en/ja/zh 검증 문구 3종 원어민 검수** (`nameRequired`/`telRequired`/`telInvalid`). 내가 작성한 것이라 기존 문구 톤과 맞는지 미확인.
- **iOS Safari 실기기 확인.** 제출 검증 실패 시 `scrollIntoView` + `focus()`가 소프트 키보드를 띄우는데, 스무스 스크롤 진행 중 뷰포트가 바뀌면 최종 위치가 어긋날 수 있다. Chromium으로는 재현 불가. `:empty` 라이브 리전의 Safari/Firefox 동작도 미확인(최악은 16px 여백, 기능 영향 없음).


## 진행 중 — 업종별 라벨 시스템 (매장관리 직종 표시·수정 + 담당자/서비스 문구 전환)

> 매장 관리에 직종(shopType) 표시·수정 추가, 직종에 맞게 "담당자"·"서비스" 문구가 화면에 반영되게.

### 진행 현황 (2026-06-29 갱신)
- ✅ **Phase A(핵심)**: `features/store-settings/labels.ts`(category 매핑·`getStoreLabels`·`sanitizeShopType`) + `hooks/useStoreLabels.ts` 구현. aside 메뉴·담당자/서비스 관리·예약 폼·캘린더 적용. 업종 확장(beauty/food/medical/fitness/class/pet/repair/space/counsel/etc) 반영 — 라벨 표는 index.md 참조.
- 🔶 **Phase B(확장)**: 매출·모달까지 `useStoreLabels` 적용 완료(18개 파일). **온보딩(`OnboardingStep3`)만 '담당자' 하드코딩으로 남음** — 여기만 정리하면 종료.
- 미결(이월): "시술"→"서비스" 명칭 통일 여부 — 현재 라벨 시스템이 beauty service 라벨을 '서비스'로 노출하므로 사실상 흡수. 별도 전수 치환은 불필요로 판단(필요 시 재검토).

### 설계 결정 (요약)
- 라벨은 **category 기준**. 같은 category 내 세부업종 다중 허용, **cross-category 비허용**. 다중 업종(콤마) 시 첫 업종(primary)의 category로 라벨 결정.
- 라벨 주입: `getStoreLabels(shopType) → {assignee, service}` + `useStoreLabels()` 훅(calendarStore의 shopType 구독). 합성문구는 템플릿(`${labels.assignee} 관리`).
- **제외(영구)**: 약관/개인정보/DPA/about/maintenance의 "서비스"(앱 명칭). PageHero 영문 eyebrow(ASSIGNEE/SERVICE)는 유지.

### 리스크
- 약관 등 "서비스" 오치환 → 라벨 대상만 선별 치환(전수 find-replace 금지).
- 음식점은 라벨만으론 부족(인원수·테이블 자원·회전시간은 별도 트랙) — 이번 범위는 **라벨/직종 표시까지만**.

---

## 다가오는 작업 — 읽기 과부하/페이징(③) + 매출 서버화(A)

> 설계 상세: [docs/reading-overload-pagination.md](docs/reading-overload-pagination.md).

### 트리거 (재산정 2026-06-23)
- 6/1~6/23(23일) 예약 ~60건 ≈ **월 ~80~100건+**(월말 전). **네이버 예약 API 연동 추가 예정** → 유입 가속.
- 러프: **3~4개월 → 누적 수백 건**(B 트리거 "미래 예약 수백+" 도달), **~1년 → 수천**. ReservationHistory는 더 빠름.
- → 무기한 보류 아님. **몇 달 내** 현실화.

### 순서
1. ~~**B-1 공통 로직 추출**~~ — **완료**. `calendarStoreServiceHelpers.ts`에 인라인이던 `minutesBetween`·수동판정(`isPriceManual`/`isDurationManual`)을 `features/services/model.ts`로 이동(무동작 변경, `export *`로 자동 재export, 서버 import 가능).
2. **네이버 연동 마일스톤에 결합**:
   - `naver-booking-sync.ts:88` 매 폴링 전체예약 풀스캔 **bound**(연동 시 그 파일 만지므로 같이) — 인덱스+범위/증분.
   - **A(매출 집계 서버화)** 를 이 마일스톤으로 끌어와 착수(연동으로 데이터 곧 늘어 명분 생김). A 스텝은 docs "A" 섹션 참조.
3. **B-3 페이징 / B-2 updateService 서버화 / B-4 고객 페이징**: 누적 수백~수천 신호 시(몇 달 내 예상). A가 선결로 먼저 돼 있게.

### A 주의 (착수 시)
- 원격 전용 + local(`shouldUseLocalDb`)은 클라 계산 유지(모드 분기). 서버는 revenue.ts **순수함수 재사용**(query→`dbReservationToFrontend`→`groupByDate`→동일 함수 호출, 재구현 X).
- 예외: `getRevenueInsights` 신규/재방문은 범위 밖 이력 필요 → stored `Customer.firstVisitDate` 사용.
- 회귀=매출 오표시 → 클라==서버 합계 일치 검증.

## 의존성 보안 패치 스윕 (#85)

### 요구사항
- Dependabot 취약점 9건(high 8, moderate 1) 대응. 알림 목록 조회 불가 → **블라인드 패치 스윕**.

### 구현 방침
- `pnpm update`로 semver 범위 내 최신 패치 반영(transitive 완화 포함), pin된 `next` 등은 패치 범프 검토.
- **제외**: `xlsx@0.18.5`(npm 패치본 없음, export-only 수용 리스크 — `revenue-export.ts` 문서화), `next-auth`(beta)·`react`(pin) major/beta 범프.

### 영향 파일
- `client/package.json`, `pnpm-lock.yaml`

### 검증
- `pnpm build`(prisma generate + next build) + 타입체크 그린 = 회귀 없음.

### 완료 조건
- 빌드 그린, 안전 범위 취약 의존성 패치 갱신. 남은 알림(xlsx)은 수용 리스크로 명시.


---

## 진행 중 — 매출 추이 차트를 SVG 라인 → CSS 세로 막대로 (`claude/revenue-app-bar-chart-607spf`)

### 배경
설정 > 매출의 "기간별 매출 추이"만 **SVG 라인 차트**다(`buildRevenueLinePath`로 path 문자열을 만들고
`<svg>` 안에 line/area 두 개를 그린 뒤, 각 점 위에 7px 원형 버튼을 절대배치).
같은 화면의 다른 차트(담당자별 막대, 결제수단·유입 도넛)는 전부 **div + CSS**로 그려져 있고,
iOS 앱(`tas-ios` `RevenueView`)의 같은 지표도 Swift Charts `BarMark` — **막대**다.

라인이 불리한 지점:
- 일 매출은 연속량이 아니라 **하루 단위 합계**다. 예약 없는 날이 0으로 내려갔다 올라오며 톱니가 된다.
- 클릭 대상이 지름 7px 점이라 조준이 어렵고, 툴팁도 그 점 위에 올려야만 뜬다.

### 구현 (SVG 제거, CSS만)
- `revenueChartUtils.ts` — `buildRevenueLinePath` 삭제(유일한 호출부가 이 차트).
- `revenue-chart-styles.ts` — `StyledLineChart`(svg)·`StyledChartGuide`·`StyledChartPointHalo`·
  `StyledChartPointButton`·`REVENUE_CHART_WIDTH/HEIGHT` 삭제. `StyledLineChart*` → `StyledTrendChart*` 로 이름 정리.
  추가: `StyledTrendChartStage`(flex, 막대를 바닥 정렬) / `StyledTrendColumn`(막대 1개 = **스테이지 전체 높이 버튼**) /
  `StyledTrendColumnFill`(높이 = 비율).
- `RevenueChartGrid.tsx` — 점 대신 막대. 툴팁·가로 가이드·Y축·X축·클릭 상세(`{kind:'date'}`)는 그대로.
- `RevenueSection.tsx` — `chartPath` 제거, `chartPoints`의 `yRatio` → `heightRatio`.

### 설계 판단
- **막대 자체가 아니라 열 전체가 버튼**이다. 매출 0인 날도 폭이 있는 클릭 대상이 되고, 조준 면적이 7px → 열 높이 전체로 커진다.
- 0원인 날은 높이 0이라 안 보이므로, **금액이 있는 날만 최소 3px**를 준다(0과 소액을 구분).
- 막대 간격은 개수에 따라 줄인다(20개 이하 4px / 45개 이하 2px / 그 이상 1px). 기본 빠른 범위가 오늘·7일·30일이라
  대부분 4~2px 구간이고, 커스텀 장기간에서도 막대가 사라지지 않는다.

### 코드리뷰에서 잡아 고친 것 (실제 브라우저 구동으로 확인)
- **툴팁이 막대 뒤로 깔렸다.** 열에 `position:relative`를 주면서 DOM 상 뒤인 열이 툴팁을 덮었다(`z-index:1`).
  라인 차트 때도 같은 구조였으나 점이 7px이라 드러나지 않았던 것 — 막대로 커지며 보였다.
- **`오늘`(1일) 범위에서 막대가 차트 폭을 통째로 채웠다.** `max-width: 48px` + `justify-content: space-around`.
  space-around 라야 폭 상한이 걸린 구간에서도 막대 중심이 각 1/n 슬롯 가운데에 남아 **툴팁 가로 위치(xRatio)와 어긋나지 않는다.**
- **120일 넘는 커스텀 범위에서 막대가 1px 미만(0.73px)이라 회색으로 뭉갰다.** 그 구간은 gap 0 → 1.73px.
- **매출이 0뿐인 기간**은 빈 격자에 축만 `1원`(`Math.max(…,1)`)으로 남았다 → 빈 상태 문구로(iOS 앱과 동일 처리).
- `seriesLength` 프롭 제거 — `chartPoints`가 곧 series라 항상 같은 값이었다.

### 툴팁 위치 — 비율 추정에서 실측으로
처음엔 기존 방식(비율식)을 그대로 뒀는데, 재보니 **가운데가 아니었다**: 가운데 막대 12px, 첫 막대 61px,
마지막 막대 -43px. `left` 가 `clamp(84px, 74px + ratio*(100% - 74px) - 58px, …)` 로 **툴팁 폭을 116px로 가정**했는데
실제는 164px 였다(`box-sizing: border-box` 가 이 저장소에선 `button`·`input`·`a` 에만 걸려 있어 div 는 패딩이 폭에 더해진다).
비율식으로는 폭을 알 수 없으므로 **막대와 박스를 실제로 재서 px 로 넘긴다**(`showTooltip`).

- 툴팁 폭을 `REVENUE_TOOLTIP_WIDTH`(140px, `box-sizing: border-box` 명시)로 고정해 가둘 기준을 만든다.
- 세로는 `translateY(calc(-100% - 8px))` — **툴팁 높이를 상수로 가정하지 않는다**(기존 `-58px` 가정이 어긋난 원인과 같은 함정).
  카드 위로 넘치지 않게 `top` 만 62px에서 가둔다.
- 가장자리 막대는 툴팁이 카드 안으로 밀리되 **화살표가 막대를 따라간다**(`$arrowLeft`).
- 실측 결과 툴팁 중심 오차 **1px**(반올림), 화살표는 1·7·30·90일 × 첫·중간·끝 전 조합에서 **1px**.
- 덤: `xRatio`·`heightRatio` 계산이 통째로 없어져 `RevenueSection` 의 `useMemo` 하나가 사라졌다(series 를 그대로 넘긴다).

### 색 — 키컬러(`--brand-color`)
막대는 원래 점(dot) 버튼이 쓰던 `--blue-color`(시안)를 이어받았는데, 이 카드의 강조색은 `#2D7FF9`(로열블루)라
**같은 화면에 파랑이 둘**이었다. 선일 때는 시안이 2.25px 선에만 있고 면적은 로열블루라 드러나지 않던 문제.
사용자 결정으로 **키컬러 `--brand-color`(#6526d9)** 로 통일한다.

- 막대 `var(--brand-color)`, hover 는 같은 색상에서 채도만 낮춘 `hsl(261, 40%, 60%)`(강조는 툴팁이 맡는다), 열 배경 `var(--brand-color-bg)`.
- 툴팁 금액·테두리, 카드 테두리·그라디언트도 함께 키컬러 계열로 — **이 세 스타일은 추이 차트 전용**이라 다른 차트에 번지지 않는다(확인함).
- 결제수단·유입 도넛의 팔레트(`#2D7FF9` 등)는 건드리지 않았다. 계열별 구분색이라 키컬러와 별개다.

### 긴 기간 — 가로 스크롤
기간에는 **상한이 없다**. 빠른 범위는 오늘/7일/30일이지만 날짜 입력(`<input type=date>`)에 `min`/`max` 가 없고,
`GET /api/reservations` 도 매장 전체 예약을 조건 없이 준다. 실제로 5년(1,825일)을 고르면 막대가 **0.34px** 라
한 덩어리로 뭉갰다(라인 차트도 같은 범위에서 검은 띠가 됐고, 7px 점들이 겹쳐 클릭은 더 안 됐다).

- 막대에 `min-width: 6px` 를 주고 스테이지를 `overflow-x: auto` 로 — **CSS만으로 자동 전환**된다.
  약 90일까지는 지금처럼 폭에 맞춰 늘어나고, 그 이상은 스크롤(365일=2,554px, 5년=12,774px).
- **축 라벨을 스크롤 콘텐츠 안으로 옮겼다.** 밖에 두면 화면엔 90일치만 보이는데 라벨은 전체 범위를 말해 거짓이 된다.
- 스크롤바가 그래프를 깎지 않도록 높이는 트랙(190px)이 갖고 스테이지는 그만큼만 늘어난다(236px).
- `>120일 → 간격 0` 티어는 제거. 막대 폭은 이제 `min-width` 가 지키므로 간격을 죽일 이유가 없고, 오히려 1px 간격이 있어야 막대가 구분된다.
- 툴팁은 좌표를 실측하므로 **스크롤된 상태에서도 그대로 맞는다**(끝까지 스크롤 후 마지막 막대 hover → 화살표 오차 1px, 확인함).
- 이건 **집계(주/월 묶기)를 대체하지 않는다.** 5년치를 20화면 스크롤하는 건 여전히 비현실적이라, 긴 범위 자동 묶기는 별도 과제로 남는다.

### 기간 상한 1년 (`REVENUE_MAX_RANGE_DAYS = 365`)
스크롤은 "볼 수는 있게" 하는 안전장치일 뿐이라, 애초에 비현실적인 범위를 막는다. 사용자 결정으로 **1년**.

- **값의 근거**: 이 기간은 차트만 쓰는 게 아니라 KPI·일별 목록·**엑셀 내보내기**가 함께 쓴다. 90일로 잡으면
  분기·연간 정산과 그 기간의 엑셀 추출이 막힌다. 365는 *간격*이라 윤년(366일)이 그대로 들어간다(테스트로 고정).
- **두 곳을 막는다.** 날짜 입력은 네이티브 `min`/`max`(각 입력을 상대 날짜의 ±365 안으로) — 피커가 범위 밖을 회색 처리한다.
  다만 **직접 타이핑한 값은 그대로 들어오므로**(브라우저는 `rangeOverflow` 로 표시만 한다) `settings.tsx` 의 쿼리 파싱에서
  `clampRevenueRange` 로 자른다. 날짜 변경이 전부 `replaceQuery` → URL → 파싱을 거치므로 여기가 유일한 관문이고, 북마크된 링크도 같이 막힌다.
- 자를 때는 **끝(최근)을 남기고 시작을 당긴다** — 최근을 보려던 의도일 가능성이 높다. 뒤집힌 기간은 순서를 건드리지 않고 간격만 자른다.
- `이전/다음 기간` 이동은 현재 간격을 유지하며 움직이므로 상한을 넘길 수 없다.

### 검증
`pnpm lint`(신규 지적 0 — 기존 에러 26건은 손대지 않은 파일) · `tsc --noEmit` 0건 · 테스트 152개 통과 · `next build` 성공.
차트는 순수 모듈(`client/features/**`)이 아니라 테스트 추가 대상이 아니고, 대신 **실제 컴포넌트를 브라우저에 띄워
hover/포커스/클릭·1·7·30·180·365일 범위를 구동해 확인**했다(하네스는 커밋하지 않음).
