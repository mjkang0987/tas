import type {NextApiRequest, NextApiResponse} from 'next';

import {Prisma} from '../../client/prisma/generated/prisma/client';

import {prisma} from '../db/prisma';
import {getApiSession, requireRole} from '../auth/api-session';
import {isNaverBookingEnabledStore} from '../naver-access';
import {dbStoreToFrontend, parseI18nText} from '../db/mappers';
import type {StoreSettings, BookingSettings} from '../../client/features/store-settings/model';
import {DEFAULT_STORE_SETTINGS, DEFAULT_BOOKING_SETTINGS, isValidBookingSlug, parseBookableServiceNames, sanitizeClosedWeekdays} from '../../client/features/store-settings/model';
import {sanitizeShopType} from '../../client/features/store-settings/labels';
import {parseMessageTemplates, type MessageTemplates} from '../../client/features/messages/template';
import {DEFAULT_NOTICE_ALERTS, isValidNoticeAlerts, parseNoticeAlerts, type NoticeAlerts} from '../../client/features/messages/remindList';

function isValidTime(value: unknown): value is string {
    return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    const session = await getApiSession(req, res);

    if (req.method === 'GET') {
        if (!requireRole(session, 'staff', res)) return;

        // 영문 매장명(슬러그) 중복 확인 — 설정 화면의 "중복 확인" 버튼용
        const checkSlug = typeof req.query.checkSlug === 'string' ? req.query.checkSlug : null;
        if (checkSlug !== null) {
            const normalized = checkSlug.trim().toLowerCase();
            if (!isValidBookingSlug(normalized)) {
                return res.status(200).json({available: false, reason: 'format'});
            }
            try {
                const existing = await prisma.store.findUnique({where: {bookingSlug: normalized}, select: {id: true}});
                const available = !existing || existing.id === session.storeId;
                return res.status(200).json({available});
            } catch {
                // 마이그레이션 미적용 등 — 확인 불가
                return res.status(200).json({available: true, reason: 'unverified'});
            }
        }

        const basePart = Promise.all([
            prisma.store.findUnique({where: {id: session.storeId}, select: {name: true, nameI18nJson: true, shopType: true, usePointSystem: true, useMembershipSystem: true, useCouponSystem: true}}),
            prisma.storeBusinessHour.findMany({where: {storeId: session.storeId}, orderBy: {dayIndex: 'asc'}}),
            prisma.storeClosedDate.findMany({where: {storeId: session.storeId}}),
            prisma.storePointSettings.findUnique({where: {storeId: session.storeId}}),
        ]);

        // 온라인 예약 필드는 마이그레이션(0008) 이전이면 컬럼/테이블이 없어 조회가 실패할 수 있다.
        // 별도로 분리 조회하고 실패 시 기본값으로 폴백해, 마이그레이션 순서와 무관하게 앱이 500 없이 부팅되게 한다.
        // 아래 세 조회는 서로 기다릴 필요가 없어 위 조회와 함께 보낸다(예전엔 차례로 기다려 왕복이 3번 더 들었다).
        const bookingPart = (async () => {
            try {
                const [bookingStore, bs] = await Promise.all([
                    prisma.store.findUnique({where: {id: session.storeId}, select: {useOnlineBooking: true, bookingSlug: true}}),
                    prisma.storeBookingSettings.findUnique({where: {storeId: session.storeId}}),
                ]);
                const bookingSettings: BookingSettings = bs ? {
                    slotIntervalMin: bs.slotIntervalMin,
                    minLeadMinutes: bs.minLeadMinutes,
                    maxAdvanceDays: bs.maxAdvanceDays,
                    allowAssigneeChoice: bs.allowAssigneeChoice,
                    contactTel: bs.contactTel,
                    noticeText: bs.noticeText,
                    noticeI18n: parseI18nText(bs.noticeI18nJson),
                    doneText: bs.doneText,
                    doneI18n: parseI18nText(bs.doneI18nJson),
                    confirmText: bs.confirmText,
                    confirmI18n: parseI18nText(bs.confirmI18nJson),
                    cancelText: bs.cancelText,
                    cancelI18n: parseI18nText(bs.cancelI18nJson),
                    bookableServiceNames: parseBookableServiceNames(bs.bookableServiceIdsJson),
                } : DEFAULT_BOOKING_SETTINGS;
                return {useOnlineBooking: bookingStore?.useOnlineBooking ?? false, bookingSlug: bookingStore?.bookingSlug ?? null, bookingSettings};
            } catch {
                // 마이그레이션 미적용 등 — 기본값 유지 (앱 부팅 보장)
                return {useOnlineBooking: false, bookingSlug: null as string | null, bookingSettings: DEFAULT_BOOKING_SETTINGS};
            }
        })();

        // 안내 메시지 문구 틀 — 0027 이전이면 컬럼이 없다. 따로 읽고 실패하면 기본 문구(빈 값)로 부팅.
        const templatesPart = prisma.store.findUnique({where: {id: session.storeId}, select: {messageTemplatesJson: true}})
            .then((row): MessageTemplates => parseMessageTemplates(row?.messageTemplatesJson))
            .catch((): MessageTemplates => ({})); // 마이그레이션 미적용 — 기본 문구

        // 전날·당일 아침 안내 알림 — 0030 이전이면 컬럼이 없다. 따로 읽고 실패하면 처음 값으로 부팅.
        const alertsPart = prisma.store.findUnique({where: {id: session.storeId}, select: {noticeAlertsJson: true}})
            .then((row): NoticeAlerts => parseNoticeAlerts(row?.noticeAlertsJson))
            .catch((): NoticeAlerts => DEFAULT_NOTICE_ALERTS);

        // 네이버예약 연동 노출 여부. 판별은 서버에만 두고 클라이언트엔 결과(boolean)만 내려,
        // 메뉴·페이지·동기화 훅이 같은 값을 본다.
        const [[store, businessHours, closedDates, pointSettings], {useOnlineBooking, bookingSlug, bookingSettings}, messageTemplates, naverBookingEnabled, noticeAlerts] = await Promise.all([
            basePart,
            bookingPart,
            templatesPart,
            isNaverBookingEnabledStore(session.storeId),
            alertsPart,
        ]);

        const result = dbStoreToFrontend({businessHours, closedDates, pointSettings});
        return res.status(200).json({
            ...result,
            storeName: store?.name ?? '',
            storeNameI18n: parseI18nText(store?.nameI18nJson),
            shopType: store?.shopType ?? null,
            usePointSystem: store?.usePointSystem ?? false,
            useMembershipSystem: store?.useMembershipSystem ?? false,
            useCouponSystem: store?.useCouponSystem ?? false,
            useOnlineBooking,
            bookingSlug,
            bookingSettings,
            naverBookingEnabled,
            messageTemplates,
            noticeAlerts,
        });
    }

    if (req.method === 'PUT') {
        if (!requireRole(session, 'owner', res)) return;

        const {businessHours, closedDates, closedWeekdays, pointSettings} = req.body as StoreSettings;

        if (
            typeof businessHours !== 'object' ||
            businessHours === null ||
            !isValidTime(businessHours.start) ||
            !isValidTime(businessHours.end)
        ) {
            return res.status(400).json({error: 'Invalid businessHours payload'});
        }

        if (!Array.isArray(closedDates) || closedDates.some((date) => typeof date !== 'string')) {
            return res.status(400).json({error: 'Invalid closedDates payload'});
        }

        // 정기 휴무 요일(0~6). 미전송(구클라)은 빈 배열 = 전 요일 영업(현행 유지).
        const nextClosedWeekdays = sanitizeClosedWeekdays(closedWeekdays);

        const nextPointSettings = pointSettings ?? DEFAULT_STORE_SETTINGS.pointSettings;
        const isValidPointMode = typeof nextPointSettings.enableServiceRate === 'boolean'
            && typeof nextPointSettings.enableRecharge === 'boolean';
        const isValidServiceRate = typeof nextPointSettings.serviceRate === 'number' && nextPointSettings.serviceRate >= 0;
        const isValidRechargeRules = Array.isArray(nextPointSettings.rechargeRules)
            && nextPointSettings.rechargeRules.every((rule) => (
                typeof rule?.baseAmount === 'number'
                && rule.baseAmount >= 0
                && typeof rule?.bonusAmount === 'number'
                && rule.bonusAmount >= 0
            ));

        if (!isValidPointMode || !isValidServiceRate || !isValidRechargeRules) {
            return res.status(400).json({error: 'Invalid pointSettings payload'});
        }

        const weekdays = Array.from({length: 7}, (_, i) => i);

        await prisma.$transaction([
            ...weekdays.map((dayIndex) => {
                const enabled = !nextClosedWeekdays.includes(dayIndex);
                return prisma.storeBusinessHour.upsert({
                    where: {storeId_dayIndex: {storeId: session.storeId, dayIndex}},
                    update: {openTime: businessHours.start, closeTime: businessHours.end, enabled},
                    create: {storeId: session.storeId, dayIndex, openTime: businessHours.start, closeTime: businessHours.end, enabled},
                });
            }),
            prisma.storeClosedDate.deleteMany({where: {storeId: session.storeId}}),
            ...(closedDates.length > 0
                ? [prisma.storeClosedDate.createMany({
                    data: closedDates.map((date) => ({
                        storeId: session.storeId,
                        date: new Date(`${date}T00:00:00`),
                    })),
                })]
                : []),
            prisma.storePointSettings.upsert({
                where: {storeId: session.storeId},
                update: {
                    enableServiceRate: nextPointSettings.enableServiceRate,
                    enableRecharge: nextPointSettings.enableRecharge,
                    serviceRate: nextPointSettings.serviceRate,
                    rechargeRulesJson: nextPointSettings.rechargeRules as unknown as any[],
                },
                create: {
                    storeId: session.storeId,
                    enableServiceRate: nextPointSettings.enableServiceRate,
                    enableRecharge: nextPointSettings.enableRecharge,
                    serviceRate: nextPointSettings.serviceRate,
                    rechargeRulesJson: nextPointSettings.rechargeRules as unknown as any[],
                },
            }),
        ]);

        const nextData: StoreSettings = {businessHours, closedDates, closedWeekdays: nextClosedWeekdays, pointSettings: nextPointSettings};
        return res.status(200).json(nextData);
    }

    if (req.method === 'PATCH') {
        if (!requireRole(session, 'owner', res)) return;

        const {storeName, storeNameI18n, shopType, usePointSystem, useMembershipSystem, useCouponSystem, useOnlineBooking, bookingSlug, bookingSettings, messageTemplates, noticeAlerts} = req.body as {
            storeName?: unknown; storeNameI18n?: unknown; shopType?: unknown; usePointSystem?: unknown; useMembershipSystem?: unknown; useCouponSystem?: unknown;
            useOnlineBooking?: unknown; bookingSlug?: unknown; bookingSettings?: unknown; messageTemplates?: unknown;
            noticeAlerts?: unknown;
        };

        if (storeName !== undefined && (typeof storeName !== 'string' || !storeName.trim())) {
            return res.status(400).json({error: 'Invalid storeName'});
        }
        // 매장명 번역: 객체(정규화는 parseI18nText가 담당) 또는 null만. 형식만 방어.
        if (storeNameI18n !== undefined && storeNameI18n !== null && (typeof storeNameI18n !== 'object' || Array.isArray(storeNameI18n))) {
            return res.status(400).json({error: 'Invalid storeNameI18n'});
        }
        if (shopType !== undefined && shopType !== null && typeof shopType !== 'string') {
            return res.status(400).json({error: 'Invalid shopType'});
        }
        if (usePointSystem !== undefined && typeof usePointSystem !== 'boolean') {
            return res.status(400).json({error: 'Invalid usePointSystem'});
        }
        if (useMembershipSystem !== undefined && typeof useMembershipSystem !== 'boolean') {
            return res.status(400).json({error: 'Invalid useMembershipSystem'});
        }
        if (useCouponSystem !== undefined && typeof useCouponSystem !== 'boolean') {
            return res.status(400).json({error: 'Invalid useCouponSystem'});
        }
        if (useOnlineBooking !== undefined && typeof useOnlineBooking !== 'boolean') {
            return res.status(400).json({error: 'Invalid useOnlineBooking'});
        }
        // 안내 메시지 문구 틀: 객체, 값은 문자열만(정리는 parseMessageTemplates — 길이·빈 값·기본 문구와 같은 것 제외).
        // 잘못된 값을 조용히 버리면 통째로 덮어써 저장된 문구가 지워진다 — 400 으로 막는다.
        if (messageTemplates !== undefined && (messageTemplates === null || typeof messageTemplates !== 'object' || Array.isArray(messageTemplates)
            || Object.values(messageTemplates as Record<string, unknown>).some((v) => typeof v !== 'string'))) {
            return res.status(400).json({error: 'Invalid messageTemplates'});
        }
        const nextMessageTemplates = messageTemplates === undefined ? undefined : parseMessageTemplates(messageTemplates);
        // 안내 알림: 두 칸(전날·당일 아침) 모두 {enabled, time:'HH:MM'} 이어야 한다(통째로 덮어쓴다)
        if (noticeAlerts !== undefined && !isValidNoticeAlerts(noticeAlerts)) {
            return res.status(400).json({error: 'Invalid noticeAlerts'});
        }
        const nextNoticeAlerts = noticeAlerts === undefined ? undefined : parseNoticeAlerts(noticeAlerts);
        // 슬러그: null(해제) 또는 유효 형식 문자열만
        let normalizedSlug: string | null | undefined;
        if (bookingSlug !== undefined) {
            if (bookingSlug === null || bookingSlug === '') {
                normalizedSlug = null;
            } else if (typeof bookingSlug === 'string' && isValidBookingSlug(bookingSlug.toLowerCase())) {
                normalizedSlug = bookingSlug.toLowerCase();
            } else {
                return res.status(400).json({error: 'Invalid bookingSlug', reason: 'format'});
            }
        }
        // 예약 규칙 검증
        let nextBooking: BookingSettings | undefined;
        if (bookingSettings !== undefined) {
            const b = bookingSettings as Partial<BookingSettings>;
            const okInt = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
            const okServiceNames = b.bookableServiceNames === undefined
                || b.bookableServiceNames === null
                || (Array.isArray(b.bookableServiceNames) && b.bookableServiceNames.every((n) => typeof n === 'string'));
            // 텍스트 필드는 문자열이거나 null/미지정만 허용.
            const okText = (v: unknown) => v === null || v === undefined || typeof v === 'string';
            if (
                !okInt(b.slotIntervalMin, 5, 240)
                || !okInt(b.minLeadMinutes, 0, 43200)
                || !okInt(b.maxAdvanceDays, 1, 365)
                || typeof b.allowAssigneeChoice !== 'boolean'
                || !okText(b.noticeText)
                || !okText(b.doneText) || !okText(b.confirmText) || !okText(b.cancelText)
                || !okText(b.contactTel)
                || !okServiceNames
            ) {
                return res.status(400).json({error: 'Invalid bookingSettings'});
            }

            // 매장 연락처 — 고객이 개인정보 열람·삭제를 요구할 창구라 온라인 예약 사용 시 필수.
            // 정책 문서와 예약 페이지가 이 번호를 노출하므로, 비어 있으면 "매장에 연락하세요"가 공허해진다.
            //
            // 고객 tel과 달리 정규화하지 않고 **오너가 입력한 그대로** 저장한다. 매칭·중복검사에 쓰지 않는
            // 표시 전용 값이고, 매장 번호는 지역번호(02-1234-5678)·대표번호(1588-0000)처럼 자릿수 규칙이
            // 제각각이라 휴대폰용 formatTel(3-4-4)로 재조립하면 02 번호가 021-234-5678 로 깨진다.
            const contactTel = typeof b.contactTel === 'string' ? b.contactTel.trim() : '';
            if (contactTel && !/^[0-9+\-()\s]{8,20}$/.test(contactTel)) {
                return res.status(400).json({error: 'Invalid contactTel', reason: 'format'});
            }
            // 이번 요청 후의 온라인예약 상태로 판정(요청에 없으면 현재 값 유지).
            const bookingWillBeOn = useOnlineBooking !== undefined
                ? useOnlineBooking === true
                : (await prisma.store.findUnique({where: {id: session.storeId}, select: {useOnlineBooking: true}}))?.useOnlineBooking === true;
            if (bookingWillBeOn && !contactTel) {
                return res.status(400).json({error: 'contactTel required', reason: 'required'});
            }
            nextBooking = {
                slotIntervalMin: b.slotIntervalMin!,
                minLeadMinutes: b.minLeadMinutes!,
                maxAdvanceDays: b.maxAdvanceDays!,
                allowAssigneeChoice: b.allowAssigneeChoice,
                contactTel: contactTel || null,
                noticeText: (b.noticeText ?? null) as string | null,
                noticeI18n: parseI18nText(b.noticeI18n),
                doneText: (b.doneText ?? null) as string | null,
                doneI18n: parseI18nText(b.doneI18n),
                confirmText: (b.confirmText ?? null) as string | null,
                confirmI18n: parseI18nText(b.confirmI18n),
                cancelText: (b.cancelText ?? null) as string | null,
                cancelI18n: parseI18nText(b.cancelI18n),
                bookableServiceNames: (b.bookableServiceNames ?? null) as string[] | null,
            };
        }

        try {
            await prisma.store.update({
                where: {id: session.storeId},
                data: {
                    ...(storeName !== undefined && {name: (storeName as string).trim()}),
                    ...(storeNameI18n !== undefined && {nameI18nJson: parseI18nText(storeNameI18n) ?? Prisma.JsonNull}),
                    ...(shopType !== undefined && {shopType: sanitizeShopType(shopType)}),
                    ...(usePointSystem !== undefined && {usePointSystem: usePointSystem as boolean}),
                    ...(useMembershipSystem !== undefined && {useMembershipSystem: useMembershipSystem as boolean}),
                    ...(useCouponSystem !== undefined && {useCouponSystem: useCouponSystem as boolean}),
                    ...(useOnlineBooking !== undefined && {useOnlineBooking: useOnlineBooking as boolean}),
                    ...(normalizedSlug !== undefined && {bookingSlug: normalizedSlug}),
                    ...(nextMessageTemplates !== undefined && {
                        messageTemplatesJson: Object.keys(nextMessageTemplates).length > 0 ? nextMessageTemplates : Prisma.JsonNull,
                    }),
                    ...(nextNoticeAlerts !== undefined && {noticeAlertsJson: {eve: {...nextNoticeAlerts.eve}, morning: {...nextNoticeAlerts.morning}}}),
                },
            });
        } catch (e) {
            // 슬러그 unique 충돌
            if (e && typeof e === 'object' && 'code' in e && (e as {code?: string}).code === 'P2002') {
                return res.status(409).json({error: 'bookingSlug already taken', reason: 'duplicate'});
            }
            throw e;
        }

        if (nextBooking !== undefined) {
            // BookingSettings.bookableServiceNames ↔ bookableServiceIdsJson, *I18n ↔ *I18nJson 으로 매핑.
            const {bookableServiceNames, noticeI18n, doneI18n, confirmI18n, cancelI18n, ...rules} = nextBooking;
            const bookingData = {
                ...rules,
                bookableServiceIdsJson: bookableServiceNames ?? [],
                noticeI18nJson: noticeI18n ?? Prisma.JsonNull,
                doneI18nJson: doneI18n ?? Prisma.JsonNull,
                confirmI18nJson: confirmI18n ?? Prisma.JsonNull,
                cancelI18nJson: cancelI18n ?? Prisma.JsonNull,
            };
            await prisma.storeBookingSettings.upsert({
                where: {storeId: session.storeId},
                update: bookingData,
                create: {storeId: session.storeId, ...bookingData},
            });
        }

        return res.status(200).json({
            storeName: storeName ?? undefined,
            shopType: shopType ?? undefined,
            usePointSystem: usePointSystem ?? undefined,
            useMembershipSystem: useMembershipSystem ?? undefined,
            useCouponSystem: useCouponSystem ?? undefined,
            useOnlineBooking: useOnlineBooking ?? undefined,
            bookingSlug: normalizedSlug,
            bookingSettings: nextBooking,
            messageTemplates: nextMessageTemplates,
            noticeAlerts: nextNoticeAlerts,
        });
    }

    res.setHeader('Allow', ['GET', 'PUT', 'PATCH']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
}
