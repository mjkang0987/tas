import React, {useEffect, useRef, useState} from 'react';

import Link from 'next/link';
import Head from 'next/head';
import Router, {useRouter} from 'next/router';

import type {
    AppContext,
    AppProps
} from 'next/app';

import {SessionProvider, signOut, useSession} from 'next-auth/react';
import styled from 'styled-components';

import {GlobalStyle} from '../styles/globalStyle';
import {ensureVisibleMonths, MONTH_LOAD_FAILED_TOAST_KEY, reloadVisibleMonths, useCalendarStore, visibleMonths} from '../store/calendarStore';
import {useToastStore} from '../store/toastStore';
import type {ServiceItem} from '../utils/services';
import type {Assignee} from '../utils/assignees';
import type {StoreSettings} from '../utils/storeSettings';
import {groupByDate} from '../utils/reservations';
import {toCustomerMap} from '../utils/customers';
import {parseMessageTemplates} from '../features/messages/template';
import {clearGuestEntryResolved, clearGuestTermsAgreed, createDefaultLocalDbSnapshot, getGuestTermsVersion, hasGuestData, isGuestConsentAck, isGuestEntryResolved, loadLocalDbSnapshot, markGuestEntryResolved, saveLocalDbSnapshot, setAuthenticated, shouldUseLocalDb} from '../lib/local-db';
import {CURRENT_TERMS_VERSION} from '../utils/terms';
import {SITE_TITLE} from '../lib/seo';
import {isBookingRoute} from '../features/booking/routing';
import {themeAttribute} from '../styles/theme';

import LayoutComponent from '../components/layout/LayoutComponent';
import {ToastContainer} from '../components/ui/ToastContainer';
import {ReservationMessageLayer} from '../components/calendar/overlays/ReservationMessageLayer';
import {NoticeListLayer} from '../components/calendar/overlays/NoticeListLayer';
import {parseNoticeAlerts} from '../features/messages/remindList';
import {GuestMigrationLayer} from '../components/modals/GuestMigrationLayer';
import {ConsentDpaLayer} from '../components/modals/ConsentDpaLayer';
import {ConfirmDialog} from '../components/ui/ConfirmDialog';
import {LoadingOverlay} from '../components/ui/LoadingOverlay';

type AppContentProps = Pick<AppProps, 'Component' | 'pageProps'>;

// 탭 복귀 재조회 최소 간격
const TAB_RETURN_RELOAD_GAP_MS = 30_000;

