import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

import type {GetServerSideProps} from 'next';
import {useRouter} from 'next/router';

import styled from 'styled-components';

import {normalizeTel} from '../../features/customers/model';
import {
    BOOK_STRINGS, formatBookDateLabel, formatDurationL, formatPriceL,
    localizedStoreLabels, lookupStatusL, dowLabelL, todayLabelL,
    pickI18n, bookHref, bookRoute, bookAlternates, bookOgMeta, serviceSummaryL, splitServiceSummary,
    type BookOgMeta, type I18nText, type ServiceNameI18n,
} from '../../features/booking/i18n';
import {bookBaseForHost, isBookLang, resolveHostFromHeaders} from '../../features/booking/routing';
import {findBookableStore} from '../../../server/api/book/booking-helpers';
import {parseI18nText} from '../../../server/db/mappers';
import {SeoHead} from '../../components/ui/SeoHead';
import {PolicyViewLayer} from '../../components/policy/PolicyViewLayer';
import type {PolicySlug} from '../../content/policies';
import {formControlStyle} from '../../components/ui/FormControls';
import {FieldError} from '../../components/ui/FieldError';
import {LabelBadge} from '../../components/ui/LabelBadge';
import {LangSwitcher, useBookLang, LANG_BAR_OFFSET} from '../../components/booking/LangSwitcher';
import {
    PickerScrollRow, PillChip, DateCell, ServiceChoiceChip, ServiceChoiceWrap,
    SlotGrid, SlotCell, SlotLegend,
} from '../../components/booking/BookingPickers';

interface BookServiceInfo {
    name: string;
    nameI18n?: I18nText; // 표시용 번역(오너 입력). 선택·전송 키는 항상 name(한국어).
    category: string;
    duration: number;
    price: number;
}
interface BookAssigneeInfo {
    id: string;
    name: string;
    nameI18n?: I18nText; // 표시용 번역. 식별은 id.
    color: string | null;
    offDays: number[]; // 주간 휴무 요일(0=월…6=일). 이 담당자 선택 시 해당 요일 날짜 비활성.
}
interface BookBusinessHour {
    dayIndex: number;
    openTime: string;
    closeTime: string;
    enabled: boolean;
}
interface BookNotice {
    category: string;
    title: string;
    titleI18n?: I18nText;
    body: string;
    bodyI18n?: I18nText;
}
interface BookStoreInfo {
    storeName: string;
    storeNameI18n?: I18nText;
    shopType: string | null;
    services: BookServiceInfo[];
    assignees: BookAssigneeInfo[];
    businessHours: BookBusinessHour[];
    closedDates: string[];
    settings: {allowAssigneeChoice: boolean; contactTel?: string | null; noticeText: string | null; noticeI18n?: I18nText; doneText?: string | null; doneI18n?: I18nText; maxAdvanceDays: number};
    notices: BookNotice[];
}
interface ReserveResult {
    publicToken: string;
    date: string;
    startTime: string;
    endTime: string;
    serviceSummary: string;
}
// 예약 조회 결과 항목. /api/book/[slug]/lookup 응답.
interface LookupResult {
    token: string;
    status: 'requested' | 'active';
    date: string;
    startTime: string;
    endTime: string;
    serviceSummary: string;
    serviceNames?: ServiceNameI18n[]; // 요약을 서비스별로 쪼갠 것 + 번역(표시용)
}
type BookView = 'home' | 'new' | 'lookup';
// 하루 예약현황(용량표). /api/book/[slug]/day 응답.
interface DaySlotCapacity {
    time: string;
    maxDurationMin: number;
}
interface DayData {
    date: string;
    dateOk: boolean;
    businessHour: {openTime: string; closeTime: string; enabled: boolean} | null;
    slotIntervalMin: number;
    slots: DaySlotCapacity[];
    assignees: {id: string; working: boolean}[];
}

const ASSIGNEE_ANY = '__any__';

