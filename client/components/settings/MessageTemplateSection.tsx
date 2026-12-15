import {useRef, useState} from 'react';

import styled from 'styled-components';

import {useCalendarStore} from '../../store/calendarStore';
import {useToastStore} from '../../store/toastStore';
import {
    DEFAULT_MESSAGE_TEMPLATES,
    MESSAGE_KINDS,
    MESSAGE_TEMPLATE_MAX_LENGTH,
    MESSAGE_VARIABLES,
    templateFor,
    type MessageKind,
} from '../../features/messages/template';
import type {NoticeAlert, NoticeAlerts} from '../../features/messages/remindList';
import {PageHero} from '../ui/PageHero';
import {StyledDateInput} from './revenue/revenue-styles';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {formControlStyle} from '../ui/FormControls';
import {
    StyledCancelBtn,
    StyledEditBtn,
    StyledSaveBtn,
    StyledSettingsCard,
    StyledSettingsCardTitle,
    StyledSettingsHint,
} from './settings-styles';

/**
 * 설정 > 안내 메시지. 손님에게 보낼 예약 확정·변경·취소·전날 안내의 문구 틀을 고친다.
 * 보내는 일은 사장님이 한다(예약 상세의 '안내 보내기' → 복사·문자·카카오톡). 서버는 보내지 않는다.
 */
export function MessageTemplateSection() {
    const useOnlineBooking = useCalendarStore((s) => s.useOnlineBooking);
    return (
        <StyledWrap>
            <PageHero
                eyebrow="MESSAGE"
                subtitle="손님에게 보낼 안내문의 틀이에요. 예약 상세의 '안내 보내기'에서 값이 채워진 글을 복사하거나 문자·카카오톡으로 보낼 수 있어요."
            />
            <NoticeAlertsCard />
            {MESSAGE_KINDS.map(({kind, label}) => (
                <MessageTemplateCard key={kind} kind={kind} label={label} />
            ))}
            <StyledSettingsHint>
                값이 없는 칸만 있는 줄은 보낼 때 빠져요(예: 담당자가 없으면 담당 줄).
                {useOnlineBooking ? '' : ' {예약 조회 링크}는 고객 예약 페이지를 켜면 채워져요.'}
            </StyledSettingsHint>
        </StyledWrap>
    );
}

const ALERT_ROWS: {key: keyof NoticeAlerts; label: string; hint: string}[] = [
    {key: 'eve', label: '전날 안내 알림', hint: '이 시각부터 달력 위·알림 종에 "내일 예약 N건, 안내 보내기"가 떠요.'},
    {key: 'morning', label: '당일 아침 알림', hint: '전날 못 보낸 오늘 예약을 이 시각에 알려 드려요.'},
];

/** 전날·당일 아침 안내 알림 켜기·시각(매장 단위, 앱 알림도 같은 값을 쓴다) */
function NoticeAlertsCard() {
    const alerts = useCalendarStore((s) => s.noticeAlerts);
    const updateNoticeAlerts = useCalendarStore((s) => s.updateNoticeAlerts);
    const toast = useToastStore((s) => s.show);
    // 시각은 고르는 동안 바뀔 때마다 저장하지 않고 칸을 떠날 때 한 번
    const [times, setTimes] = useState({eve: alerts.eve.time, morning: alerts.morning.time});
    const [lastSaved, setLastSaved] = useState(alerts);
    if (lastSaved !== alerts) {
        setLastSaved(alerts);
        setTimes({eve: alerts.eve.time, morning: alerts.morning.time});
    }

    const save = (key: keyof NoticeAlerts, patch: Partial<NoticeAlert>, done: string) => {
        updateNoticeAlerts({...alerts, [key]: {...alerts[key], ...patch}});
        toast(done);
    };

    const saveTime = (key: keyof NoticeAlerts, label: string) => {
        const time = times[key];
        if (time === alerts[key].time) return;
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
            toast('시각을 다시 골라 주세요.', 'error');
            setTimes((prev) => ({...prev, [key]: alerts[key].time}));
            return;
        }
        save(key, {time}, `${label} 시각을 ${time}로 바꿨어요.`);
    };

    return (
        <StyledSettingsCard>
            <StyledSettingsCardTitle as="h2">안내 알림</StyledSettingsCardTitle>
            {ALERT_ROWS.map(({key, label, hint}) => (
                <StyledAlertRow key={key}>
                    <StyledAlertCheck htmlFor={`notice-alert-${key}`}>
                        <input id={`notice-alert-${key}`} type="checkbox" checked={alerts[key].enabled}
                            aria-describedby={`notice-alert-${key}-hint`}
                            onChange={(e) => save(key, {enabled: e.target.checked}, `${label}을 ${e.target.checked ? '켰어요' : '껐어요'}.`)} />
                        <span>{label}</span>
                    </StyledAlertCheck>
                    <StyledAlertTime htmlFor={`notice-alert-${key}-time`}>
                        <span>시각</span>
                        <StyledDateInput id={`notice-alert-${key}-time`} className="notice-alert-input" type="time" value={times[key]}
                            disabled={!alerts[key].enabled}
                            onChange={(e) => setTimes((prev) => ({...prev, [key]: e.target.value}))}
                            onBlur={() => saveTime(key, label)} />
                    </StyledAlertTime>
                    <StyledAlertHint id={`notice-alert-${key}-hint`}>{hint}</StyledAlertHint>
                </StyledAlertRow>
            ))}
            <StyledSettingsHint>웹은 이 시각 뒤에 화면을 열면 달력 위에 보여요.</StyledSettingsHint>
        </StyledSettingsCard>
    );
}