function AppContent({Component, pageProps}: AppContentProps) {
    const {data: session, status, update} = useSession();
    const router = useRouter();
    // 루트가 익명 방문자에게 소개 화면을 서버렌더했는지(pages/index.tsx `landing`).
    // 경로가 같아서(`/`) 캘린더와 구분할 다른 신호가 없다.
    const isLanding = router.pathname === '/' && pageProps.landing === true;
    // 앱 안에서 정책 문서 등으로 옮겨갈 때 html[data-theme] 를 맞춘다(첫 그림은 _document 가 정한다)
    useEffect(() => {
        const theme = themeAttribute(router.pathname, isLanding);
        if (theme) document.documentElement.dataset.theme = theme;
        else delete document.documentElement.dataset.theme;
    }, [router.pathname, isLanding]);
    const setServiceCatalog = useCalendarStore((s) => s.setServiceCatalog);
    const setCategoryBaseColorMap = useCalendarStore((s) => s.setCategoryBaseColorMap);
    const setAssignees = useCalendarStore((s) => s.setAssignees);
    const setStoreInfo = useCalendarStore((s) => s.setStoreInfo);
    const setStoreFeatures = useCalendarStore((s) => s.setStoreFeatures);
    const setMessageSettings = useCalendarStore((s) => s.setMessageSettings);
    const setStoreSettings = useCalendarStore((s) => s.setStoreSettings);
    const setReservationMap = useCalendarStore((s) => s.setReservationMap);
    const setCustomerMap = useCalendarStore((s) => s.setCustomerMap);
    const setReservationHistory = useCalendarStore((s) => s.setReservationHistory);
    const initSyncNotifications = useCalendarStore((s) => s.initSyncNotifications);
    const clearSyncNotifications = useCalendarStore((s) => s.clearSyncNotifications);
    const hasApiAccess = status === 'authenticated' && !!session?.user?.role && !!session.user?.storeId;

    const [sessionExpired, setSessionExpired] = useState(false);
    const [migrationData, setMigrationData] = useState<{
        snapshot: ReturnType<typeof loadLocalDbSnapshot>;
        storeName: string;
    } | null>(null);
    const [servicesReady, setServicesReady] = useState(false);
    const [assigneesReady, setAssigneesReady] = useState(false);
    const [reservationsReady, setReservationsReady] = useState(false);
    const [showGuestEntry, setShowGuestEntry] = useState(false);
    const [dpaSubmitting, setDpaSubmitting] = useState(false);
    const [dpaError, setDpaError] = useState<string | null>(null);
    const [mounted, setMounted] = useState(false);
    const hadSessionRef = useRef(false);

    useEffect(() => setMounted(true), []);
    const guestEntryHandledRef = useRef(false);

    useEffect(() => {
        if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('takeaseat.authenticated') === '1') {
            hadSessionRef.current = true;
        }
        initSyncNotifications();
    }, [initSyncNotifications]);

    // 게스트·미인증 사용자는 네이버 동기화를 사용할 수 없으므로 알림 초기화
    useEffect(() => {
        if (status === 'loading') return;
        if (!hasApiAccess) {
            clearSyncNotifications();
        }
    }, [status, hasApiAccess, clearSyncNotifications]);

    useEffect(() => {
        if (status === 'authenticated') {
            hadSessionRef.current = true;
            // 로그인 상태에선 게스트 진입 플래그 불필요 → 비워서 로그아웃 후 잔존 방지
            clearGuestEntryResolved();
        }
        if (status === 'unauthenticated' && hadSessionRef.current) {
            setSessionExpired(true);
            hadSessionRef.current = false;
        }
    }, [status]);

    useEffect(() => {
        // 세션 확인 중엔 지난 값을 둔다 — 여기서 지우면 빈 스토어로 게스트 계산이 돌아 새로고침 직후 "총 매출 0원"이 비쳤다
        if (status === 'loading') return;
        setAuthenticated(hasApiAccess);
    }, [status, hasApiAccess]);

    // 게스트 → SNS 연동 시 로컬 데이터를 서버로 전체 마이그레이션
    const localSyncDone = useRef(false);
    useEffect(() => {
        if (!hasApiAccess || localSyncDone.current) return;
        if (session?.user?.role !== 'owner') return;
        // 처리위탁(DPA) 등 약관 동의가 DB에 기록된 뒤에만 서버로 이관한다.
        // (수탁자=서버가 손님 데이터를 저장하기 전에 위탁계약 동의가 선행되도록 보장)
        if (session?.user?.termsVersion !== CURRENT_TERMS_VERSION) return;

        const snapshot = loadLocalDbSnapshot();
        // 게스트가 온보딩을 완료했거나 '건너뛰기'했으면(onboarded=true) 데이터가 비어 있어도
        // 마이그레이션을 실행해 서버 store를 onboarded로 표시 → 계정에서도 온보딩을 건너뛴다.
        if (!snapshot.onboarded) return;

        localSyncDone.current = true;

        fetch('/api/migrate-local', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                shopName: snapshot.storeName ?? '',
                shopType: snapshot.shopType ?? null,
                services: snapshot.services,
                assignees: snapshot.assignees.map((d) => ({id: d.id, name: d.name, color: d.color ?? null})),
                customers: snapshot.customers,
                reservations: snapshot.reservations,
                messageTemplates: snapshot.messageTemplates,
                noticeAlerts: snapshot.noticeAlerts,
            }),
        })
            .then(async (res) => {
                if (res.ok) {
                    // 빈 매장: 전체 생성 완료 → 로컬 정리 후 리로드
                    const clean = createDefaultLocalDbSnapshot();
                    clean.onboarded = false;
                    saveLocalDbSnapshot(clean);
                    // 세션(JWT) 갱신 → onboarded 반영 후 리로드 (없으면 미들웨어가 /onboarding으로 보냄)
                    await update();
                    window.location.reload();
                } else if (res.status === 409) {
                    // 기존 데이터 있는 매장 → 병합/삭제 결정 필요.
                    // 단, 병합 대상은 게스트가 만든 '실제 레코드'(고객/예약/서비스/담당자)뿐이다.
                    // 매장명만 입력했거나 온보딩을 건너뛴(빈) 스냅샷은 합칠 게 없으므로
                    // 레이어를 띄우지 않고 로컬을 정리한 뒤 기존 매장으로 그대로 진입한다.
                    const hasRealData = snapshot.customers.length > 0
                        || snapshot.reservations.length > 0
                        || snapshot.services.length > 0
                        || snapshot.assignees.length > 0;

                    if (hasRealData) {
                        const data = await res.json() as {storeName?: string};
                        setMigrationData({snapshot, storeName: data.storeName ?? ''});
                    } else {
                        const clean = createDefaultLocalDbSnapshot();
                        saveLocalDbSnapshot(clean);
                        await update();
                        window.location.reload();
                    }
                } else {
                    localSyncDone.current = false;
                }
            })
            .catch(() => {
                localSyncDone.current = false;
            });
    }, [hasApiAccess, session]);

    // 미인증(게스트) 진입 처리 — 로그인 계정은 proxy.ts 미들웨어가 처리
    useEffect(() => {
        if (status === 'loading' || status === 'authenticated') return;
        const path = router.pathname;

        // 로그인 / 약관 문서 / 공개 예약 페이지는 자유 접근
        if (path === '/login' || path === '/terms' || path === '/privacy' || path === '/logout' || path === '/maintenance' || isBookingRoute(path)) return;

        const consented = getGuestTermsVersion() === CURRENT_TERMS_VERSION;
        // 영구 동의는 온보딩 완료 시점에 기록되므로, 온보딩 진입 가드는 세션 ack도 허용
        const consentedOrAck = consented || isGuestConsentAck();
        // 게스트로 커밋(게스트 시작 버튼 누름=resolved, 또는 사용 데이터 있음)한 적이 있는지
        const committed = hasGuestData() || isGuestEntryResolved();

        // /consent·/onboarding: 게스트 시작 절차 없이 URL 직접 접근하면 로그인으로
        if (path === '/consent' || path.startsWith('/onboarding')) {
            if (!committed) {
                router.replace('/login');
                return;
            }
            // 온보딩 진입인데 약관 미동의(영구·세션 모두)면 동의 먼저
            if (path.startsWith('/onboarding') && !consentedOrAck) {
                router.replace(`/consent${router.asPath}`);
            }
            return;
        }

        // 미인증 진입 라우팅:
        //  - 로컬(게스트) 데이터·로그인 모두 없음 → /login
        //  - 로컬 데이터가 있으면 메인으로 진입(이하 동의/온보딩 게이트는 기존대로 처리)
        if (!hasGuestData()) {
            // 루트 소개 화면은 서버가 이미 내려줬다 — 여기서 또 옮기면 색인 대상 URL 이 사라진다.
            if (isLanding) return;
            // 동의 쿠키는 있는데 로컬 데이터가 없는 경우(동의 후 이탈)가 여기 온다. 서버는 쿠키만 보고
            // 앱 셸을 내려주므로 이 화면에 머물 수 없다. 소개는 루트가 이미 맡으니 로그인으로 보낸다.
            router.replace('/login');
            return;
        }

        // 게스트 데이터 있음(=게스트로 사용 중)인데 미동의 → 어느 페이지든 동의 먼저
        // (온보딩 건너뛰기 등으로 동의를 우회하는 경우의 backstop)
        if (!consented) {
            router.replace(`/consent${router.asPath}`);
            return;
        }

        // 이하 "불러오기 안내"는 마운트당 1회만
        if (guestEntryHandledRef.current) return;
        guestEntryHandledRef.current = true;

        // 이번 세션에 이미 결정했으면 다시 묻지 않고 그대로 사용
        if (isGuestEntryResolved()) return;

        // 데이터 있음 + 동의 완료 + 미결정 → 불러오기 안내
        setShowGuestEntry(true);
    }, [status, router, isLanding]);

    useEffect(() => {
        if (status === 'loading') return;
        if (!shouldUseLocalDb()) return;
        if (router.pathname.startsWith('/onboarding') || router.pathname.startsWith('/login')) return;
        // 약관 미동의 게스트는 동의 게이트가 먼저 처리하도록 양보
        if (getGuestTermsVersion() !== CURRENT_TERMS_VERSION) return;

        if (typeof window === 'undefined') return;
        const raw = window.localStorage.getItem('takeaseat.local-db.v1');
        if (!raw) return;

        try {
            const parsed = JSON.parse(raw);
            if (parsed.onboarded === false) {
                router.replace('/onboarding/guest');
            }
        } catch {
            // ignore
        }
    }, [status, router]);

    useEffect(() => {
        if (status === 'unauthenticated' || (status === 'authenticated' && !hasApiAccess)) {
            const localDb = loadLocalDbSnapshot();
            setServiceCatalog(localDb.services);
            setCategoryBaseColorMap(localDb.categoryBaseColors);
            setServicesReady(true);
            return;
        }

        if (!hasApiAccess) {
            return;
        }

        fetch('/api/services')
            .then((res) => {
                if (!res.ok) throw new Error('Failed to load services');
                return res.json() as Promise<{ services: ServiceItem[]; categoryBaseColors: Record<string, string> }>;
            })
            .then((data) => {
                if (Array.isArray(data.services)) {
                    setServiceCatalog(data.services);
                }

                if (data.categoryBaseColors && typeof data.categoryBaseColors === 'object' && Object.keys(data.categoryBaseColors).length > 0) {
                    setCategoryBaseColorMap(data.categoryBaseColors);
                }
                setServicesReady(true);
            })
            .catch(() => {
                setServicesReady(true);
                // Keep default SERVICE_CATALOG if loading fails.
            });
    }, [hasApiAccess, status, setServiceCatalog, setCategoryBaseColorMap]);

    useEffect(() => {
        if (status === 'unauthenticated' || (status === 'authenticated' && !hasApiAccess)) {
            const localDb = loadLocalDbSnapshot();
            setAssignees(localDb.assignees);
            setAssigneesReady(true);
            return;
        }

        if (!hasApiAccess) {
            return;
        }

        fetch('/api/assignees')
            .then((res) => {
                if (!res.ok) throw new Error('Failed to load assignees');
                return res.json() as Promise<{ assignees: Assignee[] }>;
            })
            .then((data) => {
                if (Array.isArray(data.assignees)) {
                    setAssignees(data.assignees);
                }
                setAssigneesReady(true);
            })
            .catch(() => {
                setAssigneesReady(true);
                // Keep default assignees if loading fails.
            });
    }, [hasApiAccess, status, setAssignees]);

    useEffect(() => {
        if (status === 'unauthenticated' || (status === 'authenticated' && !hasApiAccess)) {
            const localDb = loadLocalDbSnapshot();
            setStoreInfo(localDb.storeName ?? '', localDb.shopType ?? null);
            setStoreFeatures({
                usePointSystem: localDb.usePointSystem ?? false,
                useMembershipSystem: localDb.useMembershipSystem ?? false,
                useCouponSystem: localDb.useCouponSystem ?? false,
                useOnlineBooking: localDb.useOnlineBooking ?? false,
                // 게스트(로컬 모드)는 매장 연동 대상이 아니다.
                naverBookingEnabled: false,
            });
            setStoreSettings(localDb.storeSettings);
            setMessageSettings({messageTemplates: parseMessageTemplates(localDb.messageTemplates), bookingSlug: null});
            useCalendarStore.getState().setNoticeAlerts(parseNoticeAlerts(localDb.noticeAlerts));
            setReservationMap(groupByDate(localDb.reservations));
            setCustomerMap(toCustomerMap(localDb.customers));
            setReservationHistory(localDb.history);
            setReservationsReady(true);
            return;
        }

        if (!hasApiAccess) {
            return;
        }

        // 세션이 매장 없이 먼저 오면 위 로컬 분기가 빈 데이터로 준비 완료를 찍는다. 서버 조회가 끝날 때까지 다시 가린다 —
        // 페이지 SSR 이 데이터를 싣지 않아, 안 가리면 그동안 "등록된 데이터가 없습니다"가 보인다.
        setReservationsReady(false);
        // 예약은 보이는 달 ±1 + 오늘 달만(달 단위, 이력 없음 — 상세가 그 예약 이력만 받는다).
        Promise.all([
            fetch('/api/store'),
            fetch('/api/customers'),
            ensureVisibleMonths(),
        ])
            .then(async ([storeRes, customersRes]) => {
                if (!storeRes.ok) throw new Error('Failed to load store settings');
                if (!customersRes.ok) throw new Error('Failed to load customers');

                return Promise.all([
                    storeRes.json() as Promise<StoreSettings & {storeName?: string; storeNameI18n?: {en?: string | null; ja?: string | null; zh?: string | null} | null; shopType?: string | null; usePointSystem?: boolean; useMembershipSystem?: boolean; useCouponSystem?: boolean; useOnlineBooking?: boolean; naverBookingEnabled?: boolean; bookingSlug?: string | null; messageTemplates?: unknown; noticeAlerts?: unknown}>,
                    customersRes.json() as Promise<{customers: Array<Parameters<typeof toCustomerMap>[0][number]>}>,
                ]);
            })
            .then(([storeData, customersData]) => {
                setStoreInfo(storeData.storeName ?? '', storeData.shopType ?? null, storeData.storeNameI18n ?? null);
                setStoreFeatures({
                    usePointSystem: storeData.usePointSystem ?? false,
                    useMembershipSystem: storeData.useMembershipSystem ?? false,
                    useCouponSystem: storeData.useCouponSystem ?? false,
                    useOnlineBooking: storeData.useOnlineBooking ?? false,
                    naverBookingEnabled: storeData.naverBookingEnabled ?? false,
                });
                setMessageSettings({messageTemplates: parseMessageTemplates(storeData.messageTemplates), bookingSlug: storeData.bookingSlug ?? null});
                useCalendarStore.getState().setNoticeAlerts(parseNoticeAlerts(storeData.noticeAlerts));
                if (storeData && typeof storeData === 'object' && storeData.businessHours && Array.isArray(storeData.closedDates)) {
                    const rawPointSettings = storeData.pointSettings as StoreSettings['pointSettings'] & {mode?: string} | undefined;
                    setStoreSettings({
                        ...storeData,
                        pointSettings: rawPointSettings
                            ? {
                                enableServiceRate: typeof rawPointSettings.enableServiceRate === 'boolean'
                                    ? rawPointSettings.enableServiceRate
                                    : rawPointSettings.mode === 'service-rate',
                                enableRecharge: typeof rawPointSettings.enableRecharge === 'boolean'
                                    ? rawPointSettings.enableRecharge
                                    : rawPointSettings.mode === 'recharge',
                                serviceRate: rawPointSettings.serviceRate ?? 0,
                                rechargeRules: Array.isArray(rawPointSettings.rechargeRules)
                                    ? rawPointSettings.rechargeRules
                                    : [{baseAmount: 0, bonusAmount: 0}],
                            }
                            : {
                                enableServiceRate: false,
                                enableRecharge: false,
                                serviceRate: 0,
                                rechargeRules: [{baseAmount: 0, bonusAmount: 0}],
                            },
                    });
                }

                if (Array.isArray(customersData.customers)) {
                    setCustomerMap(toCustomerMap(customersData.customers));
                }
                setReservationsReady(true);
            })
            .catch(() => {
                // Keep the current in-memory data if loading fails.
                // 페이지 SSR 이 데이터를 싣지 않으므로 실패하면 화면이 비어 보인다 — 데이터가 사라진 게 아니라고 알린다.
                useToastStore.getState().show('매장 정보를 불러오지 못했습니다.', 'error', {label: '새로고침', onClick: () => window.location.reload(), key: 'boot-load-failed'});
                setReservationsReady(true);
            });
    }, [hasApiAccess, status, setStoreInfo, setStoreFeatures, setMessageSettings, setStoreSettings, setReservationMap, setCustomerMap, setReservationHistory]);

    // 보는 달이 바뀌면(달 이동·보기 바꾸기·오른쪽 목록의 달) 그 달 ±1 을 받는다. 이미 받은 달은 안 받는다.
    const visibleKey = useCalendarStore((s) => visibleMonths(s).join());
    useEffect(() => {
        if (!hasApiAccess || !reservationsReady) return;
        ensureVisibleMonths().catch(() => {
            useToastStore.getState().show('예약을 불러오지 못했습니다.', 'error', {label: '다시 시도', onClick: () => void reloadVisibleMonths(), key: MONTH_LOAD_FAILED_TOAST_KEY});
        });
    }, [hasApiAccess, reservationsReady, visibleKey]);

    // 탭으로 돌아오면 보이는 달을 다시 받는다(다른 기기·손님 예약에서 바뀐 것). 잦은 전환에 매번 받지 않게 30초 간격.
    useEffect(() => {
        if (!hasApiAccess || !reservationsReady) return;
        let lastReload = Date.now();
        const onVisible = () => {
            if (document.visibilityState !== 'visible' || Date.now() - lastReload < TAB_RETURN_RELOAD_GAP_MS) return;
            lastReload = Date.now();
            void reloadVisibleMonths();
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
    }, [hasApiAccess, reservationsReady]);

    // 데이터(서비스·담당자·예약)가 모두 준비될 때까지 오버레이로 가려 새로고침 플래시를 막음.
    // SSR/첫 렌더 모두 status==='loading'이라 하이드레이션 불일치가 없음.
    const isAuthFlowPage = router.pathname.startsWith('/login') || router.pathname.startsWith('/onboarding')
        || isBookingRoute(router.pathname)
        || router.pathname === '/consent' || router.pathname === '/logout'
        || router.pathname === '/terms' || router.pathname === '/privacy' || router.pathname === '/maintenance'
        // 루트 소개 화면도 로그인 전 화면이다 — 빼면 부팅 오버레이가 소개 내용을 덮는다.
        || isLanding;
    // 미인증 + 로컬데이터 없음 = /login 리다이렉트 대기 → 달력이 깜빡이지 않게 오버레이 유지
    // (게이트가 데이터 없으면 resolved와 무관하게 /login으로 보내므로 동일 조건으로 맞춤)
    const guestRedirectPending = status === 'unauthenticated' && !isAuthFlowPage && !hasGuestData();
    const isBooting = !isAuthFlowPage && (
        status === 'loading' || guestRedirectPending || !(servicesReady && assigneesReady && reservationsReady)
    );
    // 로딩바 하단 현재 상태 문구
    const bootStatusText = status === 'loading' ? '로그인 상태 확인 중...'
        : guestRedirectPending ? '로그인 페이지로 이동 중...'
        : !servicesReady ? '서비스 정보를 불러오는 중...'
        : !assigneesReady ? '담당자 정보를 불러오는 중...'
        : !reservationsReady ? '예약 정보를 불러오는 중...'
        : '잠시만 기다려 주세요...';

    return (
        <>
            {/* 기본 타이틀 폴백 — 페이지가 SeoHead로 자체 title을 주면 그게 우선되고,
                없거나 본문이 CSR로 늦게 렌더되는 경우에도 SSR 단계에서 빈 title을 막는다. */}
            <Head>
                <title>{SITE_TITLE}</title>
            </Head>
            <GlobalStyle/>
            <LayoutComponent isLanding={isLanding} inert={isBooting}>
                <Component {...pageProps} />
            </LayoutComponent>
            {isBooting && (
                <LoadingOverlay backdrop="solid" zIndex={9998} text={bootStatusText} />
            )}
            <ReservationMessageLayer />
            <NoticeListLayer />
            <ToastContainer />
            {migrationData && (
                <GuestMigrationLayer
                    snapshot={migrationData.snapshot}
                    storeName={migrationData.storeName}
                    onFinish={() => setMigrationData(null)}
                />
            )}
            {showGuestEntry && (
                <ConfirmDialog
                    title="이전 데이터 불러오기"
                    message={'게스트모드 데이터가 있습니다.\n이전 데이터를 불러오시겠습니까?'}
                    confirmLabel="예"
                    cancelLabel="아니오"
                    showCloseButton={false}
                    centered
                    icon="download"
                    layerKey="guest-entry"
                    onConfirm={() => {
                        markGuestEntryResolved();
                        setShowGuestEntry(false);
                        // 약관 미동의 시 동의 먼저 (동의 후 원래 페이지로 복귀하며 로컬데이터 로드)
                        if (getGuestTermsVersion() !== CURRENT_TERMS_VERSION) {
                            router.replace(`/consent${router.asPath}`);
                        }
                    }}
                    onClose={() => { setShowGuestEntry(false); router.replace('/login'); }}
                />
            )}
            {mounted
                && status === 'authenticated'
                && !session?.user?.loginError
                && session?.user?.termsVersion !== CURRENT_TERMS_VERSION
                && getGuestTermsVersion() === CURRENT_TERMS_VERSION
                && router.pathname !== '/consent'
                && !migrationData && (
                <ConsentDpaLayer
                    submitting={dpaSubmitting}
                    error={dpaError}
                    onConfirm={() => {
                        if (dpaSubmitting) return;
                        setDpaSubmitting(true);
                        setDpaError(null);
                        fetch('/api/consent', {method: 'POST'})
                            .then(async (res) => {
                                if (!res.ok) throw new Error('consent failed');
                                // 게스트 동의를 계정(DB)으로 이관 완료 → 잔존 쿠키·플래그 정리(다른 계정 오작동 방지)
                                clearGuestTermsAgreed();
                                await update();
                            })
                            .catch(() => setDpaError('동의 처리 중 오류가 발생했습니다. 다시 시도해 주세요.'))
                            .finally(() => setDpaSubmitting(false));
                    }}
                    onClose={() => { void signOut({callbackUrl: '/login'}); }}
                />
            )}
            {sessionExpired && (
                <StyledSessionExpiredToast>
                    <span>로그인 세션이 만료되었습니다.</span>
                    <StyledSessionExpiredLink href="/login" onClick={() => setSessionExpired(false)}>
                        다시 로그인
                    </StyledSessionExpiredLink>
                    <StyledSessionExpiredClose type="button" onClick={() => setSessionExpired(false)}>
                        ✕
                    </StyledSessionExpiredClose>
                </StyledSessionExpiredToast>
            )}
        </>
    );
}