// 오늘(로컬=KST) 기준 YYYY-MM-DD.
function localDateStr(offsetDays = 0): string {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

// 서버 dayIndexOf와 동일(0=월 … 6=일).
function clientDayIndex(dateStr: string): number {
    return (new Date(`${dateStr}T12:00:00Z`).getUTCDay() + 6) % 7;
}

// "HH:MM" + 분 → "HH:MM" (종료 시각 계산용).
function addMinutes(hhmm: string, min: number): string {
    const [h, m] = hhmm.split(':').map(Number);
    const total = h * 60 + m + min;
    const nh = Math.floor(total / 60) % 24;
    const nm = total % 60;
    return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

// 날짜가 예약 불가(휴무일·영업요일 아님)인가 — 날짜 스트립 비활성 판정.
function isDateClosed(info: BookStoreInfo, dateStr: string): boolean {
    if (info.closedDates.includes(dateStr)) return true;
    const bh = info.businessHours.find((b) => b.dayIndex === clientDayIndex(dateStr));
    return !bh || !bh.enabled;
}

export default function BookingPage({bookBase}: BookingPageProps) {
    const router = useRouter();
    const slug = typeof router.query.slug === 'string' ? router.query.slug : '';

    const [lang, setLang] = useBookLang(bookBase);
    const t = BOOK_STRINGS[lang];
    // 언어별 설명·hreflang. 매장 정보는 클라이언트에서 받아오므로 서버 HTML(로딩 분기)에도 이것만은 싣는다.
    const seo = {description: t.metaDescription, alternates: slug ? bookAlternates(slug.toLowerCase()) : undefined};

    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [info, setInfo] = useState<BookStoreInfo | null>(null);

    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    const [assigneeId, setAssigneeId] = useState<string>(ASSIGNEE_ANY);
    const [date, setDate] = useState<string>('');
    const [day, setDay] = useState<DayData | null>(null);
    const [dayLoading, setDayLoading] = useState(false);
    const [selectedSlot, setSelectedSlot] = useState<string>('');

    const [name, setName] = useState('');
    const [tel, setTel] = useState('');
    const [memo, setMemo] = useState('');
    // 개인정보 안내 '전문 보기' 레이어. 예약 폼에서만 연다.
    const [policyOpen, setPolicyOpen] = useState<PolicySlug | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string>('');
    const [result, setResult] = useState<ReserveResult | null>(null);

    // 랜딩(예약 서비스) → 신규 예약 / 예약 조회 분기.
    const [view, setView] = useState<BookView>('home');
    const [lookupName, setLookupName] = useState('');
    const [lookupTel, setLookupTel] = useState('');
    const [lookupResults, setLookupResults] = useState<LookupResult[]>([]);
    const [lookupLoading, setLookupLoading] = useState(false);
    const [lookupError, setLookupError] = useState('');
    const [lookupSearched, setLookupSearched] = useState(false);

    useEffect(() => {
        if (!slug) return;
        let alive = true;
        fetch(`/api/book/${encodeURIComponent(slug)}`)
            .then((res) => {
                if (res.status === 404) { if (alive) setNotFound(true); return null; }
                return res.ok ? res.json() : Promise.reject(new Error('load failed'));
            })
            .then((data) => { if (alive && data) setInfo(data); })
            .catch(() => { if (alive) setNotFound(true); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [slug]);

    // 뷰(home/new/lookup)를 URL 쿼리(?m=)와 동기화 → 새로고침·뒤로가기 유지.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => {
        if (!router.isReady) return;
        const m = router.query.m;
        setView(m === 'new' || m === 'lookup' ? m : 'home');
    }, [router.isReady, router.query.m]);

    // 정보 로드 후 예약 가능한 첫 날짜를 기본 선택.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => {
        if (!info || date) return;
        for (let i = 0; i <= info.settings.maxAdvanceDays; i += 1) {
            const d = localDateStr(i);
            if (!isDateClosed(info, d)) { setDate(d); break; }
        }
    }, [info, date]);

    const labels = useMemo(() => localizedStoreLabels(info?.shopType ?? null, lang), [info?.shopType, lang]);

    // 선택 날짜(+담당자)의 용량표를 불러온다. selectedSlot 초기화는 날짜·담당자 핸들러가 담당.
    const fetchDay = useCallback(() => {
        if (!slug || !date) { setDay(null); return; }
        let alive = true;
        setDayLoading(true);
        const params = new URLSearchParams({date});
        if (assigneeId !== ASSIGNEE_ANY) params.set('assignee', assigneeId);
        fetch(`/api/book/${encodeURIComponent(slug)}/day?${params.toString()}`)
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error('day failed'))))
            .then((data) => { if (alive) setDay(data as DayData); })
            .catch(() => { if (alive) setDay(null); })
            .finally(() => { if (alive) setDayLoading(false); });
        return () => { alive = false; };
    }, [slug, date, assigneeId]);

    // 날짜·담당자가 바뀌면 용량표 재조회. fetch-in-effect 표준 패턴이라 규칙 로컬 예외.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => fetchDay(), [fetchDay]);

    const durationOf = useCallback(
        (n: string) => info?.services.find((s) => s.name === n)?.duration ?? 0,
        [info],
    );
    const totalDuration = useMemo(
        () => selectedServices.reduce((sum, n) => sum + durationOf(n), 0),
        [selectedServices, durationOf],
    );
    const totalPrice = useMemo(
        () => selectedServices.reduce((sum, n) => sum + (info?.services.find((s) => s.name === n)?.price ?? 0), 0),
        [selectedServices, info],
    );
    const minServiceDuration = useMemo(() => {
        const ds = (info?.services ?? []).map((s) => s.duration).filter((d) => d > 0);
        return ds.length ? Math.min(...ds) : 0;
    }, [info]);

    const capByTime = useMemo(() => {
        const m = new Map<string, number>();
        for (const s of day?.slots ?? []) m.set(s.time, s.maxDurationMin);
        return m;
    }, [day]);

    // 시간 활성: 이 시각에서 (선택 시술 총소요, 없으면 최소 시술소요)만큼 연속 예약 가능한가.
    const isTimeEnabled = useCallback((t: string) => {
        const cap = capByTime.get(t) ?? 0;
        const need = totalDuration > 0 ? totalDuration : minServiceDuration;
        return need > 0 && cap >= need;
    }, [capByTime, totalDuration, minServiceDuration]);

    // 시술 활성: 이미 선택된 건 항상(해제 가능). 시간 선택 시 그 시각에 맞아야, 아니면 어느 시각이든 맞으면.
    const isServiceEnabled = useCallback((name: string) => {
        const dur = durationOf(name);
        if (dur <= 0) return false;
        if (selectedServices.includes(name)) return true;
        const need = totalDuration + dur;
        if (selectedSlot) return (capByTime.get(selectedSlot) ?? 0) >= need;
        for (const cap of capByTime.values()) if (cap >= need) return true;
        return false;
    }, [durationOf, selectedServices, totalDuration, selectedSlot, capByTime]);

    const toggleService = (name: string) => {
        if (!isServiceEnabled(name)) return;
        const next = selectedServices.includes(name)
            ? selectedServices.filter((n) => n !== name)
            : [...selectedServices, name];
        setSelectedServices(next);
        // 선택 시간이 새 총소요를 못 담으면 시간 선택 해제.
        const nextTotal = next.reduce((sum, n) => sum + durationOf(n), 0);
        if (selectedSlot && (capByTime.get(selectedSlot) ?? 0) < nextTotal) setSelectedSlot('');
    };

    const pickDate = (d: string) => { setDate(d); setSelectedSlot(''); };
    const pickAssignee = (id: string) => {
        setAssigneeId(id);
        setSelectedSlot('');
        // 새 담당자가 현재 선택 날짜에 휴무면, 근무하는 첫 날짜로 이동.
        if (!info) return;
        const off = id !== ASSIGNEE_ANY ? (info.assignees.find((a) => a.id === id)?.offDays ?? []) : [];
        if (date && off.includes(clientDayIndex(date))) {
            for (let i = 0; i <= info.settings.maxAdvanceDays; i += 1) {
                const d = localDateStr(i);
                if (!isDateClosed(info, d) && !off.includes(clientDayIndex(d))) { setDate(d); break; }
            }
        }
    };
    const pickSlot = (t: string) => { if (isTimeEnabled(t)) setSelectedSlot((prev) => (prev === t ? '' : t)); };

    const telValid = normalizeTel(tel).length >= 10 && normalizeTel(tel).length <= 11;
    const formValid = selectedServices.length > 0 && !!date && !!selectedSlot && name.trim().length > 0 && telValid;

    // 미입력 안내는 '문제가 있는 칸 옆'에 붙인다. 하단 요약 바에 몰아 두면 이름 칸에서
    // 90px 떨어진 다른 블록에 뜨는 셈이라 버튼에 대한 말로 읽힌다.
    // 아직 건드리지도 않은 칸에 대고 미리 빨갛게 하지 않도록, blur 이후나 제출 시도 이후에만 보여준다.
    const [touched, setTouched] = useState<{name: boolean; tel: boolean}>({name: false, tel: false});
    const [submitTried, setSubmitTried] = useState(false);

    const nameError = !name.trim() ? t.nameRequired : '';
    const telError = !tel.trim() ? t.telRequired : !telValid ? t.telInvalid : '';
    const showNameError = (touched.name || submitTried) && !!nameError;
    const showTelError = (touched.tel || submitTried) && !!telError;

    // 제출 버튼을 비활성으로 두면 눌러도 무반응이라 원인 찾기가 사용자 몫이 된다.
    // 항상 누를 수 있게 하고, 검증에 걸리면 첫 번째 문제 지점으로 데려다준다.
    const serviceSectionRef = useRef<HTMLElement>(null);
    const slotSectionRef = useRef<HTMLElement>(null);
    const nameRef = useRef<HTMLInputElement>(null);
    const telRef = useRef<HTMLInputElement>(null);

    const goToFirstProblem = () => {
        // 스무스 스크롤을 강제하지 않는다 — 전정기관 문제가 있는 사용자에게 갑작스러운 이동은 불편을 준다.
        const reduceMotion = typeof window !== 'undefined'
            && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        // 스크롤만 하고 포커스를 안 옮기면 보조기술 사용자에게는 아무 일도 없는 것과 같다.
        // 섹션 라벨은 원래 포커스를 못 받으므로 tabIndex={-1}을 줘서 옮길 수 있게 했다.
        const go = (el: HTMLElement | null) => {
            if (!el) return false;
            el.scrollIntoView({block: 'center', behavior: reduceMotion ? 'auto' : 'smooth'});
            el.focus({preventScroll: true}); // 스크롤은 위에서 했으므로 다시 튀지 않게
            return true;
        };
        if (selectedServices.length === 0) return go(serviceSectionRef.current);
        if (!date || !selectedSlot) return go(slotSectionRef.current);
        if (!name.trim()) return go(nameRef.current);
        if (!telValid) return go(telRef.current);
        return false;
    };

    const submit = () => {
        if (submitting) return;
        if (!formValid) {
            setSubmitTried(true);
            goToFirstProblem();
            return;
        }
        setSubmitting(true);
        setSubmitError('');
        fetch(`/api/book/${encodeURIComponent(slug)}/reserve`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({date, startTime: selectedSlot, services: selectedServices, assigneeId: assigneeId !== ASSIGNEE_ANY ? assigneeId : null, name: name.trim(), tel: normalizeTel(tel), memo: memo.trim() || undefined}),
        })
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (res.status === 201) { setResult(data as ReserveResult); return; }
                if (res.status === 409) {
                    const code = typeof data.error === 'string' ? data.error : '';
                    if (code === 'duplicate') {
                        setSubmitError(t.errDuplicate);
                    } else if (code === 'unavailable_date') {
                        setSubmitError(t.errUnavailableDate);
                    } else {
                        setSubmitError(t.errSlotTaken);
                    }
                    fetchDay();
                    setSelectedSlot('');
                    return;
                }
                setSubmitError(t.errReserveFailed);
            })
            .catch(() => setSubmitError(t.errReserveFailed))
            .finally(() => setSubmitting(false));
    };

    const lookupTelValid = normalizeTel(lookupTel).length >= 10 && normalizeTel(lookupTel).length <= 11;
    const lookupCanSubmit = lookupName.trim().length > 0 && lookupTelValid && !lookupLoading;

    const doLookup = () => {
        if (!lookupCanSubmit) return;
        setLookupLoading(true);
        setLookupError('');
        fetch(`/api/book/${encodeURIComponent(slug)}/lookup`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({name: lookupName.trim(), tel: normalizeTel(lookupTel)}),
        })
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (res.ok) { setLookupResults((data.reservations ?? []) as LookupResult[]); setLookupSearched(true); return; }
                setLookupError(t.errLookupFailed);
            })
            .catch(() => setLookupError(t.errLookupFailed))
            .finally(() => setLookupLoading(false));
    };

    // 뷰 전환 — 언어 접두를 보존한 채 ?m= 갱신. 같은 라우트라 리마운트/재요청 없음.
    // href=내부 라우트 / as=공개 URL (예약 서브도메인의 공개 경로는 미들웨어 rewrite 결과라 클라 라우터가 직접 못 푼다).
    const goView = (v: BookView) => {
        const sub = v === 'home' ? undefined : {m: v};
        router.push(bookRoute(lang, slug, sub), bookHref(lang, slug, sub, bookBase), {scroll: false});
    };

    const goHome = () => {
        setLookupSearched(false);
        setLookupError('');
        goView('home');
    };

    if (loading) {
        return (
            <StyledWrap>
                <SeoHead title={t.onlineReservation} {...seo} />
                <StyledCard><StyledMuted>{t.loading}</StyledMuted></StyledCard>
                <LangSwitcher lang={lang} onChange={setLang} />
            </StyledWrap>
        );
    }
    if (notFound || !info) {
        return (
            <StyledWrap>
                <SeoHead title={t.bookNotFoundTitle} />
                <StyledCard>
                    <StyledTitle>{t.bookNotFoundTitle}</StyledTitle>
                    <StyledMuted>{t.bookNotFoundDesc}</StyledMuted>
                </StyledCard>
                <LangSwitcher lang={lang} onChange={setLang} />
            </StyledWrap>
        );
    }

    // 표시용 매장명(오너 번역 있으면 그것, 없으면 한국어 원문).
    const storeDisplay = pickI18n(info.storeNameI18n, lang, info.storeName);
    const noticeDisplay = pickI18n(info.settings.noticeI18n, lang, info.settings.noticeText ?? '');
    const doneDisplay = pickI18n(info.settings.doneI18n, lang, info.settings.doneText ?? '');
    const noticeCat = (c: string): string => t.noticeCategories[c as 'notice' | 'event' | 'info'] ?? t.noticeCategories.notice;
    // 공지 보드(항상 펼침, 접기 없음). 랜딩·신규예약 뷰가 공유하도록 변수로 추출.
    const noticeBoard = info.notices.length > 0 ? (
        <StyledNoticeBoard>
            <StyledNoticeHead>{t.noticeSectionTitle}</StyledNoticeHead>
            {info.notices.map((n, i) => (
                <StyledNoticeItem key={i}>
                    <StyledNoticeItemHead>
                        <StyledNoticeChip data-category={n.category}>{noticeCat(n.category)}</StyledNoticeChip>
                        <StyledNoticeItemTitle>{pickI18n(n.titleI18n, lang, n.title)}</StyledNoticeItemTitle>
                    </StyledNoticeItemHead>
                    <StyledNoticeBody>{pickI18n(n.bodyI18n, lang, n.body)}</StyledNoticeBody>
                </StyledNoticeItem>
            ))}
        </StyledNoticeBoard>
    ) : null;

    if (result) {
        return (
            <StyledWrap>
                <SeoHead title={`${storeDisplay} · ${t.reserveDoneTitle}`} {...seo} />
                <StyledCard>
                    <StyledStore>{storeDisplay}</StyledStore>
                    <StyledTitle>{t.reserveDoneTitle}</StyledTitle>
                    <StyledSummary>
                        <StyledSummaryRow><span>{t.date}</span><StyledSummaryValue>{result.date}</StyledSummaryValue></StyledSummaryRow>
                        <StyledSummaryRow><span>{t.time}</span><StyledSummaryValue>{result.startTime} ~ {result.endTime}</StyledSummaryValue></StyledSummaryRow>
                        <StyledSummaryRow><span>{labels.service}</span><StyledSummaryValue>{serviceSummaryL(splitServiceSummary(result.serviceSummary, info.services), lang, result.serviceSummary)}</StyledSummaryValue></StyledSummaryRow>
                    </StyledSummary>
                    <StyledNotice>{t.reserveDoneNoticePrefix}<strong>{t.reserveDoneNoticeStrong}</strong>{t.reserveDoneNoticeSuffix}</StyledNotice>
                    {doneDisplay && <StyledNotice>{doneDisplay}</StyledNotice>}
                    <StyledManageLink href={bookHref(lang, slug, {token: result.publicToken}, bookBase)}>{t.manageLink}</StyledManageLink>
                </StyledCard>
                <LangSwitcher lang={lang} onChange={setLang} />
            </StyledWrap>
        );
    }

    // 랜딩: 예약 서비스 안내 + 신규 예약 / 예약 조회 분기.
    if (view === 'home') {
        return (
            <StyledWrap>
                <SeoHead title={`${storeDisplay} · ${t.homeTitle}`} {...seo} />
                <StyledCard>
                    <StyledStore>{storeDisplay}</StyledStore>
                    <StyledTitle>{t.homeTitle}</StyledTitle>
                    {noticeDisplay && <StyledNotice>{noticeDisplay}</StyledNotice>}
                    {noticeBoard}
                    <StyledHomeActions>
                        <StyledHomeBtn type="button" $primary onClick={() => goView('new')}>
                            <span className="t">{t.newReservation}</span>
                            <span className="d">{t.newReservationDesc(labels.service)}</span>
                        </StyledHomeBtn>
                        <StyledHomeBtn type="button" onClick={() => { setLookupSearched(false); setLookupError(''); goView('lookup'); }}>
                            <span className="t">{t.lookupReservation}</span>
                            <span className="d">{t.lookupReservationDesc}</span>
                        </StyledHomeBtn>
                    </StyledHomeActions>
                </StyledCard>
                <LangSwitcher lang={lang} onChange={setLang} />
            </StyledWrap>
        );
    }

    // 예약 조회: 이름 + 연락처로 본인 예약을 찾아 관리 페이지로 연결.
    if (view === 'lookup') {
        return (
            <StyledWrap>
                <SeoHead title={`${storeDisplay} · ${t.lookupTitle}`} {...seo} />
                <StyledCard>
                    <StyledBackBtn type="button" onClick={goHome}>{t.backToStart}</StyledBackBtn>
                    <StyledStore>{storeDisplay}</StyledStore>
                    <StyledTitle>{t.lookupTitle}</StyledTitle>
                    <StyledMuted>{t.lookupGuide}</StyledMuted>
                    <StyledField>
                        <StyledFieldLabel htmlFor="lookup-name">{t.name}</StyledFieldLabel>
                        <StyledTextInput id="lookup-name" type="text" value={lookupName} maxLength={40} placeholder={t.name} onChange={(e) => { setLookupName(e.target.value); setLookupError(''); }} />
                    </StyledField>
                    <StyledField>
                        <StyledFieldLabel htmlFor="lookup-tel">{t.contact}</StyledFieldLabel>
                        <StyledTextInput id="lookup-tel" type="tel" inputMode="numeric" value={lookupTel} placeholder="01012345678" onChange={(e) => { setLookupTel(e.target.value); setLookupError(''); }} />
                        <StyledFieldHint>{t.telHint}</StyledFieldHint>
                    </StyledField>
                    {lookupError && <StyledError role="alert">{lookupError}</StyledError>}
                    <StyledNextBtn type="button" disabled={!lookupCanSubmit} onClick={doLookup}>
                        {lookupLoading ? t.lookupSubmitting : t.lookupSubmit}
                    </StyledNextBtn>

                    {lookupSearched && !lookupLoading && (
                        lookupResults.length === 0 ? (
                            <StyledMuted>{t.lookupEmpty}</StyledMuted>
                        ) : (
                            <StyledLookupList>
                                {lookupResults.map((r) => (
                                    <StyledLookupItem key={r.token} href={bookHref(lang, slug, {token: r.token}, bookBase)}>
                                        <StyledLookupStatus $status={r.status}>
                                            {lookupStatusL(r.status, lang)}
                                        </StyledLookupStatus>
                                        <StyledLookupWhen>{r.date} · {r.startTime}~{r.endTime}</StyledLookupWhen>
                                        <StyledLookupSvc>{serviceSummaryL(r.serviceNames, lang, r.serviceSummary)}</StyledLookupSvc>
                                    </StyledLookupItem>
                                ))}
                            </StyledLookupList>
                        )
                    )}
                </StyledCard>
                <LangSwitcher lang={lang} onChange={setLang} />
            </StyledWrap>
        );
    }

    const showAssignees = info.settings.allowAssigneeChoice && info.assignees.length > 0;
    const dateOffsets = Array.from({length: info.settings.maxAdvanceDays + 1}, (_, i) => i);
    // 특정 담당자 선택 시 그 담당자 휴무 요일 → 날짜 비활성.
    const selectedAssigneeOffDays = assigneeId !== ASSIGNEE_ANY
        ? (info.assignees.find((a) => a.id === assigneeId)?.offDays ?? [])
        : [];

    // 하단 '예약 내용' 요약용 파생값.
    const selectedAssignee = assigneeId === ASSIGNEE_ANY ? null : info.assignees.find((a) => a.id === assigneeId);
    const selectedAssigneeName = selectedAssignee
        ? pickI18n(selectedAssignee.nameI18n, lang, selectedAssignee.name)
        : t.anyAssignee;
    const selectedDateLabel = date
        ? formatBookDateLabel(date, clientDayIndex(date), lang)
        : '—';
    const selectedEnd = selectedSlot && totalDuration > 0 ? addMinutes(selectedSlot, totalDuration) : '';
    const selectedServiceItems = selectedServices
        .map((n) => info.services.find((s) => s.name === n))
        .filter((s): s is BookServiceInfo => !!s);

    return (
        <StyledWrap>
            <SeoHead title={`${storeDisplay} · ${t.onlineReservation}`} {...seo} />
            <StyledCard $flush>
                <StyledBackBtn type="button" onClick={goHome}>{t.backToStart}</StyledBackBtn>
                <StyledStore>{storeDisplay}</StyledStore>
                <StyledTitle>{t.onlineReservation}</StyledTitle>
                {noticeDisplay && <StyledNotice>{noticeDisplay}</StyledNotice>}
                {noticeBoard}

                {showAssignees && (
                    <>
                        <StyledSectionLabel>{t.selectAssignee(labels.assignee)}</StyledSectionLabel>
                        <PickerScrollRow>
                            <PillChip type="button" $on={assigneeId === ASSIGNEE_ANY} aria-pressed={assigneeId === ASSIGNEE_ANY} onClick={() => pickAssignee(ASSIGNEE_ANY)}>
                                {t.anyAssignee}
                            </PillChip>
                            {info.assignees.map((a) => {
                                const working = day?.assignees.find((x) => x.id === a.id)?.working ?? true;
                                return (
                                    <PillChip
                                        key={a.id}
                                        type="button"
                                        $on={assigneeId === a.id}
                                        aria-pressed={assigneeId === a.id}
                                        disabled={!working}
                                        title={!working ? t.dayOffTitle : undefined}
                                        onClick={() => pickAssignee(a.id)}
                                    >
                                        {pickI18n(a.nameI18n, lang, a.name)}{!working && <LabelBadge $tone="neutral">{t.dayOff}</LabelBadge>}
                                    </PillChip>
                                );
                            })}
                        </PickerScrollRow>
                    </>
                )}

                <StyledSectionLabel>{t.selectDate}</StyledSectionLabel>
                <PickerScrollRow>
                    {dateOffsets.map((off) => {
                        const d = localDateStr(off);
                        const di = clientDayIndex(d);
                        const disabled = isDateClosed(info, d) || selectedAssigneeOffDays.includes(di);
                        return (
                            <DateCell
                                key={d}
                                type="button"
                                $on={date === d}
                                $weekend={di >= 5}
                                aria-pressed={date === d}
                                disabled={disabled}
                                onClick={() => pickDate(d)}
                            >
                                <span className="dow">{off === 0 ? todayLabelL(lang) : dowLabelL(di, lang)}</span>
                                <span className="day">{Number(d.slice(8, 10))}</span>
                            </DateCell>
                        );
                    })}
                </PickerScrollRow>

                {/* tabIndex={-1}: 탭 순서에는 안 들어가고 프로그램적 포커스만 받는다(제출 검증 시 이동 대상). */}
                <StyledSectionLabel ref={serviceSectionRef} tabIndex={-1}>{t.selectService(labels.service)}</StyledSectionLabel>
                {info.services.length === 0 && <StyledMuted>{t.noServices(labels.service)}</StyledMuted>}
                <ServiceChoiceWrap>
                    {info.services.map((s) => {
                        const on = selectedServices.includes(s.name);
                        return (
                            <ServiceChoiceChip
                                key={s.name}
                                type="button"
                                $on={on}
                                aria-pressed={on}
                                disabled={!isServiceEnabled(s.name)}
                                onClick={() => toggleService(s.name)}
                            >
                                <span className="nm">{pickI18n(s.nameI18n, lang, s.name)}</span>
                                <span className="mt">{formatDurationL(s.duration, lang)} · {formatPriceL(s.price, lang)}</span>
                            </ServiceChoiceChip>
                        );
                    })}
                </ServiceChoiceWrap>

                <StyledSectionLabel ref={slotSectionRef} tabIndex={-1}>{t.availableTime}</StyledSectionLabel>
                {/* 날짜를 바꾸면 슬롯이 조용히 교체된다(포커스는 날짜 셀에 남음). 라이브 리전으로
                    상태 변화를 알린다. 래퍼는 첫 렌더부터 DOM에 있어야 변경이 announce되므로
                    조건부로 붙였다 떼지 않고, 비었을 때만 :empty로 레이아웃에서 빠지게 한다
                    (카드가 gap:16px 플렉스라 빈 박스를 두면 죽은 여백이 생긴다). */}
                <StyledSlotStatus role="status">
                    {dayLoading && <StyledMuted>{t.loadingTime}</StyledMuted>}
                    {!dayLoading && day && !day.dateOk && <StyledMuted>{t.dateUnavailable}</StyledMuted>}
                    {!dayLoading && day && day.dateOk && day.slots.length === 0 && (
                        <StyledMuted>{t.noAvailableTime}</StyledMuted>
                    )}
                </StyledSlotStatus>
                {!dayLoading && day && day.dateOk && day.slots.length > 0 && (
                    <>
                        <SlotGrid>
                            {day.slots.map((s) => (
                                <SlotCell
                                    key={s.time}
                                    type="button"
                                    $on={selectedSlot === s.time}
                                    aria-pressed={selectedSlot === s.time}
                                    disabled={!isTimeEnabled(s.time)}
                                    onClick={() => pickSlot(s.time)}
                                >
                                    {s.time}
                                </SlotCell>
                            ))}
                        </SlotGrid>
                        <SlotLegend>
                            <span><i className="ok" aria-hidden="true" /> {t.legendAvailable}</span>
                            <span><i className="off" aria-hidden="true" /> {t.legendClosed}</span>
                        </SlotLegend>
                    </>
                )}

                {selectedSlot && selectedServices.length > 0 && (
                    <>
                        <StyledSectionLabel>{t.reserverInfo}</StyledSectionLabel>
                        <StyledField>
                            <StyledFieldLabel htmlFor="book-name">{t.name}</StyledFieldLabel>
                            <StyledTextInput
                                id="book-name"
                                ref={nameRef}
                                type="text"
                                value={name}
                                maxLength={40}
                                placeholder={t.name}
                                aria-invalid={showNameError || undefined}
                                aria-describedby={showNameError ? 'book-name-error' : undefined}
                                onChange={(e) => setName(e.target.value)}
                                onBlur={() => setTouched((p) => ({...p, name: true}))}
                            />
                            {/* role="alert": aria-describedby는 그 입력에 포커스가 갈 때만 읽힌다.
                                blur로 에러가 생긴 순간이나 제출 시도로 여러 필드가 동시에 걸릴 때도
                                들리게 하려면 나타나는 것 자체가 announce돼야 한다. */}
                            {showNameError && <FieldError variant="inline" id="book-name-error" role="alert">{nameError}</FieldError>}
                        </StyledField>
                        <StyledField>
                            <StyledFieldLabel htmlFor="book-tel">{t.contact}</StyledFieldLabel>
                            <StyledTextInput
                                id="book-tel"
                                ref={telRef}
                                type="tel"
                                inputMode="numeric"
                                value={tel}
                                placeholder="01012345678"
                                aria-invalid={showTelError || undefined}
                                aria-describedby={showTelError ? 'book-tel-error book-tel-hint' : 'book-tel-hint'}
                                onChange={(e) => setTel(e.target.value)}
                                onBlur={() => setTouched((p) => ({...p, tel: true}))}
                            />
                            {showTelError && <FieldError variant="inline" id="book-tel-error" role="alert">{telError}</FieldError>}
                            <StyledFieldHint id="book-tel-hint">{t.telHint}</StyledFieldHint>
                        </StyledField>
                        <StyledField>
                            <StyledFieldLabel htmlFor="book-memo">{t.memoLabel}</StyledFieldLabel>
                            {/* 민감정보 입력 자제 안내는 매장 방침 제8조가 기대는 안전장치라
                                반드시 입력과 연결해 보조기술에도 전달되게 한다. */}
                            <StyledTextArea id="book-memo" value={memo} maxLength={200} rows={3} placeholder={t.memoPlaceholder} aria-describedby="book-memo-hint" onChange={(e) => setMemo(e.target.value)} />
                            <StyledFieldHint id="book-memo-hint">{t.memoSensitiveHint}</StyledFieldHint>
                        </StyledField>

                        {/* 개인정보 수집·이용 안내. 이름·연락처는 예약(계약) 이행에 필요한 최소 정보라
                            개인정보보호법 제15조제1항제4호 근거로 수집하며, 별도 동의 체크박스를 두지 않는다.
                            전문은 매장명을 주입해 레이어로 보여준다(문서는 content/policies 단일 소스). */}
                        <StyledPrivacyBox>
                            <StyledPrivacyHead>{t.privacyHead}</StyledPrivacyHead>
                            <StyledPrivacyList>
                                <li>{t.privacyItems}</li>
                                <li>{t.privacyPurpose}</li>
                                <li>{t.privacyPeriod}</li>
                                <li>{t.privacyEntrust}</li>
                                {info?.settings.contactTel && (
                                    <li>{t.privacyContact}: {info.settings.contactTel}</li>
                                )}
                            </StyledPrivacyList>
                            <StyledPrivacyLinks>
                                <StyledPrivacyLink type="button" onClick={() => setPolicyOpen('booking-consent')}>
                                    {t.privacyViewConsent}
                                </StyledPrivacyLink>
                                <StyledPrivacyLink type="button" onClick={() => setPolicyOpen('store-privacy')}>
                                    {t.privacyViewPolicy}
                                </StyledPrivacyLink>
                            </StyledPrivacyLinks>
                        </StyledPrivacyBox>
                    </>
                )}

                {/* 하단 sticky '예약 내용' 요약 — 스크롤 내려도 담당자·날짜 등 선택이 항상 보인다. */}
                <StyledStickyFooter>
                    <StyledSummaryCard>
                        <StyledSummaryHead>{t.summaryHead}</StyledSummaryHead>
                        {showAssignees && (
                            <StyledSumRow>
                                <StyledSumLabel>{labels.assignee}</StyledSumLabel>
                                <StyledSumValue>{selectedAssigneeName}</StyledSumValue>
                            </StyledSumRow>
                        )}
                        <StyledSumRow>
                            <StyledSumLabel>{t.date}</StyledSumLabel>
                            <StyledSumValue>{selectedDateLabel}</StyledSumValue>
                        </StyledSumRow>
                        <StyledSumRow>
                            <StyledSumLabel>{t.time}</StyledSumLabel>
                            <StyledSumValue $muted={!selectedSlot}>
                                {selectedSlot ? `${selectedSlot}${selectedEnd ? ` ~ ${selectedEnd}` : ''}` : t.pickTime}
                            </StyledSumValue>
                        </StyledSumRow>
                        <StyledSumRow $top>
                            <StyledSumLabel>{labels.service}</StyledSumLabel>
                            {selectedServiceItems.length > 0 ? (
                                <StyledSumServiceList>
                                    {selectedServiceItems.map((s) => (
                                        <StyledSumServiceRow key={s.name}>
                                            <span className="nm">{pickI18n(s.nameI18n, lang, s.name)}</span>
                                            <span className="mt">{formatDurationL(s.duration, lang)} · {formatPriceL(s.price, lang)}</span>
                                        </StyledSumServiceRow>
                                    ))}
                                </StyledSumServiceList>
                            ) : (
                                <StyledSumValue $muted>{t.pickService(labels.service)}</StyledSumValue>
                            )}
                        </StyledSumRow>
                        {selectedServiceItems.length > 0 && (
                            <StyledSumTotalRow>
                                <span>{t.total}</span>
                                <strong>{formatPriceL(totalPrice, lang)} · {formatDurationL(totalDuration, lang)}</strong>
                            </StyledSumTotalRow>
                        )}
                    </StyledSummaryCard>

                    {submitError && <StyledError role="alert">{submitError}</StyledError>}

                    {/* 미충족이어도 누를 수 있게 둔다. submit이 첫 번째 문제 지점으로 데려간다.
                        disabled는 전송 중 중복 제출 방지 용도로만 남긴다. */}
                    <StyledNextBtn type="button" disabled={submitting} onClick={submit}>
                        {submitting ? t.submitting : t.submit}
                    </StyledNextBtn>
                </StyledStickyFooter>
            </StyledCard>
            <LangSwitcher lang={lang} onChange={setLang} />
            {policyOpen && (
                <PolicyViewLayer
                    slug={policyOpen}
                    vars={{storeName: storeDisplay, storeContact: info?.settings.contactTel ?? undefined}}
                    onClose={() => setPolicyOpen(null)}
                />
            )}
        </StyledWrap>
    );
}

