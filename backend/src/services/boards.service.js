import crypto from 'node:crypto';
import { z } from 'zod';
import { withTransaction } from '../config/db.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import {
  decodeCursor,
  encodeCursor,
  escapeSqlLike,
  hashFilterContext,
  parseLimit,
} from '../utils/pagination.js';
import { serializeBoard, toMysqlUtc } from '../utils/serializers.js';

const createBoardSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Board name is required.')
    .max(80, 'Board name must be 80 characters or fewer.'),
  description: z
    .string()
    .trim()
    .max(500, 'Description must be 500 characters or fewer.')
    .default(''),
  isPrivate: z.boolean().default(true),
  initialPinId: z.string().trim().min(1).max(64).optional(),
});

const patchBoardSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Board name cannot be empty.')
    .max(80, 'Board name must be 80 characters or fewer.')
    .optional(),
  description: z
    .string()
    .trim()
    .max(500, 'Description must be 500 characters or fewer.')
    .optional(),
  isPrivate: z.boolean().optional(),
});

export const createBoardsService = ({ pool, config, clock, pinsService }) => {
  const hydrateBoards = async (boardRows, executor = pool) => {
    if (boardRows.length === 0) return [];
    const boardIds = boardRows.map((b) => b.id);
    const placeholders = boardIds.map(() => '?').join(', ');

    const [countRows] = await executor.query(
      `SELECT bp.board_id, COUNT(*) AS pin_count
       FROM board_pins bp
       INNER JOIN pins p ON p.id = bp.pin_id
       WHERE bp.board_id IN (${placeholders})
         AND p.status = 'published'
         AND p.deleted_at IS NULL
       GROUP BY bp.board_id`,
      boardIds
    );
    const countMap = new Map(
      countRows.map((r) => [r.board_id, Number(r.pin_count)])
    );

    const [coverRows] = await executor.query(
      `SELECT bp.board_id, pi.id AS media_id, pi.revision AS media_revision, bp.saved_at
       FROM board_pins bp
       INNER JOIN pins p ON p.id = bp.pin_id
       INNER JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
       WHERE bp.board_id IN (${placeholders})
         AND p.status = 'published'
         AND p.deleted_at IS NULL
       ORDER BY bp.board_id ASC, bp.saved_at DESC, bp.pin_id DESC`,
      boardIds
    );
    const coverMap = new Map();
    for (const row of coverRows) {
      if (!coverMap.has(row.board_id)) coverMap.set(row.board_id, []);
      const list = coverMap.get(row.board_id);
      if (list.length < 2) {
        list.push({ id: row.media_id, revision: row.media_revision || null });
      }
    }

    return boardRows.map((row) =>
      serializeBoard(
        {
          ...row,
          pin_count: countMap.get(row.id) || 0,
        },
        {
          publicBaseUrl: config.publicBaseUrl,
          coverMediaItems: coverMap.get(row.id) || [],
        }
      )
    );
  };

  const getBoardRowForOwnerAction = async (boardId, userId, executor = pool) => {
    const [rows] = await executor.query(
      'SELECT * FROM boards WHERE id = ? LIMIT 1',
      [boardId]
    );
    if (rows.length === 0) {
      throw notFound('Board not found.');
    }
    const board = rows[0];
    if (board.owner_id !== userId) {
      if (board.is_private) {
        throw notFound('Board not found.');
      }
      throw forbidden('Only the board owner can modify this board.');
    }
    return board;
  };

  const listOwnedBoards = async ({ ownerId, q: rawQ, limit: rawLimit, cursor: rawCursor }) => {
    const limit = parseLimit(rawLimit);
    const normalizedQ = typeof rawQ === 'string' ? rawQ.trim().toLowerCase() : '';
    const filterHash = hashFilterContext({
      type: 'owned_boards',
      ownerId,
      q: normalizedQ,
    });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = ['owner_id = ?'];
    const params = [ownerId];

    if (normalizedQ) {
      whereClauses.push("LOWER(title) LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeSqlLike(normalizedQ)}%`);
    }

    if (cursor) {
      if (typeof cursor.u !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push('(updated_at < ? OR (updated_at = ? AND id < ?))');
      params.push(cursor.u, cursor.u, cursor.i);
    }

    const [rows] = await pool.query(
      `SELECT * FROM boards
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY updated_at DESC, id DESC
       LIMIT ?`,
      [...params, limit + 1]
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = await hydrateBoards(pageRows);

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          u: toMysqlUtc(pageRows[pageRows.length - 1].updated_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  const listUserBoards = async ({ targetUserId, viewerId, limit: rawLimit, cursor: rawCursor }) => {
    const isOwner = viewerId === targetUserId;
    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({
      type: 'user_boards',
      targetUserId,
      isOwner,
    });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = ['owner_id = ?'];
    const params = [targetUserId];
    if (!isOwner) {
      whereClauses.push('is_private = 0');
    }

    if (cursor) {
      if (typeof cursor.u !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push('(updated_at < ? OR (updated_at = ? AND id < ?))');
      params.push(cursor.u, cursor.u, cursor.i);
    }

    const [rows] = await pool.query(
      `SELECT * FROM boards
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY updated_at DESC, id DESC
       LIMIT ?`,
      [...params, limit + 1]
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = await hydrateBoards(pageRows);

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          u: toMysqlUtc(pageRows[pageRows.length - 1].updated_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  const createBoard = async ({ ownerId, body }) => {
    const parsed = createBoardSchema.parse(body || {});
    const boardId = `brd_${crypto.randomUUID().replace(/-/g, '')}`;
    const nowMysql = toMysqlUtc(clock());

    await withTransaction(pool, async (conn) => {
      await conn.query(
        `INSERT INTO boards (id, owner_id, title, description, is_private, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          boardId,
          ownerId,
          parsed.title,
          parsed.description,
          parsed.isPrivate ? 1 : 0,
          nowMysql,
          nowMysql,
        ]
      );

      if (parsed.initialPinId) {
        const [pinRows] = await conn.query(
          `SELECT id, creator_id
           FROM pins
           WHERE id = ? AND status = 'published' AND deleted_at IS NULL
           LIMIT 1`,
          [parsed.initialPinId]
        );
        if (pinRows.length === 0) {
          throw notFound('Initial pin not found or no longer available.');
        }

        await conn.query(
          `INSERT INTO board_pins (board_id, pin_id, saved_at)
           VALUES (?, ?, ?)`,
          [boardId, parsed.initialPinId, nowMysql]
        );

        if (pinRows[0].creator_id !== ownerId) {
          const notifId = `ntf_${crypto.randomUUID().replace(/-/g, '')}`;
          await conn.query(
            `INSERT INTO notifications (id, recipient_id, actor_id, type, pin_id, created_at)
             VALUES (?, ?, ?, 'save', ?, ?)`,
            [notifId, pinRows[0].creator_id, ownerId, parsed.initialPinId, nowMysql]
          );
        }
      }
    });

    const [rows] = await pool.query('SELECT * FROM boards WHERE id = ? LIMIT 1', [
      boardId,
    ]);
    const hydrated = await hydrateBoards(rows);
    return hydrated[0];
  };

  const getBoardDetail = async ({ boardId, viewerId, limit: rawLimit, cursor: rawCursor }) => {
    const [boardRows] = await pool.query(
      'SELECT * FROM boards WHERE id = ? LIMIT 1',
      [boardId]
    );
    if (boardRows.length === 0) {
      throw notFound('Board not found.');
    }
    const boardRow = boardRows[0];
    if (boardRow.is_private && boardRow.owner_id !== viewerId) {
      throw notFound('Board not found.');
    }

    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({ type: 'board_pins', boardId });
    const cursor = decodeCursor(rawCursor, filterHash);

    const whereClauses = [
      'bp.board_id = ?',
      "p.status = 'published'",
      'p.deleted_at IS NULL',
    ];
    const params = [boardId];

    if (cursor) {
      if (typeof cursor.s !== 'string' || typeof cursor.i !== 'string') {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      whereClauses.push('(bp.saved_at < ? OR (bp.saved_at = ? AND bp.pin_id < ?))');
      params.push(cursor.s, cursor.s, cursor.i);
    }

    const [pinRows] = await pool.query(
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
         (SELECT COUNT(*) FROM likes l WHERE l.pin_id = p.id) AS like_count,
         bp.saved_at
       FROM board_pins bp
       INNER JOIN pins p ON p.id = bp.pin_id
       INNER JOIN users u ON u.id = p.creator_id
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY bp.saved_at DESC, bp.pin_id DESC
       LIMIT ?`,
      [...params, limit + 1]
    );

    const hasMore = pinRows.length > limit;
    const pageRows = hasMore ? pinRows.slice(0, limit) : pinRows;

    const [hydratedBoards, hydratedPins] = await Promise.all([
      hydrateBoards([boardRow]),
      pinsService.hydratePins(pageRows, viewerId, { includeDetail: false }),
    ]);

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          s: toMysqlUtc(pageRows[pageRows.length - 1].saved_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return {
      board: hydratedBoards[0],
      pins: hydratedPins,
      nextCursor,
    };
  };

  const updateBoard = async ({ boardId, userId, body }) => {
    const parsed = patchBoardSchema.parse(body || {});
    await getBoardRowForOwnerAction(boardId, userId);

    const updates = [];
    const values = [];
    if (parsed.title !== undefined) {
      updates.push('title = ?');
      values.push(parsed.title);
    }
    if (parsed.description !== undefined) {
      updates.push('description = ?');
      values.push(parsed.description);
    }
    if (parsed.isPrivate !== undefined) {
      updates.push('is_private = ?');
      values.push(parsed.isPrivate ? 1 : 0);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(toMysqlUtc(clock()), boardId, userId);
      await pool.query(
        `UPDATE boards SET ${updates.join(', ')} WHERE id = ? AND owner_id = ?`,
        values
      );
    }

    const [rows] = await pool.query('SELECT * FROM boards WHERE id = ? LIMIT 1', [
      boardId,
    ]);
    const hydrated = await hydrateBoards(rows);
    return hydrated[0];
  };

  const deleteBoard = async ({ boardId, userId }) => {
    await getBoardRowForOwnerAction(boardId, userId);
    await pool.query('DELETE FROM boards WHERE id = ? AND owner_id = ?', [
      boardId,
      userId,
    ]);
  };

  const savePinToBoard = async ({ boardId, pinId, userId }) => {
    return withTransaction(pool, async (conn) => {
      await getBoardRowForOwnerAction(boardId, userId, conn);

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
        `INSERT IGNORE INTO board_pins (board_id, pin_id, saved_at)
         VALUES (?, ?, ?)`,
        [boardId, pinId, nowMysql]
      );

      await conn.query('UPDATE boards SET updated_at = ? WHERE id = ?', [
        nowMysql,
        boardId,
      ]);

      if (insertResult.affectedRows === 1 && pinRows[0].creator_id !== userId) {
        const notifId = `ntf_${crypto.randomUUID().replace(/-/g, '')}`;
        await conn.query(
          `INSERT INTO notifications (id, recipient_id, actor_id, type, pin_id, created_at)
           VALUES (?, ?, ?, 'save', ?, ?)`,
          [notifId, pinRows[0].creator_id, userId, pinId, nowMysql]
        );
      }

      const [boardRows] = await conn.query(
        'SELECT * FROM boards WHERE id = ? LIMIT 1',
        [boardId]
      );
      const hydrated = await hydrateBoards(boardRows, conn);

      return {
        saved: true,
        board: hydrated[0],
      };
    });
  };

  const removePinFromBoard = async ({ boardId, pinId, userId }) => {
    await getBoardRowForOwnerAction(boardId, userId);
    await pool.query('DELETE FROM board_pins WHERE board_id = ? AND pin_id = ?', [
      boardId,
      pinId,
    ]);
  };

  return {
    hydrateBoards,
    listOwnedBoards,
    listUserBoards,
    createBoard,
    getBoardDetail,
    updateBoard,
    deleteBoard,
    savePinToBoard,
    removePinFromBoard,
  };
};
