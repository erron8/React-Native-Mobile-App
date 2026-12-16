import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { withTransaction } from '../config/db.js';
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  unprocessable,
} from '../utils/errors.js';
import {
  decodeCursor,
  encodeCursor,
  escapeSqlLike,
  hashFilterContext,
  parseLimit,
} from '../utils/pagination.js';
import { serializePin, toMysqlUtc } from '../utils/serializers.js';
import {
  deleteMediaKeys,
  processAndStorePinImage,
  resolveSafeMediaPath,
} from './media.service.js';

const normalizeTagsInput = (rawTags) => {
  if (rawTags === undefined || rawTags === null || rawTags === '') return [];
  let list = rawTags;
  if (typeof rawTags === 'string') {
    const trimmed = rawTags.trim();
    if (!trimmed) return [];
    try {
      list = JSON.parse(trimmed);
    } catch {
      list = trimmed.split(',');
    }
  }
  if (!Array.isArray(list)) {
    throw unprocessable('Tags must be a list of short labels.', {
      tags: 'Invalid tags format.',
    });
  }
  const seen = new Set();
  const normalized = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');
    if (!clean) continue;
    if (clean.length > 32) {
      throw unprocessable('Each tag must be 32 characters or fewer.', {
        tags: 'Tag is too long (max 32 characters).',
      });
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }
  if (normalized.length > 10) {
    throw unprocessable('You can add up to 10 distinct tags.', {
      tags: 'Maximum 10 distinct tags allowed.',
    });
  }
  return normalized;
};

const parseBooleanField = (value, defaultValue = false) => {
  if (value === undefined || value === null || value === '') return defaultValue;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1' || value === 1) return true;
  if (value === 'false' || value === '0' || value === 0) return false;
  throw unprocessable('allowDownload must be a boolean.', {
    allowDownload: 'Invalid boolean value.',
  });
};

const createPinSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required.')
    .max(120, 'Title must be 120 characters or fewer.'),
  categoryId: z.string().trim().min(1, 'Category is required.').max(64),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must be 2,000 characters or fewer.')
    .default(''),
});

const ALLOWED_PATCH_KEYS = new Set([
  'title',
  'description',
  'categoryId',
  'tags',
  'allowDownload',
]);

const patchPinSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be empty.')
    .max(120, 'Title must be 120 characters or fewer.')
    .optional(),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must be 2,000 characters or fewer.')
    .optional(),
  categoryId: z.string().trim().min(1).max(64).optional(),
  tags: z.any().optional(),
  allowDownload: z.union([z.boolean(), z.string(), z.number()]).optional(),
});

const BASE_PIN_SELECT = `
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
    (SELECT COUNT(*) FROM likes l WHERE l.pin_id = p.id) AS like_count
  FROM pins p
  INNER JOIN users u ON u.id = p.creator_id
  INNER JOIN categories c ON c.id = p.category_id
  LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
`;

