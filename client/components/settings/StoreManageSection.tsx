import {useEffect, useState} from 'react';

import {useSession} from 'next-auth/react';

import styled from 'styled-components';

import {cardSurfaceStyle, EMPTY_TEXT, StyledEditBtn, StyledDeleteBtn, StyledSaveBtn, StyledCancelBtn, StyledEmpty, StyledHeaderActions} from './settings-styles';

import {useCalendarStore} from '../../store/calendarStore';
import {PageHero} from '../ui/PageHero';
import {formControlStyle, StyledFieldSelect} from '../ui/FormControls';
import {FieldError} from '../ui/FieldError';
import {ButtonSquare} from '../ui/Buttons';
import {useAutoTranslate, AUTO_TRANSLATE_UNSUPPORTED} from '../../hooks/useAutoTranslate';
import {useToastStore} from '../../store/toastStore';
import {SHOP_INDUSTRIES, CATEGORY_NAMES, getPrimaryIndustry, type ShopCategory} from '../../features/store-settings/labels';

interface StoreManageSectionProps {
    formatDateLabel: (dateKey: string) => string;
}

// 정기 휴무 요일 라벨 — 인덱스 0=월 … 6=일 (앱 공통 dayIndex 규칙).
const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];


export const StoreManageSection = ({formatDateLabel}: StoreManageSectionProps) => {
    const toast = useToastStore((s) => s.show);
    const autoTranslate = useAutoTranslate();
    // 세션으로 판정한다. `shouldUseLocalDb()`는 SSR에 sessionStorage가 없어 항상 true라
    // 렌더 중 호출하면 서버/클라이언트 결과가 어긋난다(하이드레이션 불일치).
    const {data: session} = useSession();
    const isGuest = !session;
    const storeName = useCalendarStore((s) => s.storeName);
    const storeNameI18n = useCalendarStore((s) => s.storeNameI18n);
    const shopType = useCalendarStore((s) => s.shopType);
    const storeSettings = useCalendarStore((s) => s.storeSettings);
    const updateStoreInfo = useCalendarStore((s) => s.updateStoreInfo);
    const updateStoreBusinessHours = useCalendarStore((s) => s.updateStoreBusinessHours);
    const updateStoreClosedDates = useCalendarStore((s) => s.updateStoreClosedDates);
    const updateStoreClosedWeekdays = useCalendarStore((s) => s.updateStoreClosedWeekdays);
    const usePointSystem = useCalendarStore((s) => s.usePointSystem);
    const useMembershipSystem = useCalendarStore((s) => s.useMembershipSystem);
    const useCouponSystem = useCalendarStore((s) => s.useCouponSystem);
    const useOnlineBooking = useCalendarStore((s) => s.useOnlineBooking);
    const updateStoreFeatures = useCalendarStore((s) => s.updateStoreFeatures);
    const [businessHours, setBusinessHours] = useState(storeSettings.businessHours);
    const [closedDates, setClosedDates] = useState(storeSettings.closedDates);
    const [closedDateInput, setClosedDateInput] = useState('');
    const [closedDateError, setClosedDateError] = useState('');
    const [closedWeekdays, setClosedWeekdays] = useState(storeSettings.closedWeekdays ?? []);
    const [isEditingBusinessHours, setIsEditingBusinessHours] = useState(false);
    const [isEditingClosedDates, setIsEditingClosedDates] = useState(false);
    const [isEditingClosedWeekdays, setIsEditingClosedWeekdays] = useState(false);
    const [isEditingStoreInfo, setIsEditingStoreInfo] = useState(false);
    const [editStoreName, setEditStoreName] = useState(storeName);
    const [editStoreNameI18n, setEditStoreNameI18n] = useState<{en?: string | null; ja?: string | null; zh?: string | null} | null>(storeNameI18n);
    const [editShopType, setEditShopType] = useState(getPrimaryIndustry(shopType)?.value ?? '');
    const [storeInfoError, setStoreInfoError] = useState('');

    const currentIndustry = getPrimaryIndustry(shopType);
    // optgroup 용: 카테고리 순서대로 업종 그룹화
    const industryGroups = (Object.keys(CATEGORY_NAMES) as ShopCategory[])
        .map((cat) => ({cat, items: SHOP_INDUSTRIES.filter((s) => s.category === cat)}))
        .filter((g) => g.items.length > 0);

    useEffect(() => {
        setBusinessHours(storeSettings.businessHours);
        setClosedDates(storeSettings.closedDates);
        setClosedWeekdays(storeSettings.closedWeekdays ?? []);
    }, [storeSettings]);

    useEffect(() => {
        setEditStoreName(storeName);
    }, [storeName]);

    useEffect(() => {
        setEditStoreNameI18n(storeNameI18n);
    }, [storeNameI18n]);

    useEffect(() => {
        setEditShopType(getPrimaryIndustry(shopType)?.value ?? '');
    }, [shopType]);

    const handleSaveStoreInfo = () => {
        if (!editStoreName.trim()) {
            setStoreInfoError('매장 이름을 입력해 주세요.');
            return;
        }
        updateStoreInfo(editStoreName.trim(), editShopType || null, editStoreNameI18n);
        setIsEditingStoreInfo(false);
        setStoreInfoError('');
        toast('매장 정보가 저장되었습니다.');
    };

    const isBusinessHoursDirty = businessHours.start !== storeSettings.businessHours.start
        || businessHours.end !== storeSettings.businessHours.end;
    const isClosedDatesDirty = closedDates.join('|') !== storeSettings.closedDates.join('|');
    const sortedClosedWeekdays = [...closedWeekdays].sort((a, b) => a - b);
    const isClosedWeekdaysDirty = sortedClosedWeekdays.join('|') !== [...(storeSettings.closedWeekdays ?? [])].sort((a, b) => a - b).join('|');

    const toggleClosedWeekday = (dayIndex: number) => {
        setClosedWeekdays((prev) => (
            prev.includes(dayIndex) ? prev.filter((d) => d !== dayIndex) : [...prev, dayIndex]
        ));
    };

    const handleSaveClosedWeekdays = () => {
        updateStoreClosedWeekdays(sortedClosedWeekdays);
        setIsEditingClosedWeekdays(false);
        toast('정기 휴무가 저장되었습니다.');
    };

    const handleSaveBusinessHours = () => {
        updateStoreBusinessHours(businessHours);
        setIsEditingBusinessHours(false);
        toast('영업시간이 저장되었습니다.');
    };

    const handleAddClosedDate = () => {
        if (!closedDateInput) {
            setClosedDateError('휴업일을 선택해 주세요.');
            return;
        }

        if (closedDates.includes(closedDateInput)) {
            setClosedDateError('이미 등록된 휴업일입니다.');
            return;
        }

        setClosedDates((prev) => [...prev, closedDateInput].sort());
        setClosedDateInput('');
        setClosedDateError('');
    };

    const handleSaveClosedDates = () => {
        updateStoreClosedDates(closedDates);
        setIsEditingClosedDates(false);
        toast('휴업일이 저장되었습니다.');
    };

    return (
        <StyledStoreSection>
            <PageHero eyebrow="STORE" subtitle="영업시간과 휴업일을 설정합니다." />
            <StyledStoreCard>
                <StyledStoreCardHeader>
                    <StyledStoreCardTitle>매장 정보</StyledStoreCardTitle>
                    {!isEditingStoreInfo ? (
                        <StyledEditBtn type="button" onClick={() => setIsEditingStoreInfo(true)}>수정</StyledEditBtn>
                    ) : (
                        <StyledHeaderActions>
                            <StyledCancelBtn
                                type="button"
                                onClick={() => {
                                    setEditStoreName(storeName);
                                    setEditShopType(getPrimaryIndustry(shopType)?.value ?? '');
                                    setEditStoreNameI18n(storeNameI18n);
                                    setStoreInfoError('');
                                    setIsEditingStoreInfo(false);
                                }}
                            >
                                취소
                            </StyledCancelBtn>
                            <StyledSaveBtn type="button" onClick={handleSaveStoreInfo}>저장</StyledSaveBtn>
                        </StyledHeaderActions>
                    )}
                </StyledStoreCardHeader>
                {isEditingStoreInfo ? (
                    <>
                        <StyledStoreFieldGrid>
                            <StyledRangeInputWrap htmlFor="store-edit-name">
                                <span>매장 이름</span>
                                <StyledDateInput
                                    id="store-edit-name"
                                    type="text"
                                    value={editStoreName}
                                    onChange={(e) => {
                                        setEditStoreName(e.target.value);
                                        setStoreInfoError('');
                                    }}
                                    placeholder="매장 이름을 입력하세요"
                                />
                                <FieldError variant="inline">{storeInfoError}</FieldError>
                            </StyledRangeInputWrap>
                            {useOnlineBooking && (
                                <StyledAutoTranslateCell>
                                    {autoTranslate.supported === null ? null : autoTranslate.supported ? (
                                        <ButtonSquare type="button" aria-disabled={autoTranslate.busy} aria-label={`매장명 ${autoTranslate.busy ? '번역 중…' : '자동 번역'}`} aria-busy={autoTranslate.busy}
                                            onClick={() => autoTranslate.translate(editStoreName, setEditStoreNameI18n)}>
                                            {autoTranslate.busy ? '번역 중…' : '자동 번역'}
                                        </ButtonSquare>
                                    ) : <StyledAutoTranslateHint>{AUTO_TRANSLATE_UNSUPPORTED}</StyledAutoTranslateHint>}
                                </StyledAutoTranslateCell>
                            )}
                            {useOnlineBooking && ([['en', 'English'], ['ja', '日本語'], ['zh', '中文']] as const).map(([code, label]) => (
                                <StyledRangeInputWrap key={code} htmlFor={`store-edit-name-${code}`}>
                                    <span>매장명 {label}</span>
                                    <StyledDateInput
                                        id={`store-edit-name-${code}`}
                                        type="text"
                                        value={editStoreNameI18n?.[code] ?? ''}
                                        onChange={(e) => setEditStoreNameI18n((prev) => {
                                            const next = {...(prev ?? {})};
                                            if (e.target.value.trim()) next[code] = e.target.value; else delete next[code];
                                            return Object.keys(next).length > 0 ? next : null;
                                        })}
                                        placeholder={`고객 예약 페이지 표시 (${label})`}
                                    />
                                </StyledRangeInputWrap>
                            ))}
                            <StyledRangeInputWrap htmlFor="store-edit-industry">
                                <span>업종</span>
                                <StyledIndustrySelect
                                    id="store-edit-industry"
                                    value={editShopType}
                                    onChange={(e) => setEditShopType(e.target.value)}
                                >
                                    <option value="">선택 안 함</option>
                                    {industryGroups.map((g) => (
                                        <optgroup key={g.cat} label={CATEGORY_NAMES[g.cat]}>
                                            {g.items.map((s) => (
                                                <option key={s.value} value={s.value}>{s.emoji} {s.label}</option>
                                            ))}
                                        </optgroup>
                                    ))}
                                </StyledIndustrySelect>
                            </StyledRangeInputWrap>
                        </StyledStoreFieldGrid>
                    </>
                ) : (
                    <StyledStoreInfoRow>
                        <StyledStoreInfoName>{storeName || <StyledInfoPlaceholder>매장 이름 없음</StyledInfoPlaceholder>}</StyledStoreInfoName>
                        <StyledIndustryBadge>
                            {currentIndustry
                                ? `${currentIndustry.emoji} ${currentIndustry.label}`
                                : <StyledInfoPlaceholder>업종 미설정</StyledInfoPlaceholder>}
                        </StyledIndustryBadge>
                    </StyledStoreInfoRow>
                )}
            </StyledStoreCard>
            <StyledStoreCard>
                <StyledStoreCardHeader>
                    <StyledStoreCardTitle>영업시간</StyledStoreCardTitle>
                    {!isEditingBusinessHours ? (
                        <StyledEditBtn type="button" onClick={() => setIsEditingBusinessHours(true)}>수정</StyledEditBtn>
                    ) : (
                        <StyledHeaderActions>
                            <StyledCancelBtn
                                type="button"
                                onClick={() => {
                                    setBusinessHours(storeSettings.businessHours);
                                    setIsEditingBusinessHours(false);
                                }}
                            >
                                취소
                            </StyledCancelBtn>
                            <StyledSaveBtn type="button" onClick={handleSaveBusinessHours} disabled={!isBusinessHoursDirty}>저장</StyledSaveBtn>
                        </StyledHeaderActions>
                    )}
                </StyledStoreCardHeader>
                <StyledStoreFieldGrid>
                    <StyledRangeInputWrap htmlFor="store-bh-start">
                        <span>오픈</span>
                        <StyledDateInput
                            id="store-bh-start"
                            type="time"
                            value={businessHours.start}
                            disabled={!isEditingBusinessHours}
                            onChange={(e) => setBusinessHours((prev) => ({...prev, start: e.target.value}))}
                        />
                    </StyledRangeInputWrap>
                    <StyledRangeInputWrap htmlFor="store-bh-end">
                        <span>마감</span>
                        <StyledDateInput
                            id="store-bh-end"
                            type="time"
                            value={businessHours.end}
                            disabled={!isEditingBusinessHours}
                            onChange={(e) => setBusinessHours((prev) => ({...prev, end: e.target.value}))}
                        />
                    </StyledRangeInputWrap>
                </StyledStoreFieldGrid>
            </StyledStoreCard>

            <StyledStoreCard>
                <StyledStoreCardHeader>
                    <StyledStoreCardTitle>정기 휴무</StyledStoreCardTitle>
                    {!isEditingClosedWeekdays ? (
                        <StyledEditBtn type="button" onClick={() => setIsEditingClosedWeekdays(true)}>수정</StyledEditBtn>
                    ) : (
                        <StyledHeaderActions>
                            <StyledCancelBtn
                                type="button"
                                onClick={() => {
                                    setClosedWeekdays(storeSettings.closedWeekdays ?? []);
                                    setIsEditingClosedWeekdays(false);
                                }}
                            >
                                취소
                            </StyledCancelBtn>
                            <StyledSaveBtn type="button" onClick={handleSaveClosedWeekdays} disabled={!isClosedWeekdaysDirty}>저장</StyledSaveBtn>
                        </StyledHeaderActions>
                    )}
                </StyledStoreCardHeader>
                <StyledWeekdayHint>매주 쉬는 요일을 선택하면 고객 예약 페이지에서 해당 요일은 예약할 수 없습니다.</StyledWeekdayHint>
                <StyledWeekdayRow role="group" aria-label="정기 휴무 요일">
                    {WEEKDAY_LABELS.map((label, dayIndex) => {
                        const checked = sortedClosedWeekdays.includes(dayIndex);
                        return (
                            <StyledWeekdayChip
                                key={dayIndex}
                                htmlFor={`closed-weekday-${dayIndex}`}
                                className={`${checked ? 'is-on' : ''}${isEditingClosedWeekdays ? '' : ' is-readonly'}`}
                            >
                                <input
                                    id={`closed-weekday-${dayIndex}`}
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!isEditingClosedWeekdays}
                                    onChange={() => toggleClosedWeekday(dayIndex)}
                                />
                                <span>{label}</span>
                            </StyledWeekdayChip>
                        );
                    })}
                </StyledWeekdayRow>
                {sortedClosedWeekdays.length === 0 && !isEditingClosedWeekdays && (
                    <StyledEmpty>정기 휴무 없음</StyledEmpty>
                )}
            </StyledStoreCard>

            <StyledStoreCard>
                <StyledStoreCardHeader>
                    <StyledStoreCardTitle>휴업일</StyledStoreCardTitle>
                    {!isEditingClosedDates ? (
                        <StyledEditBtn type="button" onClick={() => setIsEditingClosedDates(true)}>수정</StyledEditBtn>
                    ) : (
                        <StyledHeaderActions>
                            <StyledCancelBtn
                                type="button"
                                onClick={() => {
                                    setClosedDates(storeSettings.closedDates);
                                    setClosedDateInput('');
                                    setClosedDateError('');
                                    setIsEditingClosedDates(false);
                                }}
                            >
                                취소
                            </StyledCancelBtn>
                            <StyledSaveBtn type="button" onClick={handleSaveClosedDates} disabled={!isClosedDatesDirty}>저장</StyledSaveBtn>
                        </StyledHeaderActions>
                    )}
                </StyledStoreCardHeader>
                {isEditingClosedDates && (
                    <>
                        <StyledClosedDateAddRow>
                            <StyledDateInput
                                id="store-closed-date"
                                type="date"
                                value={closedDateInput}
                                onChange={(e) => {
                                    setClosedDateInput(e.target.value);
                                    setClosedDateError('');
                                }}
                            />
                            <StyledSaveBtn type="button" onClick={handleAddClosedDate}>추가</StyledSaveBtn>
                        </StyledClosedDateAddRow>
                        <FieldError variant="inline">{closedDateError}</FieldError>
                    </>
                )}
                {closedDates.length === 0 ? (
                    <StyledEmpty>{EMPTY_TEXT}</StyledEmpty>
                ) : (
                    <StyledClosedDateList>
                        {closedDates.map((date) => (
                            <StyledClosedDateItem key={date}>
                                <span>{formatDateLabel(date)}</span>
                                {isEditingClosedDates && (
                                    <StyledDeleteBtn
                                        type="button"
                                        onClick={() => setClosedDates((prev) => prev.filter((item) => item !== date))}
                                    >
                                        삭제
                                    </StyledDeleteBtn>
                                )}
                            </StyledClosedDateItem>
                        ))}
                    </StyledClosedDateList>
                )}
            </StyledStoreCard>

            <StyledFeatureCard>
                <StyledStoreCardHeader>
                    <StyledStoreCardTitle>기능 사용</StyledStoreCardTitle>
                </StyledStoreCardHeader>
                <StyledFeatureList>
                    <StyledFeatureItem htmlFor="feature-point">
                        <StyledFeatureCheckbox
                            id="feature-point"
                            type="checkbox"
                            checked={usePointSystem}
                            onChange={(e) => {
                                updateStoreFeatures({usePointSystem: e.target.checked});
                                toast(e.target.checked ? '적립금 시스템을 켰습니다.' : '적립금 시스템을 껐습니다.');
                            }}
                        />
                        <StyledFeatureText>
                            <StyledFeatureName>적립금 시스템 사용</StyledFeatureName>
                            <StyledFeatureDesc>결제 시 적립·선불 충전(선불금) 기능. 켜면 설정 메뉴에 ‘적립금 관리’가 나타납니다.</StyledFeatureDesc>
                        </StyledFeatureText>
                    </StyledFeatureItem>
                    {/* 회원권·쿠폰·고객 예약은 서버가 있어야 동작한다(발급·차감 API, 공개 예약 페이지).
                        게스트에게 토글만 주면 켜도 쓸 수 없으니 아예 노출하지 않는다(앱과 같은 규칙).
                        이미 켜 둔 게스트의 값은 끄지 않고 감추기만 한다 — 로그인하면 그대로 돌아온다. */}
                    {!isGuest && <>
                    <StyledFeatureItem htmlFor="feature-membership">
                        <StyledFeatureCheckbox
                            id="feature-membership"
                            type="checkbox"
                            checked={useMembershipSystem}
                            onChange={(e) => {
                                updateStoreFeatures({useMembershipSystem: e.target.checked});
                                toast(e.target.checked ? '회원권 시스템을 켰습니다.' : '회원권 시스템을 껐습니다.');
                            }}
                        />
                        <StyledFeatureText>
                            <StyledFeatureName>회원권 시스템 사용</StyledFeatureName>
                            <StyledFeatureDesc>횟수·기간 회원권 발급·차감 기능. 켜면 설정 메뉴에 ‘회원권 관리’가 나타납니다.</StyledFeatureDesc>
                        </StyledFeatureText>
                    </StyledFeatureItem>
                    <StyledFeatureItem htmlFor="feature-coupon">
                        <StyledFeatureCheckbox
                            id="feature-coupon"
                            type="checkbox"
                            checked={useCouponSystem}
                            onChange={(e) => {
                                updateStoreFeatures({useCouponSystem: e.target.checked});
                                toast(e.target.checked ? '쿠폰 시스템을 켰습니다.' : '쿠폰 시스템을 껐습니다.');
                            }}
                        />
                        <StyledFeatureText>
                            <StyledFeatureName>쿠폰 시스템 사용</StyledFeatureName>
                            <StyledFeatureDesc>정액·정률 할인 쿠폰 발급 기능. 켜면 설정 메뉴에 ‘쿠폰 관리’가 나타납니다.</StyledFeatureDesc>
                        </StyledFeatureText>
                    </StyledFeatureItem>
                    <StyledFeatureItem htmlFor="feature-booking">
                        <StyledFeatureCheckbox
                            id="feature-booking"
                            type="checkbox"
                            checked={useOnlineBooking}
                            onChange={(e) => {
                                updateStoreFeatures({useOnlineBooking: e.target.checked});
                                toast(e.target.checked ? '고객 예약 서비스를 켰습니다.' : '고객 예약 서비스를 껐습니다.');
                            }}
                        />
                        <StyledFeatureText>
                            <StyledFeatureName>고객 예약 서비스 사용</StyledFeatureName>
                            <StyledFeatureDesc>고객이 직접 예약하는 공개 예약 페이지. 켜면 왼쪽 메뉴에 '고객 예약 설정'이 나타납니다.</StyledFeatureDesc>
                        </StyledFeatureText>
                    </StyledFeatureItem>
                    </>}
                </StyledFeatureList>
                {isGuest && (
                    <StyledFeatureGuestNote>
                        게스트 모드에선 적립금만 사용할 수 있습니다. 회원권·쿠폰·고객 예약 서비스는 로그인 후 켤 수 있습니다.
                    </StyledFeatureGuestNote>
                )}
            </StyledFeatureCard>
        </StyledStoreSection>
    );
};