// 이동 목적지 경로에 맞는 로딩 안내 문구
function routeLoadingText(url: string): string {
    const path = url.split(/[?#]/)[0];
    if (path.startsWith('/onboarding')) return '서비스를 준비하는 중...';
    return '잠시만 기다려 주세요...';
}

function RouteLoadingSpinner() {
    const [loading, setLoading] = useState(false);
    const [text, setText] = useState('잠시만 기다려 주세요...');

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;

        let fallback: ReturnType<typeof setTimeout>;
        const calendarPattern = /^\/(month|week|day|year|three)(\/|$)/;

        const start = (url: string, opts: {shallow: boolean}) => {
            if (opts.shallow || calendarPattern.test(url)) return;
            setText(routeLoadingText(url));
            timer = setTimeout(() => setLoading(true), 300);
            fallback = setTimeout(() => setLoading(false), 8000);
        };
        const end = () => {
            clearTimeout(timer);
            clearTimeout(fallback);
            setLoading(false);
        };

        Router.events.on('routeChangeStart', start);
        Router.events.on('routeChangeComplete', end);
        Router.events.on('routeChangeError', end);

        return () => {
            clearTimeout(timer);
            clearTimeout(fallback);
            Router.events.off('routeChangeStart', start);
            Router.events.off('routeChangeComplete', end);
            Router.events.off('routeChangeError', end);
        };
    }, []);

    if (!loading) return null;

    return <LoadingOverlay backdrop="dim" zIndex={9999} text={text} />;
}

