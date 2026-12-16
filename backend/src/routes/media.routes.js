import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { resolveSafeMediaPath } from '../services/media.service.js';

const VALID_VARIANTS = new Set(['tiny', 'small', 'thumb', 'medium', 'display']);
const SAFE_MEDIA_ID = /^[A-Za-z0-9_-]{3,80}$/;

const contentTypeForKey = (storageKey) => {
  const ext = path.extname(storageKey).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  return 'image/jpeg';
};

const pickPinVariantKey = (row, variant) => {
  if (variant === 'tiny') return row.tiny_key || row.small_key || row.thumb_key;
  if (variant === 'small') return row.small_key || row.thumb_key;
  if (variant === 'thumb') return row.thumb_key || row.medium_key || row.display_key;
  if (variant === 'medium') return row.medium_key || row.display_key;
  return row.display_key;
};

export const createMediaRouter = ({ pool, config }) => {
  const router = Router();

  router.get('/media/:mediaId/:variant', async (req, res, next) => {
    try {
      const { mediaId, variant } = req.params;
      if (!SAFE_MEDIA_ID.test(mediaId) || !VALID_VARIANTS.has(variant)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      let storageKey = null;
      let activeRevision = null;

      const [pinRows] = await pool.query(
        `SELECT pi.tiny_key, pi.small_key, pi.thumb_key, pi.medium_key, pi.display_key, pi.revision
         FROM pin_images pi
         INNER JOIN pins p ON p.id = pi.pin_id
         WHERE pi.id = ? AND p.status = 'published' AND p.deleted_at IS NULL
         LIMIT 1`,
        [mediaId]
      );

      if (pinRows.length > 0) {
        storageKey = pickPinVariantKey(pinRows[0], variant);
        activeRevision = pinRows[0].revision || '1';
      } else {
        const avatarWebp = `avatars/${mediaId}.webp`;
        const avatarJpg = `avatars/${mediaId}.jpg`;
        const coverWebp = `covers/${mediaId}.webp`;
        const coverJpg = `covers/${mediaId}.jpg`;

        const [userRows] = await pool.query(
          `SELECT avatar_key, avatar_small_key, avatar_revision,
                  cover_key, cover_medium_key, cover_revision
           FROM users
           WHERE avatar_key IN (?, ?) OR cover_key IN (?, ?)
           LIMIT 1`,
          [avatarWebp, avatarJpg, coverWebp, coverJpg]
        );

        if (userRows.length > 0) {
          const user = userRows[0];
          const isAvatar =
            user.avatar_key === avatarWebp || user.avatar_key === avatarJpg;
          if (isAvatar) {
            storageKey =
              (variant === 'small' || variant === 'thumb' || variant === 'tiny') &&
              user.avatar_small_key
                ? user.avatar_small_key
                : user.avatar_key;
            activeRevision = user.avatar_revision || '1';
          } else {
            storageKey =
              (variant === 'medium' || variant === 'thumb') &&
              user.cover_medium_key
                ? user.cover_medium_key
                : user.cover_key;
            activeRevision = user.cover_revision || '1';
          }
        }
      }

      if (!storageKey) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      const fullPath = resolveSafeMediaPath(config.uploadDir, storageKey);
      if (!fullPath) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      let stat;
      try {
        stat = await fs.stat(fullPath);
      } catch {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      const requestedRevision =
        typeof req.query.v === 'string' && req.query.v.trim().length > 0
          ? req.query.v.trim()
          : null;
      const isRevisionPinned =
        Boolean(requestedRevision) &&
        Boolean(activeRevision) &&
        requestedRevision === String(activeRevision);

      const etag = `"${mediaId}-${variant}-${activeRevision}-${stat.size}-${Math.floor(stat.mtimeMs)}"`;
      res.setHeader('ETag', etag);
      res.setHeader(
        'Cache-Control',
        isRevisionPinned
          ? 'public, max-age=31536000, immutable'
          : 'public, no-cache, must-revalidate'
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }

      res.setHeader('Content-Type', contentTypeForKey(storageKey));
      res.setHeader('Content-Length', String(stat.size));
      return res.sendFile(fullPath);
    } catch (error) {
      return next(error);
    }
  });

  return router;
};