const StyledStoreSection = styled.div`
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;

    /* PC: PageHero만 전체 폭. 매장정보+영업시간 / 정기휴무+휴업일이 각각 한 줄 2열로 나란히. */
    > :first-child { grid-column: 1 / -1; }

    @media (max-width: 640px) {
        grid-template-columns: 1fr;
    }
`;

const StyledStoreInfoRow = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
`;

const StyledStoreInfoName = styled.strong`
    font-size: var(--large-font);
    font-weight: 600;
    color: var(--black-color);
`;

const StyledInfoPlaceholder = styled.span`
    font-size: var(--medium-font);
    font-weight: 400;
    color: var(--dark-gray-color2);
`;

const StyledIndustrySelect = styled(StyledFieldSelect)``;

const StyledIndustryBadge = styled.span`
    font-size: var(--medium-font);
    color: var(--dark-gray-color);
    background: var(--gray-color2);
    padding: 3px 10px;
    border-radius: var(--chip-radius);
`;

const StyledStoreCard = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 8px;
    ${cardSurfaceStyle};
`;

const StyledFeatureCard = styled(StyledStoreCard)`
    grid-column: 1 / -1;
`;

const StyledFeatureList = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
`;

const StyledFeatureItem = styled.label`
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 4px;
    cursor: pointer;

    & + & {
        border-top: 1px solid var(--black-color-10);
    }