function MessageTemplateCard({kind, label}: {kind: MessageKind; label: string}) {
    const templates = useCalendarStore((s) => s.messageTemplates);
    const updateMessageTemplates = useCalendarStore((s) => s.updateMessageTemplates);
    const toast = useToastStore((s) => s.show);
    const saved = templateFor(templates, kind);
    const [draft, setDraft] = useState(saved);
    // 다른 곳(새로고침 뒤 서버 값)에서 저장값이 바뀌면 고치지 않은 칸은 따라간다.
    const [lastSaved, setLastSaved] = useState(saved);
    if (lastSaved !== saved) {
        setLastSaved(saved);
        if (draft === lastSaved) setDraft(saved);
    }
    const [confirmReset, setConfirmReset] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const id = `message-template-${kind}`;
    const dirty = draft !== saved;
    const isDefault = saved === DEFAULT_MESSAGE_TEMPLATES[kind] && draft === saved;

    const save = (text: string) => {
        const next = {...templates};
        if (text === DEFAULT_MESSAGE_TEMPLATES[kind]) delete next[kind];
        else next[kind] = text;
        updateMessageTemplates(next);
    };

    const handleSave = () => {
        if (!draft.trim()) {
            toast('문구를 입력해 주세요. 처음 문구가 필요하면 기본 문구로 되돌리기를 눌러 주세요.', 'error');
            textareaRef.current?.focus();
            return;
        }
        save(draft);
        toast(`${label} 문구를 저장했어요.`);
    };

    // 커서 자리에 값을 넣는다(고른 글이 있으면 바꾼다).
    const insertVariable = (variable: string) => {
        const el = textareaRef.current;
        const token = `{${variable}}`;
        const start = el?.selectionStart ?? draft.length;
        const end = el?.selectionEnd ?? draft.length;
        const next = draft.slice(0, start) + token + draft.slice(end);
        // 넘치면 끝을 몰래 자르지 않고 알린다(칸의 maxLength 와 같은 UTF-16 길이)
        if (next.length > MESSAGE_TEMPLATE_MAX_LENGTH) {
            toast(`문구는 ${MESSAGE_TEMPLATE_MAX_LENGTH}자까지 쓸 수 있어요. 조금 줄인 뒤 넣어 주세요.`, 'error');
            return;
        }
        setDraft(next);
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(start + token.length, start + token.length);
        });
    };

    return (
        <StyledSettingsCard>
            <StyledSettingsCardTitle as="h2" id={`${id}-title`}>{label}</StyledSettingsCardTitle>
            <StyledTextarea
                ref={textareaRef}
                id={id}
                aria-labelledby={`${id}-title`}
                aria-describedby={`${id}-vars`}
                rows={7}
                maxLength={MESSAGE_TEMPLATE_MAX_LENGTH}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
            />
            <StyledVarRow role="group" aria-labelledby={`${id}-vars`}>
                <StyledVarCaption id={`${id}-vars`}>넣을 수 있는 값 (누르면 커서 자리에 들어가요)</StyledVarCaption>
                {MESSAGE_VARIABLES.map((v) => (
                    <StyledEditBtn key={v} type="button" onClick={() => insertVariable(v)}>{`{${v}}`}</StyledEditBtn>
                ))}
            </StyledVarRow>
            <StyledActions>
                <StyledCancelBtn type="button" aria-disabled={isDefault}
                    onClick={() => {
                        if (isDefault) {
                            toast('이미 기본 문구예요.', 'info');
                            return;
                        }
                        setConfirmReset(true);
                    }}>기본 문구로 되돌리기</StyledCancelBtn>
                <StyledSaveBtn type="button" aria-disabled={!dirty}
                    onClick={() => {
                        if (!dirty) {
                            toast('바뀐 내용이 없어요.', 'info');
                            return;
                        }
                        handleSave();
                    }}>저장</StyledSaveBtn>
            </StyledActions>
            {confirmReset && (
                <ConfirmDialog
                    title="기본 문구로 되돌릴까요?"
                    message={`${label} 문구가 처음 문구로 바뀌고 바로 저장돼요.`}
                    confirmLabel="되돌리기"
                    layerKey={`${id}-reset`}
                    onConfirm={() => {
                        setConfirmReset(false);
                        setDraft(DEFAULT_MESSAGE_TEMPLATES[kind]);
                        save(DEFAULT_MESSAGE_TEMPLATES[kind]);
                        toast(`${label} 문구를 기본 문구로 되돌렸어요.`);
                    }}
                    onClose={() => setConfirmReset(false)}
                />
            )}
        </StyledSettingsCard>
    );
}

const StyledWrap = styled.div`
    display: flex;
    flex-direction: column;
`;

const StyledTextarea = styled.textarea`
    ${formControlStyle};
    width: 100%;
    height: auto;
    padding: 10px 12px;
    line-height: 1.6;
    font-family: inherit;
    resize: vertical;
    box-sizing: border-box;
`;

const StyledVarRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
`;

const StyledVarCaption = styled.span`
    flex-basis: 100%;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;

const StyledActions = styled.div`
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 14px;

    & > [aria-disabled='true'] { opacity: 0.5; cursor: default; }
`;

const StyledAlertRow = styled.div`
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 4px 12px;
    padding: 10px 0;

    & + & {
        border-top: 1px solid var(--light-gray-color);
    }
`;

const StyledAlertCheck = styled.label`
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    font-size: var(--font);
    font-weight: 600;
    color: var(--dark-gray-color);
    cursor: pointer;
`;

const StyledAlertTime = styled.label`
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--small-font);
    color: var(--dark-gray-color);
    white-space: nowrap;

    .notice-alert-input { width: 130px; }
`;

const StyledAlertHint = styled.p`
    grid-column: 1 / -1;
    margin: 0;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;
