import fs from 'node:fs/promises';
import { Router } from 'express';
import { resolveSafeMediaPath } from '../services/media.service.js';

const VALID_VARIANTS = new Set(['thumb', 'display']);
const SAFE_MEDIA_ID = /^[A-Za-z0-9_-]{3,80}$/;

export const createMediaRouter = ({ pool, config }) => {
  const router = Router();

  router.get('/media/:mediaId/:variant', async (req, res, next) => {
    try {
      const { mediaId, variant } = req.params;
      if (!SAFE_MEDIA_ID.test(mediaId) || !VALID_VARIANTS.has(variant)) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      let storageKey = null;

      const [pinRows] = await pool.query(
        `SELECT pi.display_key, pi.thumb_key
         FROM pin_images pi
         INNER JOIN pins p ON p.id = pi.pin_id
         WHERE pi.id = ? AND p.status = 'published' AND p.deleted_at IS NULL
         LIMIT 1`,
        [mediaId]
      );

      if (pinRows.length > 0) {
        storageKey = variant === 'thumb' ? pinRows[0].thumb_key : pinRows[0].display_key;
      } else {
        const avatarKey = `avatars/${mediaId}.jpg`;
        const coverKey = `covers/${mediaId}.jpg`;
        const [userRows] = await pool.query(
          `SELECT avatar_key, cover_key
           FROM users
           WHERE avatar_key = ? OR cover_key = ?
           LIMIT 1`,
          [avatarKey, coverKey]
        );
        if (userRows.length > 0) {
          storageKey = userRows[0].avatar_key === avatarKey ? avatarKey : coverKey;
        }
      }

      if (!storageKey) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      const fullPath = resolveSafeMediaPath(config.uploadDir, storageKey);
      if (!fullPath) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      try {
        await fs.access(fullPath);
      } catch {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Media not found.' },
        });
      }

      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.sendFile(fullPath);
    } catch (error) {
      return next(error);
    }
  });

  return router;
};
