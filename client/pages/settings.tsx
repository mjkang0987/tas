import {useEffect, useMemo, useState} from 'react';

import type {GetServerSideProps, NextPage} from 'next';

import {useRouter} from 'next/router';

import styled from 'styled-components';

import {useCalendarStore} from '../store/calendarStore';
import {buildServiceColorMap} from '../utils/services';
import type {Reservation, ReservationHistoryEntry} from '../utils/reservations';
import {groupByDate, toDateKey} from '../utils/reservations';
import type {Customer} from '../utils/customers';
import {toCustomerMap} from '../utils/customers';
import type {CustomerMap} from '../utils/customers';

import {LayerErrorBoundary} from '../components/calendar/overlays/LayerErrorBoundary';
import {ReservationDetail} from '../components/calendar/overlays/ReservationDetail';
import {CustomerDetail} from '../components/calendar/overlays/CustomerDetail';
import {AssigneeManageSection} from '../components/settings/AssigneeManageSection';
import {MemberSection} from '../components/settings/MemberSection';
import {PointManageSection} from '../components/settings/PointManageSection';
import {MembershipManageSection} from '../components/settings/MembershipManageSection';
import {CouponManageSection} from '../components/settings/CouponManageSection';
import {RevenueSection, clampRevenueRange, type RevenueAssigneeKey, type RevenueQuickRange} from '../components/settings/revenue';
import {ServiceManageSection} from '../components/settings/ServiceManageSection';
import {NaverBookingSection} from '../components/settings/NaverBookingSection';
import {SNSLinkingSection} from '../components/settings/SNSLinkingSection';
import {StoreManageSection} from '../components/settings/StoreManageSection';
import {BookingManageSection} from '../components/settings/BookingManageSection';
import {NoticeManageSection} from '../components/settings/NoticeManageSection';
import {MessageTemplateSection} from '../components/settings/MessageTemplateSection';

import {loadLocalDbSnapshot, subscribeLocalDb, type LocalDbSnapshot} from '../lib/local-db';
import {getPageSession, loadPageData} from '../lib/page-data';
import {isNaverBookingEnabledStore} from '../lib/naver-access';
import {SeoHead} from '../components/ui/SeoHead';
import {CsFooter} from '../components/ui/CsFooter';

type SettingsProps = {
    reservations: Reservation[];
    customers: Customer[];
    history: ReservationHistoryEntry[];
    storageMode: 'remote' | 'local';
};

type SettingsTab = 'revenue' | 'point' | 'membership' | 'coupon' | 'booking' | 'notice' | 'message' | 'service' | 'assignee' | 'store' | 'member' | 'sns' | 'naver';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function formatDateLabel(dateKey: string): string {
    const d = new Date(dateKey + 'T00:00:00');
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

function isValidDateKey(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + 'T00:00:00');
    return !Number.isNaN(d.getTime()) && toDateKey(d.getFullYear(), d.getMonth(), d.getDate()) === value;
}

function shiftDateKey(baseDate: Date, days: number): string {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + days);
    return toDateKey(d.getFullYear(), d.getMonth(), d.getDate());
}

// 게스트에게 열지 않는 탭 — 쿠폰·회원권·고객 예약(+그에 딸린 공지)은 서버 기능이라 로컬 모드에선 쓸 수 없다.
// 메뉴 게이팅(`settingsMenu.ts`)과 같은 규칙이며, 이쪽은 주소로 직접 들어오는 경로를 막는다.
// (`naver`는 매장 단위 판정이 따로 필요해 아래에서 별도로 처리한다.)
const GUEST_BLOCKED_TABS = new Set<string>(['membership', 'coupon', 'booking', 'notice']);

function isSettingsTab(value: string): value is SettingsTab {
    return value === 'revenue' || value === 'point' || value === 'membership' || value === 'coupon' || value === 'booking' || value === 'notice' || value === 'message' || value === 'service' || value === 'assignee' || value === 'store' || value === 'member' || value === 'sns' || value === 'naver';
}

/* ── Service Manage Section ── */

/* ── Settings Page ── */

