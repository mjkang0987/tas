import {useState} from 'react';

import {useCalendarStore} from '../../store/calendarStore';
import {PageHero} from '../ui/PageHero';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {Emphasis} from '../ui/Emphasis';
import type {Assignee, AssigneeStatus} from '../../utils/assignees';
import type {ReservationMap} from '../../utils/reservations';
import {WEEKDAY_LABELS, getAssigneeColor, getAssigneeStatus, splitAssigneesByStatus, sortAssignees, summarizeSchedule} from '../../utils/assignees';
import {Dot} from '../ui/Dot';
import {ButtonSquare} from '../ui/Buttons';
import {useAutoTranslate, AUTO_TRANSLATE_UNSUPPORTED} from '../../hooks/useAutoTranslate';
import {useStoreLabels} from '../../hooks/useStoreLabels';
import {useServerJson} from '../../hooks/useServerJson';
import {resolveServerValue} from '../../features/loading/serverValue';
import {LoadError} from '../ui/LoadError';
import {shouldUseLocalDb} from '../../lib/local-db';
import {EMPTY_TEXT, StyledEditBtn, StyledDeleteBtn, StyledSaveBtn, StyledCancelBtn, StyledServiceFooter, StyledSettingsHint} from './settings-styles';
import {
    StyledAddInput,
    StyledAssigneeBody,
    StyledAssigneeCardGrid,
    StyledAssigneeSection,
    StyledAssigneeSectionTitle,
    StyledSectionEmpty,
    StyledAssigneeCard,
    StyledAssigneeHeader,
    StyledAssigneeHeaderLeft,
    StyledAssigneeName,
    StyledAssigneeHeaderActions,
    StyledAssigneeMetaGrid,
    StyledAssigneeMetaField,
    StyledAssigneeMetaLabel,
    StyledAssigneeColorInput,
    StyledAssigneeNameInput,
    StyledAssigneeMetaInput,
    StyledAssigneeI18nGrid,
    StyledAssigneeStatusSelect,
    StyledAssigneeStatusBadge,
    StyledAssigneeReadMeta,
    StyledAssigneeReadField,
    StyledAssigneeReadLabel,
    StyledAssigneeReadValue,
    StyledScheduleList,
    StyledScheduleSummary,
    StyledScheduleSummaryItem,
    StyledScheduleSummaryDays,
    StyledScheduleCollapsedNotice,
    StyledScheduleRow,
    StyledDayLabel,
    StyledDaySwitch,
    StyledTimeRange,
    StyledTimeRangeDivider,
    StyledTimeInput,
    StyledAddForm,
    StyledAddFormGrid,
    StyledAddFormActions,
    StyledAssigneeFooterActions,
} from './AssigneeManageSection.styles';

const ASSIGNEE_STATUS_OPTIONS: AssigneeStatus[] = ['재직', '휴직', '퇴직'];
const EMPTY_RESERVATION_MAP: ReservationMap = {};

// 공개 예약 페이지 다국어 이름 입력 순서·라벨(선택 입력).
const ASSIGNEE_I18N_FIELDS = [['en', 'English'], ['ja', '日本語'], ['zh', '中文']] as const;
type AssigneeI18nCode = (typeof ASSIGNEE_I18N_FIELDS)[number][0];

interface AssigneeCardProps {
    assignee: Assignee;
    isEditing: boolean;
    onUpdateAssignee: (assigneeId: number, patch: Partial<Pick<Assignee, 'name' | 'nameI18n' | 'status' | 'phone' | 'note' | 'color'>>) => void;
    onUpdateAssigneeDay: (assigneeId: number, dayIndex: number, patch: {enabled?: boolean; start?: string; end?: string}) => void;
    onStartEdit: (assigneeId: number) => void;
    onFinishEdit: () => void;
    onDeleteAssignee: (assignee: Assignee) => void;
    onPermanentDelete?: (assignee: Assignee) => void;
}

