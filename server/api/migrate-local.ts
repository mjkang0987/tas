import type {NextApiRequest, NextApiResponse} from 'next';

import {Prisma} from '../../client/prisma/generated/prisma/client';
import {prisma} from '../db/prisma';
import {getApiSession} from '../auth/api-session';
import {notifySlackOpsError} from '../notify/slack';
import {frontendReservationStatusToDb, frontendPaymentMethodToDb, frontendChannelToDb} from '../db/mappers';
import type {Assignee} from '../../client/features/assignees/model';
import type {Customer} from '../../client/features/customers/model';
import {normalizeTel} from '../../client/features/customers/model';
import type {Reservation} from '../../client/features/reservations/model';
import type {ServiceItem} from '../../client/features/services/model';
import {sanitizeShopType} from '../../client/features/store-settings/labels';
import {parseMessageTemplates} from '../../client/features/messages/template';
import {parseNoticeSent} from '../../client/features/messages/noticeSent';
import {isValidNoticeAlerts, parseNoticeAlerts} from '../../client/features/messages/remindList';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', ['POST']);
        return res.status(405).end();
    }

    const session = await getApiSession(req, res);
    if (!session?.storeId) return res.status(401).json({error: '인증 필요'});
    if (session.role !== 'owner') return res.status(403).json({error: '권한 없음'});

    const {shopName, shopType, services, assignees, customers, reservations, messageTemplates, noticeAlerts, confirm = false} = req.body ?? {};

    const storeId = session.storeId;

    const [assigneeCount, serviceCount] = await Promise.all([
        prisma.assignee.count({where: {storeId}}),
        prisma.service.count({where: {storeId}}),
    ]);
    const hasExistingData = assigneeCount > 0 || serviceCount > 0;

    if (hasExistingData && !confirm) {
        const store = await prisma.store.findUnique({where: {id: storeId}, select: {name: true}});
        return res.status(409).json({
            error: '이미 설정된 매장입니다.',
            code: 'ALREADY_SETUP',
            storeName: store?.name ?? '',
        });
    }

    const name = typeof shopName === 'string' ? shopName.trim() : '';
    const type = sanitizeShopType(shopType);
    const servicesList: ServiceItem[] = Array.isArray(services) ? services : [];
    const assigneesList: Assignee[] = Array.isArray(assignees) && assignees.length > 0
        ? assignees
        : [{id: 1, name: '원장', color: undefined, schedule: []}];
    const customersList: Customer[] = Array.isArray(customers) ? customers : [];
    const reservationsList: Reservation[] = Array.isArray(reservations) ? reservations : [];
    const guestTemplates = parseMessageTemplates(messageTemplates);
    const hasGuestTemplates = Object.keys(guestTemplates).length > 0;
    const guestAlerts = isValidNoticeAlerts(noticeAlerts) ? parseNoticeAlerts(noticeAlerts) : null;

    const newAssigneeLegacyIds: number[] = [];

    try {
        await prisma.$transaction(async (tx) => {
            // 문구 틀은 매장이 이미 고친 종류를 덮지 않고, 비어 있는 종류만 게스트 것으로 채운다
            // (담당자·서비스가 없어 '빈 매장'으로 보는 매장도 설정에서 문구만 고쳤을 수 있다)
            if (hasGuestTemplates) {
                const row = await tx.store.findUnique({where: {id: storeId}, select: {messageTemplatesJson: true}});
                await tx.store.update({
                    where: {id: storeId},
                    data: {messageTemplatesJson: {...guestTemplates, ...parseMessageTemplates(row?.messageTemplatesJson)}},
                });
            }

            // 안내 알림 설정도 같은 원칙: 매장에 저장된 값(NULL 아님)이 있으면 두고, 없을 때만 게스트 값으로 채운다
            if (guestAlerts) {
                await tx.store.updateMany({
                    where: {id: storeId, noticeAlertsJson: {equals: Prisma.DbNull}},
                    data: {noticeAlertsJson: {eve: {...guestAlerts.eve}, morning: {...guestAlerts.morning}}},
                });
            }

            if (!hasExistingData) {
                // 빈 매장: 처음부터 생성. 이름이 없어도(건너뛴 게스트) onboarded는 표시한다.
                await tx.store.update({
                    where: {id: storeId},
                    data: {
                        onboarded: true,
                        ...(name ? {name, shopType: type} : {}),
                    },
                });

                if (servicesList.length > 0) {
                    await tx.service.createMany({
                        data: servicesList.map((s) => ({
                            storeId,
                            name: String(s.name ?? '').trim(),
                            category: String(s.category ?? '').trim(),
                            duration: Number(s.durationMinutes) || 0,
                            price: Number(s.price) || 0,
                        })).filter((s) => s.name && s.category),
                        skipDuplicates: true,
                    });
                }

                // 담당자 생성 (legacyId = 순번)
                const assigneeCuidMap = new Map<number, string>();
                await tx.assignee.deleteMany({where: {storeId}});
                for (let i = 0; i < assigneesList.length; i++) {
                    const d = assigneesList[i];
                    const legacyId = i + 1;
                    const created = await tx.assignee.create({
                        data: {
                            storeId,
                            legacyId,
                            name: String(d.name ?? '').trim() || '원장',
                            status: 'active',
                            color: d.color ?? null,
                        },
                    });
                    assigneeCuidMap.set(d.id, created.id);
                }

                // 고객 생성
                const customerCuidMap = new Map<number, string>();
                for (let i = 0; i < customersList.length; i++) {
                    const c = customersList[i];
                    const created = await tx.customer.create({
                        data: {
                            storeId,
                            legacyId: i + 1,
                            name: c.name,
                            tel: normalizeTel(c.tel ?? ''),
                            points: c.points ?? 0,
                            firstVisitDate: c.firstVisitDate ? new Date(`${c.firstVisitDate}T00:00:00`) : null,
                        },
                    });
                    customerCuidMap.set(c.id, created.id);
                }

                // 예약 생성
                for (let i = 0; i < reservationsList.length; i++) {
                    const r = reservationsList[i];
                    const customerCuid = customerCuidMap.get(r.customerId);
                    if (!customerCuid) continue;

                    const assigneeCuid = r.assigneeId != null ? (assigneeCuidMap.get(r.assigneeId) ?? null) : null;
                    const paymentEntries = (r.paymentEntries ?? []).map((e) => ({
                        method: frontendPaymentMethodToDb(e.method),
                        amount: e.amount,
                    }));

                    await tx.reservation.create({
                        data: {
                            storeId,
                            legacyId: i + 1,
                            customerId: customerCuid,
                            assigneeId: assigneeCuid,
                            date: new Date(`${r.date}T00:00:00`),
                            startTime: r.startTime,
                            endTime: r.endTime,
                            serviceSummary: r.service,
                            status: frontendReservationStatusToDb(r.status),
                            price: r.price ?? 0,
                            memo: r.memo ?? null,
                            paymentCompleted: r.paymentCompleted ?? false,
                            pointEarned: r.pointEarned ?? 0,
                            ...(r.channel && {channel: frontendChannelToDb(r.channel)}),
                            // 게스트로 남긴 안내 보냄 표시도 옮긴다(손님에게 같은 안내를 또 보내지 않게)
                            noticeSentJson: parseNoticeSent(r.noticeSent),
                            ...(paymentEntries.length > 0 && {
                                paymentEntries: {createMany: {data: paymentEntries}},
                            }),
                        },
                    });
                }
            } else {
                // 기존 매장 (confirm=true): legacyId remap 후 append
                const [maxAssigneeRow, maxCustomerRow, maxReservationRow] = await Promise.all([
                    tx.assignee.findFirst({where: {storeId}, orderBy: {legacyId: {sort: 'desc', nulls: 'last'}}, select: {legacyId: true}}),
                    tx.customer.findFirst({where: {storeId}, orderBy: {legacyId: {sort: 'desc', nulls: 'last'}}, select: {legacyId: true}}),
                    tx.reservation.findFirst({where: {storeId}, orderBy: {legacyId: {sort: 'desc', nulls: 'last'}}, select: {legacyId: true}}),
                ]);

                let nextAssigneeLegacyId = (maxAssigneeRow?.legacyId ?? 0) + 1;
                let nextCustomerLegacyId = (maxCustomerRow?.legacyId ?? 0) + 1;
                let nextReservationLegacyId = (maxReservationRow?.legacyId ?? 0) + 1;

                const assigneeCuidMap = new Map<number, string>();
                for (const d of assigneesList) {
                    const legacyId = nextAssigneeLegacyId++;
                    const created = await tx.assignee.create({
                        data: {
                            storeId,
                            legacyId,
                            name: String(d.name ?? '').trim() || '원장',
                            status: 'active',
                            color: d.color ?? null,
                        },
                    });
                    assigneeCuidMap.set(d.id, created.id);
                    newAssigneeLegacyIds.push(legacyId);
                }

                const customerCuidMap = new Map<number, string>();
                for (const c of customersList) {
                    const created = await tx.customer.create({
                        data: {
                            storeId,
                            legacyId: nextCustomerLegacyId++,
                            name: c.name,
                            tel: normalizeTel(c.tel ?? ''),
                            points: c.points ?? 0,
                            firstVisitDate: c.firstVisitDate ? new Date(`${c.firstVisitDate}T00:00:00`) : null,
                        },
                    });
                    customerCuidMap.set(c.id, created.id);
                }

                for (const r of reservationsList) {
                    const customerCuid = customerCuidMap.get(r.customerId);
                    if (!customerCuid) continue;

                    const assigneeCuid = r.assigneeId != null ? (assigneeCuidMap.get(r.assigneeId) ?? null) : null;
                    const paymentEntries = (r.paymentEntries ?? []).map((e) => ({
                        method: frontendPaymentMethodToDb(e.method),
                        amount: e.amount,
                    }));

                    await tx.reservation.create({
                        data: {
                            storeId,
                            legacyId: nextReservationLegacyId++,
                            customerId: customerCuid,
                            assigneeId: assigneeCuid,
                            date: new Date(`${r.date}T00:00:00`),
                            startTime: r.startTime,
                            endTime: r.endTime,
                            serviceSummary: r.service,
                            status: frontendReservationStatusToDb(r.status),
                            price: r.price ?? 0,
                            memo: r.memo ?? null,
                            paymentCompleted: r.paymentCompleted ?? false,
                            pointEarned: r.pointEarned ?? 0,
                            ...(r.channel && {channel: frontendChannelToDb(r.channel)}),
                            // 게스트로 남긴 안내 보냄 표시도 옮긴다(손님에게 같은 안내를 또 보내지 않게)
                            noticeSentJson: parseNoticeSent(r.noticeSent),
                            ...(paymentEntries.length > 0 && {
                                paymentEntries: {createMany: {data: paymentEntries}},
                            }),
                        },
                    });
                }
            }
        });

        return res.json({
            ok: true,
            status: hasExistingData ? 'merged' : 'created',
            newAssigneeLegacyIds,
        });
    } catch (error) {
        console.error('[migrate-local] 마이그레이션 실패:', error);
        await notifySlackOpsError('POST /api/migrate-local', error);
        return res.status(500).json({error: '마이그레이션에 실패했습니다.'});
    }
}
