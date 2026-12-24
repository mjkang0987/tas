# Take a Seat (TAS) - 프로젝트 인덱스

> 예약 관리 시스템. Next.js 16 + React 19 + Prisma 7 + PostgreSQL + Zustand

---

## 목차

> **세션 시작 시**: 이 목차와 [횡단 규칙](#횡단-규칙-필독)만 읽고, 작업 영역에 해당하는 섹션만 펼쳐 읽는다. 전체를 읽지 않는다.
>
> **파일 위치·목록은 이 문서가 아니라 코드에서 확인한다**(`ls`/`glob`/`grep`). 문서는 뒤처질 수 있고, 실제로 라우팅 표에 빠진 페이지가 있다.
>
> 이 문서가 값을 갖는 지점은 **코드로 복원할 수 없는 것** — 함정·실패 이력·설계 근거·미구현 범위·법적 판단이다. 그 부분은 반드시 참고한다.

| 섹션 | 언제 읽나 | 분량 |
|------|----------|------|
| [횡단 규칙](#횡단-규칙-필독) | **항상** | ~0.5k |
| [디렉토리 구조](#디렉토리-구조) | 저장소 배치를 훑을 때 | ~0.2k |
| [프론트엔드 (`client/`)](#프론트엔드-client) | 페이지·컴포넌트·스토어·훅·유틸·인증 작업 | ~7.7k |
| [백엔드 API](#백엔드-api) | API 핸들러·Gmail 연동·권한·DB 매퍼 작업 | ~3.1k |
| [DB 스키마](#db-스키마-serverprismaschemaprisma--prisma-설정) | 스키마·마이그레이션·Enum·ID 체계 작업 | ~0.9k |
| [주요 기능 흐름 요약](#주요-기능-흐름-요약) | 네이버 동기화·병합·동의·적립금·업종 라벨 흐름 파악 | ~1.4k |
| [권한 모델 요약](#권한-모델-요약) | 역할별 허용/차단 판단 | ~0.2k |
| [환경 설정](#환경-설정) | 환경변수·마이그레이션 명령·설정 파일 | ~0.2k |

---

## 횡단 규칙 (필독)

> 작업 영역과 무관하게 적용된다. **위반 이력이 있는 것만** 모았다. 규칙만 적고, 이유와 상세는 각 링크에 남겨둔다.

1. **날짜 전용 컬럼(`Reservation.date`·`StoreClosedDate.date` 등)은 읽을 때 항상 `toDateKey`** — `.toISOString().slice(0,10)`(UTC) 금지. 서버가 KST면 하루 밀려 휴업일이 공개 예약에서 누락된다. 저장은 ``new Date(`${dateStr}T00:00:00`)``. **ISO 순간값(`createdAt` 등)을 화면에 낼 때도** `iso.slice(...)` 금지 — 날짜는 `toLocalDateKey`, 날짜+시각은 `formatTimestamp`(둘 다 `features/reservations/model.ts`). 적립금·문의 이력이 slice 로 잘라 한국 14:58 충전이 05:58 로 보였다. → [^13]
2. **예약 조회는 `prisma-includes.ts`의 명시적 `select`만 쓴다** — `include`(전체 컬럼 SELECT) 금지. 새 컬럼 추가 후 마이그레이션이 미적용된 채 배포되면 전체 예약 조회가 500난다(2026-07 `publicToken` 배포순서 사고). → [^13]
3. **`legacyId`는 생성 시 반드시 부여** — null이면 프론트 id가 깨져 선택·수정이 안 된다. → [ID 체계](#id-체계)
4. **스키마 변경은 마이그레이션(수동)이 먼저, 코드 배포가 나중** — `main` 머지 시 코드는 자동 배포되므로 순서가 뒤바뀌면 운영 500. → `CLAUDE.md` 배포 절차
5. **로컬 마이그레이션은 `pnpm prisma:migrate:local`** — `prisma migrate dev`를 그냥 돌리면 `prisma.config.ts`가 `DIRECT_URL`(운영)을 우선해 **운영 DB로 간다**. 래퍼(`client/scripts/migrate-local.sh`)는 대상이 localhost가 아니면 실행을 거부한다. → [환경 설정](#환경-설정)
6. **Cloudflare `tas-proxy` Worker 의존** — 오리진의 `host`는 항상 `run.app`이라 **원본 호스트는 Worker가 넣는 `x-forwarded-host`로만 알 수 있다.** Worker가 빠지면 사이트 전체가 다운된다. → [미들웨어](#미들웨어-clientproxyts)
7. **정책 문서는 모든 렌더 경로(레이어·풀페이지·인라인)가 `applyPolicyVars`를 통과해야 한다** — 빠지면 `{{storeName}}` 토큰이 고객에게 그대로 노출된다. → [^27]
8. **타임라인 배율은 `useTimelineScale()` 한 곳에서만 얻는다** — 축·블록·드래그·클릭생성이 나눠 쓰는 값이라, 한 곳만 옛 상수(`TIMELINE_HOUR_HEIGHT`)를 쓰면 눈금과 카드가 어긋나 **화면이 예약 시각을 거짓말한다.** 배율은 서비스 최소 소요시간에서 자동 판정(5분 200px·10분 120px·15분 이상 100px). 좌표 역변환(포인터 Y → 시각)에선 **패딩을 빼지 않는다** — 카드가 `position:absolute`라 기준이 패딩 박스이고 `blockOffset`만 빼면 된다(드래그 경로에서만 `TIMELINE_DAY_TOP` 40px을 한 번 더 빼 24분 어긋났다). hover 확장은 **아래로만** — `height:auto`만 주면 30분 카드가 29px로 줄어 길이=시간이 깨지고 가운데 붙은 드래그 손잡이가 커서 밑에서 달아난다. **정시 가로선은 시간축이 아니라 타임라인 배경(`StyledTimelineWrap`)이 긋는다** — 시간축(z-index 14)이 그으면 그 선이 카드(z-index 1) 윗변을 덮어 "카드 상단 보더가 잘린" 것처럼 보인다(배경색·그림자로 네 번 오진했다). 선 오프셋도 패딩값(`TIMELINE_TOP` 30·`TIMELINE_DAY_TOP` 40)이 아니라 카드와 같은 `blockOffsetOf`(주 25·일 55)를 쓴다 — 그리고 **축 라벨이 그 선을 따른다**(반대가 아니다): `TimelineTitle`은 칸 높이(`hourHeight/(60/unit)`)가 단위마다 달라, 고정 여백(옛 `30px`)이면 단위 30에서만 칸 중앙이 선에 맞고 20분 −8px·10분 −15px·60분 +25px 어긋났다. 그래서 위 여백 = `정시선(축 기준) − 칸/2`, 정시선(축 기준) = 일 `55` · 주/3일 `TIMELINE_WEEK_HEADING`(24, 칸 안 날짜 머리줄) `+ 25`. 카드 내용은 **카드 맨 위부터** — 카드가 `<button>`이라 기본값이면 세로 가운데에 떠 긴 예약의 시간이 눈금과 어긋나 보였다(`StyledReserveButton` 세로 flex 위 정렬). **주·3일 머리줄 높이를 바꾸면 이 상수를 같이 바꾼다** — 934017b가 머리줄을 51→24px로 줄이면서 단위 30에서도 라벨이 6px 내려앉아 있었다(#286). → [주요 기능 흐름](#주요-기능-흐름-요약)
9. **고객 예약 페이지(`pages/book/**`)의 최상위 래퍼는 `flex-shrink: 0`** — `#__next` 가 `height:100%` 고정 flex 컬럼이라 기본값(1)이면 래퍼가 내용보다 작게 찌그러져 **긴 화면의 하단이 잘린다**(변경 요청 폼 버튼이 언어 바 뒤에 가려 있었다). → [^41]
10. **비모달 표면은 전역(`document`·`window`) Esc 를 걸지 않는다** — 달력에 붙은 예약 목록이 `document` 에 Esc 를 걸자, 사용 안내 투어(`GuidedTour`, `window` 리스너)나 예약 상세를 닫는 Esc **한 번에 그 목록까지 함께 닫혔다.** 레이어의 Esc 는 `useDialogAccessibility` 가 자기 요소에서 받아 `stopPropagation` 한다(겹친 레이어가 한꺼번에 닫히지 않게). 같은 훅이 창 안에서 누른 버튼이 사라져 포커스가 body 로 떨어지면 창 안 첫 칸으로 되돌린다(맨 위 창일 때만).
11. **예약 상태는 카드에 글자로 적지 않는다 — 상태마다 제 장치가 있다.** 글자를 붙이면 이름·시술을 밀어내는데, 지난 예약 대부분이 `결제완료`라 꼬리표만 늘고 정작 봐야 할 예외가 묻혔다. 규칙: **결제완료**는 정상 종착점이라 아무것도 표시하지 않고, **취소·노쇼**는 빗금 + 무채색 + 취소선(취소는 회색, **노쇼는 붉은색** — 매출이 빈 자리라 눈에 걸려야 한다), **확정대기**는 딤 + 배지(아직 수락 전인 온라인 신청이라 "있지만 정해지지 않았다"로 읽혀야 한다). 딤과 배지는 **클릭을 통과시킨다**(`pointer-events: none`) — 눌러서 상세로 들어가 수락·거절해야 하기 때문이다. 좁은 칸에서는 배지가 고객명을 가리는데, 눌러보면 보이므로 그 비용을 받아들였다. **빗금은 반드시 `features/reservations/inactiveHatch.ts` 를 쓴다** — 같은 문자열이 타임라인·목록·월 칸에 복사돼 있던 탓에 타임라인만 붉게 바꿨더니 **한 화면 안에서 같은 노쇼가 빨강과 회색으로 갈렸다.** 목록 카드는 상태 배지가 따로 있어 딤을 쓰지 않는다(앱도 같다).
12. **`font-size`에 px 리터럴을 쓰지 않는다** — `styles/globalStyle.ts`의 토큰만 사용(유일한 예외: `components/policy/policyCss.ts`). → [디자인 토큰](#디자인-토큰--폰트)
13. **색은 토큰만 — 어두운 화면이 있다(시스템 테마 따라).** 바탕은 `--surface-color`(반투명은 `rgba(var(--surface-rgb), a)`), 흰 글자를 얹는 채움은 `--*-fill`, 글자는 `--*-color`. `--white-color` 는 **흰 글자 전용**, `--brand-color` 등은 **글자색**(어두운 화면에서 밝아진다) — 바탕으로 쓰면 어두운 화면에서 흰 글자가 파스텔 위에 놓인다. 사장님이 고른 색 칩은 `tintChip`(`styles/theme.ts`). 손님 예약·정책·소개 화면은 `html[data-theme=light]` 로 밝게 고정. → [디자인 토큰 — 색](#디자인-토큰--색)
14. **상세 위에서 `#modal-root` 에 따로 여는 창(확인 창·보내기 창·병합 제안)은 고정 z-index 를 쓰지 않는다 → `useStackAbove(OVERLAY_Z_INDEX.confirm)`** — `globalStyle.ts` 의 형제 순서 규칙이 고객 상세 뒤에 연 예약 상세를 150(매출 화면 뒤면 170·190)으로 올려, 140 고정이던 보내기 창·'보냄 취소' 확인 창·병합 제안이 그 뒤에 깔렸다. 훅은 열 때 떠 있는 `aria-modal` 창 중 가장 높은 값과 **같은 값**으로 뜬다(같으면 나중에 붙은 창이 위). +1 로 올리면 그 창에서 다시 연 예약 상세(규칙 값 그대로)가 아래에 깔린다(매출 → 고객 상세 → 병합 제안 → 예약에서 확인). `ConfirmDialog`·`ReservationMessageLayer`·`CustomerMergeSuggestionModal`(`overDetail` 일 때) 적용.

---

## 디렉토리 구조

```
hair_reservations/
├── client/          # 프론트엔드 (Next.js 앱, pages/api 라우트 포함)
│   ├── pages/       # 라우팅 (pages 라우터). 실제 화면 전부
│   ├── content/     # 정적 콘텐츠 단일 소스 (policies/ — 약관·개인정보·DPA 본문)
│   └── app/         # app 라우터 — NextAuth route handler + 전역 not-found(404)만
├── server/          # 백엔드 (API 핸들러 + DB + Auth + Prisma 자산)
├── docs/            # 문서
├── .claude/skills/  # 에이전트 UI 스킬 (UI Skills 도입분)[^28]
├── plan.md          # 진행 중·예정 작업 계획 (완료분은 git 히스토리)
├── CLAUDE.md        # Claude 작업 지시사항 (세션 시작 규칙·워크플로·프론트 표준·커밋 컨벤션)
└── index.md         # 이 파일
```

[^28]: **UI 작업용 에이전트 스킬** — [UI Skills](https://www.ui-skills.com/)(`ui-skills@0.2.4`, ibelick, MIT)에서 도입. `fixing-accessibility`·`fixing-metadata`·`fixing-motion-performance`·`improve-ui`는 원문 그대로, **`baseline-ui`는 TAS 각색본**(원본이 Tailwind·`motion/react`·Radix 전제인데 이 저장소는 styled-components + `globalStyle.ts` 토큰이라 표현 수단을 치환. 규칙 삭제가 아니라 매핑). 라우팅용 `ui-skills-root`는 **미설치** — 존재 이유인 `npx ui-skills` CLI가 전부 `www.ui-skills.com`을 fetch하는데 그 호스트가 egress 정책에 막혀 403이라, 설치하면 매번 실패하는 명령을 시도하게 된다. 도입 경위·각색 내역·업스트림 재동기화 절차는 `.claude/skills/README.md`. **스킬은 CLAUDE.md를 대체하지 않으며 충돌 시 CLAUDE.md가 우선**한다.

---

## 프론트엔드 (`client/`)

### 페이지 라우팅 (`client/pages/`)

| 경로 | 파일 | 설명 |
|------|------|------|
| `/` | `index.tsx` | **두 화면을 겸한다.** 로그인·게스트는 메인 캘린더 (SSR, `getServerSideProps`로 예약·고객·이력 초기 로드). **익명 첫 방문은 소개 화면을 서버렌더**(`landing` prop, `LandingContent`) — 크롤러가 색인할 내용을 루트에서 받게 하려는 것이다[^37] |
| `/login` | `login.tsx` | 로그인 (Google, Kakao, Naver OAuth) + 게스트 진입. 초대 링크(`?invite=CODE`) 코드 자동입력, 인앱 브라우저(WebView) 감지 시 안내 배너 + 카카오 우선 노출, 로고→루트 링크 |
| `/logout` | `logout.tsx` | 로그아웃 후 `/login`으로 리다이렉트 |
| `/mypage` | `mypage.tsx` | 계정 관리 (프로필, 연결된 SNS, 로그아웃, 회원탈퇴) |
| `/settings/[tab]` | `settings/[tab].tsx` → `settings.tsx` | 설정 (탭: revenue/point/membership/coupon/booking/notice/service/assignee/store/member/sns/naver) |
| `/address` | `address.tsx` | 고객 명단 |
| `/menu` | `menu.tsx` | **모바일 설정(더보기) 허브** — aside 설정 메뉴를 iOS 리스트로 이관(하단 탭 '설정' 목적지). 매출·고객명단 제외, 고객센터·사용안내·로그아웃·약관 포함. 권한·기능 토글 게이팅은 `layout/settingsMenu.ts` 공유 |
| `/onboarding` | `onboarding/index.tsx` | 신규 매장 초기 설정 (로그인 사용자). 온보딩 완료자는 이전 페이지로 리다이렉트 |
| `/onboarding/guest` | `onboarding/guest.tsx` | 게스트 온보딩 (index 컴포넌트 재사용, 경로로 분기) |
| `/inquiry` | `inquiry.tsx` | 고객센터 문의·이력 조회 |
| `/consent` (`/consent/:slug*`) | `consent.tsx` | 이용약관·개인정보·처리위탁 **동의 게이트**[^19]. 동의 후 원래 가려던 경로로 복귀 |
| `/terms` | `terms.tsx` | 이용약관 (앱 인라인, Aside 포함)[^20] |
| `/privacy` | `privacy.tsx` | 개인정보처리방침 (앱 인라인)[^20] |
| `/dpa` | `dpa.tsx` | 개인정보 처리 위탁계약(DPA) (앱 인라인)[^20] |
| `/policies/:slug` | `pages/api/policies/[slug].ts` | 정책 **풀페이지**(앱 셸 없는 독립 HTML, OAuth 검수·외부 링크용). `/terms`·`/privacy` 와 본문이 같아 **`noindex`** — robots.txt 로 막지 않는 것은 OAuth 검수가 여는 주소이기 때문이다. `next.config` rewrite로 연결[^20]. slug: `terms`·`privacy`·`dpa`(TAS↔오너) + `booking-consent`·`store-privacy`(매장↔고객)[^27] |
| `/about` | (삭제됨) | 소개 내용을 루트가 직접 응답하므로 없앴다. `next.config.mjs` 가 `/` 로 **307** 리다이렉트해 기존 링크만 살린다[^37] |
| `/sitemap.xml` | `sitemap.xml.tsx` | 색인 대상 공개 경로 목록(`/`·`/terms`·`/privacy`). **예약 서브도메인에서는 404**[^38] |
| `/robots.txt` | `robots.txt.tsx` | **호스트별로 다른 내용**을 준다 — `public/` 정적 파일이 아니다[^38] |
| `/maintenance` | `maintenance.tsx` | 점검 안내(`noindex`). `MAINTENANCE_MODE` 일 때 `proxy.ts` 가 모든 요청을 여기로 rewrite |
| (404) | `pages/404.tsx` + `app/not-found.tsx` | 안내 페이지 + 5초 카운트다운 후 홈 자동 리다이렉트[^18] |
| (500) | `pages/500.tsx` | 서버 오류 안내 페이지 |

### 디자인 토큰 — 폰트

`styles/globalStyle.ts`의 `:root`가 단일 소스. **`font-size`에 px 리터럴을 쓰지 않는다**(저장소 전체 0건, 유일한 예외는 `components/policy/policyCss.ts` — 앱 GlobalStyle이 닿지 않는 독립 HTML 스코프).

| 스케일 | 토큰 | 값 | 용도 |
|--------|------|----|------|
| 본문 | `--big-font` | 18px | 페이지 내 큰 제목 |
| | `--large-font` | 16px | 본문보다 큰 강조 — 버튼·섹션 제목 |
| | `--font` | 14px | 본문 기준 |
| | `--medium-font` | 13px | 14와 12 사이 |
| | `--small-font` | 12px | 보조 텍스트 |
| | `--xsmall-font` | 11px | 캡션·라벨 |
| | `--tiny-font` | 10px | 배지 |
| 디스플레이 | `--display-sm` / `--display-md` / `--display-lg` | 24 / 32 / 64px | 페이지 타이틀·상태 아이콘 등 본문 밖 |

폰트 **패밀리**는 `styles/fontStack.ts`의 `FONT_STACK` 단일 소스 — `globalStyle`(앱)과 `policyCss`(정책 문서 독립 HTML)가 공유한다. 적용 대상에 `textarea`·`select`를 반드시 포함할 것(빠져 있어 `select`가 Arial로 렌더된 이력).

### 디자인 토큰 — 색

`styles/globalStyle.ts` `:root` 가 밝은 값, `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` 가 어두운 값(2026-10-26). 어두운 값은 iOS `Theme.swift`·안드로이드 `TasTokens.kt` `DarkPalette` 와 같다 — 글자 7:1 이상(배지), 글자색 토큰은 `#1C1C1E`·`#2C2C2E` 위 4.5:1 이상(`badgeContrast.test.ts` 가 지킨다).

| 쓰임 | 토큰 |
|------|------|
| 바탕(카드·레이어·입력칸) | `--surface-color`, 반투명·그라데이션 `rgba(var(--surface-rgb), a)`, 옅은 회색 `--gray-color2`·`--bg-subtle-*` |
| 글자 | `--black-color` · `--dark-gray-color(2)` · `--brand-color` · `--danger-color` · `--blue-color` · `--link-color` … |
| 흰 글자를 얹는 채움 | `--brand-fill` · `--danger-fill` · `--warning-fill` · `--success-fill` · `--blue-fill` · `--naver-fill` … + `--white-color` |
| 검정 바탕 + 흰 글자 | `--inverse-bg` + `--inverse-text`(어두운 화면에서 뒤집힘) |
| 예약 상태 배지 | `RESERVATION_STATUS_BADGE_STYLES` / `_DARK`(`ReservationStatusBadge` 가 고른다) |
| 사장님이 고른 색 칩 | `tintChip(color)` — 어두운 화면에서 글자를 흰색 쪽으로 섞는다(`color-mix`) |

밝게 고정: `styles/theme.ts` `isLightOnlyPage` — `/book/**`·`/terms`·`/privacy`·`/dpa`·소개 화면(`_document` 가 첫 그림부터, `_app` 이 이동 때).

### 미들웨어 (`client/proxy.ts`)

- **약관 동의 게이트**: 로그인 계정이 `termsVersion !== CURRENT_TERMS_VERSION`이면 `/consent`로 리다이렉트. 단 게스트 동의 쿠키(`tas-guest-terms`) 보유 시 통과시키고 처리위탁(DPA) 동의만 앱 위 레이어로 받음[^19]
- `storeId` 있고 `onboarded=false`인 사용자는 허용 경로 외 접근 시 `/onboarding`으로 리다이렉트
- 온보딩 완료자의 `/onboarding` 진입 차단은 페이지 가드가 담당 (이전 페이지로 `router.back()`)
- **주의**: `/api/*`는 동의 게이트에서 제외(exempt)됨 — 데이터 기록 API는 `requireRole`만 검증(동의는 클라이언트 흐름으로 보장)
- **`/api/*`는 `auth()`를 아예 부르지 않는다**(호스트 분기·점검 모드 다음에 바로 통과). 게이트가 전부 면제라 하는 일이 없는데, 부르면 요청마다 세션 복호화 + DB 조회 3번이 라우트의 `auth(req,res)`와 **한 번 더** 돌았다 — 운영에서 같은 API가 앱(Bearer) 75~90ms, 웹(쿠키) 300~370ms였던 주원인(2026-12-08). 세션 쿠키 연장은 라우트의 `auth(req,res)`가 응답에 다시 싣는다. `auth.ts` `authorized` 콜백이 하던 **없는 계정 세션(`loginError: 'no-account'`) → `/login`** 은 `apiGate`가 쿠키만 풀어(`getToken`, DB 없음) 그대로 지킨다
- **정적 자산 exempt**: 확장자 있는 경로(`/logo/*.svg`·`/img-share.png` 등, `/\.[^/]+$/`)도 게이트 제외. 미포함 시 로그인+미동의 상태에서 로고 등 이미지 요청까지 `/consent`로 리다이렉트돼 이미지가 깨진다(HTML이 옴)
- **고객 예약 호스트 분기**(`auth()` 밖, 점검 모드 다음): 요청 호스트(`x-forwarded-host` 우선 → `host`)로 판정.
  - `book.takeaseat.co.kr` = **공개 구역** — 인증·약관·온보딩 게이트 전부 우회. `/{slug}`·`/{lang}/{slug}`·`/{slug}/r/{token}` → 내부 `/book/[slug]*`로 rewrite(언어는 `?lang=`로 주입). `/api/book/*`만 통과하고 그 외 `/api/*`는 404, 루트(`/`)는 메인 사이트로 리다이렉트
  - 메인 도메인(`takeaseat.co.kr`)의 구 경로 `/book/*` → `https://book.takeaseat.co.kr/*` **307**(기배포 링크 보존). 최종 목표는 308(영구)이나, 되돌릴 여지를 남기려 서브도메인 실운영 검증 전까지 캐시되지 않는 307 유지. `localhost`·`dev.*`·`*.run.app`은 무변경이라 로컬에선 `/book/[slug]`가 그대로 동작
  - **언어 없는 손님 주소의 언어 이동**: `/{slug}`·`/{slug}/r/{token}`(로컬·dev 는 `/book/...`)에 언어 접두가 없으면 손님이 고른 언어(쿠키 `tas-book-lang`, 언어 바가 이동 전에 씀) → 브라우저 언어(Accept-Language) 순으로 정해 한국어가 아니면 **307**(`Vary`, `Cache-Control: private, no-store`). 주소에 언어가 있으면 항상 그 언어. 클라 라우팅 데이터 요청(`x-nextjs-data`)은 제외. 예약 호스트에선 Location 을 `BOOKING_ORIGIN` 기준으로(오리진 host 가 run.app 이라). 검색 로봇은 Accept-Language 를 보내지 않아 한국어 주소에 남고, 언어별 주소는 페이지의 `hreflang` 으로 알린다. 서버 첫 HTML `lang` 은 `_document.tsx` 가 주소 언어로 맞춘다
  - 호스트·경로 규칙 단일 소스는 `features/booking/routing.ts`(Edge 안전 순수 모듈, `NEXT_PUBLIC_BOOKING_HOST`로 호스트 오버라이드)
  - **⚠️ Cloudflare `tas-proxy` Worker 의존**: 프록시 CNAME이 `*.run.app`을 가리켜 Worker가 `Host`를 run.app으로 재작성해야 Cloud Run이 요청을 받는다(제거 시 사이트 전체 다운). 그래서 오리진의 `host`는 항상 run.app이고, **원본 호스트는 Worker가 넣어주는 `x-forwarded-host`로만 알 수 있다.** 이 한 줄이 빠지면 고객 예약 페이지가 404 난다 → [배포 런북](docs/deployment-runbook.md#️-the-tas-proxy-worker-must-forward-the-original-host)
- **점검 모드 게이트**: `MAINTENANCE_MODE==='true'`면 `auth()` 밖 최상단에서 모든 요청을 `/maintenance`로 `rewrite`(인증 독립). `/maintenance`·`/_next`만 바이패스. `/login` 포함 전 페이지 차단 — matcher는 `api/auth`·`_next/*`·`favicon.ico`만 제외(인프라/인증 엔드포인트는 점검 중에도 유지). rename 등 마이그레이션 시 500 노출 방지용

### 캘린더 URL ↔ 날짜 (`client/components/layout/LayoutComponent.tsx`)

캘린더 뷰 경로는 `/{view}/{year}/{month}/{date}` 형태(예: `/month/2026/7`). `asides`(day/three/week/month/year)는 `next.config.mjs`에서 `/`로 rewrite되고, LayoutComponent가 `router.asPath`를 파싱해 뷰·날짜를 store에 반영한다.

- **기본 보기 = 월별**: 루트(`/`)·비캘린더 경로로 진입하면 기본 뷰는 `ViewType.Month`(PC·모바일 공통, 모바일 전용 뷰 분기 없음). store 초기값(`calendarStore` `view.type`)도 `'month'`. 특정 뷰 URL(`/week/…` 등)로 진입하면 그 뷰를 따른다.

- **뷰 전용 경로 방어**: `/month`처럼 날짜 세그먼트가 없거나 잘못된 경로는 `resolveCalendarDate()`가 오늘로 폴백(연도 세그먼트가 유효한 양수가 아니면 `initDate`). 과거엔 `new Date(NaN,…)` Invalid Date → 파생 계산 NaN → `new Array(NaN)` 크래시가 났다. `computeTargetDerived`도 `fullYear` NaN이면 방어적으로 early-return.
- **북마크 최초 진입 = 오늘**: 브라우저 북마크는 `/month/2026/6`처럼 날짜가 박힌 URL을 저장하므로, 시간이 지나면 지난 달이 열린다. 이를 막기 위해 **최초 진입**(`initializedPath === null` — 북마크·새로고침·직접 URL)에서는 URL 날짜를 무시하고 **오늘**로 열고(뷰 종류는 URL 값 유지), URL은 동기화 effect가 오늘 기준으로 정규화한다. 부팅 이후 인앱 이동(이전/다음·`popstate`)은 URL 날짜를 존중. 트레이드오프: 다른 달을 보던 중 새로고침하면 오늘로 돌아옴.

### 컴포넌트 (`client/components/`)

| 폴더 | 역할 | 주요 파일 |
|------|------|----------|
| `calendar/views/` | 캘린더 뷰 (일/주/월/년/타임라인) | `Calendar.tsx`, `Day.tsx`, `Week.tsx`, `Month.tsx`, `Timeline.tsx`(오늘이면 마운트 시 현재시각 바로 자동 스크롤 — 최초 1회만. **겹침은 어느 뷰에서도 `N건예약` 으로 접지 않고** 칸을 나눠 전부 보여준다 — 칸은 끝난 것부터 물려주는 그리디 배정이라 사슬로 이어진 3건은 2칸이다(앱 `TimelineLayout.place()` 와 같은 규칙). 주 뷰는 그 칸 수만큼 날짜 칼럼이 넓어진다. 카드 표시 단계(이름 말줄임 88px·손잡이 72px·시술 칩 48px, 카드 **내용 폭**)도 `@container` — `ui/Buttons.tsx`. 화면 폭(640px)만 보던 때 태블릿 주 뷰가 데스크톱 모양 그대로라 손잡이가 이름을 덮었다), `TimelineCluster.tsx`(중복예약 클러스터 — 담당자 배지 표시), `storeClosedCss.ts`(휴무 배경 틴트 — 월 셀·타임라인 공유)[^40], `ReservationListSection.tsx`(월·연 뷰 예약 목록 — **레이어가 아니라 달력에 붙은 영역**. 모바일은 달력 아래, 데스크톱은 오른쪽 기둥 `30% / 200~280px`(고정 폭이면 좁은 화면에서 달력 몫을 과하게 가져간다). 달력이 보고 있는 범위를 벗어나면 스토어가 비운다), `ReservationList.tsx`(월 칸 안의 예약 줄 — **시작시간 + 고객명 한 줄**, 넘치면 이름이 말줄임(지시자 2026-10-19). 칸 내용 폭 64px 이하(모바일, 또는 메뉴·목록을 편 태블릿 — 768px 에서 약 42px)는 시간을 접고 이름만. 시간은 버튼 `aria-label`에 늘 남는다. **칸 폭에 반응하는 규칙은 뷰포트 미디어쿼리가 아니라 `@container`** — `칸 폭 = (창 − 사이드바 − 목록) / 7`이라, 창 1200px이어도 사이드바를 펼치면 칸은 1000px일 때와 같은 100px이다. 뷰포트 기준으로 걸었다가 이 경우를 통째로 놓쳤다(이름 14개 중 13개 잘림). `Month.tsx`의 `StyledDate`가 `container-type: inline-size`다) |
| `calendar/overlays/` | 예약 생성·상세·수정 모달 | `ReservationCreate.tsx`(+`useReservationCreateForm.ts`/`ReservationCreateCustomerFields.tsx`), `ReservationDetail.tsx`(+`ReservationDetailSections`/`Header`/`FooterActions`/`PaymentLayer`/`ViewSection`, 순수 로직은 `reservationDetailUtils.ts`·타입은 `reservationDetailTypes.ts`), `CustomerDetail.tsx`(+`CustomerDetailSections.tsx`[^3a]), `ModalStyles.ts`(공통 모달 스타일·`OVERLAY_Z_INDEX`·접근성 훅·`useStackAbove`), 컴포넌트별 `*.styles.ts` |
| `calendar/service/` | 서비스 선택 필드 | `ServiceFields.tsx` (색깔 안내표 `ServiceLegend` 는 2026-10 삭제 — 시술 칩이 항상 이름과 색을 함께 보여 중복이었다) |
| `customers/` | 고객 공용 컴포넌트 | `CustomerAutocomplete.tsx`(고객명/연락처 검색 자동완성 — 예약 생성·회원권 발급 공용. 목록 순서는 받은 그대로 그리며 정렬은 호출부 책임 — 예약추가는 이름 가나다순) |
| `layout/` | 공통 레이아웃 | `Header.tsx`(담당자 필터 base-select)+`HeaderSearchLayer.tsx`(고객 검색)+`Header.styles.ts`, `Aside.tsx`(역할별 설정 메뉴 + 하단 이용약관/개인정보처리방침 링크)+`AsideMenuIcon.tsx`(메뉴 아이콘)+`AsideGuestLogout.tsx`(게스트 로그아웃 확인, 동의 플래그 초기화 포함)+`Aside.styles.ts`, `StoreSwitcher.tsx`[^17], `LayoutComponent.tsx`, `MobileTabBar.tsx`·`MobileViewTabs.tsx`(모바일 ≤640px 하단 탭바·상단 일주월년 뷰 탭 — 데스크톱은 CSS로 격리. 헤더 날짜 선택은 `calendar/CalendarHeading.tsx` 의 네이티브 `<input type=date>`)+`settingsMenu.ts`(aside·`/menu` 공유 설정 메뉴 정의·권한 게이팅), `NotificationCenter.tsx`(+`.styles.ts`) — **알림 종 하나**(헤더 둘째 줄 검색 옆, 게스트 포함 모두). 누르면 공통 레이어(`ModalStyles` — 데스크톱 가운데 480px·휴대폰 아래 시트, 머리 × 닫기)에 종류 탭(전체·요청·네이버·곧 시작·쿠폰/회원권, 네이티브 라디오 세그먼트). 칸 순서: 고객 예약 요청(`BookingRequestSection.tsx`, 온라인 예약 켠 매장) · 네이버 알림(`NaverSyncNotification.tsx`[^1] 의 `NaverSyncSection`·전체 보기 모달, 오너+연동) · 당일 아침 안내·전날 안내(설정 시각 이후 안 보낸 오늘 시작 전·내일 예약, 전체 탭에서만 — `useRemindAlert`) · 곧 시작하는 예약(1시간 안 최대 3개, 없으면 다음 하나 — `features/notifications/upcoming.ts`) · 쿠폰/회원권 만료 임박(7일 안, **매장에서 켠 기능만**, 확인 체크는 매장 공유 `BenefitExpiryCheck` — `useExpiringBenefits`). 고객 이름을 누르면 종이 직접 `CustomerDetail` 을 띄운다(페이지 무관). 종 표시: 처리할 것 빨간 숫자, 곧 시작만 있으면 보라 점 |
| `modals/` | 전역 오버레이 (layout과 분리) | `NaverSyncConflictModal.tsx`[^2](+`.styles.ts`), `CustomerMergeSuggestionModal.tsx`[^3], `GuestMigrationLayer.tsx`(게스트→계정 병합 레이어), `ConsentDpaLayer.tsx`(처리위탁 DPA 동의 레이어 — "보기"는 `PolicyViewLayer`) |
| `policy/` | 정책 문서 표시 | `PolicyPage.tsx`(앱 인라인 페이지 레이아웃, mypage `StyledContainer` 사용), `PolicyViewLayer.tsx`(약관 "보기" — 공통 `ModalStyles` 레이어), `policyCss.ts`(인라인·풀페이지 공유 CSS + 독립 HTML 생성 `renderPolicyHtml`)[^20] |
| `onboarding/` | 온보딩 스텝 분리 | `OnboardingStep1~5.tsx`, `onboarding-types.ts`, `onboarding-step-styles.tsx` |
| `settings/` | 설정 화면 섹션 | `StoreManageSection.tsx`(매장정보+업종+기능 토글 4종 `usePointSystem`/`useMembershipSystem`/`useCouponSystem`/`useOnlineBooking`), `ServiceManageSection.tsx`, `AssigneeManageSection.tsx`, `PointManageSection.tsx`(+`PointSettingsTab`/`PointAdjustTab`/`PointHistoryTab`), `MembershipManageSection.tsx`(회원권 상품 CRUD + 고객 발급·잔여 조회)[^21], `CouponManageSection.tsx`(상품 / 발급 탭 — 쿠폰 상품 CRUD(정액/정률·만료·최소금액, 코드형 폐지) + 고객 직접 발급·사용 처리·발급 취소·발급 내역. 결제차감 미구현)[^22], `BookingManageSection.tsx`(온라인예약 슬러그·규칙·노출서비스·매장 연락처·안내문. **토글 자체는 `StoreManageSection`**)[^23], `NoticeManageSection.tsx`(매장 공지사항 CRUD)[^25], `MemberSection.tsx`, `SNSLinkingSection.tsx`[^14], `NaverBookingSection.tsx`[^15], `settings-styles.ts`[^16]. 큰 섹션은 본체와 `*.styles.ts` 분리 |
| `settings/revenue/` | 매출 관리 | `RevenueSection.tsx`(+`.styles.ts`, 순수 차트 로직은 `revenueChartUtils.ts`), `RevenueChartGrid.tsx`(차트는 전부 **CSS(div/버튼)** — 추이=세로 막대, 비중=`conic-gradient` 도넛. SVG 차트는 쓰지 않는다)[^42], `RevenueKpiGrid.tsx`, `RevenueFilters.tsx`, `RevenueMetricModal.tsx`, `RevenueReservationList.tsx`, `RevenueDailyList.tsx`(펼치면 예약 + 그날 판매분), `RevenueDailyDetailModal.tsx`, `revenue-styles.ts`/`revenue-chart-styles.ts` |
| `address/` | 고객 명단 | `AddressContent.tsx`, `AddressCustomerRow.tsx`, `AddressCustomerSummary.tsx`, `AddressCustomerRecharge.tsx` |
| `ui/` | 공통 UI | `Buttons.tsx`, `Icons.tsx`, `PageHero.tsx`, `SeoHead.tsx`(title·description·canonical·`noindex`), `ServiceChip.tsx`, `AssigneeLabel.tsx`/`ColorTag.tsx`(담당자 색상 배지), `LabelBadge.tsx`(tone×shape 배지), `ReservationStatusBadge.ts`(예약 상태 배지), `ReservationInfoCard.tsx`, `CsFooter.tsx`(고객센터 푸터 공통), `GuestNotice.tsx`, `FieldError.tsx`, `FormControls.ts`, `HighlightMatch.tsx`(검색 매치 구간을 `<mark>`로 감싼다 — `features/customers/search-highlight.ts` 소비), `LoadingOverlay.tsx`+`LoadError.tsx`(서버에서 받아야 맞는 값을 못 받았을 때 숫자 대신 "불러오지 못했어요" + 네이티브 다시 시도 버튼, `role="alert"`, 작게·기본), `Spinner.tsx`+`RunningDino.tsx`(로딩 표시 — **전면 오버레이**는 전부 `LoadingOverlay` 하나를 지나간다)[^29] |
| `account/` | 계정 관련 모달 | `AccountDeleteModal.tsx` |

[^1]: 네이버 동기화 알림 목록(알림 종의 한 칸 — 2026-10-22 따로 있던 벨을 합침). 미읽음 카운트는 `!read || (conflict && !confirmed)` 조건으로 계산. 알림에 박제된 고객명·담당자명은 `patchNotificationNames`(calendarStore)가 데이터 로드/변경 시 현재 이름과 다르면 자동 동기화(이름 변경 반영, 미배정은 '미지정')
[^2]: 네이버 예약 시간 중복(conflict) 해결 모달. pending → deferred/confirmed 상태 전이. **처리 여부의 단일 출처는 서버 `ConflictResolution`**(매장 단위) — 로컬만 보면 관리자마다 따로 논다[^32]
[^32]: **충돌 처리 여부는 매장 단위 사실이라 서버에 있어야 한다.** 예전엔 처리 완료가 로컬 `sync-notifications`(`conflictStatus`)에만 남아, 한 관리자가 메모를 남기고 처리해도 **초대코드로 합류한 다른 관리자에게는 같은 중복예약이 계속 떴다**. 서버 `ConflictResolution` 테이블·`/api/conflict-resolution` 은 있었지만 (1) GET 이 `canUseSync && gmailConnected` 에 묶여 **Gmail 연동을 꺼 두면 호출조차 안 됐고**(감지는 `role==='owner'` 만 보고 계속 돌았다 — 감지는 하는데 해소 정보는 못 받는 비대칭), (2) 받아온 값을 사유·메모 표시에만 쓰고 충돌 억제에는 안 썼으며, (3) POST 를 `if (reason)` 로 감싸 **사유 없이 확인하면 아무것도 안 남았다**(사유는 모달에서 "선택" 항목이다). 지금은 GET 조건을 감지와 같은 `role==='owner'` 로 맞추고, 그 응답을 받은 뒤 감지가 돌며, 억제 키를 `로컬 confirmed ∪ 서버 기록` 으로 만들고, 사유가 비어도 처리 사실을 남긴다(`reason` 은 non-null 컬럼이라 빈 문자열 저장 — 마이그레이션 불필요). GET 이 실패하면 감지를 **열어 준다** — 막으면 충돌을 아예 못 보게 되는데 그건 이미 처리된 걸 또 보는 것보다 나쁘다.
[^3]: 마스킹 이름 고객 병합 제안 모달 (게스트 모드에서는 비활성). 선택 컨트롤은 라디오 하나뿐이고 후보가 2명 이상일 때만 뜬다. 클릭 영역은 라디오와 그 이름까지 — 카드 전체를 누르면 기준이 바뀌던 동작이 오조작을 불렀다. 기준 고객은 **배경색만으로** 가른다(파란 틴트 10% + 테두리 45%) — 카드 안에 예약 카드가 또 들어가 테두리가 겹치는 구조라 빗금·액센트 바 같은 장식을 더하면 그 경계들과 싸운다. 예전엔 강조가 `hasChoice && isTarget` 조건이라 **후보가 1명일 때 아예 안 걸려** 사라질 카드와 남을 카드가 똑같은 회색이었다
[^3a]: 고객 상세의 하위 UI 분리 — 적립금 이력 아이템(`PointHistoryItem` 공용), 메모 태그 섹션, 이력 더보기 모달, 병합 분리 확인 모달
[^14]: Google/Kakao/Naver 계정 연결·해제. 타 계정 충돌 시 계정 병합(merge-preview→merge) 플로우 제공. 해제 확인 모달 포함
[^15]: `/settings/naver` 탭. Gmail 연동 상태(연동/해제/다른 계정으로 연동)·오너 권한 체크, 동기화 상태 표시, 수동 동기화 버튼, 연동 실패 안내 레이어. **노출 대상 매장에만 열린다** — 메뉴에서 감춰지고 직접 진입은 `getServerSideProps`가 `/settings/revenue`로 돌려보낸다([노출 범위 제한](#네이버-예약-동기화))
[^16]: 설정 공통 styled-components — `StyledSettingsCard`, `StyledSettingsCardTitle`, `StyledSettingsHint`, `StyledEditBtn`, `StyledSaveBtn`, `StyledCancelBtn`, `StyledDeleteBtn`, `StyledSelect`
[^17]: 멀티매장 전환 드롭다운. `/api/user/stores`로 멤버십 매장 목록 조회 → 선택 시 세션 `preferredStoreId` 갱신
[^18]: app 라우터에 `app/` 디렉터리(NextAuth route handler)가 있으면 잘못된 경로의 404를 app 라우터가 처리하므로, `app/not-found.tsx`(+최소 `app/layout.tsx`)에 디자인 가이드 동일 스타일 + 자동 리다이렉트를 구현. `pages/404.tsx`는 pages 라우터 폴백용으로 동일 UI 유지
[^19]: 약관 버전은 `utils/terms.ts`의 `CURRENT_TERMS_VERSION`(날짜 기반 `YYYY-MM-DD`)으로 관리. 동의 여부 판정 — 게스트: `getGuestTermsVersion()===CURRENT_TERMS_VERSION`(localStorage), 로그인: 세션 `termsVersion===CURRENT_TERMS_VERSION`. 미동의 시 게이트 노출, 동의 시 게스트는 localStorage(`setGuestTermsAgreed`)·로그인은 `POST /api/consent`(→ `User.agreedTermsVersion`/`agreedTermsAt` 갱신) 후 세션 갱신. `/consent/<경로>` 형태로 복귀 경로를 슬래시로 전달(`next.config.mjs` rewrite). Aside 하단에 이용약관/개인정보처리방침 링크 제공, 게스트 로그아웃 시 동의 플래그도 초기화. **동의 항목 구성** — 게스트: 이용약관 + 개인정보 수집·이용(서버 위탁 없음). 로그인(SNS 연동, 서버 보관): 위 2개 + **개인정보 처리위탁(DPA)** 별도 항목. 게스트가 SNS 연동한 경우는 이미 받은 동의는 건너뛰고 DPA만 `_app.tsx`의 앱 레벨 `ConsentDpaLayer`로 추가 수령. 각 항목 "보기"는 `PolicyViewLayer`로 표시
[^27]: **고객 대상 정책 문서**(`booking-consent`·`store-privacy`) — 기존 3개와 **당사자가 다르다**. terms/privacy/dpa가 "TAS ↔ 매장 오너"라면 이 둘은 "**매장(개인정보처리자) ↔ 고객(정보주체)**"이고 주어가 매장이다(TAS는 수탁자로 등장). 수집 근거는 「개인정보 보호법」 제15조제1항제4호(**계약의 체결·이행**) — 예약은 계약이고 이름·연락처 없이는 성립하지 않으므로 **별도 동의가 필요 없어 예약 폼에 동의 체크박스를 두지 않는다**(네이버 예약도 같은 구조에서 첫 블록을 "안내"로 둔다). 본문의 `{{storeName}}`은 `applyPolicyVars`가 렌더 시점에 치환하며, 매장 컨텍스트가 없는 경로(풀페이지)에서는 "예약하신 매장"으로 폴백해 토큰이 노출되지 않는다. **모든 렌더 경로(레이어·풀페이지·인라인)가 `applyPolicyVars`를 통과해야 한다.** 예약 폼에는 요약 안내 박스(수집항목·목적·보유기간·위탁)를 4개국어로 노출하고 전문은 `PolicyViewLayer`로 연다(전문 자체는 한국어 — 법적 기준 문서). 요청사항 칸에는 민감정보 입력 자제 안내를 둔다.

[^37]: **루트(`/`)를 색인 가능하게 만든 이유** — Google Search Console 이 "발견됨 – 현재 색인이 생성되지 않음"을 띄웠다. 그전 구조에서 익명 방문자는 루트에서 **빈 앱 셸을 200 으로** 받고, `_app.tsx` 가 하이드레이션 후에야 JS 로 `/about` 으로 옮겼다. 크롤러 입장에서 루트는 내용이 없는 URL 인데, 외부 링크가 붙는 곳은 대개 루트다 — 사이트에서 가장 링크가 많은 URL 이 크롤 가치 0 이었다. **서버 리다이렉트(`/` → `/about`)는 일부러 택하지 않았다.** 그러면 루트가 '색인할 것이 없는 URL' 로 확정되고 사이트맵에 `/` 를 넣는 것도 해가 된다(GSC 가 "페이지에 리디렉션이 있음"으로 제외). 대신 루트가 소개 내용을 직접 200 으로 응답한다. ⚠️ **서버는 게스트를 동의 쿠키(`tas-guest-terms`)로만 알아본다** — localStorage 를 못 보기 때문이다. 쿠키만 지워지고 게스트 데이터가 남으면 소개 화면이 잘못 뜨는데, 그 상태로 두면 `_app` 의 "이전 데이터 불러오기"를 눌러도 **캘린더로 갈 수 없다**(앱 셸이 서버에서 오지 않았으므로). 그래서 `Landing` 이 쿠키를 되살리고 한 번만 새로고침한다 (세션 플래그로 무한 새로고침 방지). 또 하나 — `LayoutComponent` 의 캘린더 URL 동기화 효과는 랜딩에서 **반드시 꺼야 한다**. 안 끄면 루트가 `/month/YYYY/M` 으로 정규화돼 색인 대상 URL 이 주소창에서 사라진다(실제로 그렇게 났다). 익명이 `/month/2026/8` 같은 캘린더 URL 로 직접 들어와도 소개 화면이 뜬다 — `next.config.mjs` 가 그 경로를 `/` 로 rewrite 하기 때문이다(`robots.txt` Disallow + canonical `/` 라 색인 영향은 없다). **공유 캐시(`s-maxage`)는 열지 않는다** — Cloudflare Worker 를 지나므로 HTML 캐시 규칙이 있으면 익명 소개 화면이 로그인 사용자에게 돌아갈 수 있고, CF 는 `Vary: Cookie` 로 구분하지 않는다. **`/about` 은 없앴다** — 같은 내용을 두 URL 에 두면 크롤 예산이 갈리고(이 사이트의 문제가 바로 크롤 우선순위다), exempt 목록 4곳에 특례가 남는다. 다만 **그냥 지우면 무한 리다이렉트가 난다** — `_app` 가드가 "동의 쿠키는 있는데 로컬 데이터가 없는" 방문자를 루트에서 `/about` 으로 보내고 있었기 때문이다(`/about` → `/` → 앱 셸 → 가드 → `/about` …). 그래서 **가드 목적지를 `/login` 으로 먼저 바꾼 뒤** 페이지를 지웠다. 그 방문자에게 소개를 보여줄 이유도 사라졌다 — 소개는 루트가 맡고, 그는 방금 루트에서 온 사람이다. **색인 자체는 이 변경만으로 보장되지 않는다** — "발견됨"은 크롤링 우선순위 문제이고, 사이트맵 제출·색인 생성 요청·외부 링크가 따로 필요하다.

[^38]: **`robots.txt`·`sitemap.xml` 을 호스트별로 나눈 이유** — `public/robots.txt` 로 두면 **예약 서브도메인(`book.takeaseat.co.kr`)도 같은 파일을 받는다.** `proxy.ts` 의 `handleBookingHost` 가 확장자 있는 경로를 그대로 통과시키기 때문이다(실제로 그랬다). 그러면 세 가지가 어긋난다. ① 예약 호스트는 **루트 바로 아래가 매장 슬러그**라 `Disallow: /month`·`/login`·`/settings` 같은 메인 사이트 규칙이 **슬러그를 막는다**(슬러그가 `month` 인 매장은 통째로 크롤 차단). ② `Sitemap:` 이 다른 호스트를 가리키고, 예약 호스트의 `/sitemap.xml` 도 메인 URL 목록을 200 으로 줘 검색엔진이 거부하는 사이트맵이 된다(그래서 404 로 바꿨다). ③ `Allow: /` 라 **예약 확인 링크(`/{slug}/r/{token}`)까지 색인 대상**이었다 — 토큰이 어딘가 공개되면 고객 예약 내용이 색인될 수 있다. ⚠️ **토큰 페이지는 `robots.txt` 로 막지 않고 페이지의 `noindex` 로 뺀다.** 크롤을 막으면 크롤러가 그 태그를 읽지 못해 오히려 URL 만 남은 색인이 생긴다. 그리고 **`noindex` 는 로딩 분기에도 있어야 한다** — 예약을 클라이언트에서 받아오므로 **로딩 상태가 곧 서버 HTML** 이고, 거기 빠지면 JS 를 실행하지 않는 크롤러는 태그를 못 본다. 매장 예약 페이지(`/{slug}`) 자체는 색인을 **열어 둔다** — 매장 노출에 도움이 되고, 오너가 공개 예약을 켠 URL 이다. 닫으려면 `robots.txt.tsx` 의 `BOOKING_ROBOTS` 한 줄이면 된다.

[^20]: **정책 문서 단일 소스 구조** — 법률 본문은 문서당 파일 하나(`content/policies/{terms,privacy,dpa}.ts`)에만 두고, 제목 메타는 `content/policies/index.ts` 레지스트리(`navTitle`/`docTitle`/`body`)로 관리. 이 본문을 **인라인 페이지**(`/terms`·`/privacy`·`/dpa` → `PolicyPage`)·**보기 레이어**(`PolicyViewLayer`)·**풀페이지**(`/policies/:slug` → `api/policies/[slug].ts`가 `renderPolicyHtml`로 독립 HTML 응답)가 모두 공유 → 한 곳만 고치면 전체 반영. 공통 CSS도 `components/policy/policyCss.ts`(`POLICY_VARS_*`·`POLICY_ELEMENT_CSS`)에서 styled-components(인라인)·`<style>`(풀페이지) 양쪽이 같은 문자열 사용. DPA는 서버 보관(수탁) 개시 시점에 필요하므로 SNS 연동(인증) 이후에만 노출
[^21]: 회원권 관리는 `Store.useMembershipSystem` 토글 ON일 때만 aside 메뉴·`/settings/membership` 탭 노출. 상품(횟수/기간권) CRUD + 고객 발급·수동 차감. **발급은 두 가지**(0024): **판매**(금액·결제수단 → `salePrice`/`salePaymentMethod`, 받은 날 매출) / **기존 회원권 등록**(시스템 이전 판매분 — 남은 횟수·만료일 입력, 매출 없음). **결제완료에서 사용**: 결제 레이어 회원권 select → '회원권' 줄(`PaymentMethod.membership`, 남은 금액 고정), 저장 시 `/api/membership-use`(reservationId 연결, 만료 거부, 무제한권은 횟수 변화 없이 기록). 예약 조회는 그 예약에 쓴 회원권을 `usedMembership`으로 싣는다. 쓸 때 '회원권' 결제분은 이미 판매 때 매출이라 매출 제외
[^22]: 쿠폰 관리는 `Store.useCouponSystem` 토글 ON일 때만 aside 메뉴·`/settings/coupon` 탭 노출. **Phase 1만 구현** — 상품(정액 amount/정률 rate, maxDiscount·minOrderAmount·validDays·code) CRUD(`/api/coupons` owner, `server/api/coupons.ts`). **직접 발급·발급취소는 구현**(`/api/coupon-issue` staff, `server/api/coupon-issue.ts` — POST 발급 / DELETE 는 삭제가 아니라 `status='cancelled'`). 화면은 쿠폰 관리 **발급 탭**(2026-10, 그 전까지는 API만 있고 화면이 없었다). 발급 폼은 보관되지 않은 상품을 고른다. **코드형(고객이 코드 입력)은 폐지**(2026-10-16) — 폼에서 코드 칸을 없앴고 직접 발급 API 의 코드형 거부도 걷어냈다(`CouponProduct.code` 컬럼은 남아 있지만 무시). 고객 검색 상태는 회원권과 공용 훅 `components/customers/useIssueCustomerPicker.ts`. **사용 처리**는 수동(`/api/coupon-use` staff, `server/api/coupon-use.ts` — `use`: active·만료 전 → used / `restore`: used → active, 조건부 updateMany 라 연타해도 한 번). 만료는 배치가 없어 status 가 active 로 남는다 — 화면은 `couponDisplayStatus`로 만료일 지난 미사용을 '만료'로 보이고, 서버의 고객당 1장 보유 확인·사용 처리도 만료일로 거른다. 발급·사용·취소 버튼은 `hooks/useSingleFlight`로 처리 중 잠금, 발급 내역은 20건씩 더 보기. 보관(archived) 상품 발급 금지, `oncePerCustomer` 상품은 미사용(active)·만료 전 보유분이 있으면 재발급 거부(마이그레이션 `0017`). **코드형 발급(고객이 코드 입력)은 미구현** — 직접 발급 API 가 `code` 있는 상품을 명시적으로 거부한다. **결제 자동 차감(`PaymentMethod.coupon`)도 미구현** — enum 에 `coupon` 값 자체가 없다. 회원권 시스템 패턴 미러링. **결제완료에서 쿠폰 사용**: 결제 레이어에 쓸 수 있는 쿠폰 select → 고르면 '할인' 줄(쿠폰 표시·금액 고정, `computeCouponDiscount` — 정률 내림·최대 할인액·최소 결제금액)을 넣고, 저장 시 `/api/coupon-use`(reservationId 연결)로 사용 처리, 바꾸면 예전 쿠폰 되돌리기. 예약 조회는 그 예약에 쓴 쿠폰을 `usedCoupon`으로 싣는다. **매출 기준**: 할인·적립금 결제분은 매출에서 뺀다(`NON_REVENUE_PAYMENT_METHODS`, `getReservationRevenue`) — 일·월·기간·담당자 합계·결제 합계·결제수단 분포·엑셀 '금액'. **고객별 표시**: 쓸 수 있는 회원권·쿠폰(`server/db/customer-benefits.ts` `loadCustomerBenefits` — 매장 토글 꺼진 종류는 빈 배열)을 예약 상세·고객정보 정보 목록(`GET /api/customer-benefits?customerId=` staff, 훅 `useCustomerBenefits`)과 고객 예약 관리 페이지(`/api/book/reservation/[token]` 응답 `benefits`, 4개 언어 `benefitMembershipL`·`benefitCouponL`)에 보인다
[^23]: **고객 공개 온라인 예약**(`Store.useOnlineBooking` ON + `bookingSlug` 매장만). 공개 구역은 비로그인 — `proxy.ts`/`_app.tsx`/`LayoutComponent`가 `/book/*`를 인증·게이트에서 제외. 공개 API(`server/api/book/*`)는 **매장 스코프 + 데이터 최소 노출**(고객/예약 정보 절대 미반환). 페이지 `pages/book/[slug].tsx`: 서비스·담당자·날짜·시간 선택 + 이름/연락처 → 예약 생성 → `publicToken` 발급(고객 관리 링크 `/book/[slug]/r/[token]` — Phase 1d, 구현됨). 슬롯 계산은 `features/booking/availability.ts` 순수함수, 예약 생성은 트랜잭션(Serializable) 슬롯 재검증으로 동시성 방어. **노출 서비스 선택(1c)**: 오너가 `/settings/booking`에서 공개할 서비스만 선택(`BookingSettings.bookableServiceNames`→DB `bookableServiceIdsJson`), 공개 API가 필터·거부(`not_bookable`). **Phase 1d까지 구현**(공개정보·슬롯·예약생성·노출서비스 + 확인/변경/취소). **공개 URL은 서브도메인 `book.takeaseat.co.kr/{slug}`**(1e 완료) — 내부 라우트는 `/book/[slug]` 그대로 두고 미들웨어가 호스트로 분기 rewrite, 메인 도메인 구 경로는 307 이전(검증 후 308 예정). **확인/변경/취소(1d)는 구현**(오너 승인형, 마이그레이션 `0010`) — 고객은 관리 링크 `/book/[slug]/r/[token]` 에서 조회(`api/book/reservation/[token]`)하고 변경·취소를 **요청**한다(`request-change`·`request-cancel`, 즉시 반영이 아니라 `pendingAction` 으로 대기). 오너는 `api/book-requests` 로 수락/거절하며 UI 는 알림 종의 '고객 예약 요청' 칸 `layout/BookingRequestSection.tsx`(대기 건 있을 때만 칸 노출, `hooks/useBookingRequests.ts`). 같은 API 가 신규 예약 신청(`status='requested'`) 수락/거절도 겸한다. **고객 대상 알림(1f)은 미구현** — 예약 생성 시 나가는 건 오너용 Slack(`notifySlackForStore`)뿐이고 고객에게 가는 발송 경로가 없다. 마이그레이션 `0008`(채널·토글·슬러그·규칙)·`0009`(`Reservation.publicToken`·`StoreBookingSettings.bookableServiceIdsJson`)
[^29]: **로딩 표시** — 진행 표시는 `Spinner`(회전 원형) + 문구가 맡고, `RunningDino`는 대기 시간 장식이다(`clipnote`·`clipnote-ios`에서 이식, 4프레임 47×45 스프라이트 `public/dino-run.png`). 붙이는 곳은 **`LoadingOverlay` 한 곳뿐** — **화면을 덮는 로딩은 전부** 이 컴포넌트를 지나가므로(6곳: 부팅 `_app.tsx` `isBooting`, 라우트 전환 `_app.tsx` `RouteLoading`, `/login`, `/consent` 2곳, `StoreSwitcher`) 화면마다 따로 넣지 않는다. **부분 로딩은 대상이 아니다** — 목록 행·패널 안에서 도는 표시(`GuestMigrationLayer`의 `Spinner` 직접 사용, `BookingRequestSection`·`SNSLinkingSection`·`inquiry`의 인라인 "불러오는 중" 행)는 오버레이를 경유하지 않으며, 창 테두리를 도는 공룡을 거기에 넣는 건 맞지 않는다. 공룡은 창을 상자로 삼아 네 면을 걷고 코너를 도약으로 돈다. **JS가 붙기 전에도 보여야 한다** — 가장 긴 대기인 부팅 오버레이가 정작 하이드레이션 중이라 effect가 아직 안 돈다. 그래서 바닥 왕복을 styled-components `keyframes`로 깔아 두고, effect가 뜨면 `animation: none`으로 끄고 네 면 걷기를 이어받는다(**끄지 않으면 실행 중인 CSS 애니메이션이 인라인 `transform`을 계속 덮는다**). `prefers-reduced-motion`은 CSS·JS 양쪽에서 존중, `aria-hidden` + `pointer-events: none`. 상자는 `absolute inset: 0`이라 오버레이 안쪽을 그대로 쓴다 — 뷰포트 단위를 쓰면 `backdrop="blur"`처럼 패딩이 있는 변형에서 바닥이 상자 밖으로 나간다.
[^42]: **매출 기간 상한 1년**(`REVENUE_MAX_RANGE_DAYS = 365`, *간격* 기준이라 윤년 366일이 들어간다). 90일이 아닌 이유 — 이 기간은 추이 차트만 쓰는 게 아니라 **KPI·일별 목록·엑셀 내보내기가 같은 값을 공유**해서, 짧게 잡으면 분기·연간 정산과 그 기간의 엑셀 추출이 막힌다. 막는 자리는 둘이다: 날짜 입력의 네이티브 `min`/`max`(피커가 범위 밖을 회색 처리)와 `pages/settings.tsx` 의 쿼리 파싱(`clampRevenueRange`). **입력 속성만으로는 부족하다** — 직접 타이핑한 값은 브라우저가 `rangeOverflow` 로 표시만 하고 그대로 통과시키며, 북마크된 URL 도 우회한다. 날짜 변경이 전부 `replaceQuery` → URL → 파싱을 거치므로 그 파싱 지점이 유일한 관문이다. 자를 때는 끝(최근)을 남기고 시작을 당긴다. 상한 안에서도 90일이 넘으면 막대가 6px 밑으로 눌리므로 차트가 **가로 스크롤**로 넘어간다(축 라벨도 스크롤 콘텐츠 안에 둔다 — 밖에 두면 보이는 막대와 라벨이 어긋난다). 긴 범위를 주/월로 **묶는 집계는 미구현**.
[^25]: **매장 공지사항**(`StoreNotice`, 마이그레이션 `0015`). 오너가 `/settings/notice`(aside '공지사항 관리', `useOnlineBooking` ON일 때만 노출)에서 CRUD — 제목·내용·카테고리(공지/이벤트/안내)·**'노출' 체크 하나(= `visible`, 최대 3개 `MAX_VISIBLE_NOTICES`)**, 제목/내용 4개국어(`titleI18nJson`/`bodyI18nJson`, `LocalizedMessageField` 공용). 고객 예약 페이지(`book/[slug].tsx`) 랜딩·신규예약 뷰에 노출 공지를 항상 펼쳐 최신순 최대 3개(`take`). 한도는 **숨김→노출 전환 때만** 서버가 409 `visible_limit` — 한도 도입(2026-10) 전부터 4개 이상 노출 중인 매장의 기존 공지 수정을 막지 않기 위해서다(초과분은 공개 API `take`가 자른다). 원래는 '공개'·'상단 고정' 두 체크였다(#148은 '노출'을 `pinned`에 걸어 배포 순간 미고정 공개 공지가 사라지는 문제로 닫고 `visible`로 재구현). **`pinned`(마이그레이션 `0016`)는 웹 미사용이지만 iOS 앱이 아직 '상단 고정'으로 보내고 non-optional로 디코드하므로 API 응답·수신·pin 한도는 유지.** 공개 API(`book/[slug].ts`)는 테이블 미존재 시 `[]` 방어(마이그레이션 지연 무중단). 새 Store 토글 없이 `useOnlineBooking` 재사용

### 도메인 모델 (`client/features/`)

| 파일 | 모델 | 핵심 필드 |
|------|------|----------|
| `reservations/model.ts` | `Reservation` | id, date, startTime/endTime, customerId, assigneeId?, service, status[^4], price, naverBookingId?, channel[^5], publicToken?(온라인예약 고객 관리 링크) |
| `customers/model.ts` | `Customer` | id, name, tel, points, memoTags, pointHistories. 헬퍼: `formatTel`(표시 000-0000-0000)·`normalizeTel`(저장용 숫자만, 단일 출처)·`compareCustomerName`/`sortCustomersByName`(이름 한글 오름차순, `Intl.Collator('ko',{numeric:true})` + 동명이인 id 안정 정렬) |
| `customers/merge-suggestion.ts` | - | 마스킹 이름 병합 제안의 순수 함수 — 그룹 규칙(`detectMergeGroups`/`isMaskedName`/`isMaskedNameMatch`/`buildMergeGroupKey`) + 예약 집계·기준 선정(`summarizeCustomerReservations`/`selectMergeTarget`/`selectManualMergeTarget`) + 레이어 공용 타입(`MergeSelection`/`mergeSources`). 훅·모달·주소록이 재사용 ([고객 병합](#고객-병합)) |
| `customers/chosung.ts` | - | 한글 초성(첫소리) 검색 — `getChosung`(음절→초성, 비한글은 그대로 통과)·`isChosungQuery`(입력이 초성 자모로만 구성됐는지)·`matchesChosung`(초성 질의를 이름의 초성열에 부분일치, 초성 질의가 아니면 항상 false). 고객명단(`pages/address.tsx`)·헤더 고객검색 레이어(`layout/HeaderSearchLayer.tsx`)가 기존 이름 매칭에 OR로 추가해 재사용. 두 호출부는 대소문자·트림 규칙이 이미 서로 달라 통일하지 않았다 |
| `customers/search-highlight.ts` | - | 검색 매치 하이라이트 구간 계산 — `findMatchRange(text, query, {caseInsensitive})`. 일반 부분일치 우선, 없으면 `chosung.ts` 초성 부분일치. `ui/HighlightMatch.tsx`(신규 — 매치 구간을 `<mark>`로 감싼다, 고객명단·헤더 검색 레이어 공용)가 소비 |
| `customers/aggregate.ts` | `CustomerAggregate` | **고객 첫 방문일·예약 집계의 단일 규칙**(#342) — `firstVisitDateByCustomer`(취소·노쇼만 방문 아님, **확정대기는 방문**)·`summarizeCustomers(rows, today)`(건수·예약·취소·완료·노쇼·최근 시술·마지막 방문, 지난 진행 예약은 완료 — 주소록 통계와 같은 규칙). 서버(`/api/customers`·`/api/customers/summary`)와 게스트 화면(`calendarStore`)이 같이 쓴다. `nextFirstVisitDate(current, counted, complete)`: 스토어가 화면 예약으로 센 값을 반영할 값 — 게스트는 센 값, **서버 모드는 더 이른 방문만**(맵이 일부 달이라 늦춰진 값은 틀린 '신규' 배지를 붙였다) 반영하고 나머지는 `refreshFirstVisitDates` 까지 지금 값을 둔다(테스트). 매출 신규/재방문(`reservations/revenueStats.ts`)은 별도 규칙 |
| `reservations/revenueStats.ts` | - | **매출 계산**(`utils/revenue.ts` 는 이 모듈 재수출, #350) — 일·월·기간 매출, `getRevenueInsights`, 운영 지표. 신규/재방문: **기간 안 대상 예약이 있는 고객은 기간 시작 전 대상 예약(같은 담당자·모드 규칙)이 없으면 신규**, 재방문의 '이전 방문'은 시작 전 마지막 대상 날짜 = `getPriorVisitDates(…, from, …)`. 그래서 `getRevenueInsights` 는 맵이 기간만 들고 있어도 되고, 이전 방문일을 **필수 인자**로 받는다(서버 `/api/reservations/summary?priorVisitsBefore=` 또는 게스트 로컬 맵). 고객 "신규" 표시(`customers/aggregate.ts`)와 다른 규칙 |
| `reservations/revenueSummary.ts` | `YearMonthSummary` | 연 보기 달별 `{count, revenue}`(`summarizeYear` — 건수=담당자만 거른 전체 상태, 매출=`getMonthlyRevenue` 'booked') + `/api/reservations/summary` 쿼리 해석. 서버·게스트 공용 |
| `customers/customerReservations.ts` | - | 고객 화면(상세·주소록 펼친 행·병합 레이어)의 고객별 예약 = **화면 맵 중 그 고객 것 + 서버 `?customerId=` 목록 중 맵에 아예 없는 것**(`overlayCustomerReservations`, #345). 맵에 있는 예약은 맵 값이 이긴다(저장 전 낙관적 변경). 제외 기준이 맵 **전체** 번호인 이유: 다른 고객으로 옮긴 예약이 서버 목록에 남아 다시 붙지 않게. 서버 모드 맵은 받은 달만 들고 있으므로(아래 `monthLoad.ts`) 맵 밖 예약은 서버 목록에서 온다 |
| `loading/serverValue.ts` | `ServerValue` | 서버에서 받아야 맞는 값의 화면 상태 판정 `resolveServerValue(remote, fetched, failed, local)`. 서버 모드는 받기 전 `loading`, 받은 값 없이 실패면 `error`, 다시 받다 실패면 이전 값, 게스트는 `local()` 바로. `readyValueOr`(계산용 대체값). 매출·연 보기·담당자 건수·주소록 건수·고객별 예약이 쓴다. 테스트 |
| `reservations/monthLoad.ts` | - | 달 단위 불러오기 규칙 — `monthOf`·`addMonths`·`monthsBetween`·`monthRuns`(이어진 달 묶음 → 요청 하나)·`replaceMonths`(받은 달의 날짜 칸을 통째로 바꾸고, 그 달로 옮겨 온 예약은 다른 달 칸에서 뺀다). 스토어 `ensureMonths` 가 쓴다 |
| `customers/similar.ts` | `SimilarCustomer` | 고객 수정 중 "비슷한 고객" 추천의 순수 함수 — `findSimilarCustomers({customers, excludeId, name, tel, limit})`. 번호는 `model.ts` 의 `normalizeTel` 후 **양방향 부분일치**(입력이 짧을 수도, 저장된 쪽이 하이픈 때문에 길 수도 있다), 최소 4자리(3자리면 `010`으로 전 고객이 걸린다). 이름은 `pages/address.tsx` 검색과 같은 규칙(부분일치 + `chosung.ts`), 최소 2글자. 정렬은 `번호+이름` > `번호` > `이름` — 동명이인은 흔하지만 같은 번호는 대개 같은 사람이다. `overlays/CustomerDetail.tsx` 가 수정 모드에서만 소비. **표시만 하고 병합은 하지 않는다**(병합은 되돌리기가 있는 `merge-suggestion.ts` 흐름) |
| `memberships/model.ts` | `MembershipProduct`/`CustomerMembership` | 회원권(횟수·기간권, 적립금과 별개). product: totalCount?/validDays?/price/status, 발급분: remainingCount/expiresAt?/status |
| `assignees/model.ts` | `Assignee` | id, name, schedule(7일), status[^6], color, phone. 헬퍼: `summarizeSchedule`(7행을 연속 동일 근무시간끼리 묶어 `월~금 10:00~20:00 · 토~일 휴무` 형태로 — 담당자 카드 읽기 모드 한 줄 표시용. `enabled=false`면 남아 있는 start/end 를 무시하고 휴무로 묶는다) |
| `services/model.ts` | `ServiceItem` | name, durationMinutes, category, price |
| `services/default-services.ts` | - | 업종(ShopType) union + 업종별 기본 서비스·카테고리 색상(Partial, 온보딩용) |
| `store-settings/model.ts` | `StoreSettings`/`BookingSettings` | businessHours, closedDates(특정 날짜 휴업일), `closedWeekdays`(정기 휴무 요일, 0=월…6=일 — DB는 `StoreBusinessHour.enabled=false`로 저장, `sanitizeClosedWeekdays`로 정규화), pointSettings(적립률, 충전규칙), 캘린더 휴무 판정 `getStoreClosedKind`/`STORE_CLOSED_LABEL`[^40]. `BookingSettings`(공개 예약 규칙: slotIntervalMin·minLeadMinutes·maxAdvanceDays·allowAssigneeChoice·**contactTel**[매장 연락처 — 고객 문의·개인정보 열람/삭제 요구 창구. 온라인예약 사용 시 **필수**, 서버가 검증. 지역번호·대표번호는 자릿수 규칙이 달라 `formatTel` 재포맷 없이 **입력 원문 그대로** 저장·표시]·noticeText·`bookableServiceNames`[노출 서비스 화이트리스트, null=전체]) + slug 검증(`isValidBookingSlug`)·노출 헬퍼(`parseBookableServiceNames`/`areServicesBookable`) |
| `booking/availability.ts` | - | 공개 온라인 예약 슬롯 계산 순수 함수(`computeAvailableSlots`/`pickAssigneeForSlot`). 서버 API가 재사용. 영업시간−기존예약−담당자스케줄−소요−최소사전시간, 담당자 용량 모델[^23] |
| `booking/routing.ts` | - | **고객 예약 공개 호스트·경로 단일 소스**(미들웨어와 공유하는 Edge 안전 순수 모듈). `BOOKING_HOST`(`NEXT_PUBLIC_BOOKING_HOST` 오버라이드)·`isBookingHost`/`isMainHost`/`resolveRequestHost`·`bookBaseForHost`(호스트별 접두 `''`\|`/book`), 언어 코드(`BookLang`·`BOOK_LANGS`·`isBookLang`), 공개 URL `bookHref`·내부 라우트 `bookRoute`, 언어 결정(`preferredBookLang`: 손님이 고른 언어 쿠키 `tas-book-lang` > Accept-Language q 순 > 한국어 · `bookLangRedirectPath`). `i18n.ts`가 언어·경로 API를 재export |
| `booking/i18n.ts` | - | **고객 예약 페이지 다국어**(ko/en/ja/zh). UI 문구 사전(`BOOK_STRINGS`)·언어 목록(`BOOK_LANGS`)·로케일 포매터(`formatDurationL`·`formatBookDateLabel`·`formatPriceL`·`statusLabelL`·`dowLabelL`)·업종 라벨 번역(`localizedStoreLabels`, category 기준)·hreflang 주소(`bookAlternates`). 매장 오너 콘텐츠(매장명·서비스명·안내문·담당자명)는 오너가 넣은 번역(`pickI18n`, 없으면 한국어). 예약 요약(`serviceSummary` '커트+펌')은 서버가 `splitServiceSummary` 로 서비스별로 쪼개 번역을 붙여 내고 화면이 `serviceSummaryL` 로 고른다(관리·조회·완료 화면)[^24]. ⚠️ 개인정보 안내 **전문** 2종은 한국어만(법률 검토 전) |
| `store-settings/labels.ts` | - | 업종 마스터 목록·category별 표시어(담당자/서비스)·`getStoreLabels`/`sanitizeShopType` ([업종별 라벨](#업종별-라벨-담당자서비스-표시어)) |
| `local-db/storage.ts` | - | 게스트 모드 로컬 스냅샷 (`takeaseat.local-db.v1`). `shouldUseLocalDb()`로 모드 판정(세션 저장소 `takeaseat.authenticated`, `_app.tsx` 가 쓴다 — **세션 확인 중(`loading`)엔 건드리지 않는다**: 지우면 새로고침 직후 빈 스토어로 게스트 계산이 돌아 '총 매출 0원'이 비쳤다), 게스트 약관 동의 버전 헬퍼(`getGuestTermsVersion`/`setGuestTermsAgreed`) — `lib/local-db`로 re-export |

[^4]: status: `active` · `completed` · `cancelled` · `noshow`
[^5]: channel: `네이버예약` · `현장방문` · `전화예약` · `온라인예약`(공개 부킹 페이지 경유)
[^6]: Assignee status: `재직` · `휴직` · `퇴직`

### 상태관리 (`client/store/`)

| 파일 | 역할 |
|------|------|
| `calendarStore.ts` | 메인 Zustand 스토어[^7]. 캘린더 상태, 예약/고객/담당자/서비스 데이터, UI 상태, 동기화 알림, 액션 메서드 모두 포함. `serviceCatalog`/`assignees` 초기값은 빈 배열(부팅 게이트와 연동) |
| `calendarStoreHelpers.ts` | 동기화 헬퍼 (데이터 fetch & store 갱신). 서버 쓰기는 전부 `requestServerSync` 를 거친다 — 실패를 삼키지 않기 위한 단일 통로[^35] |
| `calendarStoreAssigneeHelpers.ts` | 담당자 상태 빌더 (add, update, delete) |
| `calendarStoreReservationHelpers.ts` | 예약 상태 빌더 (reservationMap 조작) |
| `calendarStoreOverlayHelpers.ts` | 오버레이(모달) 상태 관리 |
| `calendarStoreServiceHelpers.ts` | 서비스 카탈로그 상태 빌더 + 서비스 변경(소요시간·가격·이름) 시 앞으로의 미결제 예약 일괄 반영(`buildServiceCatalogReservationUpdates`, 수동조정 건 보존) |
| `calendarStoreStoreSettingsHelpers.ts` | 매장 설정 상태 빌더 |
| `toastStore.ts` | 토스트 알림 |

[^35]: **낙관적 UI 는 유지하되 실패는 알린다.** `fetch` 는 500·403·401 에도 정상 resolve 하므로 `res.ok` 를 보지 않으면 실패가 `.catch` 에 걸리지 않는다. 예전엔 쓰기 12곳이 `.then(() => undefined).catch(() => {})` 이거나 아예 핸들러 없는 떠다니는 promise 여서, **예약 취소·삭제가 서버에서 실패해도 화면은 성공한 것처럼 남았다**(새로고침하면 되살아남). 주석에는 "나중에 재시도"라 적혀 있었지만 재시도 코드는 없었다. 지금은 `res.ok` 를 확인하고 실패 시 error 토스트를 띄운다. 로컬 상태를 **되돌리지는 않는다** — 되돌리면 방금 입력한 내용이 사라지고 일시적 네트워크 오류에도 작업을 잃는다. 되돌리기(롤백·재시도 큐)는 미구현.

[^7]: 주요 상태: `reservationMap`(날짜별 예약 맵), `customerMap`(ID별 고객), `assignees[]`, `serviceCatalog[]`, `storeSettings`, `syncNotifications[]`, `reservationHistory[]`, `loadedMonths`(받은 달 `YYYY-MM`). **서버 모드 `reservationMap` 은 받은 달만 든다** — `ensureMonths(from,to)`/`ensureVisibleMonths()`(보이는 달 ±1 + 오늘 달)/`reloadVisibleMonths()`(받은 달 비우고 보이는 달만 다시, 네이버 동기화·고객 병합 뒤)/`findOverlapLoaded`(겹침 검사 전 그 날짜 달을 받는다 — 새 예약·상세 수정·끌어 옮기기 모두). 받는 중 저장이 시작되면 결과를 버리고 다시 받는다(저장 전 값을 덮지 않게). 일부만 든 맵이 게스트 스냅샷 저장으로 새지 않게 `syncReservationState` 가 서버 모드·`markReservationMapPartial` 두 겹으로 막는다(테스트 고정). 게스트는 스냅샷 전체 그대로

### 커스텀 훅 (`client/hooks/`)

| 파일 | 역할 |
|------|------|
| `useStoreLabels.ts` | 매장 업종(shopType)에 맞는 `{assignee, service}` 표시어 반환 (업종별 라벨) |
| `useNaverBookingSync.ts` | 네이버 예약 동기화[^8]. 자동 폴링, 중복 감지, 알림 생성, conflict 큐 관리. 미해결 충돌쌍의 localStorage 영속화도 여기 있다(처리 여부는 서버가 갖는다[^32]). 저장된 충돌쌍은 옛 사본일 수 있어 **충돌 창(`NaverSyncConflictModal`)이 두 예약 날짜의 달을 받고, 맵에 없는 쪽은 `lookupReservation` 으로 새로 받은 뒤** 판정한다(그 전엔 지연 스피너·확인 막음, 실패면 `LoadError`). 카드 클릭은 `openReservationById` — 옛 사본을 넘기면 헤더가 `rememberReservation` 으로 맵에 넣었다. 다른 날로 옮겨진 예약은 그 날 겹침 계산에서 뺀다 |
| `useCustomerMergeSuggestion.ts` | 마스킹 이름 병합 제안 감지·큐 (게스트 모드 제외). 규칙은 `features/customers/merge-suggestion.ts`. 재감지는 고객 목록의 **내용**(id·이름·연락처 시그니처)이 바뀔 때 — 수만 보면 이름 수정에 반응하지 못한다. 그룹 후보는 늘 1명이라 기준 고객 기본값도 그 1명(예약 안 봄, #345). 카드의 건수·최근 예약은 모달이 고객별 조회로 받는다 |
| `useCustomerReservations.ts` | 고객 화면용 서버 조회(#345). `useCustomerReservations(ids)` → `{byCustomer, retry}`: 고객별 `GET /api/reservations?customerId=` 를 `customerReservations.ts` 규칙으로 맵과 합침(ids 가 비면 맵을 구독하지 않는다, 주소록 행 수천 개). 고객마다 `ServerValue`(`loading`·`error`·`ready`, `features/loading/serverValue.ts`). **서버 모드에서 처음 받기 전이면 `loading`, 처음 받기부터 실패면 `error`**. 화면은 그동안 건수·노쇼·목록 대신 `Spinner $delay={SPINNER_DELAY_MS}`, 실패면 `LoadError`(다시 시도, 실패한 고객을 함께 다시 받는다). 처음 0.3초는 숫자 없는 제목·빈칸으로 자리만 지키고(`visibility: hidden`, 같은 높이) 그 뒤에도 아직이면 스피너가 보인다. 지연은 `features/loading/delayedReveal.ts`(가짜 타이머 테스트), 판정은 `customerReservationsResult`(테스트). 받아 둔 달 일부로 그리면 '예약 내역 (0)'·'등록된 데이터가 없습니다'가 먼저 보였다가 바뀌었고, 예전엔 처음 받기 실패면 맵 값만 내 일부만 센 숫자가 맞는 숫자처럼 남았다. 다시 받다 실패하면 이전 목록 유지. 비슷한 고객 줄은 버튼 안이라 다시 시도 버튼 없이 '예약 불러오지 못함'만. `useCustomerSummaries(local)`: 주소록 건수·최근 시술 `GET /api/customers/summary`(같은 판정, 게스트는 `local()`). 주소록은 받기 전·실패면 행 배지를 자리만 지키고 숨기고(0 을 그리지 않는다) **검색칸 옆에 한 번만** 스피너·`LoadError`. 목록 위 줄로 두면 받는 순간 사라지며 목록이 36px 올라가 다음 클릭이 빗나갔다. `loadCustomerReservations(ids)`: 수동 병합 버튼용 1회 조회, **실패면 throw**(창을 열지 않고 토스트). **다시 받는 때**: 맵이 바뀌고(달 불러오기로 바뀐 것은 빼고, `reservationEditSeq()`) 300ms 뒤 `reservationSavesSettled()`(스토어의 예약 저장 대기열)가 끝나면. 저장 전에 받으면 지운 예약·옮긴 예약이 서버 목록에 남는다. 게스트는 받지 않음 |
| `useReservationLookup.ts` | 예약 하나 찾기(#348). `lookupReservation(id)` — 맵에 있으면 맵 값, 없으면 서버 모드에서만 `GET /api/reservations?id=` 로 받아 스토어 `rememberReservation` 으로 맵에 넣는다(이미 있으면 맵 값 우선, 게스트는 넣지 않음 — 스냅샷으로 저장되므로). `openReservationById` 는 못 찾으면 알림 문구. **상세는 선택 번호를 맵에서 찾아 그리므로 맵 밖 예약은 맵에 넣어야 열린다** — 상세를 여는 store 동작·헤더가 이미 넣는다. `useReservationHistory` — 예약 상세 이력을 열 때 그 예약 것만 받고, 이 예약 이력이 늘면 저장이 끝난 뒤 다시 받는다(규칙 `features/reservations/lookup.ts`). `{history, count, retry}`: '변경 이력 (n)' 숫자는 `count`(`ServerValue`) — 서버 모드는 받기 전 지연 스피너, 받은 값 없이 실패면 `LoadError`(스토어 이력은 이 세션에서 생긴 것뿐이라 세지 않는다). 404(만드는 중인 새 예약)는 스토어 이력이 전부라 `ready` |
| `useDateMonths.ts` | `useDateMonths(dateKeys, enabled?)` → `{status, retry}`: 그 날짜들의 달을 `ensureDateMonths` 로 받고 `loading`·`error`·`ready`(판정 `resolveServerValue`, "달을 받았나"는 `features/loading/monthsLoaded.ts`, 테스트). 맵은 받은 달만 들고 있어 **단건 조회로 맵에 든 예약 하나로 센 숫자는 일부다**('1건 중 0건 보냄'·'0건 · 0원'). 한 번 받은 뒤엔 재조회(탭 복귀)가 `loadedMonths` 를 비워도 `ready` 유지(맵엔 옛 전체 값, 깜빡이지 않게). 게스트는 바로 `ready`. 쓰는 곳: 월·연 아래 예약 목록(`ReservationListSection`), 안내 목록(`NoticeListLayer`)·배너/알림 종(`useRemindAlert`, 받기 전·실패면 안 띄움), 네이버 충돌 창 |
| `useServerJson.ts` | `useServerJson(url \| null)` → `{data, failed, retry}`: JSON 조회, 화면 예약 맵이 편집으로 바뀌면 저장이 끝난 뒤(`useReservationsSettledTick`, 달 불러오기는 세지 않음) 다시 받는다. `data` 는 지금 url 로 받은 값만(그 전·다른 url 이면 undefined, 다시 받다 실패해도 받은 값은 둔다), `failed` 는 지금 url 의 마지막 받기 실패. 화면 상태는 `resolveServerValue` 로 판정. url null(게스트)이면 받지 않음 |
| `useRevenueReservations.ts` | 매출·연 보기 서버 조회(#350). `useRevenueReservations(from,to,담당자,모드)` — `?from=&to=` 기간 예약(**달력 맵에 섞지 않음**) + 이전 방문일. `useYearSummary(year, 담당자)` — `summary?year=`. 둘 다 `{state: ServerValue, retry}`. 게스트는 스토어 맵으로 같은 순수 함수 계산. 서버 모드 받기 전은 `loading`(매출은 0.3초 지연 스피너, 연 보기는 달 칸마다 작은 지연 스피너), 받은 값 없이 실패면 `error`(`LoadError` + 다시 시도, 매출은 엑셀 버튼도 막고 알림). 맵이 일부라 대신 셀 수 없다. 매출은 기간 예약·이전 방문일 둘 다 받아야 `ready`. 연 보기 오류는 격자 가운데 한 번(빈 칸이 '예약 0건'으로 읽히지 않게). 담당자 영구 삭제 창의 건수도 같은 판정(`AssigneeManageSection`, 실패면 창 안에 `LoadError`) |
| `useRouteChangeSync.ts` | 라우트 변경 시 데이터 동기화 |
| `useIsomorphicEffect.tsx` | SSR 안전한 useEffect |
| `useAutoTranslate.ts` | 설정 다국어 칸 **"자동 번역"** 버튼 공용 훅. 브라우저 내장 Translator API(데스크톱 Chrome 138+·Edge 148+)로 ko→en/ja/zh, 순수 로직은 `features/translation/autoTranslate.ts`. **누를 때만** 세 칸을 덮어 채우고(저장 때 자동 번역 없음), 결과·내려받는 중은 토스트. 미지원(휴대폰 웹·사파리·파이어폭스)은 버튼 대신 안내 한 줄 "자동 번역은 PC의 크롬·엣지에서 사용해 주세요", 지원 브라우저라도 모델을 못 받거나(`unavailable`) 실패하면 같은 문구를 토스트로(사용자 결정 2026-12-03). 직접 입력은 어느 경우든 그대로. 첫 렌더는 `supported=null`(하이드레이션 불일치 방지). 진행 중엔 `disabled` 대신 `aria-disabled`(포커스가 body 로 빠지지 않게). `availability` 가 끝나지 않는 Chromium 셸(Claude 앱 내장 브라우저)이 있어 4초에서 끊는다 — 모델을 받는 `create` 는 클릭 활성화(약 5초)가 살아 있어야 해 그보다 짧게. 쓰는 곳: 매장명·담당자명·서비스명(수정·추가)·`LocalizedMessageField`(예약 안내문구·공지). 앱(안드로이드·iOS)엔 없음 |

[^8]: 동기화 주기: 자동 폴링. Gmail에서 네이버 예약 메일 조회 → 파싱 → 예약 생성/취소. 확정·취소 알림은 서버 `SyncNotification`(30일), 중복예약 알림만 localStorage `sync-notifications`

### 유틸리티 (`client/utils/`, `client/lib/`)

| 파일 | 역할 |
|------|------|
| `utils/reservations.ts` | 예약 헬퍼 (groupByDate, findOverlap 등) |
| `utils/customers.ts` | 고객 헬퍼 (toCustomerMap, syncFirstVisit) |
| `utils/assignees.ts` | 담당자 헬퍼 (re-export from features) |
| `utils/services.ts` | 서비스 헬퍼 (getServiceColor, sumPrice, calcEndTime) |
| `utils/revenue.ts` | 매출 계산 — `features/reservations/revenueStats.ts` 재수출 |
| `utils/revenue-export.ts` | 매출 Excel 내보내기 (xlsx). **xlsx 는 npm 이 아니라 SheetJS CDN tarball**(npm 은 0.18.5 에서 멈춰 보안 패치 없음). Dependabot 이 추적하지 않으니 새 판은 cdn.sheetjs.com 에서 직접 확인, 설치·배포 빌드가 그 CDN 에 기댄다. 쓰기만 하고 읽기(`XLSX.read`)는 안 함 |
| `utils/calendarDerived.ts` | 캘린더 파생 상태 |
| `utils/timeRound.ts` | 시간 반올림 |
| `utils/timelineRange.ts` | 캘린더 시간축 범위 파생 (`getTimelineRange(viewType, businessHours)`: 영업시간 기준 floor/ceil, 0~24 클램프. 뷰별 패딩 `VIEW_PADDING_HOURS`는 현재 전부 0=영업시간 그대로). Timeline·TimelineTitle이 구독 |
| `utils/labels.ts` | 표시 라벨 공통 (`ROLE_LABELS` 오너/멤버, `PROVIDER_LABELS` Google/Kakao/Naver) |
| `utils/terms.ts` | 약관 동의 버전 상수 `CURRENT_TERMS_VERSION`(현재 `2026-06-16`)과 **서버가 읽는 게스트 쿠키 이름 `GUEST_TERMS_COOKIE`** 정의 (게스트 동의 헬퍼·쿠키를 심는 쪽은 `features/local-db/storage.ts`. `features/**` 가 바깥을 import 하지 않는 경계라 이름이 양쪽에 있다 — 바꾸면 함께 고칠 것) |
| `lib/page-data.ts` | SSR 페이지 데이터 로딩 |
| `lib/local-db.ts` | 게스트 모드 로컬 DB (re-export from features) |
| `lib/authz.ts` | 권한 관리 |
| `lib/seo.ts` | SEO 상수 (`SITE_URL`, `SITE_TITLE`, `LANDING_DESCRIPTION`, OG/Twitter 메타값). **외부 플랫폼(네이버·당근·카카오) 통합 예약 관리는 미구축이라 문구·키워드·공유 이미지(`public/img-share.png`)에서 제외** — 실제 제공 범위(예약·고객·담당자·매출)만 적는다. **손님 예약 페이지(`/book/[slug]`)만 예외**: 링크 미리보기 카드(og·twitter 제목·설명, `og:locale`, `og:url`)를 `getServerSideProps` 가 `findBookableStore` 로 매장 이름을 읽어 `bookOgMeta`(`features/booking/i18n.ts`, `매장 이름 · 온라인 예약` + 언어별 `metaDescription`)로 만들고, `_document` 가 `pageProps.og` 로 공통 값을 갈아 끼운다(카톡 등 크롤러는 JS 를 안 돌려 서버 HTML 에 있어야 함). 매장이 없으면 일반 예약 문구 |
| `lib/gmail-status.ts` | Gmail 연동 상태 조회 (`/api/gmail/status`, 페이지 로드당 1회 캐시) |
| `scripts/backfill-assignee-legacyid.mjs` | 담당자 null legacyId 백필 스크립트 (`--dry-run` 지원) |
| `scripts/recalc-reservation-endtimes.mjs` | 서비스 duration 변경 후 기존 예약 endTime 재계산 (매장별 카탈로그 기준, 기본 dry-run / `--apply`로 반영, 대상: active·미결제) |

### 인증 (`client/auth.ts`)

NextAuth 5.0 설정. Google·Kakao·Naver OAuth 지원.
- Google: 기본 스코프(openid email profile)만 사용 — **로그인 전용**. Gmail 권한은 별도 연동 플로우(`/api/gmail/connect`)에서 요청
- JWT 세션 전략
- 로그인 시 `syncAuthUser()`로 DB 사용자 동기화 + 초대 코드 처리
- 초대코드 없이 신규가입 시 새 매장(owner) 자동 생성 (`onboarded: false` — 이후 온보딩 진행)
- **계정 연동/병합**: 기존 로그인 상태에서 타 프로바이더 연결(`/api/account/link`). 해당 계정이 다른 유저 소유면 `pendingMerge`를 세션에 실어 병합 플로우(merge-preview → merge) 유도
- **멀티매장**: `preferredStoreId`(세션 update로 갱신) 기반으로 `resolveUserMembership()`이 활성 매장 결정. jwt 콜백이 매 요청 `role`/`storeId`/`onboarded`를 DB에서 재조회
- `authorized` 콜백: `loginError='no-account'` 시 `/login`으로 리다이렉트
- **Apple 로그인(iOS 앱 전용, 웹 버튼 없음)**: 웹 OAuth 를 거치지 않고 `POST /api/mobile-auth/apple` 이 identityToken 을 직접 검증해 앱 토큰을 준다. provider `apple`, providerSub = 토큰 `sub`. 사용자 찾기·만들기는 다른 SNS 와 같은 `syncAuthUser`(이메일 자동 연결 포함) — 단 `email_verified` 인 이메일만 넘긴다(비공개 릴레이 주소면 어차피 안 맞는다). 이름은 첫 로그인에만 온다. nonce 는 앱이 원래 값의 SHA256(16진 소문자)을 Apple 에 주고 서버엔 원래 값을 보낸다. 웹 SNS 연동 화면(`SNSLinkingSection`)은 고정 목록이라 Apple 행이 없고, `unlink` 도 Apple 을 받지 않는다. 환경변수 `APPLE_BUNDLE_ID`(기본 `kr.co.takeaseat.app`)·`APPLE_TEAM_ID`·`APPLE_KEY_ID`·`APPLE_PRIVATE_KEY`(뒤 셋이 없으면 토큰 교환·철회만 건너뜀). refresh token 은 기존 `AuthAccount.refreshToken` 칸(스키마 변경 없음)
- **약관 동의 게이트**: jwt 콜백이 매 요청 `User.agreedTermsVersion`을 `token.termsVersion`으로 노출. `CURRENT_TERMS_VERSION`(`utils/terms.ts`)과 불일치 시 `/consent`에서 재동의 유도 (게스트는 localStorage 기반)

### 부팅/마이그레이션 (`client/pages/_app.tsx`)

- **부팅 게이트**: 서비스·담당자·예약 3종 데이터가 준비될 때까지 전체 오버레이로 가림 (새로고침 시 기본값 플래시 방지). 로그인/온보딩 페이지는 제외
- **첫 로드는 보이는 달 ±1 + 오늘 달 예약만**(`ensureVisibleMonths`, 이력은 받지 않음 — 상세를 열 때 그 예약 것만). 성능 DB(예약 3만 건 매장)에서 첫 조회가 9.38MB·1초 → 0.40MB·0.1초. 달 이동 때 새 달 ±1 을 받고(받은 달은 다시 안 받음), 탭에 30초 넘게 나가 있다 돌아오면 보이는 달을 다시 받는다. 받기 실패는 '다시 시도' 토스트.
- **예약·고객의 유일한 첫 로드**: `index`·`settings`·`address` 의 SSR 은 세션·권한·`storageMode` 만 본다(데이터 없음). 전엔 SSR 이 같은 전체 조회를 한 번 더 해 HTML 이 예약 3만 건 매장에서 11.6MB 였다(#334). 그래서 페이지 이동은 서버를 다시 읽지 않는다 — 쓰기 뒤 최신화는 리로드나 API 재조회로 한다. 첫 조회 실패 시 새로고침 토스트. **페이지에서 스토어 값으로 만든 맵을 다시 `setCustomerMap` 등에 넣지 말 것** — `setCustomerMap` 이 늘 새 객체를 만들어 무한 갱신 루프가 된다(주소록에서 실제로 났다).
- **게스트 → 서버 마이그레이션**: 인증 후 로컬 스냅샷에 데이터가 있으면 `/api/migrate-local` POST (owner만). **단, `termsVersion===CURRENT_TERMS_VERSION`(DPA 등 동의 기록 완료) 이후에만 실행** — 수탁자(서버) 저장 전에 위탁계약 동의가 선행되도록 보장. 성공 또는 409(이미 설정된 매장) 시 재시도 중단. 전체 데이터 병합 플로우는 [게스트 → SNS 연동](#게스트--sns-연동-데이터-마이그레이션) 참고
- **앱 레벨 DPA 동의 레이어**: 게스트 동의 보유자가 SNS 연동했고 DB 동의 기록만 없으면(`/consent` 우회 케이스) 앱 위에 `ConsentDpaLayer` 노출 → `POST /api/consent` 후 마이그레이션 진행

---

## 백엔드 API

### 데이터 API (`server/api/` — `client/pages/api/*`에서 re-export)

| 파일 | 엔드포인트 | 메서드 | 권한 | 설명 |
|------|-----------|-------|------|------|
| `reservations.ts` | `/api/reservations` | GET/POST/PUT/PATCH(staff) / DELETE(manager) | - | 예약 CRUD + 상태 변경. legacyId↔CUID 변환. **GET 조회 파라미터**(`features/reservations/listQuery.ts`, #337): 없음=400(`from, id or customerId is required`, 모르는 키만 있어도 같음. 예약 전부+이력 전부를 주던 전체 응답은 웹·iOS 0.43.0·안드로이드 v0.18.0 이 달 단위로 옮긴 뒤 #358 에서 없앴다) · `from`/`to`=그 기간(양끝 포함, `to` 생략=끝 없음, 최대 400일, `{reservations}`만) · `id`=예약 하나+그 이력(`{reservation, history}`, 없거나 남의 매장 404) · `customerId`=그 고객 전 기간(없는 고객은 빈 목록). 섞으면·형식 틀리면 400. 기간 끝은 **`to` 다음 날 자정 미만**으로 비교 — `lte <to>T00:00` 이면 자정이 아닌 시각으로 들어간 행(성능 DB 시드 등)이 그 날에서 빠진다. 신규/취소/노쇼/삭제/변경 시 Slack 알림(`notifySlackForStore`). DELETE=영구삭제(매니저 이상). **`publicToken` 있는 건(예약페이지 유입)은 삭제 시 `DeletedBooking` 흔적을 트랜잭션으로 남긴다** — 고객 관리 링크가 404로 죽지 않게[^39] |
| `customers.ts` | `/api/customers` | GET/PUT/POST(staff) / DELETE(owner) | - | GET 조회(**`firstVisitDate` 는 저장 칸이 아니라 매장 예약으로 계산**, #342 — 칸은 화면이 예약을 바꿀 때마다 써 넣던 값이라 어긋나 있었고, 이제 아무도 읽지 않는다. 병합·해제·PUT 이 쓰는 건 그대로), PUT 다건 upsert, **POST 단건 저장(신규 고객→예약 레이스 방지)**, DELETE 고객 삭제 = **익명 처리**(오너 전용, 0023): 이름 "삭제된 고객"·연락처·메모·적립금·병합/변경 이력 삭제, `deletedAt` 기록, **예약(시술 내역·매출)은 남김**(메모·네이버 링크·관리 링크만 비움), **받은 금액이 기록된 적립금 충전 이력도 남김**(매출). POST/PUT 은 삭제된 고객을 되살리지 않는다(409/건너뜀). 클라이언트는 `deleted` 고객을 customerMap 에 두고 고르는 목록(`isSelectableCustomer`)에서만 뺀다 — 빼면 새 고객 번호(최댓값+1)가 재사용된다 |
| `reservations-summary.ts` | `/api/reservations/summary` | GET | staff | 매출·연 보기 요약(#350, `features/reservations/revenueSummary.ts`). `?year=YYYY[&assigneeId=]` → `{year, months:[{count,revenue}]×12}`(연 보기). `?priorVisitsBefore=<from>&to=<to>&mode=booked\|completed[&assigneeId=]` → `{priorVisits:{고객번호:날짜}}` — 기간에 예약이 있는 고객의 기간 전 마지막 매출 대상 방문일(매출 신규/재방문, 판정 칸만 select). `assigneeId=0`=미지정. 날짜 비교는 기간 조회와 같은 서버 로컬 자정 |
| `reservations-notice.ts` | `/api/reservations/notice` | POST·DELETE | staff | 손님 안내 **보냄 표시**(웹·앱 공용, `features/messages/noticeSent.ts`). `POST {id, kind, via}`(via=`sms\|kakao\|copy`)=그 종류를 서버 시각으로 기록, `DELETE {id, kind}`=지움. 응답 `{noticeSent}`(남은 기록 전체, 없으면 null). 자기 매장 예약(번호=legacyId)만, 없으면 404. JSONB `\|\|`·`-` 한 줄 UPDATE 라 다른 종류를 동시에 눌러도 서로 덮지 않는다. 예약 수정이 아니라 이력·`updatedAt`·Slack 없음 |
| `customers-summary.ts` | `/api/customers/summary` | GET | staff | 고객별 예약 집계(`features/customers/aggregate.ts`): `{today, customers:[{customerId, firstVisitDate, count, booked, cancelled, completed, noshow, recentService, lastVisitDate}]}`. `?customerId=` 로 한 명만(없는 고객은 빈 목록, 형식 틀리면 400). 예약 없는 고객은 빠짐. 오늘은 KST. 웹은 예약 저장 뒤 그 고객 첫 방문일을 여기로 맞춘다 |
| `customers-merge.ts` | `/api/customers/merge` | POST | staff | 고객 병합 (예약·포인트·태그 이전) |
| `customer-merge-skip.ts` | `/api/customer-merge-skip` | GET·POST | staff | 병합 제안 '건너뛰기' 기록[^36] |
| `customers-unmerge.ts` | `/api/customers/unmerge` | POST | staff | 병합 해제 (이력 기반 복원) |
| `customers-merge-history.ts` | `/api/customers/merge-history` | GET | staff | 병합 이력 조회 |
| `conflict-resolution.ts` | `/api/conflict-resolution` | GET/POST | staff | 예약 시간 중복 처리 기록(매장 단위). **처리 여부의 단일 출처** — 사유·메모는 선택이라 POST 는 빈 사유도 받는다[^32] |
| `assignees.ts` | `/api/assignees` | GET(staff) / PUT(owner) / DELETE(owner) | - | 담당자 CRUD + 일정(AssigneeSchedule) upsert. DELETE는 영구 삭제(분리): 예약은 assigneeId=null로 보존, 스케줄은 cascade 삭제 |
| `assignees-merge.ts` | `/api/assignees/merge` | POST | owner | 담당자 병합 (source→target 예약 재배정 후 source 삭제) |
| `services.ts` | `/api/services` | GET(staff) / PUT(owner) | - | 서비스 카탈로그 관리 |
| `store.ts` | `/api/store` | GET(staff) / PUT(owner) | - | 매장 설정 (영업시간, 휴업일, **정기 휴무 요일**(`closedWeekdays`→`StoreBusinessHour.enabled`), 포인트 설정, 업종, **적립금/회원권 시스템 토글** `usePointSystem`/`useMembershipSystem`, **온라인예약** 토글·슬러그·규칙·노출서비스 `bookableServiceNames`) |
| `memberships.ts` | `/api/memberships` | GET(staff) / POST·PUT·DELETE(owner) | - | 회원권 상품(횟수/기간권) CRUD + 보유 목록 조회 |
| `membership-issue.ts` | `/api/membership-issue` | POST(staff) | - | 고객에게 회원권 발급/취소 (상품 스냅샷 → CustomerMembership). `mode: sale`(금액·결제수단, 매출) / `carryover`(기존 등록 — 남은 횟수·만료일, 매출 없음) |
| `membership-use.ts` | `/api/membership-use` | POST(staff) | - | 회원권 횟수 차감/복원 (MembershipUsage 기록). `reservationId` 주면 그 예약과 연결(결제완료), 되돌리면 연결 해제. 만료분 사용 거부 |
| `coupons.ts` | `/api/coupons` | GET(staff) / POST·PUT·DELETE(owner) | - | 쿠폰 상품(정액/정률) CRUD. 발급분 있으면 DELETE=보관(archive). 직접 발급은 `/api/coupon-issue` 별도, 결제차감 미구현. 코드형 폐지(화면은 code 를 안 보내고, 남은 값은 무시) |
| `notices.ts` | `/api/notices` | GET(staff) / POST·PUT·DELETE(owner) | - | 매장 공지사항 CRUD(제목·내용·카테고리[notice/event/info]·'노출' visible[최대 3, 숨김→노출 전환 시 409 `visible_limit`], 제목/내용 4개국어. `pinned`는 iOS 호환용 수신·응답만). 공개 노출은 `book/[slug]`가 visible=true 최신 3개만 반환(방어적 조회) |
| `book/[slug].ts` | `/api/book/[slug]` | GET | **공개(비로그인)** | 온라인예약 매장 공개정보(매장명·서비스·담당자·영업시간·휴무일·규칙). 고객/예약 정보 절대 미노출[^23] |
| `book/[slug]/availability.ts` | `/api/book/[slug]/availability` | GET | **공개(비로그인)** | 선택 서비스·담당자·날짜의 예약 가능 슬롯 배열. 순수 슬롯 계산(`features/booking/availability.ts`) 재사용, KST 기준 날짜 검증[^23] |
| `book/reservation/[token].ts` | `/api/book/reservation/[token]` | GET | **공개(비로그인)** | 고객 관리 링크 조회(토큰이 곧 접근 권한). 상태·일시·시술·매장 안내문구만 반환. **예약이 없으면 `DeletedBooking` 흔적으로 폴백해 `cancelled` 로 응답**(오너가 영구 삭제한 건), 흔적도 없으면 404[^39] |
| `book/[slug]/reserve.ts` | `/api/book/[slug]/reserve` | POST | **공개(비로그인)** | 셀프 예약 생성. 서버 슬롯 재검증(트랜잭션 Serializable) + 고객 upsert(정규화 tel) + 예약 생성(channel=online·`publicToken` 발급) + Slack 알림[^23] |
| `onboarding.ts` | `/api/onboarding` | POST | owner | 매장 초기 설정 (legacyId 부여). **이미 담당자/서비스가 있으면 409 `ALREADY_SETUP` 거부** |
| `migrate-local.ts` | `/api/migrate-local` | POST | owner | 게스트 로컬 데이터 전체 이전 (services/assignees/customers/reservations/messageTemplates — 문구 틀은 매장이 고친 종류를 두고 빈 종류만 채움. 안내 알림 설정 `noticeAlerts` 는 매장 값이 NULL 일 때만 채움. 예약의 보냄 표시 `noticeSent` 도 옮김). 기존 데이터 있으면 409 + `confirm` 플래그로 병합 진행 |
| `naver-booking-sync.ts` | `/api/naver-booking-sync` | POST | owner | 네이버 예약 동기화[^9] |
| `naver-booking-fix-assignee.ts` | `/api/naver-booking-fix-assignee` | POST | owner | naverBookingId로 Gmail 검색 → 담당자 매칭 수정[^10] |
| `inquiry.ts` | `/api/inquiry` | POST | - | 문의 전송 (`server/api/mail/send-inquiry.ts`) |
| `client-errors.ts` | `/api/client-errors` | POST | **공개(비로그인)** | 브라우저 렌더 크래시를 ops Slack 으로. 로그인 없이도 크래시는 나므로 인증을 걸 수 없다 — 본문 16kb(`config.api.bodyParser`, **라우트 파일에 직접** 둬야 한다)·필드 길이 상한·같은 `레이어\|메시지` 10분 쿨다운·창당 20건 총량 상한으로 보호. DB 저장 없음. 제품 안에 대시보드를 두지 않은 이유는 설정 화면이 매장 사장님 자리이고, 운영자용 화면을 두려면 역할 체계(현재 매장 단위 `owner/manager/staff` 뿐)부터 만들어야 하기 때문 |
| `consent.ts` | `/api/consent` | POST | 로그인 | 약관 동의 기록 (`agreedTermsVersion`=`CURRENT_TERMS_VERSION`, `agreedTermsAt`) |
| `backfill-point-relations.ts` | `/api/backfill-point-relations` | POST | - | 포인트 이력-예약 관계 백필 |
| `backfill-reservation-prices.ts` | `/api/backfill-reservation-prices` | POST | - | 예약 가격 백필 |
| `test-mode.ts` | `/api/test-mode` | POST | - | 테스트 모드 토글 |

### 계정·멤버 API (`server/api/account/`, `server/api/user/`, `server/api/{members,invites}.ts`)

| 엔드포인트 | 메서드 | 권한 | 설명 |
|-----------|-------|------|------|
| `/api/members` | GET/PATCH/DELETE | owner | 멤버 조회·역할 변경·제거 |
| `/api/invites` | GET/POST/DELETE | owner | 초대 코드 생성·조회·취소 (역할: owner/manager/staff) |
| `/api/account/link` | POST | 로그인 | 타 프로바이더 계정 연결 |
| `/api/account/linked` | GET | 로그인 | 연결된 프로바이더 목록 |
| `/api/account/unlink` | DELETE | 로그인 | 프로바이더 연결 해제 (마지막 계정 해제 시 로그아웃) |
| `/api/account/merge-preview` | GET | 로그인 | 계정 병합 미리보기 (충돌 유저의 멤버십 목록) |
| `/api/account/merge` | POST | 로그인 | 계정 병합 (AuthAccount·Membership 이전, 동일 매장은 상위 역할 유지) |
| `/api/account/delete` | DELETE | 로그인 | 회원탈퇴. Apple 계정에 저장된 refresh token 이 있으면 삭제 **뒤** Apple 에 철회(`/auth/revoke`, App Store 5.1.1(v)). 철회 실패·환경변수 없음은 경고 로그만, 탈퇴는 성공 |
| `/api/mobile-auth/apple` | POST | 없음 | iOS 네이티브 Apple 로그인. `{identityToken, authorizationCode, nonce, fullName?}` → `exchange` 와 같은 `{accessToken, expiresAt}`. 아래 Apple 로그인 참고 |
| `/api/user/stores` | GET | 로그인 | 멤버십 매장 목록 (StoreSwitcher용) |
| `/api/user/nickname` | - | 로그인 | 닉네임 변경 (중복체크) |

[^9]: Gmail에서 `from:naverbooking_noreply@navercorp.com` 메일 조회 → 파싱 → 예약 생성. 담당자 매칭은 이름 부분매칭(`findByNameContains`), 미매칭 시 고유 컬러로 자동 생성. 중복 예약은 naverBookingId unique 제약으로 스킵하되, assigneeId가 null이면 재매칭 시도
[^10]: 시간 필터 없이 Gmail에서 특정 예약번호 검색. 기존 동기화에서 담당자 매칭 실패한 건을 사후 수정할 때 사용

### Gmail 연동 (`server/api/gmail/`)

| 파일 | 역할 |
|------|------|
| `gmail-client.ts` | Gmail API 클라이언트[^11]. 이메일 목록 조회(`listNaverBookingEmails`, 페이지 순회), 본문 조회(`getEmailContent` — 재시도 + 실패 원인 구분) |
| `naver-booking-parser.ts` | 네이버 예약 이메일 HTML 파싱[^12]. `NaverBookingData` 추출 (bookingId, customerName, assigneeName, date/time, services, deposit) |
| `token-manager.ts` | Gmail 연동 토큰 관리 (**GmailConnection** 테이블, **매장(storeId) 단위** — 한 오너가 연결하면 그 매장 모든 오너가 공유, `connectedByUserId`로 연결자 기록). 만료 시 refreshToken으로 자동 갱신 |
| `connect.ts` | `/api/gmail/connect` (GET, owner) — Google OAuth 시작. 계정 선택 화면 강제(로그인 계정과 다른 Gmail 사용 가능) |
| `oauth-callback.ts` | `/api/gmail/oauth-callback` (GET) — 코드 교환 → GmailConnection upsert. 실패 시 `/settings/naver?gmail=error&reason=…`로 리다이렉트 |
| `status.ts` | `/api/gmail/status` (GET, owner) — 매장 연동 여부·연동 이메일 |
| `disconnect.ts` | `/api/gmail/disconnect` (POST, owner) — 연동 해제 |
| `helpers.ts` | 네이버 결제 방법 매핑, 종료시간 계산, **동기화 워터마크**(`getLastNaverSyncTimestamp`/`markNaverSyncCompleted`)[^11a] |

[^11]: Rate limiting: 429 응답 시 15분 쿨다운(모듈 변수 — Cloud Run 인스턴스별로 따로 논다). 배치 fetch (`EMAIL_FETCH_CONCURRENCY = 5`, 2026-12-07 10→5) — 예약·취소 배치는 **순차** 실행할 것(`Promise.all`로 묶으면 실동시성이 2배가 돼 Gmail burst 스로틀을 부른다). `getEmailContent`는 일시적 실패(5xx·403 backendError·네트워크)에 400ms/1.2s/3s 3회 재시도하고, **호출 제한(403 rateLimit/userRateLimit/quotaExceeded)은 1/2/4/8초 지수 백오프 뒤 `rate_limited`로 돌려준다 — 그러면 `fetchUntilRateLimited`(`sync-progress.ts`)가 그 실행의 남은 메일(취소 목록 포함)을 부르지 않고 다음 폴링으로 미룬다. 운영 알림은 건별이 아니라 '⏸ N통 미룸' 한 줄**(2026-12-07 97건 연쇄 실패), 실패 시 `EmailFetchResult`로 원인(`http`/`no_html_part`/`network`/`cooldown`)을 구분해 돌려준다 — 전부 `null`이던 시절엔 알림에 messageId만 남아 사후 진단이 불가능했다(2026-07). 목록 조회는 `nextPageToken`을 상한 10페이지까지 순회하며, 중간 실패 시 이미 받은 페이지는 보존한다
[^11a]: **동기화 워터마크**(`GmailConnection.lastSyncedAt`, 마이그레이션 `0020`). 예전엔 항상 이번 달 1일부터 재스캔해 월말이면 폴링 1회당 4주치 메일을 다시 fetch했다(→ Gmail burst 스로틀, 2026-07-29 동기화 실패). **저장값은 실행 '시작' 시각** — 종료 시각을 쓰면 실행 중 도착한 메일이 `messages.list` 스냅샷에 없었으므로 다음 범위에서 빠진다. **조회는 `lastSyncedAt - 1일`**: `after:`는 Gmail **수신 시각** 기준이라 발신 지연·SMTP 재시도는 무관하고 색인 지연(초~분)만 완충하면 된다. `now`로 상한 클램프 — 워터마크가 미래로 오염되면 범위가 비어 **알림 없이 동기화가 영구 정지**한다. `NULL`은 이번 달 1일 폴백(백필 불필요). ⚠️ **날짜가 아니라 순간(instant)이라 `toDateKey` 규칙 대상이 아니다**(UTC 저장 → epoch 초 변환). **전진 조건(2026-12-07 변경)**: 메일을 오래된 순으로 목록당 최대 `MAX_EMAILS_PER_LIST`(100)통 처리하고, **앞에서부터 끊김 없이 처리한 마지막 메일 수신 시각까지**만 옮긴다(실패·호출 제한·충돌 메일보다 뒤로는 안 넘김, 두 목록 중 이른 쪽). 전부 처리 + 상한 미도달이면 실행 시작 시각. 뒤로는 절대 안 옮긴다(`updateMany ... lt`). 예전 규칙(`errors` 없음 AND 두 목록 `complete`일 때만)은 한 번 실패하면 기준이 멈춘 채 범위만 넓어져 매번 수백 통을 받다 호출 제한에 걸리는 악순환이었다. ⚠️ 상한은 하루치 메일보다 커야 한다(1일 겹침 때문에 작으면 못 나간다). 목록이 `complete=false`면 여전히 그대로 — 페이지 실패·`MAX_PAGES` 상한·**쿨다운**은 `complete=false`(쿨다운은 '변화 없음'이 아니라 '조회를 시도조차 못 함'이라, 빈 목록을 완주로 오해하면 그 구간이 통째로 유실된다)

[^12]: `extractLabelValue(html, '예약상품')` → 담당자명, `extractLabelValue(html, '예약자명')` → 고객명. `parseServices(html)` → 시술 목록·예약금

### 인증·권한 (`server/auth/`)

| 파일 | 역할 |
|------|------|
| `api-session.ts` | API 요청에서 세션 추출 (`getApiSession`), 역할 검증 (`requireRole`) |
| `roles.ts` | 역할 3단계: **owner(오너) > manager(매니저) > staff(멤버)**. ROLE_PRIORITY로 비교. manager=운영+예약삭제, 초대·네이버·멤버·설정·고객삭제는 owner 전용 |
| `sync-auth-user.ts` | OAuth 로그인 후 DB User/AuthAccount 동기화. 계정 연결(linkUserId)·병합 충돌(pendingMerge) 처리. 초대코드 없이 신규가입 시 매장+owner 자동 생성 |
| `invite.ts` | 초대 코드 생성·검증·사용 |
| `apple.ts` | iOS 네이티브 Apple 로그인: identityToken 검증(Apple 공개키 RS256, iss·aud=번들 ID·만료·nonce), client secret(ES256) 서명, authorizationCode→refresh token 교환·철회. `node:crypto` 만 씀(`jose` 는 next-auth 하위 의존성이라 `server/` 에서 못 집는다) |
| `resolve-user-membership.ts` | 사용자의 매장 멤버십 해석 (preferredStoreId 우선, 복수 매장 시 우선순위) |

### DB (`server/db/`)

| 파일 | 역할 |
|------|------|
| `prisma.ts` | Prisma 클라이언트 싱글턴 (PrismaPg driver adapter 사용) |
| `mappers.ts` | DB ↔ 프론트엔드 변환 함수[^13] |

[^13]: `dbReservationToFrontend()`, `dbCustomerToFrontend()`, `dbAssigneeToFrontend()`, `dbServiceToFrontend()`, `dbStoreToFrontend()` 등. legacyId(number) ↔ CUID(string) 변환 포함. `legacyId`가 null이면 프론트 id가 깨지므로 생성 시 반드시 부여할 것. **예약 조회는 `prisma-includes.ts`의 명시적 `select`(`reservationSelect`/`reservationSelectWithNames`)만 사용** — `include`(전체 컬럼 SELECT)는 금지. 새 컬럼을 추가한 뒤 마이그레이션이 미적용된 채 배포되면 `include`가 없는 컬럼까지 SELECT하다 전체 예약 조회가 500나기 때문(2026-07 `publicToken` 배포순서 사고 재발방지). **날짜 전용 컬럼(`Reservation.date`·`StoreClosedDate.date` 등) 규칙**: 저장은 ``new Date(`${dateStr}T00:00:00`)``(서버 로컬 파싱), 읽기는 **항상 `toDateKey`**(로컬 컴포넌트 추출) — 두 방향이 서버 TZ와 무관하게 오너 입력 달력일을 왕복시킨다. `.toISOString().slice(0,10)`(UTC)로 읽으면 서버가 KST일 때 하루 밀려 휴업일이 공개 예약에서 누락되므로 금지(오너·공개 부킹 API 모두 `toDateKey` 사용). 예외: `booking-helpers.nowKst()`는 의도적으로 KST-shift된 instant에 UTC 추출(TZ 독립)

---

## DB 스키마 (`server/prisma/schema.prisma`) + Prisma 설정

- **Prisma 7**: `prisma-client` generator, output은 `client/prisma/generated/prisma` (빌드 산출물이라 패키지 루트인 client 내부에 유지), `importFileExtension = "ts"`(생성 파일이 `.ts` 확장자), driver adapter 필수
- **`client/prisma.config.ts`**: datasource URL, migration 경로, seed 명령 설정 (dotenv로 환경변수 로드). schema/migrations/seed/seed-data는 `server/prisma/`를 가리킴 (Prisma CLI는 client에서 실행)
- **`@prisma/adapter-pg`**: PostgreSQL driver adapter (`server/db/prisma.ts`·seed 스크립트에서 `PrismaPg` 사용)
- import 경로: `../../client/prisma/generated/prisma/client` (generated 클라이언트)
- **마이그레이션**: `server/prisma/migrations/`. 빈 DB에서도 `prisma migrate deploy`로 전체 재생 가능(히스토리/`db push` 드리프트는 `202606120002_replay_drift_repair`가 멱등 구문으로 보정). 배포는 `pnpm prisma:deploy`, 시드는 `pnpm prisma:seed`(→`server/prisma/seed.mjs`)
- **인덱스는 로컬 성능 DB(`takeaseat_perf`)에서 전후를 재고 넣는다.** 자식 테이블 FK 인덱스(`ReservationPaymentEntry.reservationId` 등)는 전체 예약 조회의 id 수만 개 IN 목록 쿼리를 오히려 느리게 했다(0.6s→1.4s, `perf/web-bottlenecks`) → 없음. `ReservationHistory(reservationId)`·`Reservation(customerId)` 는 단건·고객별 조회용으로 쟀을 때 쿼리 15ms→0.1ms·30ms→0.6ms, 전체 조회 계획 불변이라 넣었다(#340). 고객 쪽을 `(storeId, customerId)` 로 하지 않은 건 병합·삭제·손님 예약 조회가 `customerId` 만으로 찾기 때문. 운영 적용은 `CREATE INDEX CONCURRENTLY IF NOT EXISTS` 수동 선적용.
- **PostgreSQL 12+ 필요**: 일부 마이그레이션이 트랜잭션 내 `ALTER TYPE ... ADD VALUE IF NOT EXISTS` 사용

### 핵심 모델 관계

```
Store ─┬── Customer ──── Reservation ──── ReservationPaymentEntry
       │       │              │
       │       ├── CustomerMemoTag    ├── ReservationHistory
       │       └── CustomerPointHistory
       │
       ├── Assignee ──── AssigneeSchedule
       │       └──────── Reservation (optional)
       │
       ├── Service
       ├── MembershipProduct ─┬─ MembershipProductService (N:N Service)
       │       └── CustomerMembership ── MembershipUsage
       ├── CouponProduct ──── CustomerCoupon
       ├── Membership ── User ──┬─ AuthAccount (1유저 N프로바이더)
       │                          └─ GmailConnection (1유저 1연동, 로그인 계정과 분리)
       ├── StoreBusinessHour (7일)
       ├── StoreClosedDate
       ├── StoreNotice
       ├── StorePointSettings
       └── Invite

DeletedBooking (관계 없음 — storeId 컬럼만)[^39]
```

> **Store 기능 토글**: `usePointSystem`/`useMembershipSystem`/`useCouponSystem`(모두 `@default(false)`). 적립금·회원권·**쿠폰** 모두 토글 → aside 메뉴/페이지 연동 완료. **쿠폰은 Phase 2(토글 배선·상품 CRUD·`/settings/coupon` 탭 + 직접 발급/발급취소·사용 처리)까지 구현. `PaymentMethod.coupon` 결제 차감(Phase 3)은 미구현(예정). 코드형은 폐지.**
> **결제 연동 현황**: 쿠폰은 결제 레이어에서 '할인' 줄로, 회원권은 `PaymentMethod.membership`('회원권' 줄, 0024)로 결제완료에서 사용한다. **매출 기준**(`NON_REVENUE_PAYMENT_METHODS = 할인·적립금·회원권`): 쓸 때는 매출 제외, 받을 때 매출 — 회원권 판매·적립금 충전(`CustomerPointHistory.paidAmount`/`paymentMethod`, 보너스 제외 받은 금액)을 받은 날 매출에 더한다(`features/sales/model.ts` `buildStoreSales`/`addSalesToRevenue`, 담당자 필터 중엔 제외 — 담당자 없는 매출). 예전 충전·기존 등록 회원권은 받은 금액이 없어 매출 없음. **예약 취소·삭제 시 반환**: 취소(cancelled)·삭제·온라인 취소 수락·네이버 취소는 같은 트랜잭션에서 그 예약에 쓴 쿠폰·회원권·적립금을 돌려주고(`server/db/reservation-benefits.ts`) 취소면 결제를 비운다 — 노쇼는 그대로. 화면은 응답의 `pointRefund` 로 잔액·이력을 맞춘 **뒤** 고객을 저장한다(고객 PUT 이 적립금을 절대값으로 써서 먼저 보내면 반환을 덮는다). 결제 합계 기준: '네이버 예약금' 줄이 있으면 서비스 금액 전체, 없으면 실결제. 고객·예약 번호는 서버 확정 전엔 그 번호로 쓰지 않는다(`calendarStore` 예약별 요청 줄).

### 주요 Enum

| Enum | 값 |
|------|---|
| `MembershipRole` | owner, manager, staff (`0003_membership_role_manager`에서 manager 재추가 — 운영 등급) |
| `ReservationStatus` | active, completed, cancelled, noshow |
| `ReservationChannel` | naver, walk_in, phone, online(공개 온라인 예약) |
| `AssigneeStatus` | active, on_leave, resigned |
| `PaymentMethod` | cash, cash_receipt, card, naver_pay, local_currency, local_currency_receipt, voucher, points, discount, naver_deposit |
| `PointHistoryType` | manual_add, manual_subtract, recharge, payment_use, payment_earn, payment_adjust |

### ID 체계

- DB 내부: CUID (`cuid()`) - `id` 필드
- 프론트엔드: `legacyId` (Int) - 사용자에게 노출되는 번호. **생성 시 반드시 부여** (null이면 프론트에서 선택·수정 불가)
- 네이버: `naverBookingId` (String) - 네이버 예약 고유번호
- Unique 제약: `[storeId, legacyId]`, `[storeId, naverBookingId]`

---

## 주요 기능 흐름 요약

### 네이버 예약 동기화

```
Gmail (네이버 예약 메일)
  → gmail-client.ts (조회)
  → naver-booking-parser.ts (파싱)
  → naver-booking-sync.ts (DB 저장)
    ├─ 신규: 고객 생성 + 담당자 매칭(이름) + 예약 생성
    ├─ 중복: assigneeId null이면 재매칭, serviceSummary/URL 업데이트
    └─ 취소: 상태 → cancelled
    └─ 확정·취소 알림을 SyncNotification 에 매장 단위로 저장(server/db/sync-notifications.ts, 30일 보관)
  → /api/sync-notifications (GET 최근 30일 + 내 읽음 / POST 읽음 — 읽음은 사람별 SyncNotificationRead)
  → useNaverBookingSync.ts (서버 알림 받아오기 — 열 때·화면 복귀·동기화 뒤 + 중복 감지는 기기에서)
  → NotificationCenter.tsx 의 '네이버 알림' 칸(NaverSyncNotification.tsx)
```

> **알림은 서버가 원본이다.** 예전엔 동기화를 부른 브라우저의 localStorage 에만 만들어, 먼저 동기화한 PC 에만 보이고 휴대폰엔 0건이었다
> (공개 예약 흐름이 서버에서 부른 동기화의 알림은 아예 버려졌다). 이제 확정·취소는 서버 저장, 중복예약 알림만 기기에서 계산(해결 여부는 `ConflictResolution`).
> 서버 저장 전에 기기에 쌓인 옛 확정·취소 알림은 그 기기에만 남는다.

> **노출 범위 제한(전체 공개 아님).** 이 연동은 허용 매장에만 보인다 — 판별은 `server/naver-access.ts`의
> `isNaverBookingEnabledStore()`(허용 슬러그 목록 `client/features/store-settings/naver-access.ts` **또는**
> 기존 `GmailConnection` 보유). 결과는 `/api/store`의 `naverBookingEnabled`로 내려가 `calendarStore`에 담기고,
> 설정 메뉴(`settingsMenu.ts`)·온보딩 4단계·`useNaverBookingSync`의 `canUseSync`가 이 값을 본다.
> `/settings/naver` 직접 진입은 `settings.tsx`의 `getServerSideProps`가 `/settings/revenue`로 돌려보내고,
> `/api/gmail/connect`·`oauth-callback`은 403이다.
> ⚠️ **"이미 연동된 매장은 유지" 예외가 성립하는 전제가 이 서버 차단이다** — 연결 생성을 막지 않으면
> 아무 매장이나 연결을 만든 뒤 그 연결을 근거로 노출 대상이 돼 게이트가 스스로 무너진다. 둘은 같이 움직여야 한다.

### 고객 병합

```
features/customers/merge-suggestion.ts (그룹 규칙 — 순수 모듈)
  → useCustomerMergeSuggestion.ts (감지·큐, 게스트 모드 제외)
  → CustomerMergeSuggestionModal.tsx (제안 UI — 고객명을 누르면 `openCustomerDetail`로 고객정보 레이어가 병합 레이어 위에 뜬다)
  → /api/customers/merge (병합 실행)
    └─ 트랜잭션: 예약·포인트·태그 이전 + 이력 기록 + 원본 삭제
  → /api/customers/unmerge (병합 해제 가능)
```

**그룹 규칙** — 그룹 하나에 마스킹 고객은 **정확히 1명**, 나머지는 그와 이름 패턴이 맞는 실명 고객이다.[^31]

**한 건은 언제나 마스킹 1명 : 실명 1명.** 후보가 여럿이면 묶지 않고 후보 수만큼 별건으로 내고, 큐가 하나씩 "이 사람이 맞나요?"를 묻는다.[^33]

| 고객 | 제안 | 이유 |
|---|---|---|
| `김민수` + `김*수` | 1건 | |
| `이상민` + `이승민` + `이유민` + `이*민` | **3건** | 후보 3명 → 각각 1:1 로 순차 |
| `김민수`(A) + `김민수`(B) + `김*수` | **2건** | 동명이인도 구분하지 않는다 — 똑같이 1:1 |
| `김민수` + `김민*` + `김*수` | **2건** | 마스킹이 2명 → 각각 별도 제안 |
| `김민*` + `김*수` | 0건 | 실명 후보 없음 — 기준이 될 이름이 없다 |

병합 시 **source는 언제나 마스킹 고객 1명뿐**이다. 실명 고객끼리는 어떤 경우에도 병합하지 않는다.

[^36]: 마스킹 1명 : 실명 1명 **쌍 단위**로 저장한다(`CustomerMergeSkip`, `@@unique([storeId, maskedId, candidateId])`). 예전엔 localStorage 에 뒀는데, 그러면 기기·관리자마다 따로 놀고(PC 에서 건너뛴 것이 태블릿에서 또 뜬다) 캐시를 지우면 판단이 통째로 사라진다 — 중복예약 처리 이력(`ConflictResolution`)을 서버에 둔 것과 같은 이유다. ⚠️ 오가는 `maskedId`/`candidateId` 는 **프론트 id = `Customer.legacyId`** 다(`Customer.id` 는 cuid). 기록을 못 받으면 **감지를 아예 하지 않는다** — 빈 집합으로 진행하면 이미 "다른 사람"이라 판단한 제안이 전부 다시 뜬다. 건너뛰기를 **되돌리는 UI 는 없다**(알림에도 남지 않는다 — `SyncNotification.type` 은 `sync|cancel|conflict` 뿐이다). 잘못 눌러도 **주소록의 수동 병합**으로 언제든 합칠 수 있으므로 되돌릴 길을 따로 두지 않았다 — 되돌릴 수 없는 것은 *제안이 다시 뜨는 것* 이지 *병합* 이 아니다. FK 가 없으므로 **고객 삭제·병합 시 그 고객을 가리키던 기록을 함께 지운다**(`customers.ts` DELETE, `customers-merge.ts`) — 안 지우면 고아로 남고, 네이버 동기화가 `legacyId` 를 `max + 1` 로 발급하므로 지운 고객이 최대값이었을 때 **다음 고객이 같은 번호를 물려받아 엉뚱한 제안이 조용히 막힌다.**

[^33]: 예전엔 후보를 한 카드에 모아 라디오로 고르게 하고, 실명 이름이 2종 이상이면 "누구인지 판정 불가"로 아예 접었다. **고객이 수백 명이면 이 규칙이 제안을 거의 전멸시킨다** — `이*민` 은 `이O민` 전부와 매칭되므로 후보가 여럿이 되고 이름도 여러 종이 된다(운영 264명에서 `이*민` 하나에 이상민·이승민·이유민이 잡혀 배제됐다). 판정은 어차피 사람이 하므로 묶어서 접지 않고 하나씩 묻는다. 부수 효과로 자동 제안 경로에서 **라디오가 사라진다**(수동 병합에는 남는다). 건너뛰기 기록은 그룹 전체 id를 이어붙인 문자열이라 쪼개면 안 맞는다 — `isReviewedPair` 가 문자열 일치가 아니라 **id 포함 관계**로 판정해 기존 기록을 승계한다.

**수동 병합 (주소록)** — 자동 제안이 못 잡는 조합(마스킹 이름이 안 맞거나, 실명끼리 합쳐야 하는 경우)은 사람이 직접 고른다. `주소록`에서 체크박스로 2명 이상 고르고 `병합`을 누르면 **같은 레이어**(`CustomerMergeSuggestionModal`)가 뜬다. **게스트(로컬 모드)는 체크박스·`병합` 버튼을 그리지 않는다** — 병합은 서버 API 라 로컬에선 실패했다(`pages/address.tsx` 가 `storageMode === 'local'` 이면 `onMerge` 를 안 넘긴다, 2026-10-21). 고객 상세의 '비슷한 고객' 목록도 게스트면 숨기고, 번호 중복 저장은 병합 레이어 대신 '다른 고객으로 저장' 확인창만 띄운다 — 게스트에겐 병합 레이어가 어디서도 뜨지 않는다. 다른 점은 셋이다.[^34]

| | 자동 제안 | 수동 병합 |
|---|---|---|
| source | 마스킹 고객 1명 **고정** (한 건은 언제나 1:1) | 기준으로 고르지 않은 나머지 **전부** (기준을 바꾸면 따라 바뀜) |
| 레이아웃 | 상단 카드 + 화살표 + 후보 1명 | 목록 한 벌 + 행마다 `기준`/`삭제` 배지 |
| 좌측 버튼 | `건너뛰기` (다시 안 뜸) | `취소` (그냥 닫기) |
| 라디오 | 없음 (후보가 항상 1명) | 선택 고객이 2명 이상이면 표시 |

기준 고객 기본값은 **두 경로가 같은 규칙**을 쓴다 — `selectMergeTarget`. 수동 병합은 그 앞에 마스킹 이름을 후보에서 빼는 단계(`selectManualMergeTarget`)만 더 있다.

[^34]: 예전엔 주소록이 검색줄 아래에 인라인 미리보기를 펼쳤고, 기준 선정도 자기 규칙(마스킹 이름 우선 + **첫** 예약이 더 과거인 쪽)을 따로 갖고 있었다. 같은 고객을 두고 경로에 따라 기본값이 갈렸다. 수동 병합에서 상단 카드를 두지 않는 이유는 선택 고객 **전원이 기준 후보**여서다 — 상단에 또 세우면 같은 고객이 한 레이어에 두 번 그려진다.

[^31]: 이전 구현은 마스킹 고객을 다리 삼아 실명 고객까지 한 덩어리로 합쳤다(`김민수(A) ↔ 김*수 ↔ 김민수(B)` → 3명 한 그룹). 전화번호가 다른 = 서로 다른 사람일 수 있는 실명 고객끼리 병합돼 예약·적립금이 섞였고, `김민수`/`김진수`가 한 카드에 같이 뜨기도 했다. 전이 병합을 없애고 마스킹 1명당 그룹 1개로 바꿨다. 부수 효과로 source가 고정되어 **체크박스가 사라지고** 선택 컨트롤이 라디오 하나만 남았다(후보 2명 이상일 때만 노출).

### 계정 병합 (SNS 연결 충돌)

```
로그인 상태에서 타 프로바이더 연결 시도 (/settings/sns)
  → 해당 계정이 다른 유저 소유 → 세션에 pendingMerge
  → /api/account/merge-preview (충돌 유저의 멤버십 미리보기)
  → /api/account/merge (AuthAccount·Membership 이전, 동일 매장은 상위 역할 유지)
```

### 게스트 → SNS 연동 (데이터 마이그레이션)

```
게스트 사용 (localStorage 'takeaseat.local-db.v1'에 데이터 저장)
  → SNS 로그인 → syncAuthUser(): 새 User + Store(onboarded: true) + owner 생성
  → DPA 동의 선행: 앱 레벨 ConsentDpaLayer → POST /api/consent → termsVersion 기록 (이 전엔 마이그레이션 보류)
  → _app.tsx에서 로컬 데이터 감지 → POST /api/onboarding (owner만)
    ├─ 빈 매장(200): 서비스·담당자·매장명 이전 → onboarded 플래그 해제
    └─ 기존 데이터 매장(409): 자동 이전 중단
  → 전체 데이터(고객·예약 포함) 병합: /api/migrate-local + 담당자 병합(/api/assignees/merge)
    (확인 레이어 → append(ID remap) → 담당자/고객 병합 → 로컬 정리)
```

### 약관 동의 게이트

```
CURRENT_TERMS_VERSION (utils/terms.ts, 날짜 버전)
  → 로그인: 세션 termsVersion vs CURRENT  /  게스트: localStorage 동의 버전 vs CURRENT
  → 불일치 → /consent (동의 화면)
    ├─ 게스트: 이용약관 + 개인정보 수집·이용 → setGuestTermsAgreed(localStorage) → 복귀
    └─ 로그인: 위 2개 + 개인정보 처리위탁(DPA, 서버 보관) → POST /api/consent → 세션 갱신 → 복귀
  → 게스트가 SNS 연동(쿠키 보유 → /consent 우회): _app.tsx 앱 레벨 ConsentDpaLayer로 DPA만 추가 수령
  → 각 항목 "보기"는 PolicyViewLayer(공통 레이어). 본문은 content/policies 단일 소스
  → 약관 개정 시 상수 값만 올리면 전체 사용자 재동의
```

### 적립금

```
StorePointSettings (적립률, 충전규칙)
  → 결제 완료 시 자동 적립 (serviceRate%)
  → 충전 시 보너스 적용 (rechargeRules)
  → CustomerPointHistory로 이력 기록
  → points로 결제 가능 (PaymentMethod.points)
```

### 예약 안내 메시지 (손님에게 보낼 글)

- **서버는 보내지 않는다**(무료 방침). 사장님이 복사·자기 폰 문자(`sms:번호?body=`)·카카오톡(휴대폰은 `navigator.share`, PC 는 복사)으로 보낸다. Kakao SDK·알림톡 안 씀.
- 문구 틀: `Store.messageTemplatesJson`(0027, 고친 종류만 `{confirm?,change?,cancel?,remind?}`), 게스트는 스냅샷 `messageTemplates`. 규칙은 `features/messages/template.ts`(안드로이드 `domain/MessageTemplate.kt` 가 같은 기본 문구·규칙을 옮겨 씀). 값이 다 빈 변수만 있는 줄은 통째로 빠진다(담당자 없음·예약 페이지 꺼짐).
- PATCH 는 통째로 덮어쓴다 → 값이 문자열이 아니면 400(조용히 버리면 저장된 문구가 지워진다), 클라이언트는 저장을 차례로 보낸다(`syncMessageTemplates`). 길이는 코드포인트로 자른다(이모지 반쪽은 JSONB 가 거부).
- 전날 안내(`remind`): 설정 카드·보내기 창 탭에서 고르고, 아래 **전날 안내 목록**이 이 문구로 보낸다(저장 직후 자동 제안은 없음). 서버 PATCH 는 통째로 덮어쓰므로 모르는 종류를 버리는 옛 앱(iOS 0.41.1·안드로이드 v0.15.1 전)이 저장하면 지워진다.
- 제안 시점: 로그인은 **서버 저장 성공 뒤에만**(실패한 변경을 손님에게 안내하지 않게), 게스트는 바로. 확정·거절은 새로고침되므로 sessionStorage(`utils/messageOffer.ts`)로 넘겨 처음 불러온 범위에 있으면 한 번 띄운다. 지운 고객·확정대기인 채로 옮긴 것·노쇼·완료는 권하지 않는다.
- 새 예약 저장 직후(`addReservation`)에도 "예약을 저장했어요 [안내 보내기]"(확정 문구)를 권한다. 규칙은 `shouldOfferConfirmOnCreate`: 전화번호 없음·지난 날짜(기록용 입력)·네이버 예약·확정 전 상태는 권하지 않는다. 서버 응답을 기다리는 사이 취소된 예약엔 확정·변경 안내를 띄우지 않는다(`offerReservationMessage`).
- 보내기 창(`ReservationMessageLayer`)은 `messageSheet.reservationId` 로 **화면 맵**에서 예약을 찾는다. 맵에 없으면(고객 상세의 지난 달 예약 등 — 주소록 화면(`pages/address.tsx`)은 상세를 열 때 맵에 넣지 않는다) `lookupReservation` 으로 그 하나만 받아 맵에 넣고 연다(넣어야 보냄 표시 `setReservationNotice` 도 남는다). 못 찾거나 못 받으면 토스트. 예전엔 맵에 없으면 바로 닫아 버튼이 무반응이었다. 한 번 맵에서 본 예약이 사라지면(삭제) 다시 받지 않고 닫는다(지운 예약을 맵에 되살리지 않게).
- PC 보내기 창은 QR 없이 복사만, 안내 글 "휴대폰에서 열면 바로 보낼 수 있어요". iPhone 사파리에서 `sms:번호?body=` 로 본문이 채워지는지는 **실기기 미확인**(`&body=` 를 쓰던 iOS 버전 보고가 있다).
- 동작 토스트(`ToastContainer`): 열린 `aria-modal` 창이나 입력 칸, 다른 토스트에 포커스가 있으면 **포커스를 뺏지 않는다**(낭독 + 창 안의 '손님에게 안내 보내기'로 간다). 우리가 옮긴 포커스로는 시간이 멈추지 않는다(멈추면 영영 안 닫혔다). 같은 예약·종류는 `action.key` 로 한 장만.
- **보냄 표시**(`Reservation.noticeSentJson`, 0029, `{종류: {at, via}}`): 보내기 창의 복사·문자·카카오톡이 성공하면 그 종류를 남긴다(복사 실패·공유 창 닫음은 안 남김). **실제 전송 확인이 아니라 버튼을 누른 기록**이라 문구는 "보냈어요" 대신 "…보냄 표시를 남겼어요". 상세에 "확정 안내 보냄 12/8 14:02 [보냄 취소]"(확인 창 뒤 지움), 다가오는 활성 예약(네이버 아님)은 확정·전날 안내가 없으면 "아직 안 보냄". 스토어 `setReservationNotice` 는 화면 먼저 바꾸고 서버 값으로 맞춘다. 같은 종류를 잇달아 누르면 실패 때 처음 값으로(`pendingNotices`), 보내는 중인 종류는 먼저 온 다른 응답·예약 수정(PUT) 응답이 덮지 않는다. 예약 수정은 이 칼럼을 쓰지 않고, 화면 수정도 맵의 표시를 그대로 둔다. 게스트는 로컬 스냅샷(기기 시각). 공유 예약 select 에 들어 있어 **0029 가 운영에 먼저 없으면 예약 조회가 500**.
- **전날 안내 목록·배너**(안내 기획 9단계): 대상 규칙은 `features/messages/remindList.ts`(그 날 `active`·전화번호 있음·네이버 아님·지운 고객 아님, 시간순. 앱 10~11단계가 옮겨 쓴다). 목록은 `_app` 의 `NoticeListLayer`(스토어 `noticeList: {date}`, 내일·오늘 둘 다 이 화면), 줄마다 문자·카톡(PC 는 복사) → `remind` 보냄 표시, "보냄 ✓ 12/15 18:42 [보냄 취소]"(확인 창), 확정 안내가 없으면 "확정 안내도 안 보냄". 보내기 처리는 보내기 창과 같은 `hooks/useMessageSend.ts`. 달력 위 `RemindBanner`·알림 종 "전날 안내" 칸은 `useRemindAlert`(설정 시각 이후, 안 보낸 대상이 있을 때, 내일 달을 `ensureDateMonths`). 배너를 닫으면 그날(기기 날짜) 안 뜬다(localStorage), 종 칸은 남는다. 종 숫자·점에는 넣지 않는다.
- **당일 아침 안내**(안내 기획 12단계): 대상 `morningTargets` = 오늘 `remindTargets` 중 **시작 시각 > 지금 'HH:MM'**(10:00 예약은 09:59 까지, 분 단위), 안 보낸 수 = `noticeSent.remind` 없는 것. 앱 알림도 이 규칙을 옮긴다. 배너 "오늘 예약 중 안내 안 한 N건, 안내 보내기 ›"(`RemindBanner kind="morning"`, 닫음 키 `tas.morningBanner.dismissedOn` 으로 전날과 따로)·종 "당일 아침 안내" 칸(전날 칸 위). 목록은 같은 `NoticeListLayer` 오늘 날짜(시작 전만). **새 문구 종류를 만들지 않았다**: 보냄 기록은 `remind`(전날·아침이 같은 표시를 봐야 겹쳐 안 보낸다), 글은 `remind` 틀에서 예약 날짜가 오늘이면 '내일'을 '오늘'로(`remindTextForDay`, 값 채우기 전 틀에만. 보내기 창의 전날 안내 탭도 같다. '내일모레' 같은 낱말도 바뀐다). 둘 다 "시각 이후 그날 끝까지"라 저녁엔 전날·아침 배너가 함께 뜰 수 있다(오늘 것 위, 끄는 곳 안내는 위 하나만).
- **안내 알림 설정**(`Store.noticeAlertsJson`, 0030, `{eve:{enabled,time}, morning:{enabled,time}}`, NULL = 켜짐 18:00 / 09:00): 설정 > 안내 메시지 맨 위 카드, 오너만 PATCH(두 칸 모두 `HH:MM` 아니면 400, 통째로 덮어씀). GET 은 따로 읽어 칼럼이 없어도 처음 값으로 부팅하지만, `prisma.store.update`(PATCH·온보딩)는 모든 칼럼을 돌려주므로 **0030 이 운영에 먼저 없으면 매장 저장·온보딩이 500**. 게스트는 스냅샷 `noticeAlerts`. 게스트 이전(`migrate-local`)은 매장 값이 NULL 일 때만 게스트 값으로 채운다(문구 틀처럼 서버 값 우선, 올바르지 않은 값은 버림).
- 마이그레이션 0027 이 운영에 먼저 있어야 한다: Prisma `create/update` 는 `select` 없이 모든 칼럼을 돌려줘 가입·온보딩이 500 난다(GET `/api/store` 만 따로 감쌌다).

### 업종별 라벨 (담당자/서비스 표시어)

매장의 업종(`Store.shopType`)에 따라 "담당자"·"서비스" 표시어가 화면에서 자동으로 바뀐다.

- **출처**: `client/features/store-settings/labels.ts` — 업종 마스터 목록(`SHOP_INDUSTRIES`), category별 표시어(`CATEGORY_LABELS`), `getStoreLabels(shopType)`, 저장 정규화 `sanitizeShopType()`(콤마조인·유효값 필터, 서버 onboarding·migrate-local·store PATCH 공용).
- **소비**: `client/hooks/useStoreLabels.ts` 의 `useStoreLabels()` → `{assignee, service}`. 컴포넌트는 하드코딩 "담당자/서비스" 대신 이 값을 쓴다.
- **변경 위치**: 설정 → 매장 관리 → "매장 정보" 수정 → **업종** 셀렉트(category별 optgroup). 다중 업종(콤마)인 경우 첫 업종의 category로 라벨 결정.
- **참고**: 약관·개인정보·소개 등의 "서비스"는 *앱 자체* 를 뜻하므로 라벨 치환 대상이 아니다.

| category | 업종(예) | 담당자 라벨 | 서비스 라벨 |
|----------|---------|------------|------------|
| beauty | 헤어/네일/왁싱/속눈썹/피부/메이크업/반영구 | 담당자 | 서비스 |
| food | 음식점/카페/주점·바 | 테이블 | 메뉴 |
| medical | 동물병원 | 담당의 | 진료 |[^26]
| fitness | 헬스·PT/요가·필라테스/골프/댄스 | 강사 | 수업 |
| class | 학원/공방·클래스/과외 | 선생님 | 수업 |
| pet | 애견미용 | 담당자 | 서비스 |
| repair | 세차/정비·수리 | 기사 | 작업 |
| space | 공간대여/연습실 | 룸 | 이용 |
| counsel | 상담 | 상담사 | 상담 |
| etc | 기타 | 담당자 | 서비스 |

[^26]: **사람 진료 업종(병원·의원·치과·한의원)은 업종 목록에서 제외**(마이그레이션 `0018` 작업 시 함께 정리). 진료 내용은 건강정보(민감정보)라 개인정보보호법 제23조의 별도 동의·안전조치가 필요한데, 예약 요청사항(`Reservation.memo`) 등 자유 입력 경로가 열려 있어 현재 구조로는 감당하지 않는다. 동물병원은 반려동물 정보라 사람 민감정보가 아니어서 유지. 되살리려면 이슈 #167의 체크리스트를 함께 이행할 것.

> 적용 범위: aside 메뉴·담당자 관리·서비스 관리 등 운영 화면(예약 폼·캘린더·매출 포함, 단계적 확대). 기존 뷰티 매장은 표시어 변화 없음(담당자/서비스 유지).

---

## 권한 모델 요약

| 역할 | UI 라벨 | 데이터 조회 | 예약 추가·수정·취소 | 예약 삭제 | 고객 추가·수정 | 고객 삭제 | 매장·서비스·담당자 설정 | 멤버·초대·네이버연동 |
|------|--------|-----------|-----------|---------|------------|---------|------------------------|-------------------|
| owner | 오너 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| manager | 매니저 | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ (403) | ❌ |
| staff | 멤버 | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ (403) | ❌ |
| 게스트 | - | 로컬 전용 | 로컬 전용 | 로컬 전용 | 로컬 전용 | 로컬 전용 | 로컬 전용 | ❌ |

- Aside 설정 메뉴: 오너=전체, 매니저·멤버(비오너)=고객 명단·계정 관리만(동일 아코디언), 게스트=멤버 관리 제외
- manager = staff + 예약 영구삭제. owner = manager + 고객삭제·매장설정·멤버·초대·네이버연동
- **네이버연동만 역할 위에 매장 조건이 하나 더 붙는다** — 오너라도 노출 대상 매장이어야 보인다([네이버 예약 동기화](#네이버-예약-동기화)의 노출 범위 제한)

---

## 환경 설정

| 파일 | 설명 |
|------|------|
| `.env.local` | 환경변수 (DATABASE_URL, DIRECT_URL, AUTH_SECRET, OAuth 키, `SLACK_WEBHOOK_URL`(+`_DEV`)[biz 채널: 예약·문의], `SLACK_STORE_ID`[지정 매장만 biz 알림], `SLACK_WEBHOOK_URL_OPS`(+`_DEV`)[ops 채널: 서버 에러·동기화 실패 등 운영 알림]) |
| 마이그레이션 | 운영: `prisma migrate deploy`는 DIRECT_URL(운영) 사용. **로컬은 `pnpm prisma:migrate:local`**(localhost 강제, `client/scripts/migrate-local.sh`) — 운영 실수 방지 |
| 운영 DB 백업 | 매일 04:00(서울) Cloud Run Job `tas-db-backup` 이 `pg_dump -Fc` 를 `gs://tas-db-backup-8b4b4c0c` 에 30일 보관, 실패하면 Slack ops 채널 알림. 구성·복구 절차는 `infra/db-backup/README.md` (복구는 새 빈 DB 로만) |
| 스테이징 | `staging` 브랜치에 푸시하면 Cloud Build 트리거 `tas-staging` 이 Cloud Run `tas-staging`(https://tas-staging-956946830100.asia-northeast3.run.app)에 배포한다. **언제 쓰나: 위험한 변경(DB 스키마·인증/로그인·환경변수·배포 설정)일 때만** 거친다. 화면·문구·작은 버그는 로컬 확인 + CI 후 바로 `main` PR(2026-12-22 사용자 결정). 쓰는 법: feature 브랜치를 `git push -f origin <브랜치>:staging` 으로 올림 → 빌드(약 10분) 뒤 그 주소에서 확인 → `main` 대상 PR. 한 번에 한 사람만 쓰는 자리라 덮어쓰기 전에 확인한다. DB 는 Neon 무료 `tas-staging`(`neondb`, 연결 주소는 시크릿 `tas-staging-database-url`), 운영 데이터 복사 금지(손님 개인정보). 스키마는 `prisma migrate deploy` 를 `DATABASE_URL`·`DIRECT_URL` **둘 다** 인라인으로 그 시크릿 값을 넣어 돌린다(실행 전 Datasource 줄이 `*.neon.tech` 인지 확인). `AUTH_SECRET` 은 운영과 다른 `tas-staging-auth-secret`, Slack·메일 등 외부 알림 env 는 없음(실제 알림이 나가지 않게), `SITE_NOINDEX=true` 로 robots.txt 가 전체 차단. 비용 0 유지: min-instances 0·max 1, 이미지는 AR `tas-staging` 저장소(최근 2개만 유지). 카카오·구글 로그인은 각 콘솔에 스테이징 리디렉트 주소를 등록해야 동작한다 |
| 테스트 DB | `pnpm test:db:setup`(`client/scripts/setup-test-db.sh`) — `DATABASE_URL`·`DIRECT_URL` **둘 다** 로컬 `takeaseat_test`로 덮고 localhost가 아니면 거부(`DB_NAME`으로 이름 변경 가능). 2026-10 전에는 `DATABASE_URL`만 덮어 `migrate deploy`가 `.env`의 운영 `DIRECT_URL`로 갔다. `pnpm dev:test`도 두 변수를 같은 로컬 URL로 둔다 |
| `next.config.mjs` | URL 리라이트(/day/\*/week/\* → /, /consent/\*, /policies/:slug → /api/policies/:slug), styled-components, Turbopack |
| `client/proxy.ts` | NextAuth 미들웨어 (온보딩 리다이렉트) |
| `client/prisma.config.ts` | Prisma 7 설정 (datasource URL, migration, seed) |
| `tsconfig.json` | ES2017, strict, path aliases |
| `package.json` | dev/build 스크립트, 의존성 |

[^41]: **고객 예약 페이지 세로 레이아웃 함정**(`pages/book/[slug].tsx`·`book/[slug]/r/[token].tsx`의 `StyledWrap`). `#__next` 는 `height:100%` **고정** flex 컬럼이라, 그 자식인 페이지 래퍼는 flex 아이템이다. `flex-shrink` 기본값(1)이면 **래퍼가 내용보다 작게 찌그러져** 문서가 화면보다 커지지 못하고, 넘친 만큼 하단이 잘린다 — 변경 요청 폼을 열면 최하단까지 스크롤해도 버튼이 고정 언어 바 뒤에 가려 있었다(측정: 래퍼 800px 고정, 카드 825px, 문서 스크롤 범위 49px뿐). **`flex-shrink: 0` 으로 내용 높이를 지켜야 한다.** 세로 가운데 정렬(`StyledCard`의 `margin: auto 0`)은 원인이 아니었다 — 래퍼가 내용 높이를 지키면 넘칠 일이 없어 그대로 둔다.
    - 짝이 되는 규칙: 모바일 카드 높이는 `calc(100dvh - LANG_BAR_OFFSET)`. 래퍼가 하단에 언어 바 높이를 패딩으로 두므로 카드까지 `100dvh` 를 다 쓰면 짧은 화면에서도 그만큼 군더더기 스크롤이 생긴다.

[^39]: **삭제된 온라인 예약의 흔적**(`DeletedBooking`, 마이그레이션 `0022`). 오너가 예약을 **영구 삭제**하면 행이 실제로 사라지는데, 예약페이지로 들어온 건은 고객이 이미 관리 링크(`/{slug}/r/{token}`)를 받아 갔기 때문에 링크가 404로 죽는다 — 고객은 취소된 건지 링크가 잘못된 건지 알 수 없었다. 그래서 `publicToken` 이 있는 예약만 삭제 시 **최소 정보(토큰·날짜·시간·시술·사유)를 흔적으로 남기고**, 토큰 조회(`api/book/reservation/[token]`)가 예약을 못 찾으면 이 흔적으로 `status:'cancelled'` 응답을 만든다(변경·취소 요청은 둘 다 막음). **매장 화면에는 남지 않는다** — 예약 행은 그대로 삭제되므로 예약 목록·매출·슬롯 계산은 무변경이다.
    - **소프트 삭제(`deletedAt`)를 쓰지 않은 이유**: 예약을 읽는 모든 경로(목록·타임라인·매출·공개 슬롯 가용성·네이버 동기화·고객 이력)에 필터를 심어야 하고, **한 곳만 빠뜨리면 삭제한 예약이 슬롯을 막거나 매출에 되살아난다.** 흔적 방식은 손대는 곳이 삭제 핸들러 1곳 + 토큰 조회 1곳뿐이다.
    - **개인정보를 담지 않는다**: 고객 이름·전화번호를 넣지 않는다. `publicToken` 은 24바이트 난수라 그 자체로 신원과 연결되지 않는다. `customerId`(무작위 cuid)는 **정리용 열쇠로만** 담는다 — 아래 참조.
    - **고객을 삭제(익명 처리)하면 흔적도 함께 지운다**(`customers.ts` DELETE). 남는 예약의 관리 링크(`publicToken`)는 비워 죽이지만, **예전에 개별 삭제한 예약의 흔적은 FK 가 없어 남는다** — 그러면 고객을 지웠는데 그 링크만 계속 조회된다. 고객 기록 자체를 지우는 행위(개인정보 삭제 요구 이행 경로이기도 하다)이므로 링크도 없앤다. 이걸 하려면 흔적이 누구 것인지 알아야 해서 `customerId` 를 담는다 — 저장하는 쪽이 삭제를 **더 완전하게** 이행한다.
    - **병합 시에는 예약과 같이 target 으로 옮긴다**(`customers-merge.ts`). 남겨 두면 주인이 사라져, 나중에 target 을 지워도 그 링크만 살아남는다. (되돌리기[`customers-unmerge.ts`]는 병합 시점에 기록해 둔 예약 id 로 복원하므로 흔적은 target 에 남는다 — 병합→예약삭제→되돌리기 순서의 드문 경우이고, 어느 쪽을 지우든 target 삭제 시 정리된다.)
    - **적용 범위**: 이 변경 **이후** 삭제되는 건만이다. 그 전에 삭제된 예약은 토큰이 남아 있지 않아 되살릴 수 없다.
    - `Store` 관계(FK)를 걸지 않은 것은 마이그레이션을 순수 가산(CREATE only)으로 두기 위함이다(`CustomerMergeSkip` 과 동일).

[^40]: **캘린더 휴무 배경 표시**. 판정은 `features/store-settings/model.ts` 의 `getStoreClosedKind(settings, dateKey)` → `'date'`(임시 휴업일) | `'weekday'`(정기 휴무) | `null`. **둘 다 해당하면 임시 휴업일이 이긴다**(오너가 직접 찍은 날이 매주 반복 설정보다 구체적인 의사표시). `closedWeekdays` 의 dayIndex 는 앱 공통 규칙 0=월…6=일이라 `getDay()`(0=일)를 `(day+6)%7` 로 옮긴다.
    - 표시는 **글자가 아니라 배경 틴트**다 — 월 셀은 날짜·예약 카드로 이미 차 있고, 3일/주 뷰 열은 모바일에서 글자가 세로로 쪼개질 만큼 좁다. 색만으로는 스크린리더에 아무것도 전달되지 않으므로 전역 `.a11y` 클래스 텍스트(`STORE_CLOSED_LABEL`)를 함께 넣는다.
    - **틴트는 반드시 반투명**(`--closed-date-bg`·`--closed-weekday-bg`). 시간축 눈금선은 좌측 시간축(`TimelineTitle`)의 가로 `100vw` 가상요소가 **뒤에서** 그리는 것이라, 불투명 배경을 깔면 휴무 열에서만 눈금선이 사라진다(실제로 그렇게 만들었다가 되돌림).
    - 붙는 곳은 두 군데뿐이다 — 월 셀(`views/Month.tsx`)과 일·주·3일이 공유하는 `views/Timeline.tsx`. CSS 조각(`views/storeClosedCss.ts`)으로 둔 것은 대상 태그·레이아웃이 달라 공용 컴포넌트로 감싸면 기존 그리드·여백이 틀어지기 때문이다.
    - **표시 전용** — 휴무일에도 예약 생성은 막지 않는다(iOS 앱과 동일). iOS 쪽 대응은 `TAS/Core/UI/StoreClosedStyle.swift`·`Models/Store.swift`(앱이 먼저 구현했고, 웹이 같은 이름·같은 규칙으로 뒤따랐다).