const AssigneeCard = ({
    assignee,
    isEditing,
    onUpdateAssignee,
    onUpdateAssigneeDay,
    onStartEdit,
    onFinishEdit,
    onDeleteAssignee,
    onPermanentDelete,
}: AssigneeCardProps) => {
    const did = assignee.id;
    const autoTranslate = useAutoTranslate();
    // 언어별 이름 변경 → nameI18n 객체 갱신(빈 값 제거, 전부 비면 null). 식별은 id, 표시만 번역.
    const setNameI18n = (code: AssigneeI18nCode, value: string) => {
        const next = {...(assignee.nameI18n ?? {})};
        if (value.trim()) next[code] = value; else delete next[code];
        onUpdateAssignee(did, {nameI18n: Object.keys(next).length > 0 ? next : null});
    };
    // 읽기 모드에선 값이 있는 항목만 텍스트로. 컬러는 헤더 Dot이 이미 보여주므로 제외.
    const readFields = [
        {key: 'phone', label: '연락처', value: assignee.phone ?? ''},
        {key: 'note', label: '메모', value: assignee.note ?? ''},
        ...ASSIGNEE_I18N_FIELDS.map(([code, label]) => ({
            key: code,
            label,
            value: assignee.nameI18n?.[code] ?? '',
        })),
    ].filter((field) => field.value.trim().length > 0);

    return (
    <StyledAssigneeCard $status={getAssigneeStatus(assignee)} $assigneeColor={getAssigneeColor(assignee)} $isEditing={isEditing}>
        <StyledAssigneeHeader>
            <StyledAssigneeHeaderLeft>
                <Dot color={getAssigneeColor(assignee)} size={10} />
                {isEditing ? (
                    <StyledAssigneeNameInput
                        id={`assignee-${did}-name`}
                        value={assignee.name}
                        onChange={(e) => onUpdateAssignee(did, {name: e.target.value})}
                        placeholder="담당자명"
                        aria-label="담당자명"
                    />
                ) : (
                    <StyledAssigneeName>{assignee.name}</StyledAssigneeName>
                )}
                {isEditing ? (
                    <StyledAssigneeStatusSelect
                        id={`assignee-${did}-status`}
                        value={getAssigneeStatus(assignee)}
                        aria-label={`${assignee.name} 상태`}
                        onChange={(e) => {
                            const nextStatus = e.target.value as AssigneeStatus;
                            const currentStatus = getAssigneeStatus(assignee);

                            if (nextStatus === currentStatus) return;
                            if (nextStatus === '퇴직') {
                                e.target.value = currentStatus;
                                onDeleteAssignee(assignee);
                                return;
                            }

                            onUpdateAssignee(did, {status: nextStatus});
                        }}
                    >
                        {ASSIGNEE_STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>{status}</option>
                        ))}
                    </StyledAssigneeStatusSelect>
                ) : (
                    <StyledAssigneeStatusBadge $status={getAssigneeStatus(assignee)}>
                        {getAssigneeStatus(assignee)}
                    </StyledAssigneeStatusBadge>
                )}
            </StyledAssigneeHeaderLeft>
            <StyledAssigneeHeaderActions>
                {isEditing ? (
                    <>
                        <StyledDeleteBtn type="button" onClick={() => onDeleteAssignee(assignee)}>삭제</StyledDeleteBtn>
                        <StyledCancelBtn type="button" onClick={onFinishEdit}>완료</StyledCancelBtn>
                    </>
                ) : (
                    <StyledEditBtn type="button" onClick={() => onStartEdit(did)}>수정</StyledEditBtn>
                )}
                {onPermanentDelete && (
                    <StyledDeleteBtn type="button" onClick={() => onPermanentDelete(assignee)}>영구 삭제</StyledDeleteBtn>
                )}
            </StyledAssigneeHeaderActions>
        </StyledAssigneeHeader>
        {isEditing ? (
            <>
                <StyledAssigneeMetaGrid>
                    <StyledAssigneeMetaField>
                        <StyledAssigneeMetaLabel htmlFor={`assignee-${did}-phone`}>연락처</StyledAssigneeMetaLabel>
                        <StyledAssigneeMetaInput
                            id={`assignee-${did}-phone`}
                            value={assignee.phone ?? ''}
                            onChange={(e) => onUpdateAssignee(did, {phone: e.target.value})}
                            placeholder="010-0000-0000"
                        />
                    </StyledAssigneeMetaField>
                    <StyledAssigneeMetaField>
                        <StyledAssigneeMetaLabel htmlFor={`assignee-${did}-note`}>메모</StyledAssigneeMetaLabel>
                        <StyledAssigneeMetaInput
                            id={`assignee-${did}-note`}
                            value={assignee.note ?? ''}
                            onChange={(e) => onUpdateAssignee(did, {note: e.target.value})}
                            placeholder="특이사항 메모"
                        />
                    </StyledAssigneeMetaField>
                    <StyledAssigneeMetaField>
                        <StyledAssigneeMetaLabel htmlFor={`assignee-${did}-color`}>컬러</StyledAssigneeMetaLabel>
                        <StyledAssigneeColorInput
                            id={`assignee-${did}-color`}
                            type="color"
                            value={getAssigneeColor(assignee)}
                            onChange={(e) => onUpdateAssignee(did, {color: e.target.value})}
                        />
                    </StyledAssigneeMetaField>
                </StyledAssigneeMetaGrid>
                {/* 공개 예약 페이지 다국어 이름(선택). 비우면 위 담당자명이 그대로 표시. */}
                {autoTranslate.supported === null ? null : autoTranslate.supported ? (
                    <ButtonSquare type="button" aria-disabled={autoTranslate.busy} aria-label={`담당자명 ${autoTranslate.busy ? '번역 중…' : '자동 번역'}`} aria-busy={autoTranslate.busy} style={{alignSelf: 'flex-start'}}
                        onClick={() => autoTranslate.translate(assignee.name, (values) => onUpdateAssignee(did, {nameI18n: values}))}>
                        {autoTranslate.busy ? '번역 중…' : '자동 번역'}
                    </ButtonSquare>
                ) : <StyledSettingsHint>{AUTO_TRANSLATE_UNSUPPORTED}</StyledSettingsHint>}
                <StyledAssigneeI18nGrid>
                    {ASSIGNEE_I18N_FIELDS.map(([code, label]) => (
                        <StyledAssigneeMetaField key={code}>
                            <StyledAssigneeMetaLabel htmlFor={`assignee-${did}-name-${code}`}>{label}</StyledAssigneeMetaLabel>
                            <StyledAssigneeMetaInput
                                id={`assignee-${did}-name-${code}`}
                                value={assignee.nameI18n?.[code] ?? ''}
                                onChange={(e) => setNameI18n(code, e.target.value)}
                                placeholder={label}
                            />
                        </StyledAssigneeMetaField>
                    ))}
                </StyledAssigneeI18nGrid>
            </>
        ) : readFields.length > 0 && (
            <StyledAssigneeReadMeta>
                {readFields.map((field) => (
                    <StyledAssigneeReadField key={field.key}>
                        <StyledAssigneeReadLabel>{field.label}</StyledAssigneeReadLabel>
                        <StyledAssigneeReadValue>{field.value}</StyledAssigneeReadValue>
                    </StyledAssigneeReadField>
                ))}
            </StyledAssigneeReadMeta>
        )}
        {getAssigneeStatus(assignee) !== '재직' ? (
            <StyledScheduleCollapsedNotice $status={getAssigneeStatus(assignee)}>
                {getAssigneeStatus(assignee) === '휴직'
                    ? '휴직 상태에서는 근무시간 설정을 접어 둡니다. 복귀 후 다시 조정할 수 있습니다.'
                    : '퇴직 상태에서는 예약 선택이 비활성화되며 근무시간 설정을 표시하지 않습니다.'}
            </StyledScheduleCollapsedNotice>
        ) : isEditing ? (
            <StyledScheduleList>
                {WEEKDAY_LABELS.map((label, dayIndex) => {
                    const day = assignee.schedule[dayIndex];
                    if (!day) return null;
                    const dayId = `assignee-${did}-day-${dayIndex}`;

                    return (
                        <StyledScheduleRow key={dayId}>
                            <StyledDayLabel>{label}</StyledDayLabel>
                            <StyledDaySwitch htmlFor={`${dayId}-enabled`}>
                                <input
                                    id={`${dayId}-enabled`}
                                    type="checkbox"
                                    checked={day.enabled}
                                    onChange={(e) => onUpdateAssigneeDay(did, dayIndex, {enabled: e.target.checked})}
                                />
                                <span>{day.enabled ? '근무' : '휴무'}</span>
                            </StyledDaySwitch>
                            <StyledTimeRange>
                                <StyledTimeInput
                                    id={`${dayId}-start`}
                                    type="time"
                                    value={day.start}
                                    aria-label={`${label} 시작`}
                                    disabled={!day.enabled}
                                    onChange={(e) => onUpdateAssigneeDay(did, dayIndex, {start: e.target.value})}
                                />
                                <StyledTimeRangeDivider>~</StyledTimeRangeDivider>
                                <StyledTimeInput
                                    id={`${dayId}-end`}
                                    type="time"
                                    value={day.end}
                                    aria-label={`${label} 종료`}
                                    disabled={!day.enabled}
                                    onChange={(e) => onUpdateAssigneeDay(did, dayIndex, {end: e.target.value})}
                                />
                            </StyledTimeRange>
                        </StyledScheduleRow>
                    );
                })}
            </StyledScheduleList>
        ) : (
            <StyledScheduleSummary>
                {summarizeSchedule(assignee.schedule).map((segment) => (
                    <StyledScheduleSummaryItem key={segment.days}>
                        <StyledScheduleSummaryDays>{segment.days}</StyledScheduleSummaryDays>
                        {segment.hours}
                    </StyledScheduleSummaryItem>
                ))}
            </StyledScheduleSummary>
        )}
    </StyledAssigneeCard>
    );
};

