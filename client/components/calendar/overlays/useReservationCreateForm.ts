import {useEffect, useMemo, useRef, useState} from 'react';

import type {CreateReservationInitial} from '../../../store/calendarStore';
import {ensureDateMonths, useCalendarStore} from '../../../store/calendarStore';
import type {Reservation, ReservationChannel} from '../../../utils/reservations';
import {findOverlap} from '../../../utils/reservations';
import type {Customer, CustomerMap} from '../../../utils/customers';
import {findExactCustomer, isSelectableCustomer, normalizeTel, sortCustomersByName} from '../../../utils/customers';
import type {Assignee} from '../../../utils/assignees';
import {getAssigneeAvailabilityState, splitAssigneesByStatus} from '../../../utils/assignees';
import {buildCatalogMap, calcEndTime, joinServiceNames, sumDurationMinutes, sumPrice} from '../../../utils/services';
import {useStoreLabels} from '../../../hooks/useStoreLabels';
import {shouldUseLocalDb} from '../../../lib/local-db';
import {nextTempReservationId} from '../../../features/reservations/tempId';
import type {ReservationDetailFormState, ReservationFieldError} from './ReservationDetailSections';

const KOREAN_MOBILE_PHONE_PATTERN = /^01[016789]\d{7,8}$/;

type UseReservationCreateFormParams = {
    initial: CreateReservationInitial;
    customerMap: CustomerMap;
    reservationMap: Record<string, Reservation[]>;
    assignees: Assignee[];
    addCustomer: (customer: Customer) => Promise<number | null>;
    onSave: (reservation: Reservation) => void;
};

function getNextNumericId(values: number[]): number {
    const max = values.reduce((currentMax, value) => (
        Number.isInteger(value) && value > currentMax ? value : currentMax
    ), 0);
    return max + 1;
}

