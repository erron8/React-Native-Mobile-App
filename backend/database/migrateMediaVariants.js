import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import {
  deleteMediaKeys,
  processAndStorePinImage,
  processAndStoreProfileImage,
  resolveSafeMediaPath,
} from '../src/services/media.service.js';

export const migrateMediaVariants = async (config = loadConfig()) => {
  const pool = createDbPool(config.db);
  let migratedPins = 0;
  let migratedUsers = 0;
  let skipped = 0;

  try {
    const [pinImageRows] = await pool.query(
      `SELECT id, pin_id, display_key, thumb_key, tiny_key, small_key, medium_key, tiny_data_uri
       FROM pin_images
       WHERE tiny_key IS NULL OR small_key IS NULL OR medium_key IS NULL OR tiny_data_uri IS NULL`
    );

    for (const row of pinImageRows) {
      const sourcePath = resolveSafeMediaPath(config.uploadDir, row.display_key);
      if (!sourcePath) {
        skipped += 1;
        continue;
      }

      let sourceBuffer;
      try {
        sourceBuffer = await fs.readFile(sourcePath);
      } catch {
        skipped += 1;
        continue;
      }

      const oldKeys = [row.display_key, row.thumb_key];
      const processed = await processAndStorePinImage({
        buffer: sourceBuffer,
        uploadDir: config.uploadDir,
        mediaId: row.id,
      });

      await pool.query(
        `UPDATE pin_images
         SET tiny_key = ?, small_key = ?, thumb_key = ?, medium_key = ?, display_key = ?,
             width = ?, height = ?, tiny_data_uri = ?
         WHERE id = ?`,
        [
          processed.tinyKey,
          processed.smallKey,
          processed.thumbKey,
          processed.mediumKey,
          processed.displayKey,
          processed.width,
          processed.height,
          processed.tinyDataUri,
          row.id,
        ]
      );

      const staleOldKeys = oldKeys.filter(
        (k) =>
          k &&
          k !== processed.displayKey &&
          k !== processed.thumbKey &&
          k !== processed.mediumKey &&
          k !== processed.smallKey &&
          k !== processed.tinyKey
      );
      if (staleOldKeys.length > 0) {
        await deleteMediaKeys(config.uploadDir, staleOldKeys);
      }

      migratedPins += 1;
    }

    const [userRows] = await pool.query(
      `SELECT id, avatar_key, avatar_small_key, cover_key, cover_medium_key
       FROM users
       WHERE (avatar_key IS NOT NULL AND avatar_small_key IS NULL)
          OR (cover_key IS NOT NULL AND cover_medium_key IS NULL)`
    );

    for (const user of userRows) {
      let updated = false;
      if (user.avatar_key && !user.avatar_small_key) {
        const avatarPath = resolveSafeMediaPath(config.uploadDir, user.avatar_key);
        if (avatarPath) {
          try {
            const buf = await fs.readFile(avatarPath);
            const stem = path.basename(user.avatar_key, path.extname(user.avatar_key));
            const stored = await processAndStoreProfileImage({
              buffer: buf,
              uploadDir: config.uploadDir,
              kind: 'avatar',
              mediaId: stem,
            });
            await pool.query(
              'UPDATE users SET avatar_key = ?, avatar_small_key = ? WHERE id = ?',
              [stored.key, stored.secondaryKey, user.id]
            );
            if (user.avatar_key !== stored.key) {
              await deleteMediaKeys(config.uploadDir, [user.avatar_key]);
            }
            updated = true;
          } catch {
            skipped += 1;
          }
        }
      }

      if (user.cover_key && !user.cover_medium_key) {
        const coverPath = resolveSafeMediaPath(config.uploadDir, user.cover_key);
        if (coverPath) {
          try {
            const buf = await fs.readFile(coverPath);
            const stem = path.basename(user.cover_key, path.extname(user.cover_key));
            const stored = await processAndStoreProfileImage({
              buffer: buf,
              uploadDir: config.uploadDir,
              kind: 'cover',
              mediaId: stem,
            });
            await pool.query(
              'UPDATE users SET cover_key = ?, cover_medium_key = ? WHERE id = ?',
              [stored.key, stored.secondaryKey, user.id]
            );
            if (user.cover_key !== stored.key) {
              await deleteMediaKeys(config.uploadDir, [user.cover_key]);
            }
            updated = true;
          } catch {
            skipped += 1;
          }
        }
      }

      if (updated) migratedUsers += 1;
    }

    return {
      database: config.db.database,
      migratedPins,
      migratedUsers,
      skipped,
    };
  } finally {
    await pool.end();
  }
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  migrateMediaVariants()
    .then((res) => {
      console.log(
        `Media backfill complete on ${res.database}: ${res.migratedPins} pin images, ${res.migratedUsers} user profiles upgraded (${res.skipped} skipped).`
      );
    })
    .catch((error) => {
      console.error('Media backfill failed:', error.message);
      process.exit(1);
    });
}
