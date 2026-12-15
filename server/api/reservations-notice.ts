import type {NextApiRequest, NextApiResponse} from 'next';

import {prisma} from '../db/prisma';
import {Prisma} from '../../client/prisma/generated/prisma/client';
import {getApiSession, requireRole} from '../auth/api-session';
import {parseNoticeRequest, parseNoticeSent} from '../../client/features/messages/noticeSent';

/**
 * 손님 안내 보냄 표시(웹·앱 공용).
 * - `POST {id, kind, via}` → 그 종류를 지금(서버 시각) 보냄으로 기록. 다시 누르면 시각·길을 덮는다.
 * - `DELETE {id, kind}` → 그 종류 기록을 지운다.
 * 응답 `{noticeSent}`: 남은 기록 전체(없으면 null). 자기 매장 예약(번호=legacyId)만, 없으면 404.
 *
 * JSONB 연산 한 줄로 종류 하나만 바꾼다 — 읽고 고쳐 쓰면 두 직원이 다른 종류를 동시에 눌렀을 때 한쪽이 사라진다.
 * 예약 수정이 아니라서 이력·updatedAt·Slack 은 건드리지 않는다.
 */
// 객체가 아닌 값(NULL·잘못 들어간 배열 등)은 빈 객체로 보고 고친다 — 배열이면 || 가 이어 붙여 기록이 사라진다
const OBJECT_OR_EMPTY = Prisma.sql`CASE WHEN jsonb_typeof("noticeSentJson") = 'object' THEN "noticeSentJson" ELSE '{}'::jsonb END`;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'POST' && req.method !== 'DELETE') return res.status(405).end(`Method ${req.method} Not Allowed`);
    const session = await getApiSession(req, res);
    if (!requireRole(session, 'staff', res)) return;
    const {storeId} = session;

    const parsed = parseNoticeRequest(req.method, req.body);
    if (!parsed.ok) return res.status(400).json({error: parsed.error});
    const {id, kind, via} = parsed;

    const rows = via
        ? await prisma.$queryRaw<{noticeSentJson: unknown}[]>`
            UPDATE "Reservation"
            SET "noticeSentJson" = ${OBJECT_OR_EMPTY}
                || jsonb_build_object(${kind}::text, jsonb_build_object('at', ${new Date().toISOString()}::text, 'via', ${via}::text))
            WHERE "storeId" = ${storeId} AND "legacyId" = ${id}
            RETURNING "noticeSentJson"`
        : await prisma.$queryRaw<{noticeSentJson: unknown}[]>`
            UPDATE "Reservation"
            SET "noticeSentJson" = NULLIF(${OBJECT_OR_EMPTY} - ${kind}::text, '{}'::jsonb)
            WHERE "storeId" = ${storeId} AND "legacyId" = ${id}
            RETURNING "noticeSentJson"`;

    if (rows.length === 0) return res.status(404).json({error: 'Reservation not found'});
    return res.status(200).json({noticeSent: parseNoticeSent(rows[0].noticeSentJson) ?? null});
}