// 링크·라우팅에 쓸 공개 경로 접두를 요청 호스트로 SSR에서 결정한다(하이드레이션 안전).
// 예약 서브도메인이면 '' (=/{slug}), 메인 도메인·로컬이면 '/book'.
interface BookingPageProps {
    bookBase: string;
    og: BookOgMeta; // _document 가 읽어 미리보기 카드에 싣는다
}

export const getServerSideProps: GetServerSideProps<BookingPageProps> = async ({req, query}) => {
    const lang = isBookLang(query.lang) ? query.lang : 'ko';
    const slug = typeof query.slug === 'string' ? query.slug.toLowerCase() : '';
    // 미리보기 카드 제목용 매장 이름만 읽는다. 조회가 실패해도 페이지는 일반 예약 문구로 뜬다.
    // 브라우저 안 이동(탭·언어 전환의 데이터 요청)은 _document 를 다시 안 그려 카드가 쓰이지 않으니 DB 를 건너뛴다.
    const isDataRequest = !!req.headers['x-nextjs-data'];
    const store = isDataRequest ? null : await findBookableStore(slug).catch(() => null);
    const storeName = store ? pickI18n(parseI18nText(store.nameI18nJson), lang, store.name) : null;
    return {
        props: {
            bookBase: bookBaseForHost(resolveHostFromHeaders(req.headers)),
            og: bookOgMeta(lang, slug, storeName),
        },
    };
};

