import {useCallback, useEffect, useRef, useState} from 'react';

import {useSession} from 'next-auth/react';

import {useCalendarStore} from '../store/calendarStore';
import {useToastStore} from '../store/toastStore';
import {fetchGmailStatus} from '../lib/gmail-status';
import {groupByDate} from '../utils/reservations';
import {toCustomerMap} from '../utils/customers';
import type {Reservation, ReservationHistoryEntry} from '../utils/reservations';
import type {Customer} from '../utils/customers';
import type {Assignee} from '../utils/assignees';
import type {ServerSyncNotification} from '../features/sync-notifications/model';
import {detectAssigneeOverlaps} from '../features/reservations/assigneeOverlaps';
import {localTodayKey} from '../features/reservations/model';

export interface ConflictInfo {
    newReservation: Reservation;
    existingReservation: Reservation;
}

export interface SyncNotification {
    id: string;
    bookingId: string;
    customerName: string;
    assigneeName: string;
    appointmentDate: string;
    appointmentTime: string;
    reservationId: number;
    timestamp: Date;
    read: boolean;
    type?: 'sync' | 'cancel' | 'conflict';
    conflictKey?: string;
    conflictStatus?: 'pending' | 'deferred' | 'confirmed';
    // confirmed가 된 경로: 'manual'(오너가 사유 입력해 처리) | 'auto'(예약 변경으로 자동 해소)
    resolvedBy?: 'manual' | 'auto';
    resolvedAt?: string;
    // 수동 처리 시 입력한 사유·메모 (내역 자체 완결 표시용)
    resolutionReason?: string;
    resolutionMemo?: string;
    /** 'server' = 서버가 매장 단위로 저장한 알림(읽음도 서버로). 없으면 이 기기에서 만든 것. */
    source?: 'server';
}

interface SyncedEntry {
    bookingId: string;
    customerName: string;
    assigneeName: string;
    appointmentDate: string;
    appointmentTime: string;
    reservationId: number;
}

interface CancelledEntry {
    bookingId: string;
    reservationId: number;
    appointmentDate?: string;
    appointmentTime?: string;
    customerName?: string;
    assigneeName?: string;
}

function conflictKey(c: ConflictInfo): string {
    return `${c.newReservation.id}-${c.existingReservation.id}`;
}

const ACTIVE_CONFLICTS_KEY = 'naver-sync-active-conflicts';

interface StoredConflictPair {
    newReservation: Reservation;
    existingReservation: Reservation;
}

