import crypto from 'node:crypto';
import { z } from 'zod';
import { withTransaction } from '../config/db.js';
import { badRequest, forbidden, notFound, unprocessable } from '../utils/errors.js';
import {
  decodeCursor,
  encodeCursor,
  hashFilterContext,
  parseLimit,
} from '../utils/pagination.js';
import { toIsoUtc, toMysqlUtc } from '../utils/serializers.js';
import { buildPinMediaUrls } from './media.service.js';

const VIEW_TOKEN_MAX_AGE_MS = 60 * 1000;

const enrollSchema = z.object({
  acceptSimulation: z.literal(true, {
    message: 'You must acknowledge that Creator Program earnings are simulated.',
  }),
});

const submitViewSchema = z.object({
  token: z.string().min(1, 'View session token is required.'),
});

const periodSchema = z.enum(['7d', '30d', 'all']);

const formatLocalDay = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
};

export const createCreatorService = ({ pool, config, clock }) => {
  const signViewToken = (payloadObj) => {
    const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', config.viewSigningSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  };

  const verifyViewToken = (token) => {
    if (typeof token !== 'string') {
      throw unprocessable('Invalid view session token.', { token: 'Invalid token.' });
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw unprocessable('Invalid view session token.', { token: 'Malformed token.' });
    }
    const [encoded, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', config.viewSigningSecret)
      .update(encoded)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw unprocessable('Invalid view session signature.', { token: 'Invalid signature.' });
    }

    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (!payload || typeof payload !== 'object') throw new Error('Bad payload');
      return payload;
    } catch {
      throw unprocessable('Invalid view session payload.', { token: 'Malformed payload.' });
    }
  };

  const requireEnrolledCreator = async (userId) => {
    const [rows] = await pool.query(
      'SELECT user_id, enrolled_at, status FROM creator_accounts WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (rows.length === 0 || rows[0].status !== 'active') {
      throw forbidden(
        'Enroll in the Folio Creator Program to access Creator Studio.',
        'CREATOR_NOT_ENROLLED'
      );
    }
    return rows[0];
  };

  const enroll = async ({ userId, body }) => {
    enrollSchema.parse(body || {});

    const [existing] = await pool.query(
      'SELECT user_id, enrolled_at, status FROM creator_accounts WHERE user_id = ? LIMIT 1',
      [userId]
    );

    if (existing.length > 0) {
      return {
        created: false,
        status: existing[0].status,
        enrolledAt: toIsoUtc(existing[0].enrolled_at),
      };
    }

    const nowMysql = toMysqlUtc(clock());
    await pool.query(
      `INSERT IGNORE INTO creator_accounts (user_id, enrolled_at, status, created_at)
       VALUES (?, ?, 'active', ?)`,
      [userId, nowMysql, nowMysql]
    );

    const [rows] = await pool.query(
      'SELECT user_id, enrolled_at, status FROM creator_accounts WHERE user_id = ? LIMIT 1',
      [userId]
    );

    return {
      created: true,
      status: rows[0].status,
      enrolledAt: toIsoUtc(rows[0].enrolled_at),
    };
  };

  const createViewSession = async ({ pinId, viewerId, sessionId }) => {
    const [rows] = await pool.query(
      `SELECT p.id, p.creator_id, p.reward_eligible, ca.status AS creator_status
       FROM pins p
       LEFT JOIN creator_accounts ca ON ca.user_id = p.creator_id
       WHERE p.id = ? AND p.status = 'published' AND p.deleted_at IS NULL
       LIMIT 1`,
      [pinId]
    );
    if (rows.length === 0) {
      throw notFound('Pin not found.');
    }

    const pin = rows[0];
    const eligible =
      Boolean(pin.reward_eligible) &&
      pin.creator_id !== viewerId &&
      pin.creator_status === 'active';

    if (!eligible) {
      return { eligible: false };
    }

    const nowMs = clock().getTime();
    const expiresAtMs = nowMs + VIEW_TOKEN_MAX_AGE_MS;
    const token = signViewToken({
      p: pinId,
      v: viewerId,
      s: sessionId,
      i: nowMs,
      n: crypto.randomBytes(8).toString('hex'),
    });

    return {
      eligible: true,
      token,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  };

  const submitQualifiedView = async ({ pinId, viewerId, sessionId, body, failAfterInsert = false }) => {
    const { token } = submitViewSchema.parse(body || {});
    const payload = verifyViewToken(token);

    if (
      payload.p !== pinId ||
      payload.v !== viewerId ||
      payload.s !== sessionId ||
      typeof payload.i !== 'number'
    ) {
      throw unprocessable('View session token does not match this viewer or pin.', {
        token: 'Token mismatch.',
      });
    }

    const now = clock();
    const elapsedMs = now.getTime() - payload.i;
    const minMs = config.creator.viewSeconds * 1000;

    if (elapsedMs < minMs) {
      throw unprocessable(
        `View must remain active for at least ${config.creator.viewSeconds} seconds.`,
        { token: 'View duration too short.' }
      );
    }

    if (elapsedMs > VIEW_TOKEN_MAX_AGE_MS) {
      throw unprocessable('View session token has expired.', {
        token: 'Token expired.',
      });
    }

    const localDay = formatLocalDay(now, config.creator.timezone);
    const nowMysql = toMysqlUtc(now);

    return withTransaction(pool, async (conn) => {
      const [pinRows] = await conn.query(
        `SELECT p.id, p.creator_id, p.status, p.deleted_at, p.reward_eligible, p.qualified_count,
                ca.status AS creator_status
         FROM pins p
         LEFT JOIN creator_accounts ca ON ca.user_id = p.creator_id
         WHERE p.id = ?
         LIMIT 1
         FOR UPDATE`,
        [pinId]
      );

      if (pinRows.length === 0) {
        throw notFound('Pin not found.');
      }

      const pin = pinRows[0];
      const stillEligible =
        pin.status === 'published' &&
        !pin.deleted_at &&
        Boolean(pin.reward_eligible) &&
        pin.creator_id !== viewerId &&
        pin.creator_status === 'active';

      if (!stillEligible) {
        return { counted: false };
      }

      const viewId = `pv_${crypto.randomUUID().replace(/-/g, '')}`;
      const [viewInsert] = await conn.query(
        `INSERT IGNORE INTO pin_views (id, pin_id, viewer_id, local_day, qualified_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [viewId, pinId, viewerId, localDay, nowMysql, nowMysql]
      );

      if (viewInsert.affectedRows === 0) {
        return { counted: false };
      }

      const newCount = Number(pin.qualified_count) + 1;
      await conn.query('UPDATE pins SET qualified_count = ? WHERE id = ?', [
        newCount,
        pinId,
      ]);

      const completedMilestones = Math.floor(
        newCount / config.creator.viewThreshold
      );

      if (completedMilestones > 0) {
        const [maxRows] = await conn.query(
          'SELECT COALESCE(MAX(milestone_no), 0) AS max_m FROM creator_rewards WHERE pin_id = ?',
          [pinId]
        );
        const existingMax = Number(maxRows[0].max_m);

        for (let milestoneNo = existingMax + 1; milestoneNo <= completedMilestones; milestoneNo += 1) {
          const rewardId = `rew_${crypto.randomUUID().replace(/-/g, '')}`;
          const rateIdr = config.creator.rewardIdr;
          const [rewInsert] = await conn.query(
            `INSERT IGNORE INTO creator_rewards
               (id, creator_id, pin_id, milestone_no, rate_idr, amount_idr, awarded_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              rewardId,
              pin.creator_id,
              pinId,
              milestoneNo,
              rateIdr,
              rateIdr,
              nowMysql,
              nowMysql,
            ]
          );

          if (rewInsert.affectedRows === 1) {
            const notifId = `ntf_${crypto.randomUUID().replace(/-/g, '')}`;
            await conn.query(
              `INSERT INTO notifications
                 (id, recipient_id, actor_id, type, pin_id, reward_id, created_at)
               VALUES (?, ?, NULL, 'creator_milestone', ?, ?, ?)`,
              [notifId, pin.creator_id, pinId, rewardId, nowMysql]
            );
          }
        }
      }

      if (failAfterInsert) {
        throw new Error('Injected transaction failure for rollback verification');
      }

      return { counted: true };
    });
  };

  const getDashboard = async ({ userId, period: rawPeriod = '30d' }) => {
    await requireEnrolledCreator(userId);
    const period = periodSchema.parse(rawPeriod);

    let cutoffMysql = null;
    if (period === '7d') {
      cutoffMysql = toMysqlUtc(new Date(clock().getTime() - 7 * 86400 * 1000));
    } else if (period === '30d') {
      cutoffMysql = toMysqlUtc(new Date(clock().getTime() - 30 * 86400 * 1000));
    }

    const viewQuery = cutoffMysql
      ? [
          `SELECT COUNT(*) AS total FROM pin_views pv
           INNER JOIN pins p ON p.id = pv.pin_id
           WHERE p.creator_id = ? AND pv.qualified_at >= ?`,
          [userId, cutoffMysql],
        ]
      : [
          `SELECT COALESCE(SUM(qualified_count), 0) AS total FROM pins WHERE creator_id = ?`,
          [userId],
        ];

    const likesQuery = cutoffMysql
      ? [
          `SELECT COUNT(*) AS total FROM likes l
           INNER JOIN pins p ON p.id = l.pin_id
           WHERE p.creator_id = ? AND l.created_at >= ?`,
          [userId, cutoffMysql],
        ]
      : [
          `SELECT COUNT(*) AS total FROM likes l
           INNER JOIN pins p ON p.id = l.pin_id
           WHERE p.creator_id = ?`,
          [userId],
        ];

    const savesQuery = cutoffMysql
      ? [
          `SELECT COUNT(*) AS total FROM board_pins bp
           INNER JOIN pins p ON p.id = bp.pin_id
           WHERE p.creator_id = ? AND bp.saved_at >= ?`,
          [userId, cutoffMysql],
        ]
      : [
          `SELECT COUNT(*) AS total FROM board_pins bp
           INNER JOIN pins p ON p.id = bp.pin_id
           WHERE p.creator_id = ?`,
          [userId],
        ];

    const postsQuery = cutoffMysql
      ? [
          `SELECT COUNT(*) AS total FROM pins
           WHERE creator_id = ? AND status = 'published' AND deleted_at IS NULL AND published_at >= ?`,
          [userId, cutoffMysql],
        ]
      : [
          `SELECT COUNT(*) AS total FROM pins
           WHERE creator_id = ? AND status = 'published' AND deleted_at IS NULL`,
          [userId],
        ];

    const rewardsQuery = cutoffMysql
      ? [
          `SELECT COALESCE(SUM(amount_idr), 0) AS total_idr, COUNT(*) AS grant_count
           FROM creator_rewards
           WHERE creator_id = ? AND awarded_at >= ?`,
          [userId, cutoffMysql],
        ]
      : [
          `SELECT COALESCE(SUM(amount_idr), 0) AS total_idr, COUNT(*) AS grant_count
           FROM creator_rewards
           WHERE creator_id = ?`,
          [userId],
        ];

    const [[viewRows], [likeRows], [saveRows], [postRows], [rewardRows]] =
      await Promise.all([
        pool.query(...viewQuery),
        pool.query(...likesQuery),
        pool.query(...savesQuery),
        pool.query(...postsQuery),
        pool.query(...rewardsQuery),
      ]);

    return {
      period,
      qualifiedViews: Number(viewRows[0].total),
      likes: Number(likeRows[0].total),
      saves: Number(saveRows[0].total),
      postCount: Number(postRows[0].total),
      simulatedIdr: Number(rewardRows[0].total_idr),
      grantCount: Number(rewardRows[0].grant_count),
      rewardPerMilestoneIdr: config.creator.rewardIdr,
      viewThreshold: config.creator.viewThreshold,
      simulation: true,
    };
  };

  const listCreatorPins = async ({ userId, pinId, limit: rawLimit, cursor: rawCursor }) => {
    await requireEnrolledCreator(userId);

    const threshold = config.creator.viewThreshold;
    const formatRow = (row) => {
      const qualifiedViews = Number(row.qualified_count || 0);
      const archived = Boolean(row.deleted_at);
      return {
        pinId: row.id,
        title: row.title,
        thumbnailUrl:
          !archived && row.image_id
            ? buildPinMediaUrls(
                config.publicBaseUrl,
                row.image_id,
                row.image_revision || null
              ).smallUrl
            : null,
        archived,
        rewardEligible: Boolean(row.reward_eligible),
        qualifiedViews,
        likes: Number(row.likes_count || 0),
        saves: Number(row.saves_count || 0),
        progress: qualifiedViews % threshold,
        viewThreshold: threshold,
        milestonesEarned: Number(row.milestones_earned || 0),
        simulatedIdr: Number(row.simulated_idr || 0),
        publishedAt: toIsoUtc(row.published_at),
      };
    };

    const baseSelect = `
      SELECT
        p.id,
        p.title,
        p.published_at,
        p.deleted_at,
        p.reward_eligible,
        p.qualified_count,
        pi.id AS image_id,
        pi.revision AS image_revision,
        (SELECT COUNT(*) FROM likes l WHERE l.pin_id = p.id) AS likes_count,
        (SELECT COUNT(*) FROM board_pins bp WHERE bp.pin_id = p.id) AS saves_count,
        (SELECT COUNT(*) FROM creator_rewards cr WHERE cr.pin_id = p.id) AS milestones_earned,
        (SELECT COALESCE(SUM(cr.amount_idr), 0) FROM creator_rewards cr WHERE cr.pin_id = p.id) AS simulated_idr
      FROM pins p
      LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
    `;

    if (pinId) {
      const [rows] = await pool.query(
        `${baseSelect} WHERE p.creator_id = ? AND p.id = ? LIMIT 1`,
        [userId, pinId]
      );
      if (rows.length === 0) {
        throw notFound('Creator post analytics not found.');
      }
      return { data: [formatRow(rows[0])], nextCursor: null };
    }

    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({ type: 'creator_pins', userId });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = [
      'p.creator_id = ?',
      '(p.deleted_at IS NULL OR EXISTS (SELECT 1 FROM creator_rewards cr2 WHERE cr2.pin_id = p.id))',
    ];
    const params = [userId];

    if (cursor) {
      if (
        typeof cursor.q !== 'number' ||
        typeof cursor.p !== 'string' ||
        typeof cursor.i !== 'string'
      ) {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push(
        '(p.qualified_count < ? OR (p.qualified_count = ? AND p.published_at < ?) OR (p.qualified_count = ? AND p.published_at = ? AND p.id < ?))'
      );
      params.push(cursor.q, cursor.q, cursor.p, cursor.q, cursor.p, cursor.i);
    }

    const [rows] = await pool.query(
      `${baseSelect}
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY p.qualified_count DESC, p.published_at DESC, p.id DESC
       LIMIT ?`,
      [...params, limit + 1]
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = pageRows.map(formatRow);

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          q: Number(pageRows[pageRows.length - 1].qualified_count),
          p: toMysqlUtc(pageRows[pageRows.length - 1].published_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  const listRewards = async ({ userId, limit: rawLimit, cursor: rawCursor }) => {
    await requireEnrolledCreator(userId);

    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({ type: 'creator_rewards', userId });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = ['cr.creator_id = ?'];
    const params = [userId];

    if (cursor) {
      if (typeof cursor.a !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push('(cr.awarded_at < ? OR (cr.awarded_at = ? AND cr.id < ?))');
      params.push(cursor.a, cursor.a, cursor.i);
    }

    const [rows] = await pool.query(
      `SELECT
         cr.id,
         cr.pin_id,
         cr.milestone_no,
         cr.rate_idr,
         cr.amount_idr,
         cr.awarded_at,
         p.title AS pin_title,
         p.deleted_at AS pin_deleted_at
       FROM creator_rewards cr
       INNER JOIN pins p ON p.id = cr.pin_id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY cr.awarded_at DESC, cr.id DESC
       LIMIT ?`,
      [...params, limit + 1]
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = pageRows.map((row) => ({
      id: row.id,
      pinId: row.pin_id,
      pinTitle: row.pin_title,
      pinArchived: Boolean(row.pin_deleted_at),
      milestoneNo: Number(row.milestone_no),
      rateIdr: Number(row.rate_idr),
      amountIdr: Number(row.amount_idr),
      awardedAt: toIsoUtc(row.awarded_at),
    }));

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          a: toMysqlUtc(pageRows[pageRows.length - 1].awarded_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  return {
    enroll,
    createViewSession,
    submitQualifiedView,
    getDashboard,
    listCreatorPins,
    listRewards,
  };
};