const StyledWrap = styled.div`
    min-height: 100%;
    display: flex;
    justify-content: center;
    /* #__next 가 height:100% 고정 flex 컬럼이라, 이 래퍼는 그 flex 아이템이다.
       flex-shrink 기본값(1)이면 내용보다 작게 찌그러져 문서가 화면보다 커지지 못하고,
       넘친 만큼 하단이 잘린다(변경 요청 폼을 열면 버튼이 언어 바 뒤에 가려 있었다).
       0 으로 고정해 내용 높이를 지켜야 페이지가 정상적으로 스크롤된다. */
    flex-shrink: 0;
    /* 하단 여백은 고정 언어 바 높이만큼 확보(콘텐츠가 바에 가리지 않도록). */
    padding: 24px 16px ${LANG_BAR_OFFSET};
    box-sizing: border-box;
    background: var(--surface-color);
    @media (max-width: 640px) { padding: 0 0 ${LANG_BAR_OFFSET}; }
`;

// 온보딩 카드와 톤 정렬: 화이트 배경 + 카드 그림자(데스크탑), 모바일은 풀블리드.
// box-sizing:border-box 필수 — 없으면 width:100% + 좌우 padding이 더해져
// 모바일(max-width:none)에서 카드가 뷰포트보다 넓어져 가로 스크롤·배경 잘림이 생긴다.
const StyledCard = styled.div<{$flush?: boolean}>`
    box-sizing: border-box;
    width: 100%;
    max-width: 480px;
    margin: auto 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 32px 28px;
    /* sticky 요약 바(bottom:LANG_BAR_OFFSET)의 containing block은 카드다. 카드 하단에
       그만큼 여백을 둬야 최하단 스크롤에서 요약 바가 natural 위치로 '풀려' 마지막 필드를
       가리지 않는다. (wrap 패딩은 카드 밖이라 sticky 해제에 기여 못 함) */
    ${(p) => (p.$flush ? `padding-bottom: ${LANG_BAR_OFFSET};` : '')}
    background: var(--surface-color);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-md);
    @media (max-width: 640px) {
        max-width: none;
        border-radius: 0;
        box-shadow: none;
        /* 래퍼가 하단에 언어 바 높이를 패딩으로 두므로, 카드까지 100dvh 를 다 차지하면
           짧은 화면에서도 그 패딩만큼 군더더기 스크롤이 생긴다. 바를 뺀 높이로 채운다. */
        min-height: calc(100dvh - ${LANG_BAR_OFFSET});
        padding: 24px 18px;
        ${(p) => (p.$flush ? `padding-bottom: ${LANG_BAR_OFFSET};` : '')}
    }
`;