`;

const StyledFeatureCheckbox = styled.input`
    width: 16px;
    height: 16px;
    margin-top: 2px;
    flex-shrink: 0;
    cursor: pointer;
`;

const StyledFeatureText = styled.span`
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

const StyledFeatureName = styled.strong`
    font-size: var(--font);
    font-weight: 600;
    color: var(--black-color);
`;

const StyledFeatureDesc = styled.em`
    font-style: normal;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
    line-height: 1.5;
`;

// 게스트에게 감춘 토글이 "왜 없는지"를 알려주는 안내. 없으면 적립금 하나만 덩그러니 남는다.
const StyledFeatureGuestNote = styled.p`
    margin: 10px 0 0;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
    line-height: 1.5;
`;

const StyledStoreCardHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
`;

const StyledStoreCardTitle = styled.strong`
    font-size: var(--large-font);
    font-weight: 700;
    color: var(--dark-gray-color);
`;

const StyledStoreFieldGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;

    @media (max-width: 640px) {
        grid-template-columns: 1fr;
    }
`;

const StyledClosedDateAddRow = styled.div`
    display: flex;
    gap: 8px;

    @media (max-width: 640px) {
        flex-direction: column;
    }
`;

const StyledClosedDateList = styled.div`
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--black-color-10);
`;