export const createPinsService = ({ pool, config, clock }) => {
  const hydratePins = async (rows, viewerId, { includeDetail = true } = {}) => {
    if (rows.length === 0) return [];
    const pinIds = rows.map((r) => r.id);
    const placeholders = pinIds.map(() => '?').join(', ');

    const tagsByPin = new Map();
    if (includeDetail) {
      const [tagRows] = await pool.query(
        `SELECT pt.pin_id, t.normalized_name
         FROM pin_tags pt
         INNER JOIN tags t ON t.id = pt.tag_id
         WHERE pt.pin_id IN (${placeholders})
         ORDER BY t.normalized_name ASC`,
        pinIds
      );
      for (const row of tagRows) {
        if (!tagsByPin.has(row.pin_id)) tagsByPin.set(row.pin_id, []);
        tagsByPin.get(row.pin_id).push(row.normalized_name);
      }
    }

    const likedSet = new Set();
    const savedBoardsByPin = new Map();

    if (viewerId) {
      const [likeRows] = await pool.query(
        `SELECT pin_id FROM likes WHERE user_id = ? AND pin_id IN (${placeholders})`,
        [viewerId, ...pinIds]
      );
      for (const row of likeRows) {
        likedSet.add(row.pin_id);
      }

      const [saveRows] = await pool.query(
        `SELECT bp.pin_id, bp.board_id
         FROM board_pins bp
         INNER JOIN boards b ON b.id = bp.board_id
         WHERE b.owner_id = ? AND bp.pin_id IN (${placeholders})
         ORDER BY bp.saved_at DESC`,
        [viewerId, ...pinIds]
      );
      for (const row of saveRows) {
        if (!savedBoardsByPin.has(row.pin_id)) {
          savedBoardsByPin.set(row.pin_id, []);
        }
        savedBoardsByPin.get(row.pin_id).push(row.board_id);
      }
    }

    return rows.map((row) =>
      serializePin(
        {
          ...row,
          liked: likedSet.has(row.id),
        },
        {
          publicBaseUrl: config.publicBaseUrl,
          tags: tagsByPin.get(row.id) || [],
          savedBoardIds: savedBoardsByPin.get(row.id) || [],
          includeDetail,
        }
      )
    );
  };

  const listCategories = async () => {
    const [rows] = await pool.query(
      'SELECT id, name, slug FROM categories ORDER BY name ASC'
    );
    return rows;
  };

  const getFeed = async ({ categoryId, limit: rawLimit, cursor: rawCursor, viewerId }) => {
    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({
      type: 'feed',
      categoryId: categoryId || null,
    });
    const cursor = decodeCursor(rawCursor, filterHash);

    const weekAgoMysql = toMysqlUtc(new Date(clock().getTime() - 7 * 86400 * 1000));
    const whereClauses = ["p.status = 'published'", 'p.deleted_at IS NULL'];
    const whereParams = [];

    if (categoryId) {
      whereClauses.push('p.category_id = ?');
      whereParams.push(categoryId);
    }

    if (viewerId) {
      whereClauses.push(
        'NOT EXISTS (SELECT 1 FROM hidden_pins hp WHERE hp.user_id = ? AND hp.pin_id = p.id)'
      );
      whereParams.push(viewerId);
    }

    const scoreExpr = `(
      2 * (SELECT COUNT(DISTINCT b.owner_id)
           FROM board_pins bp
           INNER JOIN boards b ON b.id = bp.board_id
           WHERE bp.pin_id = p.id)
      + (SELECT COUNT(*) FROM likes l2 WHERE l2.pin_id = p.id)
      + IF(p.published_at >= ?, 5, 0)
    )`;

    let cursorClause = '';
    const cursorParams = [];
    if (cursor) {
      if (
        typeof cursor.s !== 'number' ||
        typeof cursor.p !== 'string' ||
        typeof cursor.i !== 'string'
      ) {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      cursorClause = `
        WHERE (
          ranked.feed_score < ?
          OR (ranked.feed_score = ? AND ranked.published_at < ?)
          OR (ranked.feed_score = ? AND ranked.published_at = ? AND ranked.id < ?)
        )
      `;
      cursorParams.push(
        cursor.s,
        cursor.s,
        cursor.p,
        cursor.s,
        cursor.p,
        cursor.i
      );
    }

    const sql = `
      SELECT * FROM (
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
          ${scoreExpr} AS feed_score
        FROM pins p
        INNER JOIN users u ON u.id = p.creator_id
        INNER JOIN categories c ON c.id = p.category_id
        LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
        WHERE ${whereClauses.join(' AND ')}
      ) AS ranked
      ${cursorClause}
      ORDER BY ranked.feed_score DESC, ranked.published_at DESC, ranked.id DESC
      LIMIT ?
    `;

    const params = [weekAgoMysql, ...whereParams, ...cursorParams, limit + 1];
    const [rows] = await pool.query(sql, params);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = await hydratePins(pageRows, viewerId, { includeDetail: false });

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          s: Number(pageRows[pageRows.length - 1].feed_score),
          p: toMysqlUtc(pageRows[pageRows.length - 1].published_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  const getPinById = async (pinId, viewerId) => {
    const [rows] = await pool.query(
      `${BASE_PIN_SELECT}
       WHERE p.id = ? AND p.status = 'published' AND p.deleted_at IS NULL
       LIMIT 1`,
      [pinId]
    );
    if (rows.length === 0) {
      throw notFound('Pin not found.');
    }
    const hydrated = await hydratePins(rows, viewerId, { includeDetail: true });
    return hydrated[0];
  };

  const getRelatedPins = async (pinId, viewerId) => {
    const [sourceRows] = await pool.query(
      `SELECT id, creator_id, category_id
       FROM pins
       WHERE id = ? AND status = 'published' AND deleted_at IS NULL
       LIMIT 1`,
      [pinId]
    );
    if (sourceRows.length === 0) {
      throw notFound('Pin not found.');
    }
    const source = sourceRows[0];

    const [sourceTagRows] = await pool.query(
      'SELECT tag_id FROM pin_tags WHERE pin_id = ?',
      [pinId]
    );
    const sourceTagIds = new Set(sourceTagRows.map((r) => r.tag_id));

    const whereClauses = [
      "p.status = 'published'",
      'p.deleted_at IS NULL',
      'p.id <> ?',
    ];
    const params = [pinId];
    if (viewerId) {
      whereClauses.push(
        'NOT EXISTS (SELECT 1 FROM hidden_pins hp WHERE hp.user_id = ? AND hp.pin_id = p.id)'
      );
      params.push(viewerId);
    }

    const [candidateRows] = await pool.query(
      `${BASE_PIN_SELECT}
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY p.published_at DESC, p.id DESC
       LIMIT 200`,
      params
    );

    if (candidateRows.length === 0) {
      return { related: [], discover: [] };
    }

    const candIds = candidateRows.map((r) => r.id);
    const candPlaceholders = candIds.map(() => '?').join(', ');

    const [candTagRows] = await pool.query(
      `SELECT pin_id, tag_id FROM pin_tags WHERE pin_id IN (${candPlaceholders})`,
      candIds
    );
    const candTagMap = new Map();
    for (const row of candTagRows) {
      if (!candTagMap.has(row.pin_id)) candTagMap.set(row.pin_id, new Set());
      candTagMap.get(row.pin_id).add(row.tag_id);
    }

    const [engagedRows] = await pool.query(
      `SELECT pin_id, COUNT(DISTINCT member_id) AS engaged_count
       FROM (
         SELECT pin_id, user_id AS member_id FROM likes WHERE pin_id IN (${candPlaceholders})
         UNION
         SELECT bp.pin_id, b.owner_id AS member_id
         FROM board_pins bp
         INNER JOIN boards b ON b.id = bp.board_id
         WHERE bp.pin_id IN (${candPlaceholders})
       ) AS members
       GROUP BY pin_id`,
      [...candIds, ...candIds]
    );
    const engagedMap = new Map(
      engagedRows.map((r) => [r.pin_id, Number(r.engaged_count)])
    );

    const sevenDaysAgoMs = clock().getTime() - 7 * 86400 * 1000;

    const scoredRelated = [];
    const fallbackCandidates = [];

    for (const row of candidateRows) {
      const sameCategory = row.category_id === source.category_id;
      const candTags = candTagMap.get(row.id) || new Set();
      let sharedTags = 0;
      for (const tagId of candTags) {
        if (sourceTagIds.has(tagId)) sharedTags += 1;
      }

      if (sameCategory || sharedTags > 0) {
        const categoryScore = sameCategory ? 40 : 0;
        const tagScore = Math.min(sharedTags, 3) * 15;
        const authorScore = row.creator_id === source.creator_id ? 5 : 0;
        const publishedMs = new Date(row.published_at).getTime();
        const recencyScore = publishedMs >= sevenDaysAgoMs ? 5 : 0;
        const engagedScore = Math.min(engagedMap.get(row.id) || 0, 5);
        const totalScore =
          categoryScore + tagScore + authorScore + recencyScore + engagedScore;

        scoredRelated.push({
          row,
          score: totalScore,
          publishedMs,
        });
      } else {
        fallbackCandidates.push(row);
      }
    }

    scoredRelated.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.publishedMs !== a.publishedMs) return b.publishedMs - a.publishedMs;
      return b.row.id.localeCompare(a.row.id);
    });

    const relatedRows = scoredRelated.slice(0, 12).map((item) => item.row);
    const remainingSlots = Math.max(0, 12 - relatedRows.length);
    const discoverRows = fallbackCandidates.slice(0, remainingSlots);

    const [related, discover] = await Promise.all([
      hydratePins(relatedRows, viewerId, { includeDetail: false }),
      hydratePins(discoverRows, viewerId, { includeDetail: false }),
    ]);

    return { related, discover };
  };

  const searchPins = async ({ q: rawQ, categoryId, limit: rawLimit, cursor: rawCursor, viewerId }) => {
    const normalizedQ =
      typeof rawQ === 'string'
        ? rawQ.trim().replace(/\s+/g, ' ').toLowerCase()
        : '';

    if (normalizedQ.length > 120) {
      throw unprocessable('Search query must be 120 characters or fewer.', {
        q: 'Query is too long.',
      });
    }

    if (!normalizedQ && !categoryId) {
      return getFeed({ categoryId: undefined, limit: rawLimit, cursor: rawCursor, viewerId });
    }

    if (!normalizedQ && categoryId) {
      return getFeed({ categoryId, limit: rawLimit, cursor: rawCursor, viewerId });
    }

    const limit = parseLimit(rawLimit);
    const filterHash = hashFilterContext({
      type: 'search',
      q: normalizedQ,
      categoryId: categoryId || null,
    });
    const cursor = decodeCursor(rawCursor, filterHash);

    const escaped = escapeSqlLike(normalizedQ);
    const prefixPattern = `${escaped}%`;
    const containsPattern = `%${escaped}%`;

    const whereClauses = ["p.status = 'published'", 'p.deleted_at IS NULL'];
    const whereParams = [];

    if (categoryId) {
      whereClauses.push('p.category_id = ?');
      whereParams.push(categoryId);
    }

    if (viewerId) {
      whereClauses.push(
        'NOT EXISTS (SELECT 1 FROM hidden_pins hp WHERE hp.user_id = ? AND hp.pin_id = p.id)'
      );
      whereParams.push(viewerId);
    }

    whereClauses.push(`(
      LOWER(p.title) LIKE ? ESCAPE '\\\\'
      OR LOWER(p.description) LIKE ? ESCAPE '\\\\'
      OR LOWER(c.name) = ?
      OR LOWER(c.slug) = ?
      OR EXISTS (
        SELECT 1
        FROM pin_tags pt
        INNER JOIN tags t ON t.id = pt.tag_id
        WHERE pt.pin_id = p.id AND t.normalized_name = ?
      )
    )`);
    whereParams.push(
      containsPattern,
      containsPattern,
      normalizedQ,
      normalizedQ,
      normalizedQ
    );

    const rankExpr = `
      CASE
        WHEN LOWER(p.title) = ? THEN 500
        WHEN LOWER(p.title) LIKE ? ESCAPE '\\\\' THEN 400
        WHEN LOWER(p.title) LIKE ? ESCAPE '\\\\' THEN 300
        WHEN LOWER(c.name) = ? OR LOWER(c.slug) = ? OR EXISTS (
          SELECT 1
          FROM pin_tags pt2
          INNER JOIN tags t2 ON t2.id = pt2.tag_id
          WHERE pt2.pin_id = p.id AND t2.normalized_name = ?
        ) THEN 200
        ELSE 100
      END
    `;
    const rankParams = [
      normalizedQ,
      prefixPattern,
      containsPattern,
      normalizedQ,
      normalizedQ,
      normalizedQ,
    ];

    let cursorClause = '';
    const cursorParams = [];
    if (cursor) {
      if (
        typeof cursor.r !== 'number' ||
        typeof cursor.p !== 'string' ||
        typeof cursor.i !== 'string'
      ) {
        throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
      }
      cursorClause = `
        WHERE (
          ranked.rank_score < ?
          OR (ranked.rank_score = ? AND ranked.published_at < ?)
          OR (ranked.rank_score = ? AND ranked.published_at = ? AND ranked.id < ?)
        )
      `;
      cursorParams.push(
        cursor.r,
        cursor.r,
        cursor.p,
        cursor.r,
        cursor.p,
        cursor.i
      );
    }

    const sql = `
      SELECT * FROM (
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
          ${rankExpr} AS rank_score
        FROM pins p
        INNER JOIN users u ON u.id = p.creator_id
        INNER JOIN categories c ON c.id = p.category_id
        LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
        WHERE ${whereClauses.join(' AND ')}
      ) AS ranked
      ${cursorClause}
      ORDER BY ranked.rank_score DESC, ranked.published_at DESC, ranked.id DESC
      LIMIT ?
    `;

    const [rows] = await pool.query(sql, [
      ...rankParams,
      ...whereParams,
      ...cursorParams,
      limit + 1,
    ]);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = await hydratePins(pageRows, viewerId, { includeDetail: false });

    const nextCursor = hasMore
      ? encodeCursor({
          f: filterHash,
          r: Number(pageRows[pageRows.length - 1].rank_score),
          p: toMysqlUtc(pageRows[pageRows.length - 1].published_at),
          i: pageRows[pageRows.length - 1].id,
        })
      : null;

    return { data, nextCursor };
  };

  const createPin = async ({ creatorId, body, file, idempotencyKey }) => {
    const cleanKey =
      typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
    if (!cleanKey || cleanKey.length > 128) {
      throw unprocessable('Idempotency-Key header is required.', {
        idempotencyKey: 'A valid Idempotency-Key header (1-128 chars) is required.',
      });
    }

    const parsed = createPinSchema.parse({
      title: body?.title ?? '',
      categoryId: body?.categoryId ?? '',
      description: body?.description ?? '',
    });
    const tags = normalizeTagsInput(body?.tags);
    const allowDownload = parseBooleanField(body?.allowDownload, false);

    if (!file || !file.buffer) {
      throw unprocessable('Please select a photo to publish.', {
        image: 'Photo is required.',
      });
    }

    const imageSha = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const requestHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          title: parsed.title,
          categoryId: parsed.categoryId,
          description: parsed.description,
          tags,
          allowDownload,
          imageSha,
        })
      )
      .digest('hex');

    // Check existing submission key before staging media
    const [existingRows] = await pool.query(
      'SELECT id, request_hash FROM pins WHERE creator_id = ? AND submission_key = ? LIMIT 1',
      [creatorId, cleanKey]
    );
    if (existingRows.length > 0) {
      if (existingRows[0].request_hash !== requestHash) {
        throw conflict(
          'This submission key was already used with different content.',
          'IDEMPOTENCY_CONFLICT'
        );
      }
      const existingPin = await getPinById(existingRows[0].id, creatorId);
      return { pin: existingPin, replayed: true };
    }

    const [catRows] = await pool.query(
      'SELECT id FROM categories WHERE id = ? LIMIT 1',
      [parsed.categoryId]
    );
    if (catRows.length === 0) {
      throw unprocessable('Selected category does not exist.', {
        categoryId: 'Invalid category.',
      });
    }

    const storedImage = await processAndStorePinImage({
      buffer: file.buffer,
      uploadDir: config.uploadDir,
    });

    const pinId = `pin_${crypto.randomUUID().replace(/-/g, '')}`;
    const nowMysql = toMysqlUtc(clock());

    try {
      await withTransaction(pool, async (conn) => {
        await conn.query(
          `INSERT INTO pins (
             id, creator_id, category_id, title, description,
             status, published_at, updated_at, allow_download, reward_eligible,
             submission_key, request_hash, created_at
           )
           VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?, 1, ?, ?, ?)`,
          [
            pinId,
            creatorId,
            parsed.categoryId,
            parsed.title,
            parsed.description,
            nowMysql,
            nowMysql,
            allowDownload ? 1 : 0,
            cleanKey,
            requestHash,
            nowMysql,
          ]
        );

        await conn.query(
          `INSERT INTO pin_images (
             id, pin_id, display_key, thumb_key, tiny_key, small_key, medium_key,
             download_key, revision, width, height, tiny_data_uri, position, created_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [
            storedImage.id,
            pinId,
            storedImage.displayKey,
            storedImage.thumbKey,
            storedImage.tinyKey,
            storedImage.smallKey,
            storedImage.mediumKey,
            storedImage.downloadKey,
            storedImage.revision,
            storedImage.width,
            storedImage.height,
            storedImage.tinyDataUri,
            nowMysql,
          ]
        );

        for (const tagName of tags) {
          const tagId = `tag_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
          await conn.query(
            `INSERT INTO tags (id, normalized_name, created_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE normalized_name = VALUES(normalized_name)`,
            [tagId, tagName, nowMysql]
          );
          const [tRows] = await conn.query(
            'SELECT id FROM tags WHERE normalized_name = ? LIMIT 1',
            [tagName]
          );
          await conn.query(
            'INSERT IGNORE INTO pin_tags (pin_id, tag_id, created_at) VALUES (?, ?, ?)',
            [pinId, tRows[0].id, nowMysql]
          );
        }
      });
    } catch (error) {
      await deleteMediaKeys(config.uploadDir, [
        storedImage.tinyKey,
        storedImage.smallKey,
        storedImage.thumbKey,
        storedImage.mediumKey,
        storedImage.displayKey,
        storedImage.downloadKey,
      ]);

      if (error?.code === 'ER_DUP_ENTRY') {
        const [raceRows] = await pool.query(
          'SELECT id, request_hash FROM pins WHERE creator_id = ? AND submission_key = ? LIMIT 1',
          [creatorId, cleanKey]
        );
        if (raceRows.length > 0) {
          if (raceRows[0].request_hash === requestHash) {
            const existingPin = await getPinById(raceRows[0].id, creatorId);
            return { pin: existingPin, replayed: true };
          }
          throw conflict(
            'This submission key was already used with different content.',
            'IDEMPOTENCY_CONFLICT'
          );
        }
      }
      throw error;
    }

    const pin = await getPinById(pinId, creatorId);
    return { pin, replayed: false };
  };

  const updatePin = async ({ pinId, userId, body }) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw badRequest('Request body must be a JSON object.');
    }

    const unknownFields = {};
    for (const key of Object.keys(body)) {
      if (!ALLOWED_PATCH_KEYS.has(key)) {
        unknownFields[key] = 'Field cannot be modified.';
      }
    }
    if (Object.keys(unknownFields).length > 0) {
      throw unprocessable('Only editable metadata fields may be updated.', unknownFields);
    }

    const parsed = patchPinSchema.parse(body);

    const [rows] = await pool.query(
      'SELECT id, creator_id FROM pins WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [pinId]
    );
    if (rows.length === 0) {
      throw notFound('Pin not found.');
    }
    if (rows[0].creator_id !== userId) {
      throw forbidden('Only the creator can edit this pin.');
    }

    if (parsed.categoryId !== undefined) {
      const [catRows] = await pool.query(
        'SELECT id FROM categories WHERE id = ? LIMIT 1',
        [parsed.categoryId]
      );
      if (catRows.length === 0) {
        throw unprocessable('Selected category does not exist.', {
          categoryId: 'Invalid category.',
        });
      }
    }

    const nextTags =
      parsed.tags !== undefined ? normalizeTagsInput(parsed.tags) : undefined;
    const nextAllowDownload =
      parsed.allowDownload !== undefined
        ? parseBooleanField(parsed.allowDownload)
        : undefined;

    const nowMysql = toMysqlUtc(clock());

    await withTransaction(pool, async (conn) => {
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
      if (parsed.categoryId !== undefined) {
        updates.push('category_id = ?');
        values.push(parsed.categoryId);
      }
      if (nextAllowDownload !== undefined) {
        updates.push('allow_download = ?');
        values.push(nextAllowDownload ? 1 : 0);
      }

      if (updates.length > 0) {
        updates.push('updated_at = ?');
        values.push(nowMysql, pinId, userId);
        await conn.query(
          `UPDATE pins SET ${updates.join(', ')} WHERE id = ? AND creator_id = ? AND deleted_at IS NULL`,
          values
        );
      }

      if (nextTags !== undefined) {
        await conn.query('DELETE FROM pin_tags WHERE pin_id = ?', [pinId]);
        for (const tagName of nextTags) {
          const tagId = `tag_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
          await conn.query(
            `INSERT INTO tags (id, normalized_name, created_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE normalized_name = VALUES(normalized_name)`,
            [tagId, tagName, nowMysql]
          );
          const [tRows] = await conn.query(
            'SELECT id FROM tags WHERE normalized_name = ? LIMIT 1',
            [tagName]
          );
          await conn.query(
            'INSERT IGNORE INTO pin_tags (pin_id, tag_id, created_at) VALUES (?, ?, ?)',
            [pinId, tRows[0].id, nowMysql]
          );
        }
      }
    });

    return getPinById(pinId, userId);
  };

  const deletePin = async ({ pinId, userId }) => {
    const [rows] = await pool.query(
      'SELECT id, creator_id FROM pins WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [pinId]
    );
    if (rows.length === 0) {
      throw notFound('Pin not found.');
    }
    if (rows[0].creator_id !== userId) {
      throw forbidden('Only the creator can delete this pin.');
    }

    const [mediaRows] = await pool.query(
      'SELECT tiny_key, small_key, thumb_key, medium_key, display_key, download_key FROM pin_images WHERE pin_id = ?',
      [pinId]
    );

    const nowMysql = toMysqlUtc(clock());
    await withTransaction(pool, async (conn) => {
      await conn.query(
        `UPDATE pins
         SET deleted_at = ?, status = 'unpublished', updated_at = ?
         WHERE id = ? AND creator_id = ? AND deleted_at IS NULL`,
        [nowMysql, nowMysql, pinId, userId]
      );
      await conn.query('DELETE FROM board_pins WHERE pin_id = ?', [pinId]);
    });

    const keysToRemove = mediaRows.flatMap((m) => [
      m.tiny_key,
      m.small_key,
      m.thumb_key,
      m.medium_key,
      m.display_key,
      m.download_key,
    ]);
    await deleteMediaKeys(config.uploadDir, keysToRemove);
  };

  const getDownloadFile = async ({ pinId }) => {
    const [rows] = await pool.query(
      `SELECT p.id, p.title, p.allow_download, pi.download_key, pi.display_key
       FROM pins p
       LEFT JOIN pin_images pi ON pi.pin_id = p.id AND pi.position = 0
       WHERE p.id = ? AND p.status = 'published' AND p.deleted_at IS NULL
       LIMIT 1`,
      [pinId]
    );
    if (rows.length === 0 || (!rows[0].download_key && !rows[0].display_key)) {
      throw notFound('Pin not found.');
    }
    if (!rows[0].allow_download) {
      throw forbidden('Downloads are disabled by the creator.', 'DOWNLOAD_DISABLED');
    }

    const storageKey =
      rows[0].download_key ||
      (rows[0].display_key && /\.(jpe?g)$/i.test(rows[0].display_key)
        ? rows[0].display_key
        : null);

    if (!storageKey) {
      throw notFound('Download file is unavailable.');
    }

    const fullPath = resolveSafeMediaPath(config.uploadDir, storageKey);
    if (!fullPath) {
      throw notFound('Image file is unavailable.');
    }
    let stat;
    try {
      stat = await fs.stat(fullPath);
    } catch {
      throw notFound('Image file is unavailable.');
    }

    const safeSlug = rows[0].title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'photo';

    return {
      fullPath,
      fileName: `folio-${safeSlug}.jpg`,
      contentType: 'image/jpeg',
      contentLength: stat.size,
    };
  };

  return {
    hydratePins,
    listCategories,
    getFeed,
    getPinById,
    getRelatedPins,
    searchPins,
    createPin,
    updatePin,
    deletePin,
    getDownloadFile,
  };
};