const StyledStore = styled.strong`
    font-size: var(--small-font);
    color: var(--brand-color);
    font-weight: 700;
`;

const StyledTitle = styled.h1`
    margin: 0;
    font-size: var(--big-font);
    font-weight: 800;
    color: var(--black-color);
`;

const StyledNotice = styled.p`
    margin: 4px 0 0;
    padding: 10px 12px;
    background: var(--brand-color-bg);
    border-radius: var(--radius-md);
    font-size: var(--small-font);
    line-height: 1.5;
    color: var(--dark-gray-color);
`;
const StyledNoticeBoard = styled.div`
    margin-top: 4px;
    border: 1px solid var(--light-gray-color);
    border-radius: var(--radius-md);
    overflow: hidden;
`;
const StyledNoticeHead = styled.div`
    padding: 10px 12px;
    background: var(--brand-color-bg);
    font-size: var(--small-font);
    font-weight: 700;
    color: var(--brand-color);
`;
const StyledNoticeChip = styled.span`
    flex-shrink: 0;
    font-size: var(--xsmall-font);
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 6px;
    color: var(--brand-color);
    background: var(--brand-color-bg);

    &[data-category='event'] { color: #8a4bb0; background: rgba(138, 75, 176, 0.12); }
    &[data-category='info'] { color: #137333; background: rgba(22, 163, 74, 0.1); }
`;
const StyledNoticeItemTitle = styled.span`
    min-width: 0;
    font-size: var(--small-font);
    font-weight: 600;
    color: var(--black-color);
    overflow-wrap: anywhere;
`;
const StyledNoticeItem = styled.div`
    padding: 10px 12px;

    & + & { border-top: 1px solid var(--light-gray-color); }
`;
const StyledNoticeItemHead = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
`;
const StyledNoticeBody = styled.p`
    margin: 6px 0 0;
    font-size: var(--small-font);
    line-height: 1.5;
    color: var(--dark-gray-color);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
