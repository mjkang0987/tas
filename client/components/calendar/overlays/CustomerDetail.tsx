import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ComponentProps} from 'react';

import {createPortal} from 'react-dom';
import {useSession} from 'next-auth/react';

import {ConfirmDialog} from '../../ui/ConfirmDialog';
import {Emphasis} from '../../ui/Emphasis';
import {CustomerMergeSuggestionModal} from '../../modals/CustomerMergeSuggestionModal';
import type {Customer, CustomerMemoTag, PointHistoryEntry} from '../../../utils/customers';
import type {Reservation} from '../../../utils/reservations';

import {
    StyledHeader,
    StyledHeaderTitle,
    useDialogAccessibility,
    useLayerInstanceId,
} from './ModalStyles';

import {buildAssigneeColorMap, buildAssigneeNameMap} from '../../../utils/assignees';
import {buildServiceColorMap, formatPrice} from '../../../utils/services';
import {DELETED_CUSTOMER_NAME, formatTel, getSelectableCustomers, normalizeTel, toCustomerMap} from '../../../utils/customers';
import {findSimilarCustomers} from '../../../features/customers/similar';
import {summarizeCustomerReservations} from '../../../features/customers/merge-suggestion';
import {shouldUseLocalDb} from '../../../lib/local-db';
import {useCustomerBenefits} from '../../../hooks/useCustomerBenefits';
import {useCustomerReservations} from '../../../hooks/useCustomerReservations';
import {openReservationById} from '../../../hooks/useReservationLookup';
import {describeBenefitCoupon, describeBenefitMembership} from '../../../features/customers/benefits';
import type {Customer as CustomerType} from '../../../utils/customers';
import {reloadVisibleMonths, useCalendarStore} from '../../../store/calendarStore';
import {useToastStore} from '../../../store/toastStore';
import {CustomerReservationCards} from '../../ui/CustomerReservationCards';
import {
    CustomerMemoTagSection,
    CustomerPointHistoryModal,
    CustomerUnmergeModal,
    MEMO_TAG_COLORS,
    PointHistoryItem,
    type MergeHistorySummary,
} from './CustomerDetailSections';
import {EMPTY_TEXT, StyledEmptyCard} from '../../settings/settings-styles';
import {LoadError} from '../../ui/LoadError';
import {Spinner, SPINNER_DELAY_MS} from '../../ui/Spinner';
import {
    StyledCustomerOverlay,
    StyledCustomerDetail,
    StyledCustomerContent,
    StyledHeaderActions,
    StyledHeaderActionButton,
    StyledHeaderCloseButton,
    StyledInfo,
    StyledInfoList,
    StyledInfoTerm,
    StyledInfoDesc,
    StyledTelLink,
    StyledNoshowCount,
    StyledEditFields,
    StyledEditFieldLabel,
    StyledEditFieldLabelText,
    StyledEditFieldInput,
    StyledPointInfo,
    StyledNaverBookingLink,
    StyledSimilarAnchor,
    StyledSimilarSection,
    StyledSimilarTitle,
    StyledSimilarList,
    StyledSimilarRow,
    StyledSimilarButton,
    StyledSimilarHead,
    StyledSimilarMeta,
    StyledSimilarName,
    StyledSimilarTel,
    StyledReservationSection,
    StyledPointHistorySection,
    StyledPointHistoryTitle,
    StyledPointHistoryHeader,
    StyledPointHistoryMoreButton,
    StyledEmptyText,
    StyledPointHistoryList,
    StyledReservationScroll,
    StyledReservationTitle,
    StyledMoreButton,
    StyledDeleteSummary,
    StyledDeleteSummaryGroup,
    StyledDeleteSummaryTitle,
    StyledDeleteSummaryList,
    StyledDeleteSummaryRow,
    StyledDeleteSummaryTerm,
    StyledDeleteSummaryValue,
    StyledBenefitLine,
    StyledBenefitName,
    StyledBenefitDetail,
} from './CustomerDetail.styles';

const PAGE_SIZE = 5;

interface CustomerDetailProps {
    customer: Customer;
    onClose: () => void;
    onReservationClick?: (reservation: Reservation) => void;
}

type CustomerEditForm = {
    name: string;
    tel: string;
    memoTags: CustomerMemoTag[];
};

function buildCustomerEditForm(customer: Customer): CustomerEditForm {
    return {
        name: customer.name ?? '',
        tel: customer.tel ?? '',
        memoTags: [...(customer.memoTags ?? [])],
    };
}