const Settings: NextPage<SettingsProps> = ({reservations, customers, history, storageMode}) => {
    const resolveReservationsByIds = (reservationMap: ReturnType<typeof groupByDate>, reservationIds: number[]) => {
        const allReservations = Object.values(reservationMap).flat();
        return reservationIds
            .map((reservationId) => allReservations.find((item) => item.id === reservationId) ?? null)
            .filter((reservation): reservation is Reservation => reservation !== null);
    };
    const setCustomerMap = useCalendarStore((s) => s.setCustomerMap);
    const storeCustomerMap = useCalendarStore((s) => s.customerMap);
    const setReservationMap = useCalendarStore((s) => s.setReservationMap);
    const setReservationHistory = useCalendarStore((s) => s.setReservationHistory);
    const assignees = useCalendarStore((s) => s.assignees);
    const updateReservation = useCalendarStore((s) => s.updateReservation);
    const cancelReservation = useCalendarStore((s) => s.cancelReservation);
    const restoreReservation = useCalendarStore((s) => s.restoreReservation);
    const deleteReservation = useCalendarStore((s) => s.deleteReservation);
    const selectedReservationIds = useCalendarStore((s) => s.selectedReservations);
    const openReservationDetail = useCalendarStore((s) => s.openReservationDetail);
    const openReservationDetailFromCustomer = useCalendarStore((s) => s.openReservationDetailFromCustomer);
    const closeReservationDetail = useCalendarStore((s) => s.closeReservationDetail);
    const openCustomerDetail = useCalendarStore((s) => s.openCustomerDetail);
    const selectedCustomerId = useCalendarStore((s) => s.selectedCustomerId);
    const setSelectedCustomerId = useCalendarStore((s) => s.setSelectedCustomerId);
    const storeReservationMap = useCalendarStore((s) => s.reservationMap);
    const storeHistory = useCalendarStore((s) => s.reservationHistory);

    const router = useRouter();
    const serviceCatalog = useCalendarStore((s) => s.serviceCatalog);
    const categoryBaseColorMap = useCalendarStore((s) => s.categoryBaseColorMap);
    const [localSnapshot, setLocalSnapshot] = useState<LocalDbSnapshot | null>(() => (
        storageMode === 'local' ? loadLocalDbSnapshot() : null
    ));
    const reservationMap = useMemo(
        () => storageMode === 'local'
            ? storeReservationMap
            : (Object.keys(storeReservationMap).length > 0 ? storeReservationMap : groupByDate(reservations)),
        [storageMode, storeReservationMap, reservations]
    );
    const initialCustomerMap: CustomerMap = useMemo(() => toCustomerMap(customers), [customers]);
    const serviceColorMap = useMemo(
        () => buildServiceColorMap(serviceCatalog, categoryBaseColorMap),
        [serviceCatalog, categoryBaseColorMap]
    );
    const selectedReservations = useMemo(
        () => resolveReservationsByIds(storeReservationMap, selectedReservationIds),
        [selectedReservationIds, storeReservationMap]
    );

    const now = new Date();
    const todayKey = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStartKey = toDateKey(now.getFullYear(), now.getMonth(), 1);
    const revenue30DaysStartKey = shiftDateKey(now, -30);
    const revenueWeekStartKey = shiftDateKey(now, -7);

    const q = router.query;
    const tabQuery = typeof q.tab === 'string' ? q.tab : '';
    const tab: SettingsTab = isSettingsTab(tabQuery) ? tabQuery : 'revenue';
    const parsedAssigneeId = typeof q.assignee === 'string' ? Number(q.assignee) : NaN;
    const revenueAssigneeKey: RevenueAssigneeKey = Number.isInteger(parsedAssigneeId) && parsedAssigneeId > 0
        ? String(parsedAssigneeId) as RevenueAssigneeKey
        : 'all';
    // URL 쿼리로도 상한을 넘길 수 있으므로 여기서 자른다(북마크·수동 편집 우회 차단).
    const {startDateKey, endDateKey} = clampRevenueRange(
        typeof q.start === 'string' && isValidDateKey(q.start) ? q.start : monthStartKey,
        typeof q.end === 'string' && isValidDateKey(q.end) ? q.end : todayKey
    );
    const selectedDateKey = typeof q.date === 'string' && isValidDateKey(q.date) ? q.date : endDateKey;
    const quickRange: RevenueQuickRange | null = startDateKey === revenue30DaysStartKey && endDateKey === todayKey
        ? 'month'
        : startDateKey === revenueWeekStartKey && endDateKey === todayKey
            ? 'week'
            : startDateKey === todayKey && endDateKey === todayKey
                ? 'today'
                : null;

    const replaceQuery = (nextTab: SettingsTab, patch: Record<string, string>) => {
        router.replace({pathname: `/settings/${nextTab}`, query: patch}, undefined, {shallow: true});
    };

    const setRevenueAssignee = (assignee: RevenueAssigneeKey) => {
        replaceQuery('revenue', {
            assignee,
            start: startDateKey,
            end: endDateKey,
            date: selectedDateKey,
        });
    };

    const setRevenueStartDate = (key: string) => {
        if (!isValidDateKey(key)) return;
        replaceQuery('revenue', {
            assignee: revenueAssigneeKey,
            start: key,
            end: endDateKey,
            date: selectedDateKey,
        });
    };

    const setRevenueEndDate = (key: string) => {
        if (!isValidDateKey(key)) return;
        replaceQuery('revenue', {
            assignee: revenueAssigneeKey,
            start: startDateKey,
            end: key,
            date: selectedDateKey,
        });
    };

    const setRevenueDateRange = (startKey: string, endKey: string, selectedKey?: string) => {
        if (!isValidDateKey(startKey) || !isValidDateKey(endKey)) return;
        replaceQuery('revenue', {
            assignee: revenueAssigneeKey,
            start: startKey,
            end: endKey,
            date: selectedKey ?? endKey,
        });
    };

    const setRevenueSelectedDate = (key: string) => {
        replaceQuery('revenue', {
            assignee: revenueAssigneeKey,
            start: startDateKey,
            end: endDateKey,
            date: key,
        });
    };

    const setRevenueQuickRange = (range: RevenueQuickRange) => {
        if (range === 'today') {
            replaceQuery('revenue', {
                assignee: revenueAssigneeKey,
                start: todayKey,
                end: todayKey,
                date: todayKey,
            });
            return;
        }

        const start = range === 'week' ? revenueWeekStartKey : revenue30DaysStartKey;
        replaceQuery('revenue', {
            assignee: revenueAssigneeKey,
            start,
            end: todayKey,
            date: todayKey,
        });
    };

    useEffect(() => {
        if (storageMode !== 'local') {
            return;
        }

        return subscribeLocalDb(setLocalSnapshot);
    }, [storageMode]);

    const remoteReservationMap = useMemo(
        () => storageMode === 'local' ? null : groupByDate(reservations),
        [storageMode, reservations]
    );

    useEffect(() => {
        if (storageMode === 'local' || !remoteReservationMap) {
            return;
        }

        setCustomerMap(initialCustomerMap);
        setReservationMap(remoteReservationMap);
        setReservationHistory(history);
    }, [storageMode, initialCustomerMap, remoteReservationMap, history, setCustomerMap, setReservationMap, setReservationHistory]);

    return (
        <StyledSection>
            <SeoHead title="설정" />
            <StyledContent>
                {tab === 'revenue' && <RevenueSection reservationMap={reservationMap}
                                                      assignees={assignees}
                                                      customerMap={storeCustomerMap}
                                                      serviceColorMap={serviceColorMap}
                                                      onSelectReservation={openReservationDetail}
                                                      onSelectCustomer={openCustomerDetail}
                                                      assigneeKey={revenueAssigneeKey}
                                                      setAssigneeKey={setRevenueAssignee}
                                                      startDateKey={startDateKey}
                                                      setStartDateKey={setRevenueStartDate}
                                                      endDateKey={endDateKey}
                                                      setEndDateKey={setRevenueEndDate}
                                                      setDateRange={setRevenueDateRange}
                                                      selectedDateKey={selectedDateKey}
                                                      setSelectedDateKey={setRevenueSelectedDate}
                                                      quickRange={quickRange}
                                                      setQuickRange={setRevenueQuickRange}/>}
                {tab === 'point' && <PointManageSection />}
                {tab === 'membership' && <MembershipManageSection />}
                {tab === 'coupon' && <CouponManageSection />}
                {tab === 'booking' && <BookingManageSection />}
                {tab === 'notice' && <NoticeManageSection />}
                {tab === 'message' && <MessageTemplateSection />}
                {tab === 'store' && <StoreManageSection formatDateLabel={formatDateLabel}/>}
                {tab === 'service' && <ServiceManageSection/>}
                {tab === 'assignee' && <AssigneeManageSection/>}
                {tab === 'member' && <MemberSection/>}
                {tab === 'sns' && <SNSLinkingSection/>}
                {tab === 'naver' && <NaverBookingSection/>}
                <CsFooter />
            </StyledContent>
            {selectedReservations.map((reservation, index) => (
                <LayerErrorBoundary key={`${reservation.id}-${index}`}
                                    title="예약 상세"
                                    onClose={() => closeReservationDetail(index)}>
                    <ReservationDetail reservation={reservation}
                                       customerMap={storeCustomerMap}
                                       reservationMap={storeReservationMap}
                                       history={storeHistory}
                                       onClose={() => closeReservationDetail(index)}
                                       onCustomerClick={openCustomerDetail}
                                       onUpdate={updateReservation}
                                       onCancel={cancelReservation}
                                       onRestore={restoreReservation}
                                       onDelete={deleteReservation}/>
                </LayerErrorBoundary>
            ))}
            {selectedCustomerId !== null && storeCustomerMap[selectedCustomerId] && (
                <CustomerDetail customer={storeCustomerMap[selectedCustomerId]}
                                reservationMap={storeReservationMap}
                                onReservationClick={openReservationDetailFromCustomer}
                                onClose={() => setSelectedCustomerId(null)}/>
            )}
        </StyledSection>
    );
};