interface AssigneeSectionProps {
    title: string;
    assignees: Assignee[];
    editingAssigneeId: number | null;
    onUpdateAssignee: (assigneeId: number, patch: Partial<Pick<Assignee, 'name' | 'nameI18n' | 'status' | 'phone' | 'note' | 'color'>>) => void;
    onUpdateAssigneeDay: (assigneeId: number, dayIndex: number, patch: {enabled?: boolean; start?: string; end?: string}) => void;
    onStartEdit: (assigneeId: number) => void;
    onFinishEdit: () => void;
    onDeleteAssignee: (assignee: Assignee) => void;
    onPermanentDelete?: (assignee: Assignee) => void;
}

const AssigneeSection = ({
    title,
    assignees,
    editingAssigneeId,
    onUpdateAssignee,
    onUpdateAssigneeDay,
    onStartEdit,
    onFinishEdit,
    onDeleteAssignee,
    onPermanentDelete,
}: AssigneeSectionProps) => (
    <StyledAssigneeSection>
        <StyledAssigneeSectionTitle>{title}</StyledAssigneeSectionTitle>
        {assignees.length > 0 ? (
            <StyledAssigneeCardGrid>
                {sortAssignees(assignees).map((assignee) => (
                    <AssigneeCard
                        key={assignee.id}
                        assignee={assignee}
                        isEditing={editingAssigneeId === assignee.id}
                        onUpdateAssignee={onUpdateAssignee}
                        onUpdateAssigneeDay={onUpdateAssigneeDay}
                        onStartEdit={onStartEdit}
                        onFinishEdit={onFinishEdit}
                        onDeleteAssignee={onDeleteAssignee}
                        onPermanentDelete={onPermanentDelete}
                    />
                ))}
            </StyledAssigneeCardGrid>
        ) : (
            <StyledSectionEmpty>{EMPTY_TEXT}</StyledSectionEmpty>
        )}
    </StyledAssigneeSection>
);

