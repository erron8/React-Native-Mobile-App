import { z } from 'zod';
import { badRequest, notFound, unprocessable } from '../utils/errors.js';
import {
  decodeCursor,
  encodeCursor,
  hashFilterContext,
  parseLimit,
} from '../utils/pagination.js';
import {
  serializeOwnUser,
  serializePublicUser,
  toMysqlUtc,
} from '../utils/serializers.js';
import {
  deleteMediaKeys,
  processAndStoreProfileImage,
} from './media.service.js';

const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name cannot be empty.')
    .max(60, 'Display name must be 60 characters or fewer.')
    .optional(),
  bio: z
    .string()
    .trim()
    .max(300, 'Bio must be 300 characters or fewer.')
    .optional(),
});

export const createUsersService = ({ pool, config, clock, pinsService, boardsService }) => {
  const fetchOwnUserRow = async (userId) => {
    const [rows] = await pool.query(
      `SELECT u.*, ca.status AS creator_status, ca.enrolled_at AS creator_enrolled_at
       FROM users u
       LEFT JOIN creator_accounts ca ON ca.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [userId]
    );
    if (rows.length === 0) throw notFound('User not found.');
    return rows[0];
  };

  const getPublicUser = async (userId) => {
    const [rows] = await pool.query(
      'SELECT id, username, display_name, bio, avatar_key, avatar_revision, cover_key, cover_revision FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (rows.length === 0) {
      throw notFound('User not found.');
    }
    return serializePublicUser(rows[0], config.publicBaseUrl);
  };

  const updateProfile = async ({ userId, body }) => {
    const parsed = updateProfileSchema.parse(body || {});
    const updates = [];
    const values = [];

    if (parsed.displayName !== undefined) {
      updates.push('display_name = ?');
      values.push(parsed.displayName);
    }
    if (parsed.bio !== undefined) {
      updates.push('bio = ?');
      values.push(parsed.bio);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(toMysqlUtc(clock()), userId);
      await pool.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
        values
      );
    }

    const row = await fetchOwnUserRow(userId);
    return serializeOwnUser(row, config.publicBaseUrl);
  };

  const updateProfileImage = async ({ userId, file, kind }) => {
    if (!file || !file.buffer) {
      throw unprocessable('An image file is required.', {
        image: 'Image is required.',
      });
    }

    const currentRow = await fetchOwnUserRow(userId);
    const oldKeys =
      kind === 'cover'
        ? [currentRow.cover_key, currentRow.cover_medium_key]
        : [currentRow.avatar_key, currentRow.avatar_small_key];

    const stored = await processAndStoreProfileImage({
      buffer: file.buffer,
      uploadDir: config.uploadDir,
      kind,
    });

    const column = kind === 'cover' ? 'cover_key' : 'avatar_key';
    const secondaryColumn =
      kind === 'cover' ? 'cover_medium_key' : 'avatar_small_key';
    const revisionColumn =
      kind === 'cover' ? 'cover_revision' : 'avatar_revision';
    try {
      await pool.query(
        `UPDATE users SET ${column} = ?, ${secondaryColumn} = ?, ${revisionColumn} = ?, updated_at = ? WHERE id = ?`,
        [stored.key, stored.secondaryKey, stored.revision, toMysqlUtc(clock()), userId]
      );
    } catch (error) {
      await deleteMediaKeys(config.uploadDir, [stored.key, stored.secondaryKey]);
      throw error;
    }

    const keysToDelete = oldKeys.filter(
      (k) => k && k !== stored.key && k !== stored.secondaryKey
    );
    if (keysToDelete.length > 0) {
      await deleteMediaKeys(config.uploadDir, keysToDelete);
    }

    const updatedRow = await fetchOwnUserRow(userId);
    return serializeOwnUser(updatedRow, config.publicBaseUrl);
  };

  const listUserPins = async ({ targetUserId, viewerId, limit: rawLimit, cursor: rawCursor }) => {
    await getPublicUser(targetUserId);

    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({ type: 'user_pins', targetUserId });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = [
      'p.creator_id = ?',
      "p.status = 'published'",
      'p.deleted_at IS NULL',
    ];
    const params = [targetUserId];

    if (cursor) {
      if (typeof cursor.p !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push('(p.published_at < ? OR (p.published_at = ? AND p.id < ?))');
      params.push(cursor.p, cursor.p, cursor.i);
    }

    const [rows] = await pool.query(
      `SELECT
         p.id,
         p.creator_id,
         p.category_id,
         p.title,
         p.description,
         p.status,
         p.published_at,
         p.allow_download,
         p.reward_eligible,
         u.username AS creator_username,
         u.display_name AS creator_display_name,
         u.avatar_key AS creator_avatar_key,
         u.avatar_revision AS creator_avatar_revision,
         c.name AS category_name,
         c.slug AS category_slug,
         pi.id AS image_id,
         pi.revision AS image_revision,
         pi.width AS image_width,
         pi.height AS image_height,
         pi.position AS image_position,
         pi.tiny_data_uri AS image_tiny_data_uri,
         (SELECT COUNT(*) FROM likes l WHERE l.pin_id = p.id) AS like_count
       FROM pins p
       INNER JOIN users u ON u.id = p.creator_id
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY p.published_at DESC, p.id DESC
       LIMIT ?`,
      [...params, limit + 1]
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = await pinsService.hydratePins(pageRows, viewerId, {
      includeDetail: false,
    });

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          p: toMysqlUtc(pageRows[pageRows.length - 1].published_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  const listUserBoards = async ({ targetUserId, viewerId, limit, cursor }) => {
    await getPublicUser(targetUserId);
    return boardsService.listUserBoards({ targetUserId, viewerId, limit, cursor });
  };

  const listSavedPins = async ({ userId, limit: rawLimit, cursor: rawCursor }) => {
    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({ type: 'me_saved', userId });
    const cursor = decodeCursor(rawCursor, filterHash);

    let cursorClause = '';
    const cursorParams = [];
    if (cursor) {
      if (typeof cursor.s !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      cursorClause =
        'WHERE (saved_agg.latest_saved_at < ? OR (saved_agg.latest_saved_at = ? AND saved_agg.id < ?))';
      cursorParams.push(cursor.s, cursor.s, cursor.i);
    }

    const [rows] = await pool.query(
      `SELECT * FROM (
         SELECT
           p.id,
           p.creator_id,
           p.category_id,
           p.title,
           p.description,
           p.status,
           p.published_at,
           p.allow_download,
           p.reward_eligible,
           u.username AS creator_username,
           u.display_name AS creator_display_name,
           u.avatar_key AS creator_avatar_key,
           u.avatar_revision AS creator_avatar_revision,
           c.name AS category_name,
           c.slug AS category_slug,
           pi.id AS image_id,
           pi.revision AS image_revision,
           pi.width AS image_width,
           pi.height AS image_height,
           pi.position AS image_position,
           pi.tiny_data_uri AS image_tiny_data_uri,
           (SELECT COUNT(*) FROM likes l WHERE l.pin_id = p.id) AS like_count,
           MAX(bp.saved_at) AS latest_saved_at
         FROM board_pins bp
         INNER JOIN boards b ON b.id = bp.board_id
         INNER JOIN pins p ON p.id = bp.pin_id
         INNER JOIN users u ON u.id = p.creator_id
         INNER JOIN categories c ON c.id = p.category_id
         LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
         WHERE b.owner_id = ?
           AND p.status = 'published'
           AND p.deleted_at IS NULL
         GROUP BY
           p.id, p.creator_id, p.category_id, p.title, p.description,
           p.status, p.published_at, p.allow_download, p.reward_eligible,
           u.username, u.display_name, u.avatar_key, u.avatar_revision,
           c.name, c.slug, pi.id, pi.revision, pi.width, pi.height, pi.position, pi.tiny_data_uri
       ) AS saved_agg
       ${cursorClause}
       ORDER BY saved_agg.latest_saved_at DESC, saved_agg.id DESC
       LIMIT ?`,
      [userId, ...cursorParams, limit + 1]
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = await pinsService.hydratePins(pageRows, userId, {
      includeDetail: false,
    });

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          s: toMysqlUtc(pageRows[pageRows.length - 1].latest_saved_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  return {
    getPublicUser,
    updateProfile,
    updateProfileImage,
    listUserPins,
    listUserBoards,
    listSavedPins,
  };
};