`;

const StyledSectionLabel = styled.strong`
    display: block;
    margin-top: 6px;
    font-size: var(--font);
    font-weight: 700;
    color: var(--black-color);
`;

const StyledField = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
`;

const StyledFieldLabel = styled.label`
    font-size: var(--xsmall-font);
    font-weight: 600;
    color: var(--dark-gray-color2);
`;

// 공유 formControlStyle 재사용(radius·포커스링·비활성 상태 디자인 가이드 준수).
const StyledTextInput = styled.input`
    ${formControlStyle};
    width: 100%;
    height: 40px;
    padding: 0 12px;
    font-size: var(--small-font);
`;

const StyledTextArea = styled.textarea`
    ${formControlStyle};
    /* formControlStyle의 height:32px(input용) 고정을 덮어 rows/패딩이 먹도록 한다. */
    display: block;
    width: 100%;
    height: auto;
    min-height: 76px;
    padding: 10px 12px;
    font-size: var(--small-font);
    line-height: 1.5;
    resize: none;
    font-family: inherit;
    vertical-align: top;
`;

const StyledFieldHint = styled.span`
    font-size: var(--xsmall-font);
    color: var(--dark-gray-color2);
`;

// 개인정보 수집·이용 안내 박스. 동의 체크박스가 아니라 고지이므로 조용한 톤으로 둔다.
const StyledPrivacyBox = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    border: 1px solid var(--light-gray-color);
    border-radius: var(--radius-md);
    background: var(--gray-color2);