function loadActiveConflictPairs(): StoredConflictPair[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(ACTIVE_CONFLICTS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function saveActiveConflictPairs(conflicts: ConflictInfo[]): void {
    if (typeof window === 'undefined') return;
    const pairs: StoredConflictPair[] = conflicts.map((c) => ({
        newReservation: c.newReservation,
        existingReservation: c.existingReservation,
    }));
    localStorage.setItem(ACTIVE_CONFLICTS_KEY, JSON.stringify(pairs));
}

function removeActiveConflictPair(key: string): void {
    if (typeof window === 'undefined') return;
    const pairs = loadActiveConflictPairs();
    const [newId, existingId] = key.split('-').map(Number);
    const next = pairs.filter((p) => !(p.newReservation.id === newId && p.existingReservation.id === existingId));
    localStorage.setItem(ACTIVE_CONFLICTS_KEY, JSON.stringify(next));
}

/** 현재 로드된 예약. `byId` 는 취소·노쇼 포함 전부, `resolvedIds` 는 그중 해소된 것 */
interface LiveReservations {
    byId: Map<number, Reservation>;
    resolvedIds: Set<number>;
}

function readLiveReservations(): LiveReservations {
    const reservationMap = useCalendarStore.getState().reservationMap;
    const byId = new Map<number, Reservation>();
    const resolvedIds = new Set<number>();

    for (const r of Object.values(reservationMap).flat()) {
        byId.set(r.id, r);
        if (r.status === 'cancelled' || r.status === 'noshow') resolvedIds.add(r.id);
    }

    return {byId, resolvedIds};
}

/**
 * 저장된 충돌쌍을 화면에 쓸 형태로 되살린다.
 *
 * 로드된 예약은 `reservationMap` 의 **현재 값**으로 갱신한다. 스냅샷을 그대로 쓰면
 * 저장 이후 시간·담당자가 바뀌어도 옛 값이 모달에 뜬다.
 *
 * 미로드 예약은 스냅샷을 폴백으로 유지한다. 버리면 다른 날짜를 보고 있을 때
 * 알림에서 모달을 열 수 없던 회귀가 재발한다.
 */
function toLiveConflict(stored: StoredConflictPair, live: LiveReservations): ConflictInfo {
    return {
        newReservation: live.byId.get(stored.newReservation.id) ?? stored.newReservation,
        existingReservation: live.byId.get(stored.existingReservation.id) ?? stored.existingReservation,
    };
}

/** 취소·노쇼로 해소된 것이 **확인된** 예약이 하나라도 있는가 (미로드는 확인 불가라 false) */
function isResolvedPair(stored: StoredConflictPair, live: LiveReservations): boolean {
    return live.resolvedIds.has(stored.newReservation.id)
        || live.resolvedIds.has(stored.existingReservation.id);
}

function restoreConflictsFromPairs(): ConflictInfo[] {
    const pairs = loadActiveConflictPairs();
    if (pairs.length === 0) return [];

    const live = readLiveReservations();
    const conflicts: ConflictInfo[] = [];

    for (const stored of pairs) {
        // 해소가 확인된 쌍은 더 띄울 충돌이 아니다.
        if (isResolvedPair(stored, live)) continue;
        conflicts.push(toLiveConflict(stored, live));
    }

    return conflicts;
}

export function useNaverBookingSync() {
    const {data: session} = useSession();
    const isSyncingRef = useRef(false);
    const [syncing, setSyncing] = useState(false);
    const [gmailTokenExpired, setGmailTokenExpired] = useState(false);
    const [conflictQueue, setConflictQueue] = useState<ConflictInfo[]>([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [deferredIds, setDeferredIds] = useState<Set<string>>(() => {
        if (typeof window === 'undefined') return new Set();
        const stored = localStorage.getItem('naver-sync-deferred-conflicts');
        return stored ? new Set(JSON.parse(stored)) : new Set();
    });

    const notifications = useCalendarStore((s) => s.syncNotifications);
    const addSyncNotifications = useCalendarStore((s) => s.addSyncNotifications);
    const markSyncNotificationRead = useCalendarStore((s) => s.markSyncNotificationRead);
    const markSyncNotificationsRead = useCalendarStore((s) => s.markSyncNotificationsRead);
    const updateConflictNotificationStatus = useCalendarStore((s) => s.updateConflictNotificationStatus);
    const replaceMockConflictNotifications = useCalendarStore((s) => s.replaceMockConflictNotifications);
    const clearSyncNotifications = useCalendarStore((s) => s.clearSyncNotifications);
    const reservationMap = useCalendarStore((s) => s.reservationMap);
    const customerMap = useCalendarStore((s) => s.customerMap);
    const patchNotificationNames = useCalendarStore((s) => s.patchNotificationNames);
    const conflictDetectedRef = useRef(false);
    const toast = useToastStore((s) => s.show);

    // 충돌 해결 기록은 **서버**에 있다(`ConflictResolution`). 로컬 알림만 보고 판단하면
    // 다른 관리자가 이미 처리한 충돌이 내 브라우저에서는 계속 뜬다 — 초대코드로 합류한
    // 관리자가 같은 중복예약을 반복해서 보던 원인이다.
    const [conflictResolutions, setConflictResolutions] = useState<Record<string, {reason: string; memo?: string}>>({});
    const [resolvedKeys, setResolvedKeys] = useState<Set<string>>(() => new Set());
    const [resolutionsLoaded, setResolutionsLoaded] = useState(false);

    // 조회 조건은 **감지와 같아야 한다**(오너 세션). Gmail 연동 여부에 묶어 두면
    // 연동을 꺼 둔 동안 감지는 그대로 도는데 해결 기록만 못 받아 충돌이 영원히 떠 있는다.
    const canReadResolutions = session?.user?.role === 'owner';
    useEffect(() => {
        if (!canReadResolutions) return;
        let cancelled = false;
        fetch('/api/conflict-resolution')
            .then((r) => r.ok ? r.json() : null)
            .then((data: {resolutions?: Array<{conflictKey: string; reason: string; memo: string | null}>} | null) => {
                if (cancelled) return;
                const map: Record<string, {reason: string; memo?: string}> = {};
                const keys = new Set<string>();
                for (const r of data?.resolutions ?? []) {
                    keys.add(r.conflictKey);
                    // 사유·메모가 비어 있어도 "처리됨"이다. 보여줄 내용이 있을 때만 표시용 맵에 담는다.
                    if (r.reason || r.memo) map[r.conflictKey] = {reason: r.reason, memo: r.memo ?? undefined};
                }
                setConflictResolutions(map);
                setResolvedKeys(keys);
            })
            .catch(() => {})
            // 조회에 실패해도 감지는 열어 준다. 막아 두면 충돌을 아예 못 보게 되는데,
            // 그건 "이미 처리된 걸 또 보는 것"보다 나쁘다.
            .finally(() => {
                if (!cancelled) setResolutionsLoaded(true);
            });
        return () => {cancelled = true;};
    }, [canReadResolutions]);

    // 빈 고객명·담당자명 알림 보정 (데이터 로드 후)
    useEffect(() => {
        if (Object.keys(customerMap).length === 0) return;
        patchNotificationNames();
    }, [customerMap, reservationMap, patchNotificationNames]);

    // 자동 중복 감지 (예약 데이터 로드 시) — 네이버 연동은 오너 전용이므로 오너 세션에서만 실행
    useEffect(() => {
        if (session?.user?.role !== 'owner') return;
        // 서버 해결 기록을 받기 전에 감지하면, 이미 처리된 충돌이 잠깐 떴다가 사라진다.
        if (!resolutionsLoaded) return;
        // 아래 본문은 세션당 한 번만 돈다. 의존성에 resolvedKeys·conflictResolutions 가 있어도
        // 이 가드에 걸려 재실행되지 않는다 — 다른 관리자가 방금 처리한 건은 새로고침해야 반영된다.
        if (conflictDetectedRef.current) return;

        const reservationDates = Object.keys(reservationMap);
        if (reservationDates.length === 0) return;

        conflictDetectedRef.current = true;

        void (async () => {
            // 새 conflict 감지 + 이전에 저장된 미해결 conflict 복원
            const today = localTodayKey();
            const detected = await fetchConflictsFromToday(today);
            // 못 받았으면 이번엔 감지하지 않는다 — 빈 결과로 보면 아래에서 미해결 알림을 모두 '해소'로 내린다. 다음 맵 변경 때 다시.
            if (!detected) {
                conflictDetectedRef.current = false;
                return;
            }
            const detectedKeys = new Set(detected.map(conflictKey));

            // 실제로 더 이상 겹치지 않는 pending/deferred conflict 알림을 자동 해소(confirmed) 처리.
            // 저장된 충돌쌍도 함께 정리해 다음 로드에서 재주입(깜빡임)되지 않게 한다.
            // 감지는 오늘 이후만 본다 — 오늘 전 날짜 알림은 감지로 판단하지 않고, 불러온 예약에서 한쪽이 취소·노쇼로
            // 확인될 때만 해소한다(안 불러온 예약은 모르므로 그대로 둔다).
            const {syncNotifications: currentNotifications, updateConflictNotificationStatus: autoConfirm} = useCalendarStore.getState();
            const live = readLiveReservations();
            const isResolved = (key: string) => key.split('-').map(Number).some((id) => live.resolvedIds.has(id));
            for (const n of currentNotifications) {
                if (n.type === 'conflict' && n.conflictStatus !== 'confirmed' && n.conflictKey
                    && (n.appointmentDate >= today ? !detectedKeys.has(n.conflictKey) : isResolved(n.conflictKey))) {
                    autoConfirm(n.conflictKey, 'confirmed', 'auto');
                    removeActiveConflictPair(n.conflictKey);
                }
            }

            const restored = restoreConflictsFromPairs();

            // 합치기 (중복 제거)
            const allKeys = new Set(detected.map(conflictKey));
            const merged = [...detected];
            for (const r of restored) {
                const key = conflictKey(r);
                if (!allKeys.has(key)) {
                    allKeys.add(key);
                    merged.push(r);
                }
            }

            // 이미 처리완료(confirmed)된 충돌은 큐·저장쌍에서 제외한다.
            // (해결된 충돌의 모달이 다시 뜨거나 저장쌍이 계속 복원되던 버그 방지)
            // 로컬에서 확인한 것 + **서버에 처리 기록이 있는 것**. 후자가 없으면 다른 관리자가
            // 처리한 충돌이 내 브라우저에서만 계속 살아난다.
            const confirmedKeys = new Set<string>([
                ...useCalendarStore.getState().syncNotifications
                    .flatMap((n) => (
                        n.type === 'conflict' && n.conflictStatus === 'confirmed' && n.conflictKey ? [n.conflictKey] : []
                    )),
                ...resolvedKeys,
            ]);

            // 내가 띄워 둔 미확인 알림도 서버 기록이 있으면 처리 완료로 내린다(알림 벨 배지 정리).
            for (const n of currentNotifications) {
                if (n.type !== 'conflict' || !n.conflictKey) continue;
                if (n.conflictStatus === 'confirmed' || !resolvedKeys.has(n.conflictKey)) continue;
                autoConfirm(n.conflictKey, 'confirmed', 'manual', conflictResolutions[n.conflictKey]);
                removeActiveConflictPair(n.conflictKey);
            }

            const activeMerged = merged.filter((c) => !confirmedKeys.has(conflictKey(c)));

            // 저장쌍은 활성 충돌만 남겨 confirmed 잔재를 정리한다.
            saveActiveConflictPairs(activeMerged);

            if (activeMerged.length === 0) {
                setConflictQueue([]);
                return;
            }

            const customerMap = useCalendarStore.getState().customerMap;
            const assignees = useCalendarStore.getState().assignees;

            const existingKeys = new Set(
                useCalendarStore.getState().syncNotifications
                    .filter((n) => n.type === 'conflict')
                    .map((n) => n.conflictKey)
            );

            const conflictNotifications: SyncNotification[] = activeMerged
                .filter((conflict) => !existingKeys.has(conflictKey(conflict)))
                .map((conflict, index) => ({
                    id: `conflict-${conflict.newReservation.id}-${index}`,
                    bookingId: String(conflict.newReservation.naverBookingId ?? conflict.newReservation.id),
                    customerName: customerMap[conflict.newReservation.customerId]?.name ?? `고객 ${conflict.newReservation.customerId}`,
                    assigneeName: assignees.find((assignee) => assignee.id === conflict.newReservation.assigneeId)?.name ?? '미지정',
                    appointmentDate: conflict.newReservation.date,
                    appointmentTime: conflict.newReservation.startTime,
                    reservationId: conflict.newReservation.id,
                    timestamp: new Date(),
                    read: false,
                    type: 'conflict' as const,
                    conflictKey: conflictKey(conflict),
                    conflictStatus: 'pending' as const,
                }));

            if (conflictNotifications.length > 0) {
                addSyncNotifications(conflictNotifications);
            }

            setConflictQueue(activeMerged);
            setCurrentIndex(0);
        })();
    }, [session, reservationMap, addSyncNotifications, resolutionsLoaded, resolvedKeys, conflictResolutions]);

    // Gmail 연동은 로그인 계정과 분리 — 연동 여부는 서버 상태로 판단
    const [gmailConnected, setGmailConnected] = useState(false);
    // 노출 대상 매장이 아니면 Gmail 상태 조회·폴링·알림까지 전부 멈춘다(헤더 동기화 버튼·알림 벨 포함).
    const naverBookingEnabled = useCalendarStore((s) => s.naverBookingEnabled);
    const canUseSync = session?.user?.role === 'owner' && !!session.user.storeId && naverBookingEnabled;

    useEffect(() => {
        if (!canUseSync) {
            setGmailConnected(false);
            return;
        }
        let cancelled = false;
        fetchGmailStatus().then((status) => {
            if (!cancelled) setGmailConnected(status.connected);
        });
        return () => {
            cancelled = true;
        };
    }, [canUseSync]);

    const isActive = canUseSync && gmailConnected;

    // 서버에 저장된 매장 알림(네이버 확정·취소)을 받아 온다 — 어느 기기에서 열어도 같은 목록.
    const setServerSyncNotifications = useCalendarStore((st) => st.setServerSyncNotifications);
    const refreshServerNotifications = useCallback(async () => {
        if (!canUseSync) return;
        try {
            const res = await fetch('/api/sync-notifications');
            if (!res.ok) return;
            const body = await res.json() as {notifications?: ServerSyncNotification[]};
            setServerSyncNotifications(body.notifications ?? []);
        } catch {
            // 네트워크 실패 — 다음에 다시 받는다
        }
    }, [canUseSync, setServerSyncNotifications]);

    // 처음 열 때 + 화면으로 돌아올 때 받아 온다. 휴대폰은 동기화를 PC 가 먼저 해 '바뀐 게 없음'이어도 목록이 보여야 한다.
    useEffect(() => {
        if (!canUseSync) return;
        void refreshServerNotifications();
        const onVisible = () => {
            if (document.visibilityState === 'visible') void refreshServerNotifications();
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
    }, [canUseSync, refreshServerNotifications]);

    const sync = useCallback(async () => {
        if (!isActive) return;
        if (isSyncingRef.current) return;
        isSyncingRef.current = true;
        setSyncing(true);

        try {
            const res = await fetch('/api/naver-booking-sync', {method: 'POST'});
            if (!res.ok) return;

            const data = await res.json() as {
                synced: SyncedEntry[];
                cancelled: CancelledEntry[];
                skipped: string[];
                errors: string[];
                error?: string;
            };

            if (data.error) {
                console.log('[naver-sync] API error:', data.error);
                if (data.error === 'gmail_token_expired') {
                    setGmailTokenExpired(true);
                }
                return;
            }

            localStorage.setItem('naver-sync-last', String(Date.now()));
            console.log('[naver-sync]', {synced: data.synced.length, cancelled: data.cancelled.length, skipped: data.skipped.length, errors: data.errors.length});

            if (data.synced.length === 0 && data.cancelled.length === 0 && data.errors.length === 0) {
                // 이번엔 바뀐 게 없어도 다른 기기(또는 서버)가 먼저 가져간 알림이 있을 수 있다
                await refreshServerNotifications();
                return;
            }

            const now = new Date();
            // 확정·취소 알림은 서버가 동기화하면서 매장 단위로 저장했다 — 이 기기에 따로 만들지 않고 받아 온다
            // (예전엔 여기서만 만들어 이 브라우저에만 남았다. 먼저 동기화한 PC 에만 보이고 휴대폰엔 0건이던 원인).
            await refreshServerNotifications();

            if (data.synced.length > 0 || data.cancelled.length > 0) {
                await reloadStoreData();
                if (data.synced.length > 0) {
                    const detected = detectConflicts(data.synced);
                    if (detected.length > 0) {
                        const customerMap = useCalendarStore.getState().customerMap;
                        const assignees = useCalendarStore.getState().assignees;
                        const existingKeys = new Set(
                            useCalendarStore.getState().syncNotifications
                                .filter((notification) => notification.type === 'conflict')
                                .map((notification) => notification.conflictKey)
                        );
                        const conflictNotifications = detected
                            .filter((conflict) => !existingKeys.has(conflictKey(conflict)))
                            .map((conflict, index) => ({
                            id: `${Date.now()}-conflict-${index}`,
                            bookingId: String(conflict.newReservation.naverBookingId ?? conflict.newReservation.id),
                            customerName: customerMap[conflict.newReservation.customerId]?.name ?? '',
                            assigneeName: assignees.find((assignee) => assignee.id === conflict.newReservation.assigneeId)?.name ?? '미지정',
                            appointmentDate: conflict.newReservation.date,
                            appointmentTime: conflict.newReservation.startTime,
                            reservationId: conflict.newReservation.id,
                            timestamp: now,
                            read: false,
                            type: 'conflict' as const,
                            conflictKey: conflictKey(conflict),
                            conflictStatus: 'pending' as const,
                        }));
                        if (conflictNotifications.length > 0) {
                            addSyncNotifications(conflictNotifications);
                        }
                        setConflictQueue(detected);
                        setCurrentIndex(0);
                    }
                }
            }
        } catch {
            // Silently ignore network errors
        } finally {
            isSyncingRef.current = false;
            setSyncing(false);
        }
    }, [isActive, refreshServerNotifications]);

    // 자동 동기화: 로그인 시 + 매 정시 (마지막 동기화 후 30분 이내면 건너뜀)
    useEffect(() => {
        if (!isActive) return;

        const shouldSync = () => {
            const last = Number(localStorage.getItem('naver-sync-last') || '0');
            return Date.now() - last >= 30 * 60 * 1000;
        };

        const autoSync = () => {
            if (shouldSync()) sync();
        };

        // 로그인 시
        autoSync();

        // 매 정시
        const msUntilNextHour = () => {
            const now = new Date();
            const next = new Date(now);
            next.setHours(next.getHours() + 1, 0, 0, 0);
            return next.getTime() - now.getTime();
        };

        let intervalId: ReturnType<typeof setInterval> | null = null;

        const timerId = setTimeout(() => {
            autoSync();
            intervalId = setInterval(autoSync, 60 * 60 * 1000);
        }, msUntilNextHour());

        return () => {
            clearTimeout(timerId);
            if (intervalId) clearInterval(intervalId);
        };
    }, [isActive, sync]);


    const visibleNotifications = notifications;
    const unreadCount = visibleNotifications.filter((n) => {
        if (n.type === 'conflict') return n.conflictStatus !== 'confirmed';
        return !n.read && Date.now() - n.timestamp.getTime() <= 30 * 24 * 60 * 60 * 1000;
    }).length;

    const activeQueue = conflictQueue.filter((c) => !deferredIds.has(conflictKey(c)));
    const currentConflict: ConflictInfo | null = activeQueue[currentIndex] ?? null;
    const currentConflictStatus: 'pending' | 'deferred' | 'confirmed' | null = currentConflict
        ? (notifications.find((n) => n.type === 'conflict' && n.conflictKey === conflictKey(currentConflict))?.conflictStatus ?? 'pending')
        : null;

    const currentConflictReason = currentConflict
        ? conflictResolutions[conflictKey(currentConflict)] ?? null
        : null;

    const advanceConflict = useCallback((reason?: string, memo?: string) => {
        if (currentConflict) {
            const key = conflictKey(currentConflict);
            const trimmedReason = reason?.trim();
            const trimmedMemo = memo?.trim() || undefined;
            // 사유가 비어도 **처리했다는 사실은 서버에 남긴다**. 사유가 있을 때만 남기면
            // 사유 없이 확인한 건이 다른 관리자에게 계속 뜬다(사유 입력은 선택 항목이다).
            if (trimmedReason || trimmedMemo) {
                setConflictResolutions((prev) => ({...prev, [key]: {reason: trimmedReason ?? '', memo: trimmedMemo}}));
            }
            setResolvedKeys((prev) => new Set(prev).add(key));
            // 이 요청이 곧 "다른 관리자에게 다시 뜨지 않게 하는" 경로다. 조용히 삼키면
            // 내 화면에서만 처리된 것처럼 보이고 증상이 그대로 재현되므로 실패를 알린다.
            void fetch('/api/conflict-resolution', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({conflictKey: key, reason: trimmedReason ?? '', memo: trimmedMemo}),
            })
                .then((res) => {
                    if (!res.ok) throw new Error(String(res.status));
                })
                .catch(() => {
                    toast('처리 내역 저장에 실패했습니다. 다른 관리자에게는 이 중복예약이 계속 보일 수 있습니다.', 'error');
                });
            updateConflictNotificationStatus(key, 'confirmed', 'manual', {reason: trimmedReason, memo: trimmedMemo});
            removeActiveConflictPair(key);
            // 확인 시 해당 알림 읽음 처리
            const notification = notifications.find((n) => n.type === 'conflict' && n.conflictKey === key);
            if (notification) markSyncNotificationRead(notification.id);
            setDeferredIds((prev) => {
                const next = new Set(prev);
                next.add(key);
                localStorage.setItem('naver-sync-deferred-conflicts', JSON.stringify([...next]));
                return next;
            });
        }
        setCurrentIndex((prev) => {
            const nextIndex = prev + 1;
            if (nextIndex >= activeQueue.length) {
                setConflictQueue([]);
                return 0;
            }
            return nextIndex;
        });
    }, [activeQueue.length, currentConflict, updateConflictNotificationStatus, toast]);

    const deferConflict = useCallback(() => {
        if (!currentConflict) return;
        const key = conflictKey(currentConflict);
        updateConflictNotificationStatus(key, 'deferred');
        setDeferredIds((prev) => {
            const next = new Set(prev);
            next.add(key);
            localStorage.setItem('naver-sync-deferred-conflicts', JSON.stringify([...next]));
            return next;
        });
        // After deferring, the activeQueue shrinks so currentIndex now points to the next item.
        // If currentIndex is now at or past the end of the (now-shorter) queue, reset.
        setCurrentIndex((prev) => {
            const newActiveLength = activeQueue.length - 1;
            if (newActiveLength <= 0) {
                setConflictQueue([]);
                return 0;
            }
            return prev >= newActiveLength ? 0 : prev;
        });
    }, [currentConflict, activeQueue.length, updateConflictNotificationStatus]);

    const dismissConflicts = useCallback(() => {
        setConflictQueue([]);
        setCurrentIndex(0);
    }, []);

    const openConflictByKey = useCallback(async (key: string) => {
        let queue = conflictQueue;

        // conflictQueue가 비어있으면 오늘 이후를 받아 재감지 + 저장된 conflict 복원(못 받으면 복원만)
        if (queue.length === 0) {
            const detected = await fetchConflictsFromToday(localTodayKey()) ?? [];
            const restored = restoreConflictsFromPairs();
            const allKeys = new Set(detected.map(conflictKey));
            queue = [...detected];
            for (const r of restored) {
                const k = conflictKey(r);
                if (!allKeys.has(k)) {
                    allKeys.add(k);
                    queue.push(r);
                }
            }
            if (queue.length > 0) {
                setConflictQueue(queue);
            }
        }

        let existing = queue.find((conflict) => conflictKey(conflict) === key);

        // queue에도 없으면: ① 저장된 충돌 스냅샷 → ② 현재 로드된 reservationMap 순으로 복원.
        // ①을 먼저 보는 이유: 스냅샷엔 예약 두 건의 전체 정보가 들어 있어, 지금 보고 있지 않은
        // 날짜의 충돌도 모달을 열 수 있다(예전엔 reservationMap에 없으면 조용히 return 해서 안 떴음).
        if (!existing) {
            const savedPair = loadActiveConflictPairs().find(
                (p) => `${p.newReservation.id}-${p.existingReservation.id}` === key,
            );
            // 스냅샷을 그대로 쓰지 않는다 — 로드된 예약은 현재 값으로 갱신해야
            // 알림으로 연 모달에도 바뀐 시각이 뜬다.
            // 여기선 해소 여부로 거르지 않는다: 사용자가 그 알림을 직접 눌렀고,
            // 모달이 '처리 완료' 상태를 따로 그린다.
            if (savedPair) {
                existing = toLiveConflict(savedPair, readLiveReservations());
            } else {
                const [newIdStr, existingIdStr] = key.split('-');
                const newId = Number(newIdStr);
                const existingId = Number(existingIdStr);
                const allReservations = Object.values(reservationMap).flat();
                const newRes = allReservations.find((r) => r.id === newId);
                const existingRes = allReservations.find((r) => r.id === existingId);
                if (!newRes || !existingRes) return;
                existing = {newReservation: newRes, existingReservation: existingRes};
            }
            queue = [...queue, existing];
            setConflictQueue(queue);
            saveActiveConflictPairs(queue);
        }

        // deferredIds에서 메모리에서만 임시 제거 (localStorage는 유지)
        setDeferredIds((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Set(prev);
            next.delete(key);
            return next;
        });

        const nextActiveQueue = queue.filter((conflict) => {
            const itemKey = conflictKey(conflict);
            return itemKey === key || !deferredIds.has(itemKey);
        });
        const nextIndex = nextActiveQueue.findIndex((conflict) => conflictKey(conflict) === key);
        setCurrentIndex(nextIndex >= 0 ? nextIndex : 0);
    }, [conflictQueue, deferredIds]);

    return {
        notifications,
        visibleNotifications,
        unreadCount,
        markRead: markSyncNotificationRead,
        markAllRead: markSyncNotificationsRead,
        clearAll: clearSyncNotifications,
        currentConflict,
        currentConflictStatus,
        currentConflictReason,
        advanceConflict,
        deferConflict,
        dismissConflicts,
        openConflictByKey,
        sync,
        syncing,
        canUseSync,
        isActive,
        gmailTokenExpired,
        dismissGmailTokenExpired: useCallback(() => setGmailTokenExpired(false), []),
    };
}

/** 오늘 이후 예약을 서버에서 받아 담당자 겹침을 찾는다. 못 받으면 null. 화면 맵에 섞지 않는다. */
async function fetchConflictsFromToday(today: string): Promise<ConflictInfo[] | null> {
    try {
        const res = await fetch(`/api/reservations?from=${today}`);
        if (!res.ok) throw new Error(String(res.status));
        const {reservations} = await res.json() as {reservations: Reservation[]};
        return detectAssigneeOverlaps(reservations);
    } catch (error) {
        console.warn('[naver-sync] 겹침 감지용 조회 실패:', error);
        return null;
    }
}

function detectConflicts(syncedEntries: SyncedEntry[]): ConflictInfo[] {
    const reservationMap = useCalendarStore.getState().reservationMap;
    const conflicts: ConflictInfo[] = [];

    for (const entry of syncedEntries) {
        const dateReservations = reservationMap[entry.appointmentDate] ?? [];
        const newRes = dateReservations.find((r) => r.id === entry.reservationId);
        if (!newRes) continue;

        const overlapping = dateReservations.find((r) =>
            r.id !== newRes.id
            && r.status !== 'cancelled'
            && r.status !== 'noshow'
            && (newRes.assigneeId == null || r.assigneeId === newRes.assigneeId)
            && newRes.startTime < r.endTime
            && newRes.endTime > r.startTime
        );

        if (overlapping) {
            conflicts.push({newReservation: newRes, existingReservation: overlapping});
        }
    }

    return conflicts;
}

async function reloadStoreData() {
    const setReservationMap = useCalendarStore.getState().setReservationMap;
    const setCustomerMap = useCalendarStore.getState().setCustomerMap;
    const setReservationHistory = useCalendarStore.getState().setReservationHistory;
    const setAssignees = useCalendarStore.getState().setAssignees;

    try {
        const [resRes, custRes, desRes] = await Promise.all([
            fetch('/api/reservations'),
            fetch('/api/customers'),
            fetch('/api/assignees'),
        ]);

        if (resRes.ok) {
            const resData = await resRes.json() as {
                reservations: Reservation[];
                history: ReservationHistoryEntry[];
            };
            setReservationMap(groupByDate(resData.reservations));
            setReservationHistory(resData.history);
        }

        if (custRes.ok) {
            const custData = await custRes.json() as {customers: Customer[]};
            setCustomerMap(toCustomerMap(custData.customers));
        }

        if (desRes.ok) {
            const desData = await desRes.json() as {assignees: Assignee[]};
            setAssignees(desData.assignees);
        }
    } catch {
        // Silently ignore reload errors
    }
}