export const AssigneeManageSection = () => {
    const assignees = useCalendarStore((s) => s.assignees);
    // 게스트만 센다(서버 모드는 서버 건수 — 맵을 구독하지 않는다)
    const reservationMap = useCalendarStore((s) => (shouldUseLocalDb() ? s.reservationMap : EMPTY_RESERVATION_MAP));
    const addAssignee = useCalendarStore((s) => s.addAssignee);
    const updateAssignee = useCalendarStore((s) => s.updateAssignee);
    const updateAssigneeDay = useCalendarStore((s) => s.updateAssigneeDay);
    const deleteAssignee = useCalendarStore((s) => s.deleteAssignee);
    const labels = useStoreLabels();
    const [newName, setNewName] = useState('');
    const [newStatus, setNewStatus] = useState<AssigneeStatus>('재직');
    const [newPhone, setNewPhone] = useState('');
    const [newNote, setNewNote] = useState('');
    const [newColor, setNewColor] = useState(getAssigneeColor({id: 1}));
    const [editingAssigneeId, setEditingAssigneeId] = useState<number | null>(null);
    const [isAddingAssignee, setIsAddingAssignee] = useState(false);
    const [confirmTarget, setConfirmTarget] = useState<Assignee | null>(null);
    const [permanentTarget, setPermanentTarget] = useState<Assignee | null>(null);
    const {active: activeAssignees, onLeave: onLeaveAssignees, resigned: resignedAssignees} = splitAssigneesByStatus(assignees);

    // 서버 모드는 서버 건수(맵은 받은 달만이라 셀 수 없다), 게스트는 로컬 맵이 전부.
    const remoteCount = !shouldUseLocalDb();
    const serverCount = useServerJson<{count: number}>(permanentTarget && remoteCount
        ? `/api/reservations/summary?assigneeReservationCount=${permanentTarget.id}`
        : null);
    const permanentTargetCount = resolveServerValue(
        remoteCount,
        serverCount.data?.count,
        serverCount.failed,
        () => (permanentTarget ? Object.values(reservationMap).reduce(
            (sum, list) => sum + list.filter((r) => r.assigneeId === permanentTarget.id).length,
            0
        ) : 0),
    );

    const handleAdd = () => {
        const name = newName.trim();
        if (!name) return;
        addAssignee(name, newStatus, newPhone.trim(), newNote.trim(), newColor);
        setNewName('');
        setNewStatus('재직');
        setNewPhone('');
        setNewNote('');
        setNewColor(getAssigneeColor({id: assignees.length + 2}));
        setIsAddingAssignee(false);
    };

    const handleRequestDelete = (assignee: Assignee) => {
        setConfirmTarget(assignee);
    };

    const handleConfirmDelete = () => {
        if (!confirmTarget) return;
        updateAssignee(confirmTarget.id, {status: '퇴직'});
        setEditingAssigneeId(null);
        setConfirmTarget(null);
    };

    const handleRequestPermanentDelete = (assignee: Assignee) => {
        setPermanentTarget(assignee);
    };

    const handleConfirmPermanentDelete = () => {
        if (!permanentTarget) return;
        deleteAssignee(permanentTarget.id);
        setEditingAssigneeId(null);
        setPermanentTarget(null);
    };

    return (
        <>
            <PageHero eyebrow="ASSIGNEE" subtitle={`${labels.assignee} 정보, 근무 일정, 재직 상태를 관리합니다.`} />
            <StyledAssigneeBody>
                <AssigneeSection
                    title="재직자"
                    assignees={activeAssignees}
                    editingAssigneeId={editingAssigneeId}
                    onUpdateAssignee={updateAssignee}
                    onUpdateAssigneeDay={updateAssigneeDay}
                    onStartEdit={setEditingAssigneeId}
                    onFinishEdit={() => setEditingAssigneeId(null)}
                    onDeleteAssignee={handleRequestDelete}
                />
                <AssigneeSection
                    title="휴직자"
                    assignees={onLeaveAssignees}
                    editingAssigneeId={editingAssigneeId}
                    onUpdateAssignee={updateAssignee}
                    onUpdateAssigneeDay={updateAssigneeDay}
                    onStartEdit={setEditingAssigneeId}
                    onFinishEdit={() => setEditingAssigneeId(null)}
                    onDeleteAssignee={handleRequestDelete}
                />
                <AssigneeSection
                    title="퇴직자"
                    assignees={resignedAssignees}
                    editingAssigneeId={editingAssigneeId}
                    onUpdateAssignee={updateAssignee}
                    onUpdateAssigneeDay={updateAssigneeDay}
                    onStartEdit={setEditingAssigneeId}
                    onFinishEdit={() => setEditingAssigneeId(null)}
                    onDeleteAssignee={handleRequestDelete}
                    onPermanentDelete={handleRequestPermanentDelete}
                />
            </StyledAssigneeBody>
            <StyledServiceFooter>
                <StyledAssigneeFooterActions>
                    {isAddingAssignee ? (
                        <StyledAddForm>
                            <StyledAddFormGrid>
                                <StyledAssigneeMetaField>
                                    <StyledAssigneeMetaLabel htmlFor="new-assignee-name">{labels.assignee}명</StyledAssigneeMetaLabel>
                                    <StyledAddInput
                                        id="new-assignee-name"
                                        value={newName}
                                        onChange={(e) => setNewName(e.target.value)}
                                        placeholder={`새 ${labels.assignee}명`}
                                    />
                                </StyledAssigneeMetaField>
                                <StyledAssigneeMetaField>
                                    <StyledAssigneeMetaLabel htmlFor="new-assignee-status">상태</StyledAssigneeMetaLabel>
                                    <StyledAssigneeStatusSelect
                                        id="new-assignee-status"
                                        value={newStatus}
                                        onChange={(e) => setNewStatus(e.target.value as AssigneeStatus)}
                                    >
                                        {ASSIGNEE_STATUS_OPTIONS.map((status) => (
                                            <option key={status} value={status}>{status}</option>
                                        ))}
                                    </StyledAssigneeStatusSelect>
                                </StyledAssigneeMetaField>
                                <StyledAssigneeMetaField>
                                    <StyledAssigneeMetaLabel htmlFor="new-assignee-phone">연락처</StyledAssigneeMetaLabel>
                                    <StyledAddInput
                                        id="new-assignee-phone"
                                        value={newPhone}
                                        onChange={(e) => setNewPhone(e.target.value)}
                                        placeholder="연락처"
                                    />
                                </StyledAssigneeMetaField>
                                <StyledAssigneeMetaField>
                                    <StyledAssigneeMetaLabel htmlFor="new-assignee-color">컬러</StyledAssigneeMetaLabel>
                                    <StyledAssigneeColorInput
                                        id="new-assignee-color"
                                        type="color"
                                        value={newColor}
                                        onChange={(e) => setNewColor(e.target.value)}
                                    />
                                </StyledAssigneeMetaField>
                            </StyledAddFormGrid>
                            <StyledAssigneeMetaField>
                                <StyledAssigneeMetaLabel htmlFor="new-assignee-note">메모</StyledAssigneeMetaLabel>
                                <StyledAssigneeMetaInput
                                    id="new-assignee-note"
                                    value={newNote}
                                    onChange={(e) => setNewNote(e.target.value)}
                                    placeholder="특이사항 메모"
                                />
                            </StyledAssigneeMetaField>
                            <StyledAddFormActions>
                                <StyledCancelBtn
                                    type="button"
                                    onClick={() => {
                                        setIsAddingAssignee(false);
                                        setNewName('');
                                        setNewStatus('재직');
                                        setNewPhone('');
                                        setNewNote('');
                                        setNewColor(getAssigneeColor({id: assignees.length + 1}));
                                    }}
                                >
                                    취소
                                </StyledCancelBtn>
                                <StyledSaveBtn type="button" onClick={handleAdd}>추가</StyledSaveBtn>
                            </StyledAddFormActions>
                        </StyledAddForm>
                    ) : (
                        <StyledEditBtn type="button" onClick={() => setIsAddingAssignee(true)}>{labels.assignee} 추가</StyledEditBtn>
                    )}
                </StyledAssigneeFooterActions>
            </StyledServiceFooter>
            {confirmTarget && (
                <ConfirmDialog
                    title={`${confirmTarget.name} 퇴직 처리할까요?`}
                    message={<><Emphasis>새 예약에서 고를 수 없게</Emphasis> 되고 근무시간 설정이 숨겨집니다.{'\n'}기존 예약은 그대로 남고, 나중에 다시 재직으로 바꿀 수 있습니다.</>}
                    confirmLabel="퇴직"
                    confirmVariant="danger"
                    layerKey="assignee-confirm"
                    onConfirm={handleConfirmDelete}
                    onClose={() => setConfirmTarget(null)}
                />
            )}
            {permanentTarget && (
                <ConfirmDialog
                    title={`${permanentTarget.name} 삭제할까요?`}
                    icon="trash"
                    message={<>
                        {permanentTargetCount.status === 'loading' && <>이 {labels.assignee}의 예약(건수 확인 중)은 <Emphasis>미지정</Emphasis>으로 남고, </>}
                        {permanentTargetCount.status === 'error' && <>이 {labels.assignee}의 예약은 <Emphasis>미지정</Emphasis>으로 남고, </>}
                        {permanentTargetCount.status === 'ready' && permanentTargetCount.value > 0 && <>이 {labels.assignee}의 예약 {permanentTargetCount.value}건은 <Emphasis>미지정</Emphasis>으로 남고, </>}
                        <Emphasis>{labels.assignee} 정보와 근무 일정</Emphasis>은 완전히 삭제됩니다.{'\n'}
                        <Emphasis $tone="danger">되돌릴 수 없습니다.</Emphasis>
                        {permanentTargetCount.status === 'error' && <>{'\n'}<LoadError size="small" message="예약 건수를 불러오지 못했어요" onRetry={serverCount.retry} /></>}
                    </>}
                    confirmLabel="삭제"
                    confirmVariant="danger"
                    layerKey="assignee-permanent-confirm"
                    onConfirm={handleConfirmPermanentDelete}
                    onClose={() => setPermanentTarget(null)}
                />
            )}
        </>
    );
};