export default Settings;

export const getServerSideProps: GetServerSideProps<SettingsProps> = async (ctx) => {
    const routeTab = typeof ctx.params?.tab === 'string' ? ctx.params.tab : null;
    const legacyTab = typeof ctx.query.tab === 'string' ? ctx.query.tab : null;
    const resolvedTab = routeTab ?? legacyTab;

    if (routeTab === null || !resolvedTab || !isSettingsTab(resolvedTab)) {
        const query = new URLSearchParams();

        Object.entries(ctx.query).forEach(([key, value]) => {
            if (key === 'tab') return;
            if (Array.isArray(value)) {
                value.forEach((entry) => query.append(key, entry));
                return;
            }
            if (typeof value === 'string')
                query.set(key, value);
        });

        const destinationTab = isSettingsTab(resolvedTab ?? '') ? resolvedTab : 'revenue';
        const destination = `/settings/${destinationTab}${query.toString() ? `?${query.toString()}` : ''}`;
        return {
            redirect: {
                destination,
                permanent: false,
            }
        };
    }

    const session = await getPageSession(ctx);

    // 네이버예약 연동은 노출 대상 매장에만 열린다. 메뉴에서 감추는 것만으로는 주소를 아는 사람이
    // 그대로 들어오므로 여기서 돌려보낸다. 게스트(세션 없음)는 매장 연동 대상이 아니라 항상 차단.
    if (resolvedTab === 'naver' && !(session && await isNaverBookingEnabledStore(session.storeId))) {
        return {redirect: {destination: '/settings/revenue', permanent: false}};
    }

    // 서버가 있어야 동작하는 탭은 게스트(로컬 모드)에게 열지 않는다 — 메뉴에서 감춰도 주소는 남는다.
    // 게스트가 들어가면 빈 화면을 만지다 저장에서 401을 맞는다(예전 '고객 예약 설정'이 그랬다).
    if (!session && GUEST_BLOCKED_TABS.has(resolvedTab)) {
        return {redirect: {destination: '/settings/revenue', permanent: false}};
    }

    if (!session) {
        return {
            props: {
                reservations: [],
                customers: [],
                history: [],
                storageMode: 'local',
            }
        };
    }

    if (session.role !== 'owner') {
        return {redirect: {destination: '/', permanent: false}};
    }

    const data = await loadPageData(session.storeId);

    return {
        props: {
            reservations: data.reservations,
            customers: data.customers,
            history: data.history,
            storageMode: 'remote',
        }
    };
};

/* ── Page Layout Styles ── */

const StyledSection = styled.section`
    flex: 1;
    display: flex;
    flex-direction: column;
    align-self: flex-start;
    min-height: 100%;
    box-sizing: border-box;
`;

const StyledContent = styled.div`
    flex: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 880px;
    margin: 0 auto;
    padding: 8px 10px 20px;
    box-sizing: border-box;
`;

