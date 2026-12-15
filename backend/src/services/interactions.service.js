import crypto from 'node:crypto';
import { z } from 'zod';
import { withTransaction } from '../config/db.js';
import { notFound } from '../utils/errors.js';
import { toMysqlUtc } from '../utils/serializers.js';

const reportSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Please select or enter a reason.')
    .max(500, 'Report reason must be 500 characters or fewer.'),
});

export const createInteractionsService = ({ pool, clock }) => {
  const likePin = async ({ pinId, userId }) => {
    return withTransaction(pool, async (conn) => {
      const [pinRows] = await conn.query(
        `SELECT id, creator_id
         FROM pins
         WHERE id = ? AND status = 'published' AND deleted_at IS NULL
         LIMIT 1`,
        [pinId]
      );
      if (pinRows.length === 0) {
        throw notFound('Pin not found.');
      }

      const nowMysql = toMysqlUtc(clock());
      const [insertResult] = await conn.query(
        `INSERT IGNORE INTO likes (user_id, pin_id, created_at)
         VALUES (?, ?, ?)`,
        [userId, pinId, nowMysql]
      );

      if (insertResult.affectedRows === 1 && pinRows[0].creator_id !== userId) {
        const notifId = `ntf_${crypto.randomUUID().replace(/-/g, '')}`;
        await conn.query(
          `INSERT INTO notifications (id, recipient_id, actor_id, type, pin_id, created_at)
           VALUES (?, ?, ?, 'like', ?, ?)`,
          [notifId, pinRows[0].creator_id, userId, pinId, nowMysql]
        );
      }

      const [countRows] = await conn.query(
        'SELECT COUNT(*) AS like_count FROM likes WHERE pin_id = ?',
        [pinId]
      );

      return {
        liked: true,
        likeCount: Number(countRows[0].like_count),
      };
    });
  };

  const unlikePin = async ({ pinId, userId }) => {
    const [pinRows] = await pool.query(
      `SELECT id FROM pins WHERE id = ? AND status = 'published' AND deleted_at IS NULL LIMIT 1`,
      [pinId]
    );
    if (pinRows.length === 0) {
      throw notFound('Pin not found.');
    }
    await pool.query('DELETE FROM likes WHERE user_id = ? AND pin_id = ?', [
      userId,
      pinId,
    ]);
  };

  const hidePin = async ({ pinId, userId }) => {
    const [pinRows] = await pool.query(
      `SELECT id FROM pins WHERE id = ? AND status = 'published' AND deleted_at IS NULL LIMIT 1`,
      [pinId]
    );
    if (pinRows.length === 0) {
      throw notFound('Pin not found.');
    }
    const nowMysql = toMysqlUtc(clock());
    await pool.query(
      `INSERT IGNORE INTO hidden_pins (user_id, pin_id, created_at)
       VALUES (?, ?, ?)`,
      [userId, pinId, nowMysql]
    );
    return { hidden: true };
  };

  const reportPin = async ({ pinId, userId, body }) => {
    const parsed = reportSchema.parse(body || {});

    return withTransaction(pool, async (conn) => {
      const [pinRows] = await conn.query(
        `SELECT id FROM pins WHERE id = ? AND status = 'published' AND deleted_at IS NULL LIMIT 1 FOR UPDATE`,
        [pinId]
      );
      if (pinRows.length === 0) {
        throw notFound('Pin not found.');
      }

      const [existing] = await conn.query(
        `SELECT id, status FROM reports
         WHERE reporter_id = ? AND pin_id = ? AND status = 'open'
         LIMIT 1`,
        [userId, pinId]
      );

      if (existing.length > 0) {
        return { created: false, status: 'open' };
      }

      const reportId = `rep_${crypto.randomUUID().replace(/-/g, '')}`;
      const nowMysql = toMysqlUtc(clock());
      await conn.query(
        `INSERT INTO reports (id, reporter_id, pin_id, reason, status, created_at)
         VALUES (?, ?, ?, ?, 'open', ?)`,
        [reportId, userId, pinId, parsed.reason, nowMysql]
      );

      return { created: true, status: 'open' };
    });
  };

  return { likePin, unlikePin, hidePin, reportPin };
};