`;

const StyledPrivacyHead = styled.strong`
    font-size: var(--small-font);
    font-weight: 600;
    color: var(--black-color);
`;

const StyledPrivacyList = styled.ul`
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 0;
    padding-left: 16px;
    font-size: var(--xsmall-font);
    line-height: 1.5;
    color: var(--dark-gray-color2);
`;

const StyledPrivacyLinks = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 2px;
`;

// 전문 보기 — 페이지 이동 없이 레이어를 열므로 링크가 아니라 버튼이다(접근성).
const StyledPrivacyLink = styled.button`
    padding: 0;
    border: none;
    background: none;
    font-size: var(--xsmall-font);
    font-weight: 600;
    color: var(--dark-gray-color2);
    text-decoration: underline;
    cursor: pointer;
`;

// 하단 sticky 요약 바. 좌우만 풀블리드(negative margin), 하단 마진 0 — 카드 $flush(하단패딩0)와
// 맞물려 요약 바가 flow 공간을 온전히 차지하게 해 마지막 필드가 가리지 않게 한다.
const StyledStickyFooter = styled.div`
    position: sticky;
    /* 고정 언어 바 위에 붙도록 바 높이만큼 올린다(z-index는 바가 더 위). */
    bottom: ${LANG_BAR_OFFSET};
    z-index: 5;
    margin: 8px -28px 0;
    padding: 14px 28px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: var(--surface-color);
    border-top: 1px solid var(--light-gray-color);
    box-shadow: 0 -6px 20px rgba(0, 0, 0, 0.06);
    @media (max-width: 640px) {
        margin: 8px -18px 0;
        padding: 12px 18px 16px;
    }
`;