const StyledSessionExpiredToast = styled.div`
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border-radius: 10px;
    background: var(--toast-bg);
    color: var(--white-color);
    font-size: var(--medium-font);
    box-shadow: var(--modal-shadow);
    z-index: 10000;
    white-space: nowrap;
`;

const StyledSessionExpiredLink = styled(Link)`
    color: var(--link-color-light);
    font-weight: 600;
    text-decoration: none;

    @media (hover: hover) and (pointer: fine) {
        &:hover { text-decoration: underline; }
    }
`;

const StyledSessionExpiredClose = styled.button`
    padding: 0;
    border: none;
    background: none;
    color: var(--muted-text);
    font-size: var(--font);
    line-height: 1;
`;

function App({Component, pageProps: {session, ...pageProps}}: AppProps) {
    const router = useRouter();

    // 공개 예약 페이지는 비로그인 고객 전용이라 세션이 필요 없다.
    // SessionProvider로 감싸면 고객이 방문할 때마다 /api/auth/session 을 치고
    // authjs 쿠키(csrf-token·callback-url)가 고객 브라우저에 남는다.
    // 앱 셸(LayoutComponent)도 useSession을 쓰는데, 예약 페이지에선 어차피 통과(isBarePage)일 뿐이라
    // 세션 트리 전체를 건너뛰고 페이지만 렌더한다.
    if (isBookingRoute(router.pathname)) {
        return (
            <>
                <Head>
                    <title>{SITE_TITLE}</title>
                </Head>
                <GlobalStyle/>
                <RouteLoadingSpinner />
                <Component {...pageProps} />
            </>
        );
    }

    return (
        <SessionProvider session={session}>
            <RouteLoadingSpinner />
            <AppContent Component={Component} pageProps={pageProps}/>
        </SessionProvider>
    );
}

App.getInitialProps = async ({Component, ctx}: AppContext) => {
    const initProps = Component.getInitialProps ? await Component.getInitialProps(ctx) : {};

    const agent = ctx.req?.headers['user-agent'] ?? '';
    const desktopRegex = /windows nt|macintosh|linux/i;
    const isDesktop = desktopRegex.test(agent);

    return {
        pageProps: {
            ...initProps,
            isDesktop
        }
    };
};

export default App;