export function useReservationCreateForm({
    initial,
    customerMap,
    reservationMap,
    assignees,
    addCustomer,
    onSave,
}: UseReservationCreateFormParams) {
    const serviceCatalog = useCalendarStore((s) => s.serviceCatalog);
    const labels = useStoreLabels();
    const catalogMap = useMemo(() => buildCatalogMap(serviceCatalog), [serviceCatalog]);

    const {active: activeAssignees, onLeave: onLeaveAssignees, resigned: resignedAssignees} = splitAssigneesByStatus(assignees);
    const defaultAssigneeId = activeAssignees[0]?.id ?? 0;
    // 추천 목록에 그대로 쓰이므로 이름 한글 오름차순으로 정렬해 둔다.
    // (nextCustomerId는 최댓값이라 순서와 무관하게 같은 배열을 공유해도 안전)
    const customers = useMemo(() => sortCustomersByName(Object.values(customerMap)), [customerMap]);
    const nextCustomerId = getNextNumericId(customers.map((customer) => customer.id));

    const [customerId, setCustomerId] = useState<number>(0);
    // 저장 진행 중 재진입 차단용. addCustomer 응답을 기다리는 동안 모달이 열려 있어
    // 저장 버튼을 한 번 더 누르면 신규 고객이 두 번 만들어졌다(2026-07 중복 고객 2건).
    // ref로 두는 이유: setState는 비동기라 40ms 간격의 연속 클릭을 막지 못한다.
    const savingRef = useRef(false);
    const [isSaving, setIsSaving] = useState(false);
    const [customerQuery, setCustomerQuery] = useState('');
    const [showSuggestions, setShowSuggestions] = useState(false);
    const blurTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
    // 기존/신규 탭을 없애고 단일 입력으로 통합.
    // 고객명 = customerQuery, 연락처 = customerTel(항상 노출).
    // 기존 고객 선택 시 customerId≠0 + 이름·연락처 자동 채움. 새 이름 입력 시 customerId=0(신규).
    const [customerTel, setCustomerTel] = useState('');
    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    const [isPriceManual, setIsPriceManual] = useState(false);
    const [form, setForm] = useState({
        date: initial.date,
        startTime: initial.startTime,
        endTime: calcEndTime(initial.startTime, 30),
        service: '',
        assigneeId: defaultAssigneeId,
        price: 0,
        memo: '',
        channel: '전화예약' as ReservationChannel,
    });
    const [isEndTimeManual, setIsEndTimeManual] = useState(false);
    const [error, setError] = useState<ReservationFieldError | null>(null);

    // 날짜를 고르면 그 달을 미리 받는다 — 저장할 때 겹침 검사가 기다리지 않게(실패는 저장 때 다시 시도).
    useEffect(() => {
        void ensureDateMonths([form.date]).catch(() => {});
    }, [form.date]);

    // customers가 이미 정렬돼 있어 걸러낸 결과도 순서를 유지한다.
    // 삭제(익명 처리)된 고객은 추천에서 뺀다. nextCustomerId 는 위에서 전체(삭제 포함) 기준이라 번호가 재사용되지 않는다.
    const filteredCustomers = useMemo(() => {
        const selectable = customers.filter(isSelectableCustomer);
        return customerQuery.trim()
            ? selectable.filter((customer) => customer.name.includes(customerQuery) || customer.tel.includes(customerQuery))
            : selectable;
    }, [customers, customerQuery]);

    const totalDuration = sumDurationMinutes(selectedServices, catalogMap);
    const totalPrice = sumPrice(selectedServices, catalogMap);

    const handleCustomerSelect = (id: number) => {
        const customer = customerMap[id];
        if (customer) {
            setCustomerId(id);
            setCustomerQuery(customer.name);
            setCustomerTel(customer.tel); // 기존 고객 선택 → 연락처 자동 채움
        }
        setShowSuggestions(false);
        setError(null);
    };

    const handleCustomerInputChange = (value: string) => {
        setCustomerQuery(value);
        // 기존 선택 상태에서 이름을 다시 입력하면 신규로 전환 → 자동 채운 연락처를 비워
        // 수동 입력을 받는다. 이미 신규(customerId=0)면 수동 입력한 연락처를 건드리지 않는다.
        if (customerId !== 0) {
            setCustomerId(0);
            setCustomerTel('');
        }
        setShowSuggestions(true);
        setError(null);
    };

    const handleCustomerFocus = () => {
        clearTimeout(blurTimerRef.current);
        setShowSuggestions(true);
    };

    const handleCustomerBlur = () => {
        blurTimerRef.current = setTimeout(() => setShowSuggestions(false), 150);
    };

    const handleStartTimeChange = (value: string) => {
        setForm((prev) => {
            const next = {...prev, startTime: value};

            if (!isEndTimeManual && selectedServices.length > 0) {
                const duration = sumDurationMinutes(selectedServices, catalogMap);
                if (duration > 0) {
                    next.endTime = calcEndTime(value, duration);
                }
            }

            return next;
        });
        setError(null);
    };

    const handleEndTimeChange = (value: string) => {
        setIsEndTimeManual(true);
        setForm((prev) => ({...prev, endTime: value}));
        setError(null);
    };

    const handleServiceToggle = (serviceName: string) => {
        setSelectedServices((prev) => {
            const next = prev.includes(serviceName)
                ? prev.filter((service) => service !== serviceName)
                : [...prev, serviceName];

            const nextService = joinServiceNames(next);
            const duration = sumDurationMinutes(next, catalogMap);

            setForm((currentForm) => {
                const updated = {...currentForm, service: nextService};
                if (duration > 0) {
                    updated.endTime = calcEndTime(currentForm.startTime, duration);
                }
                return updated;
            });

            if (!isPriceManual) {
                setForm((prevForm) => ({...prevForm, price: sumPrice(next, catalogMap)}));
            }

            setIsEndTimeManual(false);
            setError(null);
            return next;
        });
    };

    const validate = (overlapMap: Record<string, Reservation[]>): ReservationFieldError | null => {
        const normalizedTel = customerTel.replace(/\D/g, '');
        const isNewCustomer = customerId === 0;

        if (activeAssignees.length > 0 && !form.assigneeId) return {field: 'assignee', message: `${labels.assignee}를 선택해주세요.`};
        // 기존 고객(customerId≠0)은 추천에서 선택된 상태 → 이름·연락처는 자동 채움.
        // 신규(customerId==0)만 이름·연락처를 직접 검증한다.
        if (!customerQuery.trim()) return {field: 'customer', message: '고객명을 입력해주세요.'};
        if (isNewCustomer && !customerTel.trim()) return {field: 'customer', message: '연락처를 입력해주세요.'};
        if (isNewCustomer && !KOREAN_MOBILE_PHONE_PATTERN.test(normalizedTel)) {
            return {field: 'customer', message: '연락처 형식을 확인해주세요.'};
        }
        if (selectedServices.length === 0) return {field: 'service', message: `${labels.service}를 선택해주세요.`};
        if (!form.date) return {field: 'date', message: '날짜를 선택해주세요.'};
        if (!form.startTime) return {field: 'time', message: '시작 시간을 입력해주세요.'};
        if (!form.endTime) return {field: 'time', message: '종료 시간을 입력해주세요.'};
        if (form.startTime >= form.endTime) return {field: 'time', message: '시작 시간은 종료 시간보다 앞서야 합니다.'};

        const availability = getAssigneeAvailabilityState(
            assignees,
            form.assigneeId,
            form.date,
            form.startTime,
            form.endTime
        );
        if (availability.kind === 'off-day') return {field: 'date', message: availability.message};
        if (availability.kind === 'outside-hours') return {field: 'time', message: availability.message};

        const overlap = findOverlap(overlapMap, form.date, form.startTime, form.endTime);
        if (overlap) {
            const name = customerMap[overlap.customerId]?.name ?? '-';
            return {field: 'time', message: `${name} 예약(${overlap.startTime}~${overlap.endTime})과 시간이 겹칩니다.`};
        }

        return null;
    };

    const handleSave = async () => {
        // 이미 저장 중이면 무시 — 연속 클릭이 신규 고객을 중복 생성하는 것을 막는다.
        if (savingRef.current) return;
        savingRef.current = true;

        // 겹침 검사 전에 그 날짜의 달을 받는다(맵은 받은 달만 들고 있다)
        let overlapMap = reservationMap;
        try {
            overlapMap = await ensureDateMonths([form.date]);
        } catch {
            savingRef.current = false;
            setError({field: 'date', message: '그 날 예약을 불러오지 못했습니다. 다시 시도해 주세요.'});
            return;
        }

        const validationError = validate(overlapMap);
        if (validationError) {
            savingRef.current = false;
            setError(validationError);
            return;
        }

        setIsSaving(true);

        try {
            // 신규 고객은 훅 상단에서 계산한 nextCustomerId(max+1)를 사용한다.
            // (과거엔 여기서 customerId(미선택=0)로 섀도잉해 모든 신규 고객이
            //  legacyId 0 한 칸에 덮어써지는 치명적 버그가 있었음)
            let resolvedCustomerId = customerId;

            // customerId==0 → 추천에서 고르지 않았다. 이름+연락처가 둘 다 같은 기존 고객이면 그 고객을 쓰고(중복 생성 방지),
            // 아니면 신규로 만든다(연락처만 같으면 가족 공유번호라 새 고객).
            const exact = customerId === 0 ? findExactCustomer(customers, customerQuery, customerTel) : undefined;
            if (exact) {
                resolvedCustomerId = exact.id;
                setCustomerId(exact.id);
            } else if (customerId === 0) {
                const nextCustomer: Customer = {
                    id: nextCustomerId,
                    name: customerQuery.trim(),
                    tel: normalizeTel(customerTel),
                    points: 0,
                    pointHistories: [],
                };

                // 신규 고객을 서버에 먼저 저장(await)한 뒤 예약을 POST해야
                // 'Customer not found'(400)가 나지 않는다. (단건 저장이라 빠름)
                // 번호는 서버가 최종으로 정한다(이미 다른 고객이 쓰는 번호면 새 번호) — 돌려받은 번호로 예약을 만든다.
                const savedId = await addCustomer(nextCustomer);
                // 고객 저장이 실패하면 예약도 만들지 않는다 — 확정 안 된 번호로 만들면 그 번호의 다른 고객에게 붙는다.
                if (savedId == null) return;
                resolvedCustomerId = savedId;
                // 만든 고객을 폼에 고정한다. 저장이 실패해 다시 누르더라도
                // customerId가 0이 아니라 재생성 경로를 타지 않는다.
                setCustomerId(savedId);
            }

            const reservation: Reservation = {
                // 게스트는 이 번호가 최종(맵이 전부). 서버 모드는 서버가 번호를 정하므로 겹칠 수 없는 임시 번호.
                id: shouldUseLocalDb()
                    ? getNextNumericId(Object.values(reservationMap).flat().map((item) => item.id))
                    : nextTempReservationId(),
                date: form.date,
                startTime: form.startTime,
                endTime: form.endTime,
                service: form.service,
                customerId: resolvedCustomerId,
                ...(form.assigneeId ? {assigneeId: form.assigneeId} : {}),
                status: 'active',
                price: form.price,
                ...(form.memo.trim() && {memo: form.memo.trim()}),
                channel: form.channel,
            };

            onSave(reservation);
        } finally {
            savingRef.current = false;
            setIsSaving(false);
        }
    };

    return {
        activeAssignees,
        onLeaveAssignees,
        resignedAssignees,
        customerId,
        customerQuery,
        showSuggestions,
        customerTel,
        assigneeId: form.assigneeId,
        selectedServices,
        form,
        error,
        isSaving,
        filteredCustomers,
        totalDuration,
        totalPrice,
        setCustomerTel: (value: string) => {
            setCustomerTel(value);
            setError(null);
        },
        handleCustomerSelect,
        handleCustomerInputChange,
        handleCustomerFocus,
        handleCustomerBlur,
        handleServiceToggle,
        handleStartTimeChange,
        handleEndTimeChange,
        handlePriceChange: (value: string) => {
            const raw = value.replace(/[^0-9]/g, '');
            const num = raw === '' ? 0 : parseInt(raw, 10);
            setForm((prev) => ({...prev, price: num}));
            setIsPriceManual(true);
            setError(null);
        },
        handleAssigneeChange: (nextAssigneeId: number) => {
            setForm((prev) => ({...prev, assigneeId: nextAssigneeId}));
            setError(null);
        },
        handleFieldChange: (field: keyof ReservationDetailFormState, value: string) => {
            setForm((prev) => ({...prev, [field]: value}));
            setError(null);
        },
        handleSave,
    };
}