const StyledClosedDateItem = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 0;
    border-bottom: 1px solid var(--black-color-10);
    font-size: var(--medium-font);
    color: var(--dark-gray-color);
`;

const StyledWeekdayHint = styled.em`
    font-style: normal;
    font-size: var(--small-font);
    color: var(--dark-gray-color2);
    line-height: 1.5;
`;

/* 요일 7개를 항상 한 줄에 균등 노출(카드가 2열 그리드라 좁아도 줄바꿈 없음) */
const StyledWeekdayRow = styled.div`
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
`;

const StyledWeekdayChip = styled.label`
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    padding: 5px 2px;
    border: 1px solid var(--light-gray-color);
    border-radius: var(--chip-radius);
    background: var(--surface-color);
    color: var(--black-color);
    font-size: var(--small-font);
    font-weight: 600;
    cursor: pointer;

    /* 네이티브 체크박스는 시각적으로 숨기되 접근성 유지(라벨 클릭·키보드 토글 동작) */
    input {
        position: absolute;
        width: 1px;
        height: 1px;
        opacity: 0;
        pointer-events: none;
    }

    &.is-on {
        border-color: var(--brand-fill);
        background: var(--brand-fill);
        color: var(--white-color);
    }

    &.is-readonly {
        cursor: default;
    }
`;

const StyledRangeInputWrap = styled.label`
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--xsmall-font);
    color: var(--dark-gray-color2);
`;

// 매장명 옆 칸: 버튼(또는 미지원 안내)을 입력칸 아래쪽에 맞춘다. 매장명 오류 줄이 뜨면 그 줄에 맞춰 조금 내려간다(드묾).
const StyledAutoTranslateCell = styled.div`
    display: flex;
    align-items: flex-end;
    min-width: 0;
`;

const StyledAutoTranslateHint = styled.p`
    margin: 0;
    font-size: var(--xsmall-font);
    color: var(--dark-gray-color2);
`;

const StyledDateInput = styled.input`
    width: 100%;
    appearance: none;
    ${formControlStyle};
    padding: 0 8px;
`;