const StyledSummaryCard = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    background: var(--gray-color2);
    border-radius: var(--radius-md);
`;

const StyledSummaryHead = styled.strong`
    font-size: var(--small-font);
    font-weight: 700;
    color: var(--black-color);
`;

const StyledSumRow = styled.div<{$top?: boolean}>`
    display: flex;
    justify-content: space-between;
    align-items: ${(p) => (p.$top ? 'flex-start' : 'center')};
    gap: 12px;
    font-size: var(--small-font);
`;

const StyledSumLabel = styled.span`
    flex: 0 0 auto;
    color: var(--dark-gray-color2);
`;

const StyledSumValue = styled.span<{$muted?: boolean}>`
    text-align: right;
    font-weight: 600;
    color: ${(p) => (p.$muted ? 'var(--dark-gray-color2)' : 'var(--black-color)')};
`;

const StyledSumServiceList = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: right;
`;

const StyledSumServiceRow = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1px;

    .nm { font-weight: 600; color: var(--black-color); }
    .mt { font-size: var(--xsmall-font); color: var(--dark-gray-color2); }
`;

const StyledSumTotalRow = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 2px;
    padding-top: 8px;
    border-top: 1px solid var(--light-gray-color);
    font-size: var(--small-font);
    color: var(--dark-gray-color);

    strong { color: var(--black-color); font-weight: 800; }
`;

const StyledSummary = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 4px;
    padding: 16px;
    background: var(--gray-color2);
    border-radius: var(--radius-md);
`;

const StyledSummaryRow = styled.div`
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;

const StyledSummaryValue = styled.strong`
    color: var(--black-color);
    font-weight: 700;
    text-align: right;
`;

const StyledError = styled.p`
    margin: 8px 0 0;
    font-size: var(--small-font);
    color: var(--danger-color);
`;

const StyledNextBtn = styled.button`
    height: 40px;
    border: none;
    border-radius: var(--radius-md);
    background: var(--brand-fill);
    color: var(--white-color);
    font-size: var(--medium-font);
    font-weight: 700;
    cursor: pointer;
    &:disabled { opacity: 0.45; cursor: not-allowed; }
`;

const StyledMuted = styled.p`
    margin: 0;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;

// 슬롯 로딩·불가 안내를 감싸는 라이브 리전. 첫 렌더부터 DOM에 있어야 하되,
// 비었을 때 카드(gap:16px 플렉스)에 죽은 여백을 남기면 안 되므로 :empty에서 레이아웃 제외.
const StyledSlotStatus = styled.div`
    &:empty { display: none; }
`;

const StyledManageLink = styled.a`
    display: block;
    margin-top: 4px;
    padding: 14px;
    border: 1px solid var(--brand-color);
    border-radius: var(--radius-md);
    background: var(--surface-color);
    color: var(--brand-color);
    font-size: var(--small-font);
    font-weight: 700;
    text-align: center;
    text-decoration: none;
`;

// 랜딩 분기 버튼(신규 예약 / 예약 조회)
const StyledHomeActions = styled.div`
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 8px;
`;

const StyledHomeBtn = styled.button<{$primary?: boolean}>`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 18px 20px;
    border: 1px solid ${(p) => (p.$primary ? 'var(--brand-color)' : 'var(--light-gray-color)')};
    border-radius: var(--radius-lg);
    background: ${(p) => (p.$primary ? 'var(--brand-fill)' : 'var(--surface-color)')};
    cursor: pointer;
    text-align: left;

    .t {
        font-size: var(--big-font);
        font-weight: 800;
        color: ${(p) => (p.$primary ? 'var(--white-color)' : 'var(--black-color)')};
    }
    .d {
        font-size: var(--small-font);
        color: ${(p) => (p.$primary ? 'var(--white-color-80)' : 'var(--dark-gray-color2)')};
    }
`;

const StyledBackBtn = styled.button`
    align-self: flex-start;
    padding: 4px 0;
    border: none;
    background: none;
    color: var(--dark-gray-color2);
    font-size: var(--small-font);
    font-weight: 600;
    cursor: pointer;
`;

const StyledLookupList = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 4px;
`;

const StyledLookupItem = styled.a`
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px;
    border: 1px solid var(--light-gray-color);
    border-radius: var(--radius-lg);
    background: var(--surface-color);
    text-decoration: none;
`;

const StyledLookupStatus = styled.span<{$status: 'requested' | 'active'}>`
    align-self: flex-start;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: var(--xsmall-font);
    font-weight: 700;
    color: var(--white-color);
    background: ${(p) => (p.$status === 'active' ? 'var(--brand-fill)' : 'var(--caution-fill)')};
`;

const StyledLookupWhen = styled.strong`
    font-size: var(--small-font);
    font-weight: 700;
    color: var(--black-color);
`;

const StyledLookupSvc = styled.span`
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
`;
