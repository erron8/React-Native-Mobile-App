import { badRequest, notFound } from '../utils/errors.js';
import {
  decodeCursor,
  encodeCursor,
  hashFilterContext,
  parseLimit,
} from '../utils/pagination.js';
import { toIsoUtc, toMysqlUtc } from '../utils/serializers.js';
import { buildPinMediaUrls, buildUserMediaUrl } from './media.service.js';

export const createNotificationsService = ({ pool, config, clock }) => {
  const serializeEvent = (row) => {
    const pinAvailable = Boolean(
      row.pin_id && row.pin_status === 'published' && !row.pin_deleted_at
    );

    return {
      id: row.id,
      type: row.type,
      pinId: row.pin_id || null,
      pinTitle: row.pin_title || null,
      pinAvailable,
      pinThumbnailUrl:
        pinAvailable && row.pin_image_id
          ? buildPinMediaUrls(
              config.publicBaseUrl,
              row.pin_image_id,
              row.pin_image_revision || null
            ).smallUrl
          : null,
      actor: row.actor_id
        ? {
            id: row.actor_id,
            username: row.actor_username,
            displayName: row.actor_display_name,
            avatarUrl: buildUserMediaUrl(
              config.publicBaseUrl,
              row.actor_avatar_key,
              'small',
              row.actor_avatar_revision || null
            ),
          }
        : null,
      reward: row.reward_id
        ? {
            id: row.reward_id,
            milestoneNo: Number(row.reward_milestone_no),
            amountIdr: Number(row.reward_amount_idr),
          }
        : null,
      createdAt: toIsoUtc(row.created_at),
      readAt: toIsoUtc(row.read_at),
    };
  };

  const BASE_SELECT = `
    SELECT
      n.id,
      n.recipient_id,
      n.actor_id,
      n.type,
      n.pin_id,
      n.reward_id,
      n.read_at,
      n.created_at,
      a.username AS actor_username,
      a.display_name AS actor_display_name,
      a.avatar_key AS actor_avatar_key,
      a.avatar_revision AS actor_avatar_revision,
      p.title AS pin_title,
      p.status AS pin_status,
      p.deleted_at AS pin_deleted_at,
      pi.id AS pin_image_id,
      pi.revision AS pin_image_revision,
      cr.milestone_no AS reward_milestone_no,
      cr.amount_idr AS reward_amount_idr
    FROM notifications n
    LEFT JOIN users a ON a.id = n.actor_id
    LEFT JOIN pins p ON p.id = n.pin_id
    LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
    LEFT JOIN creator_rewards cr ON cr.id = n.reward_id
  `;

  const listNotifications = async ({ userId, limit: rawLimit, cursor: rawCursor }) => {
    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({ type: 'notifications', userId });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = ['n.recipient_id = ?'];
    const params = [userId];

    if (cursor) {
      if (typeof cursor.c !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push('(n.created_at < ? OR (n.created_at = ? AND n.id < ?))');
      params.push(cursor.c, cursor.c, cursor.i);
    }

    const [[rows], [unreadRows]] = await Promise.all([
      pool.query(
        `${BASE_SELECT}
         WHERE ${whereClauses.join(' AND ')}
         ORDER BY n.created_at DESC, n.id DESC
         LIMIT ?`,
        [...params, limit + 1]
      ),
      pool.query(
        'SELECT COUNT(*) AS unread_count FROM notifications WHERE recipient_id = ? AND read_at IS NULL',
        [userId]
      ),
    ]);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = pageRows.map(serializeEvent);

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          c: toMysqlUtc(pageRows[pageRows.length - 1].created_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return {
      data,
      nextCursor,
      unreadCount: Number(unreadRows[0].unread_count),
    };
  };

  const markAsRead = async ({ notificationId, userId }) => {
    const [existing] = await pool.query(
      'SELECT id, read_at FROM notifications WHERE id = ? AND recipient_id = ? LIMIT 1',
      [notificationId, userId]
    );
    if (existing.length === 0) {
      throw notFound('Notification not found.');
    }

    if (!existing[0].read_at) {
      await pool.query(
        'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND recipient_id = ?',
        [toMysqlUtc(clock()), notificationId, userId]
      );
    }

    const [rows] = await pool.query(
      `${BASE_SELECT} WHERE n.id = ? AND n.recipient_id = ? LIMIT 1`,
      [notificationId, userId]
    );
    return serializeEvent(rows[0]);
  };

  const markAllAsRead = async ({ userId }) => {
    await pool.query(
      'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE recipient_id = ? AND read_at IS NULL',
      [toMysqlUtc(clock()), userId]
    );
    return { unreadCount: 0 };
  };

  return {
    listNotifications,
    markAsRead,
    markAllAsRead,
  };
};