export const CustomerDetail = ({customer, onClose, onReservationClick}: CustomerDetailProps) => {
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [isPointHistoryOpen, setIsPointHistoryOpen] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editForm, setEditForm] = useState<CustomerEditForm>(() => buildCustomerEditForm(customer));
    const [newTagText, setNewTagText] = useState('');
    const [selectedTagColor, setSelectedTagColor] = useState(MEMO_TAG_COLORS[0]);
    const [editError, setEditError] = useState('');
    const [mergeHistories, setMergeHistories] = useState<MergeHistorySummary[]>([]);
    const [isUnmergeConfirm, setIsUnmergeConfirm] = useState(false);
    const [isUnmerging, setIsUnmerging] = useState(false);
    // 수정 저장 시 같은 번호를 쓰는 다른 고객이 있으면 여기 담아 경고·병합 유도.
    const [dupWarning, setDupWarning] = useState<{match: Customer; name: string; tel: string} | null>(null);
    // "비슷한 고객"은 이름·연락처 칸에 포커스가 있는 동안만 띄운다(입력 자동완성처럼). 항상 떠 있으면 아래 내용을 가렸다.
    const [isSimilarOpen, setIsSimilarOpen] = useState(false);
    const similarRef = useRef<HTMLElement>(null);
    // 포커스가 목록 안으로 옮겨가면(Tab) 닫지 않는다. 마우스는 목록의 onMouseDown 이 입력칸 포커스를 지킨다.
    const closeSimilarOnBlur = (event: React.FocusEvent) => {
        if (!similarRef.current?.contains(event.relatedTarget as Node | null)) setIsSimilarOpen(false);
    };
    const [isMergingDup, setIsMergingDup] = useState(false);
    // 추천 레이어에서 고른 고객. 병합은 되돌리기가 있어도 레코드를 정리하므로 반드시 확인을 받는다.
    const [similarMergeTarget, setSimilarMergeTarget] = useState<Customer | null>(null);
    const serviceCatalog = useCalendarStore((s) => s.serviceCatalog);
    const categoryBaseColorMap = useCalendarStore((s) => s.categoryBaseColorMap);
    const assignees = useCalendarStore((s) => s.assignees);
    const updateCustomer = useCalendarStore((s) => s.updateCustomer);
    const deleteCustomer = useCalendarStore((s) => s.deleteCustomer);
    const setCustomerMap = useCalendarStore((s) => s.setCustomerMap);
    const customerMap = useCalendarStore((s) => s.customerMap);

    // 수정 중에만 계산한다. 저장 시 중복 경고(dupWarning)는 번호 완전 일치만 보므로,
    // 입력 도중에 이름·번호 부분 일치로 같은 사람을 먼저 알아채라고 두는 것이다.
    // 병합 API 는 서버가 필요하다. 게스트(로컬 모드)는 병합 전용인 '비슷한 고객' 목록을 아예 만들지 않고,
    // 저장 시 번호 중복도 병합 레이어 대신 '다른 고객으로 저장' 확인창만 띄운다.
    const canMergeSimilar = !shouldUseLocalDb();

    const similarCustomers = useMemo(() => (
        isEditing && canMergeSimilar
            ? findSimilarCustomers({
                customers: getSelectableCustomers(customerMap),
                excludeId: customer.id,
                name: editForm.name,
                tel: editForm.tel,
            })
            : []
    ), [isEditing, canMergeSimilar, customerMap, customer.id, editForm.name, editForm.tel]);

    // 이 고객과 비슷한 고객의 예약은 고객별 조회로 받는다(매장 전체 맵을 훑지 않는다).
    const reservationIds = useMemo(
        () => [customer.id, ...similarCustomers.map((m) => m.customer.id)],
        [customer.id, similarCustomers],
    );
    const {byCustomer: reservationsByCustomer, retry: retryReservations} = useCustomerReservations(reservationIds);
    const similarSummary = useMemo(
        () => summarizeCustomerReservations(
            similarCustomers.map((m) => m.customer.id),
            similarCustomers.flatMap((m) => {
                const state = reservationsByCustomer[m.customer.id];
                return state?.status === 'ready' ? state.value : [];
            }),
        ),
        [similarCustomers, reservationsByCustomer],
    );
    const {data: session} = useSession();
    const isOwner = session?.user?.role === 'owner';
    const [isDeleteConfirm, setIsDeleteConfirm] = useState(false);
    // 이 고객이 쓸 수 있는 회원권·쿠폰(정보 목록에 표시).
    const {benefits} = useCustomerBenefits(customer.id);
    // 삭제 창의 "삭제되는 정보" — 삭제하면 기능 토글과 상관없이 전부 취소되므로 전부 받는다. 받는 동안 삭제 버튼을 막는다.
    // (게스트는 회원권·쿠폰이 없어 요청하지 않음 → 적립금만)
    const {benefits: deleteBenefits, loading: deleteBenefitsLoading} = useCustomerBenefits(isDeleteConfirm ? customer.id : undefined, {all: true});
    const toast = useToastStore((s) => s.show);
    const modalRoot = document.getElementById('modal-root');
    const {layerId, layerDataId} = useLayerInstanceId('customer-detail');
    const dialogRef = useDialogAccessibility<HTMLDivElement>(onClose);
    const serviceColorMap = useMemo(
        () => buildServiceColorMap(serviceCatalog, categoryBaseColorMap),
        [serviceCatalog, categoryBaseColorMap]
    );
    const assigneeColorMap = useMemo(() => buildAssigneeColorMap(assignees), [assignees]);
    const assigneeNameMap = useMemo(() => buildAssigneeNameMap(assignees), [assignees]);

    const ownReservations = reservationsByCustomer[customer.id];
    // 서버 목록을 받기 전엔 건수·노쇼·목록 대신 스피너, 실패면 오류 — 받아 둔 달 일부로 '(0)'을 그리지 않게
    const reservationsLoaded = ownReservations?.status === 'ready';
    const reservationsFailed = ownReservations?.status === 'error';
    const customerReservations = useMemo(
        // 최신 순 — 최근 방문이 '더 보기' 없이 맨 위에 보이게.
        () => [...(ownReservations?.status === 'ready' ? ownReservations.value : [])].sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime)),
        [ownReservations],
    );

    // 번호가 비어 있을 때만 네이버 예약으로 가는 길을 연다.
    // 네이버예약 유입 고객은 동기화가 tel: '' 로 만들고(naver-booking-sync), 번호는 네이버
    // 사이트에만 있다 — 메일 본문에는 개인정보가 오지 않아 파서로 채울 수가 없다.
    // 그래서 예약 상세를 거쳐 링크를 찾아 들어가던 왕복을 여기서 한 번에 줄인다.
    const naverBookingUrl = useMemo(() => {
        if (!isEditing || normalizeTel(editForm.tel)) return null;
        // 최신 순이라 처음 찾은 것이 가장 최근 예약의 링크다.
        return customerReservations.find((r) => r.naverBookingUrl)?.naverBookingUrl ?? null;
    }, [isEditing, editForm.tel, customerReservations]);

    const noshowCount = useMemo(() => customerReservations.filter((r) => r.status === 'noshow').length, [customerReservations]);
    const visibleList = customerReservations.slice(0, visibleCount);
    const hasMore = visibleCount < customerReservations.length;
    const pointHistories = [...(customer.pointHistories ?? [])].reverse();
    const handlePointHistoryClick = (entry: PointHistoryEntry) => {
        if (entry.relatedReservationId && onReservationClick) void openReservationById(entry.relatedReservationId, onReservationClick);
    };
    const displayMemoTags = isEditing ? editForm.memoTags : (customer.memoTags ?? []);
    const today = useMemo(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }, []);

    useEffect(() => {
        // 게스트(로컬 모드)는 서버 병합 이력이 없다 — 부르면 401 만 남는다(병합 제안과 같은 조건).
        if (shouldUseLocalDb()) return;
        let cancelled = false;
        fetch(`/api/customers/merge-history?customerId=${customer.id}`)
            .then((r) => r.ok ? r.json() : null)
            .then((data) => {
                if (!cancelled && data?.histories) {
                    setMergeHistories(data.histories);
                }
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [customer.id]);

    const handleUnmerge = useCallback(async () => {
        if (mergeHistories.length === 0 || isUnmerging) return;
        setIsUnmerging(true);

        try {
            const resp = await fetch('/api/customers/unmerge', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({mergeHistoryIds: mergeHistories.map((h) => h.id)}),
            });

            if (!resp.ok) {
                const err = await resp.json().catch(() => null);
                toast(err?.error || '분리에 실패했습니다.', 'error');
                return;
            }

            // 고객 데이터 리로드
            const custRes = await fetch('/api/customers');
            if (custRes.ok) {
                const custData = await custRes.json() as {customers: CustomerType[]};
                setCustomerMap(toCustomerMap(custData.customers));
            }

            onClose();
        } catch {
            toast('분리 중 오류가 발생했습니다.', 'error');
        } finally {
            setIsUnmerging(false);
            setIsUnmergeConfirm(false);
        }
    }, [mergeHistories, isUnmerging, setCustomerMap, onClose]);

    const handleFieldChange = (field: keyof Omit<CustomerEditForm, 'memoTags'>, value: string) => {
        setEditForm((prev) => ({...prev, [field]: value}));
        setEditError('');
        setDupWarning(null);
    };

    const handleStartEdit = () => {
        setEditForm(buildCustomerEditForm(customer));
        setNewTagText('');
        setSelectedTagColor(MEMO_TAG_COLORS[0]);
        setEditError('');
        setDupWarning(null);
        setIsEditing(true);
    };

    const handleCancelEdit = () => {
        setEditForm(buildCustomerEditForm(customer));
        setNewTagText('');
        setSelectedTagColor(MEMO_TAG_COLORS[0]);
        setEditError('');
        setDupWarning(null);
        setIsEditing(false);
    };

    const handleAddTag = () => {
        const value = newTagText.trim();
        if (!value) return;
        if (editForm.memoTags.some((tag) => tag.text === value)) {
            setEditError('같은 메모 태그가 이미 있습니다.');
            return;
        }

        setEditForm((prev) => ({
            ...prev,
            memoTags: [...prev.memoTags, {text: value, color: selectedTagColor}],
        }));
        setNewTagText('');
        setEditError('');
    };

    const handleRemoveTag = (text: string) => {
        setEditForm((prev) => ({
            ...prev,
            memoTags: prev.memoTags.filter((tag) => tag.text !== text),
        }));
        setEditError('');
    };

    const commitEdit = (nextName: string, nextTel: string) => {
        updateCustomer(customer.id, {
            name: nextName,
            tel: nextTel,
            memoTags: editForm.memoTags,
        });
        setEditError('');
        setDupWarning(null);
        setIsEditing(false);
    };

    const handleSaveEdit = () => {
        const nextName = editForm.name.trim();
        const nextTel = normalizeTel(editForm.tel);

        if (!nextName) {
            setEditError('고객명을 입력해 주세요.');
            return;
        }

        if (!nextTel) {
            setEditError('연락처를 입력해 주세요.');
            return;
        }

        // 같은 매장 내 다른 고객이 이미 이 번호를 쓰면 하드 차단 대신 경고·병합 유도.
        // (가족 공유번호 등 정상 케이스가 있어 차단하지 않는다. 이름 중복은 검증 안 함.)
        const telDup = Object.values(customerMap).find(
            (c) => c.id !== customer.id && !!c.tel && normalizeTel(c.tel) === nextTel,
        );
        if (telDup) {
            setEditError('');
            setDupWarning({match: telDup, name: nextName, tel: nextTel});
            return;
        }

        commitEdit(nextName, nextTel);
    };

    // "같은 분이에요" → 편집 중 고객을 다른 고객으로 병합.
    // target = 남길 고객, source = 현재(편집 중) 고객. 예약·포인트·메모 이전 후
    // source 삭제(분리로 복원 가능). 현재 레이어의 고객은 사라지므로 병합 후 닫는다.
    // 저장 시 중복 경고와 추천 레이어가 같은 경로를 쓴다 — 들어온 곳만 다르다.
    const mergeIntoCustomer = async (targetId: number) => {
        // 게스트는 병합 API 를 쓸 수 없다(401) — 화면에서 막았어도 이 길로 들어오지 않게 한 번 더
        if (isMergingDup || !canMergeSimilar) return;
        setIsMergingDup(true);
        try {
            const res = await fetch('/api/customers/merge', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({sourceIds: [customer.id], targetId}),
            });

            if (!res.ok) {
                const err = await res.json().catch(() => null) as {error?: string} | null;
                toast(err?.error ? `병합 실패: ${err.error}` : `병합 실패 (오류 ${res.status})`, 'error');
                return;
            }

            // 고객·예약 데이터 리로드 후 레이어 닫기.
            // 예약은 받은 달을 비우고 보이는 달만 다시
            const [custRes] = await Promise.all([
                fetch('/api/customers'),
                reloadVisibleMonths(),
            ]);
            if (custRes.ok) {
                const custData = await custRes.json() as {customers: Customer[]};
                setCustomerMap(toCustomerMap(custData.customers));
            }

            toast('병합 완료', 'success');
            setDupWarning(null);
            setSimilarMergeTarget(null);
            onClose();
        } catch {
            toast('병합 중 네트워크 오류가 발생했습니다.', 'error');
        } finally {
            setIsMergingDup(false);
        }
    };

    const renderMergeLayer = (
        target: Customer,
        close: () => void,
        extra?: Pick<ComponentProps<typeof CustomerMergeSuggestionModal>, 'heading' | 'secondaryAction'>,
    ) => (
        <CustomerMergeSuggestionModal selection={{
                                          key: `merge-${customer.id}-${target.id}`,
                                          mode: 'suggestion',
                                          maskedSource: customer,
                                          targetChoices: [target],
                                          targetId: target.id,
                                      }}
                                      merging={isMergingDup}
                                      onMerge={canMergeSimilar ? (targetId) => mergeIntoCustomer(targetId) : undefined}
                                      onSkip={close}
                                      onDismiss={close}
                                      onReservationClick={onReservationClick}
                                      overDetail
                                      skipLabel="취소"
                                      {...extra} />
    );

    // 삭제 창 하단 목록 — 남는 것(예약)과 더는 쓸 수 없게 되는 것(적립금·회원권·쿠폰)을 한눈에.
    const deletePoints = Math.max(customer.points ?? 0, 0);
    const deleteMemberships = deleteBenefits?.memberships.map((m) => m.name) ?? [];
    const deleteCoupons = deleteBenefits?.coupons.map((c) => c.name) ?? [];
    const hasDeleteSummary = customerReservations.length > 0 || deletePoints > 0
        || deleteMemberships.length > 0 || deleteCoupons.length > 0;
    // 이름은 3개까지만 보이고 나머지는 "외 N장" — 많아도 창이 길어져 스크롤이 생기지 않게. 개수는 항목 이름에 있다.
    const renderSummaryNames = (names: string[], unit: string) => <>
        {names.slice(0, 3).map((name, index) => <span key={index}>{name}</span>)}
        {names.length > 3 && <span>외 {names.length - 3}{unit}</span>}
    </>;

    if (!modalRoot) return null;

    return createPortal(<><StyledCustomerOverlay onClick={onClose}
                                               role="dialog"
                                               aria-modal="true"
                                               aria-label="고객 정보"
                                               id={layerId}
                                               data-layer-id={layerDataId}>
        <StyledCustomerDetail ref={dialogRef}
                              tabIndex={-1}
                              onClick={(e) => e.stopPropagation()}>
            <StyledHeader>
                <StyledHeaderTitle>{customer.name}</StyledHeaderTitle>
                <StyledHeaderActions>
                    {isEditing ? (
                        <>
                            <StyledHeaderActionButton type="button"
                                                      onClick={handleCancelEdit}>취소</StyledHeaderActionButton>
                            <StyledHeaderActionButton type="button"
                                                      $primary
                                                      onClick={handleSaveEdit}>저장</StyledHeaderActionButton>
                        </>
                    ) : customer.deleted ? null : (
                        // 삭제(익명 처리)된 고객은 시술 내역 보기만 — 수정·삭제·분리할 대상이 없다.
                        <>
                            {mergeHistories.length > 0 && (
                                <StyledHeaderActionButton type="button"
                                                          $danger
                                                          onClick={() => setIsUnmergeConfirm(true)}>분리</StyledHeaderActionButton>
                            )}
                            <StyledHeaderActionButton type="button"
                                                      onClick={handleStartEdit}>수정</StyledHeaderActionButton>
                            {isOwner && (
                                <StyledHeaderActionButton type="button"
                                                          $danger
                                                          onClick={() => setIsDeleteConfirm(true)}>삭제</StyledHeaderActionButton>
                            )}
                        </>
                    )}
                    <StyledHeaderCloseButton onClick={onClose} />
                </StyledHeaderActions>
            </StyledHeader>
            <StyledCustomerContent>
                <StyledInfo>
                    {isEditing ? (
                        <StyledEditFields>
                            <StyledEditFieldLabel htmlFor="customer-edit-name">
                                <StyledEditFieldLabelText>고객명</StyledEditFieldLabelText>
                                <StyledEditFieldInput
                                    id="customer-edit-name"
                                    type="text"
                                    value={editForm.name}
                                    onChange={(e) => handleFieldChange('name', e.target.value)}
                                    onFocus={() => setIsSimilarOpen(true)}
                                    onBlur={closeSimilarOnBlur}
                                />
                            </StyledEditFieldLabel>
                            {/* 추천은 연락처 칸에 걸어 띄운다 — 이름·번호 둘 다로 찾지만
                                더 강한 신호가 번호이고, 아래로 펼칠 자리가 여기뿐이다. */}
                            <StyledSimilarAnchor>
                                <StyledEditFieldLabel htmlFor="customer-edit-tel">
                                    <StyledEditFieldLabelText>연락처</StyledEditFieldLabelText>
                                    <StyledEditFieldInput
                                        id="customer-edit-tel"
                                        type="text"
                                        value={editForm.tel}
                                        onChange={(e) => handleFieldChange('tel', e.target.value)}
                                        onFocus={() => setIsSimilarOpen(true)}
                                        onBlur={closeSimilarOnBlur}
                                    />
                                </StyledEditFieldLabel>
                                <StyledSimilarSection ref={similarRef}
                                                      aria-live="polite"
                                                      hidden={!isSimilarOpen || similarCustomers.length === 0}
                                                      onMouseDown={(e) => e.preventDefault()}
                                                      onBlur={closeSimilarOnBlur}>
                                    <StyledSimilarTitle>비슷한 고객</StyledSimilarTitle>
                                    <StyledSimilarList>
                                        {similarCustomers.map(({customer: c}) => {
                                            const {count, last} = similarSummary[c.id] ?? {count: 0, last: null};
                                            const similarStatus = reservationsByCustomer[c.id]?.status ?? 'loading';
                                            return (
                                                <StyledSimilarRow key={c.id}>
                                                    <StyledSimilarButton type="button"
                                                                         disabled={canMergeSimilar ? isMergingDup : true}
                                                                         $selectable={canMergeSimilar}
                                                                         onClick={() => setSimilarMergeTarget(c)}>
                                                        <StyledSimilarHead>
                                                            <StyledSimilarName>{c.name}</StyledSimilarName>
                                                            <StyledSimilarTel>{c.tel ? formatTel(c.tel) : '연락처 없음'}</StyledSimilarTel>
                                                        </StyledSimilarHead>
                                                        <StyledSimilarMeta>
                                                            {/* 버튼 안이라 다시 시도 버튼을 둘 수 없다 — 다시 시도는 아래 예약 내역의 오류에서(실패한 고객을 함께 다시 받는다) */}
                                                            {similarStatus === 'ready'
                                                                ? `예약 ${count}건 · 최근 ${last ? last.date.replace(/-/g, '.') : '없음'} · `
                                                                : similarStatus === 'error' ? '예약 불러오지 못함 · '
                                                                : <><Spinner $delay={SPINNER_DELAY_MS} $size={10} $thickness={2} role="status" aria-label="예약 불러오는 중" />{' · '}</>}
                                                            {`적립금 ${formatPrice(c.points ?? 0)}`}
                                                        </StyledSimilarMeta>
                                                    </StyledSimilarButton>
                                                </StyledSimilarRow>
                                            );
                                        })}
                                    </StyledSimilarList>
                                </StyledSimilarSection>
                            </StyledSimilarAnchor>
                            {naverBookingUrl && (
                                <StyledNaverBookingLink href={naverBookingUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer">
                                    네이버 예약에서 번호 확인
                                </StyledNaverBookingLink>
                            )}
                            <StyledPointInfo>적립금 {formatPrice(customer.points ?? 0)}</StyledPointInfo>
                        </StyledEditFields>
                    ) : (
                        <StyledInfoList>
                            <StyledInfoTerm>연락처</StyledInfoTerm>
                            <StyledInfoDesc><StyledTelLink href={`tel:${customer.tel}`}>{formatTel(customer.tel)}</StyledTelLink></StyledInfoDesc>
                            <StyledInfoTerm>적립금</StyledInfoTerm>
                            <StyledInfoDesc>{formatPrice(customer.points ?? 0)}</StyledInfoDesc>
                            {benefits && benefits.memberships.length > 0 && (
                                <>
                                    <StyledInfoTerm>회원권</StyledInfoTerm>
                                    <StyledInfoDesc>
                                        {benefits.memberships.map((m) => <StyledBenefitLine key={m.id}><StyledBenefitName>{m.name}</StyledBenefitName><StyledBenefitDetail>{describeBenefitMembership(m)}</StyledBenefitDetail></StyledBenefitLine>)}
                                    </StyledInfoDesc>
                                </>
                            )}
                            {benefits && benefits.coupons.length > 0 && (
                                <>
                                    <StyledInfoTerm>쿠폰</StyledInfoTerm>
                                    <StyledInfoDesc>
                                        {benefits.coupons.map((c) => <StyledBenefitLine key={c.id}><StyledBenefitName>{c.name}</StyledBenefitName><StyledBenefitDetail>{describeBenefitCoupon(c)}</StyledBenefitDetail></StyledBenefitLine>)}
                                    </StyledInfoDesc>
                                </>
                            )}
                            <StyledInfoTerm>노쇼</StyledInfoTerm>
                            <StyledInfoDesc>
                                {reservationsLoaded
                                    ? <StyledNoshowCount $hasNoshow={noshowCount > 0}>{noshowCount}회</StyledNoshowCount>
                                    : reservationsFailed ? <LoadError size="small" onRetry={retryReservations} />
                                    : <Spinner $delay={SPINNER_DELAY_MS} $size={14} $thickness={2} role="status" aria-label="노쇼 횟수 불러오는 중" />}
                            </StyledInfoDesc>
                        </StyledInfoList>
                    )}
                </StyledInfo>
                <CustomerMemoTagSection customerId={customer.id}
                                        isEditing={isEditing}
                                        tags={displayMemoTags}
                                        newTagText={newTagText}
                                        selectedTagColor={selectedTagColor}
                                        editError={editError}
                                        onNewTagTextChange={(value) => {
                                            setNewTagText(value);
                                            setEditError('');
                                        }}
                                        onSelectTagColor={setSelectedTagColor}
                                        onAddTag={handleAddTag}
                                        onRemoveTag={handleRemoveTag} />
                <StyledPointHistorySection>
                    <StyledPointHistoryHeader>
                        <StyledPointHistoryTitle>적립금 이력 ({pointHistories.length})</StyledPointHistoryTitle>
                        {pointHistories.length > 1 && (
                            <StyledPointHistoryMoreButton type="button" onClick={() => setIsPointHistoryOpen(true)}>
                                더보기
                            </StyledPointHistoryMoreButton>
                        )}
                    </StyledPointHistoryHeader>
                    {pointHistories.length === 0 ? (
                        <StyledEmptyText>{EMPTY_TEXT}</StyledEmptyText>
                    ) : (
                        <StyledPointHistoryList>
                            <PointHistoryItem entry={pointHistories[0]} onClick={handlePointHistoryClick} />
                        </StyledPointHistoryList>
                    )}
                </StyledPointHistorySection>
                <StyledReservationSection>
                    <StyledReservationScroll>
                        <StyledReservationTitle>예약 내역{reservationsLoaded ? ` (${customerReservations.length})` : ''}</StyledReservationTitle>
                        {reservationsLoaded ? (
                            <CustomerReservationCards reservations={visibleList}
                                                      assigneeColorMap={assigneeColorMap}
                                                      assigneeNameMap={assigneeNameMap}
                                                      serviceColorMap={serviceColorMap}
                                                      today={today}
                                                      onReservationClick={onReservationClick} />
                        ) : reservationsFailed ? (
                            <StyledEmptyCard><LoadError message="예약 내역을 불러오지 못했어요" onRetry={retryReservations} /></StyledEmptyCard>
                        ) : (
                            <StyledEmptyCard role="status" aria-label="예약 내역 불러오는 중"><Spinner $delay={SPINNER_DELAY_MS} $size={20} $thickness={2} /></StyledEmptyCard>
                        )}
                        {hasMore && <StyledMoreButton type="button"
                                                      onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}>
                            더보기
                        </StyledMoreButton>}
                    </StyledReservationScroll>
                </StyledReservationSection>
            </StyledCustomerContent>
        </StyledCustomerDetail>
    </StyledCustomerOverlay>
    {isPointHistoryOpen && pointHistories.length > 0 && (
        <CustomerPointHistoryModal pointHistories={pointHistories}
                                   onEntryClick={handlePointHistoryClick}
                                   onClose={() => setIsPointHistoryOpen(false)} />
    )}
    {isUnmergeConfirm && mergeHistories.length > 0 && (
        <CustomerUnmergeModal customerName={customer.name}
                              histories={mergeHistories}
                              isUnmerging={isUnmerging}
                              onConfirm={handleUnmerge}
                              onClose={() => setIsUnmergeConfirm(false)} />
    )}
    {isDeleteConfirm && (
        <ConfirmDialog title={`${customer.name} 고객을 삭제할까요?`}
                       icon="trash"
                       message={<>
                           {customerReservations.length > 0
                               ? <><Emphasis>이름·연락처·메모</Emphasis>가 삭제되고, 고객명은 <Emphasis>{DELETED_CUSTOMER_NAME}</Emphasis>으로 표시됩니다.{'\n'}</>
                               : <><Emphasis>이름·연락처·메모</Emphasis>가 삭제됩니다.{'\n'}</>}
                           <Emphasis $tone="danger">되돌릴 수 없습니다. 삭제하시겠습니까?</Emphasis>
                       </>}
                       confirmLabel="삭제"
                       confirmVariant="danger"
                       confirmDisabled={deleteBenefitsLoading || !reservationsLoaded}
                       onConfirm={() => {
                           deleteCustomer(customer.id);
                           setIsDeleteConfirm(false);
                           onClose();
                       }}
                       onClose={() => setIsDeleteConfirm(false)}>
            {hasDeleteSummary && (
                <StyledDeleteSummary>
                    {customerReservations.length > 0 && (
                        <StyledDeleteSummaryGroup>
                            <StyledDeleteSummaryTitle>남는 정보</StyledDeleteSummaryTitle>
                            <StyledDeleteSummaryList>
                                <StyledDeleteSummaryRow>
                                    <StyledDeleteSummaryTerm>예약 내역</StyledDeleteSummaryTerm>
                                    <StyledDeleteSummaryValue>{customerReservations.length}건</StyledDeleteSummaryValue>
                                </StyledDeleteSummaryRow>
                            </StyledDeleteSummaryList>
                        </StyledDeleteSummaryGroup>
                    )}
                    {(deletePoints > 0 || deleteMemberships.length > 0 || deleteCoupons.length > 0) && (
                        <StyledDeleteSummaryGroup $danger>
                            <StyledDeleteSummaryTitle $danger>삭제되는 정보</StyledDeleteSummaryTitle>
                            <StyledDeleteSummaryList>
                                {deletePoints > 0 && (
                                    <StyledDeleteSummaryRow>
                                        <StyledDeleteSummaryTerm>적립금</StyledDeleteSummaryTerm>
                                        <StyledDeleteSummaryValue>{formatPrice(deletePoints)}</StyledDeleteSummaryValue>
                                    </StyledDeleteSummaryRow>
                                )}
                                {deleteMemberships.length > 0 && (
                                    <StyledDeleteSummaryRow>
                                        <StyledDeleteSummaryTerm>회원권 {deleteMemberships.length}개</StyledDeleteSummaryTerm>
                                        <StyledDeleteSummaryValue>
                                            {renderSummaryNames(deleteMemberships, '개')}
                                        </StyledDeleteSummaryValue>
                                    </StyledDeleteSummaryRow>
                                )}
                                {deleteCoupons.length > 0 && (
                                    <StyledDeleteSummaryRow>
                                        <StyledDeleteSummaryTerm>쿠폰 {deleteCoupons.length}장</StyledDeleteSummaryTerm>
                                        <StyledDeleteSummaryValue>
                                            {renderSummaryNames(deleteCoupons, '장')}
                                        </StyledDeleteSummaryValue>
                                    </StyledDeleteSummaryRow>
                                )}
                            </StyledDeleteSummaryList>
                        </StyledDeleteSummaryGroup>
                    )}
                </StyledDeleteSummary>
            )}
        </ConfirmDialog>
    )}
    {/* 글자만 있던 확인 창은 누가 남고 누가 정리되는지 안 읽혔다 — 자동 제안과 같은 카드형 레이어로 보인다.
        방향은 고정(지금 고객 → 다른 고객)이라 자동 제안 모드와 구조가 같다. 입구는 둘:
        입력 중 "비슷한 고객" 클릭, 저장 시 번호 중복(레이어로 막아야 뒤의 저장을 다시 눌러도 헛돌지 않는다). */}
    {/* 게스트(로컬 모드)는 병합이 없다 — 병합 레이어를 아예 띄우지 않고, 번호 중복은 '다른 고객으로 저장' 확인창만(지시자 2026-10-21). */}
    {canMergeSimilar && similarMergeTarget && renderMergeLayer(similarMergeTarget, () => setSimilarMergeTarget(null))}
    {dupWarning && canMergeSimilar && renderMergeLayer(dupWarning.match, () => setDupWarning(null), {
        heading: {
            title: '이미 등록된 번호입니다',
            description: `${dupWarning.match.name} 고객과 같은 번호입니다. 다른 분(가족 공유번호 등)이면 다른 고객으로 저장하세요.`,
        },
        secondaryAction: {label: '다른 고객으로 저장', onClick: () => commitEdit(dupWarning.name, dupWarning.tel)},
    })}
    {dupWarning && !canMergeSimilar && (
        <ConfirmDialog title="이미 등록된 번호입니다"
                       description={`${dupWarning.match.name} 고객과 같은 번호입니다. 다른 분(가족 공유번호 등)이면 다른 고객으로 저장하세요.`}
                       confirmLabel="다른 고객으로 저장"
                       cancelLabel="취소"
                       layerKey="customer-dup-tel"
                       onConfirm={() => commitEdit(dupWarning.name, dupWarning.tel)}
                       onClose={() => setDupWarning(null)} />
    )}
    </>, modalRoot);
};
