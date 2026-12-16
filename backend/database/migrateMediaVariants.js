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

export const migrateMediaVariants = async (
  config = loadConfig(),
  { dryRun = false, injectFailureForId = null } = {}
) => {
  const pool = createDbPool(config.db);
  const report = {
    database: config.db.database,
    dryRun,
    migratedPins: 0,
    migratedUsers: 0,
    alreadyCompletePins: 0,
    alreadyCompleteUsers: 0,
    missingSources: [],
    failedItems: [],
  };

  try {
    const [allPinRows] = await pool.query(
      `SELECT id, pin_id, display_key, download_key, thumb_key, tiny_key, small_key, medium_key, tiny_data_uri, revision
       FROM pin_images
       ORDER BY id ASC`
    );

    for (const row of allPinRows) {
      const isComplete = Boolean(
        row.tiny_key &&
          row.small_key &&
          row.thumb_key &&
          row.medium_key &&
          row.display_key &&
          row.download_key &&
          row.tiny_data_uri &&
          row.revision &&
          row.revision !== '1'
      );

      if (isComplete) {
        report.alreadyCompletePins += 1;
        continue;
      }

      const sourceKey = row.display_key || row.download_key || row.medium_key || row.thumb_key;
      const sourcePath = resolveSafeMediaPath(config.uploadDir, sourceKey);
      if (!sourcePath) {
        report.missingSources.push({ type: 'pin_image', id: row.id, key: sourceKey || null });
        continue;
      }

      let sourceBuffer;
      try {
        sourceBuffer = await fs.readFile(sourcePath);
      } catch {
        report.missingSources.push({ type: 'pin_image', id: row.id, key: sourceKey });
        continue;
      }

      if (dryRun) {
        report.migratedPins += 1;
        continue;
      }

      const oldKeys = [
        row.tiny_key,
        row.small_key,
        row.thumb_key,
        row.medium_key,
        row.display_key,
        row.download_key,
      ];
      let processed = null;

      try {
        processed = await processAndStorePinImage({
          buffer: sourceBuffer,
          uploadDir: config.uploadDir,
          mediaId: row.id,
        });

        if (injectFailureForId && injectFailureForId === row.id) {
          throw new Error(`Injected failure for pin_image ${row.id}`);
        }

        await pool.query(
          `UPDATE pin_images
           SET tiny_key = ?, small_key = ?, thumb_key = ?, medium_key = ?,
               display_key = ?, download_key = ?, width = ?, height = ?,
               tiny_data_uri = ?, revision = ?
           WHERE id = ?`,
          [
            processed.tinyKey,
            processed.smallKey,
            processed.thumbKey,
            processed.mediumKey,
            processed.displayKey,
            processed.downloadKey,
            processed.width,
            processed.height,
            processed.tinyDataUri,
            processed.revision,
            row.id,
          ]
        );

        const newKeySet = new Set([
          processed.tinyKey,
          processed.smallKey,
          processed.thumbKey,
          processed.mediumKey,
          processed.displayKey,
          processed.downloadKey,
        ]);
        const staleOldKeys = oldKeys.filter((k) => k && !newKeySet.has(k));
        if (staleOldKeys.length > 0) {
          await deleteMediaKeys(config.uploadDir, staleOldKeys);
        }

        report.migratedPins += 1;
      } catch (error) {
        if (processed) {
          await deleteMediaKeys(config.uploadDir, [
            processed.tinyKey,
            processed.smallKey,
            processed.thumbKey,
            processed.mediumKey,
            processed.displayKey,
            processed.downloadKey,
          ]);
        }
        report.failedItems.push({
          type: 'pin_image',
          id: row.id,
          reason: error?.message || 'Unknown error',
        });
      }
    }

    const [userRows] = await pool.query(
      `SELECT id, avatar_key, avatar_small_key, avatar_revision,
              cover_key, cover_medium_key, cover_revision
       FROM users
       WHERE avatar_key IS NOT NULL OR cover_key IS NOT NULL
       ORDER BY id ASC`
    );

    for (const user of userRows) {
      const needsAvatar = Boolean(
        user.avatar_key && (!user.avatar_small_key || user.avatar_revision === '1')
      );
      const needsCover = Boolean(
        user.cover_key && (!user.cover_medium_key || user.cover_revision === '1')
      );

      if (!needsAvatar && !needsCover) {
        report.alreadyCompleteUsers += 1;
        continue;
      }

      let updatedAny = false;

      if (needsAvatar) {
        const avatarPath = resolveSafeMediaPath(config.uploadDir, user.avatar_key);
        let buf = null;
        if (avatarPath) {
          try {
            buf = await fs.readFile(avatarPath);
          } catch {
            buf = null;
          }
        }
        if (!buf) {
          report.missingSources.push({ type: 'user_avatar', id: user.id, key: user.avatar_key });
        } else if (dryRun) {
          updatedAny = true;
        } else {
          let stored = null;
          try {
            stored = await processAndStoreProfileImage({
              buffer: buf,
              uploadDir: config.uploadDir,
              kind: 'avatar',
            });
            if (injectFailureForId && injectFailureForId === `user_avatar:${user.id}`) {
              throw new Error(`Injected failure for user_avatar ${user.id}`);
            }
            await pool.query(
              'UPDATE users SET avatar_key = ?, avatar_small_key = ?, avatar_revision = ? WHERE id = ?',
              [stored.key, stored.secondaryKey, stored.revision, user.id]
            );
            const oldAvatarKeys = [user.avatar_key, user.avatar_small_key].filter(
              (k) => k && k !== stored.key && k !== stored.secondaryKey
            );
            if (oldAvatarKeys.length > 0) {
              await deleteMediaKeys(config.uploadDir, oldAvatarKeys);
            }
            updatedAny = true;
          } catch (error) {
            if (stored) {
              await deleteMediaKeys(config.uploadDir, [stored.key, stored.secondaryKey]);
            }
            report.failedItems.push({
              type: 'user_avatar',
              id: user.id,
              reason: error?.message || 'Unknown error',
            });
          }
        }
      }

      if (needsCover) {
        const coverPath = resolveSafeMediaPath(config.uploadDir, user.cover_key);
        let buf = null;
        if (coverPath) {
          try {
            buf = await fs.readFile(coverPath);
          } catch {
            buf = null;
          }
        }
        if (!buf) {
          report.missingSources.push({ type: 'user_cover', id: user.id, key: user.cover_key });
        } else if (dryRun) {
          updatedAny = true;
        } else {
          let stored = null;
          try {
            stored = await processAndStoreProfileImage({
              buffer: buf,
              uploadDir: config.uploadDir,
              kind: 'cover',
            });
            if (injectFailureForId && injectFailureForId === `user_cover:${user.id}`) {
              throw new Error(`Injected failure for user_cover ${user.id}`);
            }
            await pool.query(
              'UPDATE users SET cover_key = ?, cover_medium_key = ?, cover_revision = ? WHERE id = ?',
              [stored.key, stored.secondaryKey, stored.revision, user.id]
            );
            const oldCoverKeys = [user.cover_key, user.cover_medium_key].filter(
              (k) => k && k !== stored.key && k !== stored.secondaryKey
            );
            if (oldCoverKeys.length > 0) {
              await deleteMediaKeys(config.uploadDir, oldCoverKeys);
            }
            updatedAny = true;
          } catch (error) {
            if (stored) {
              await deleteMediaKeys(config.uploadDir, [stored.key, stored.secondaryKey]);
            }
            report.failedItems.push({
              type: 'user_cover',
              id: user.id,
              reason: error?.message || 'Unknown error',
            });
          }
        }
      }

      if (updatedAny) {
        report.migratedUsers += 1;
      }
    }

    return report;
  } finally {
    await pool.end();
  }
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const dryRun = process.argv.includes('--dry-run');
  migrateMediaVariants(loadConfig(), { dryRun })
    .then((res) => {
      console.log(
        `Media backfill (${res.dryRun ? 'DRY RUN' : 'APPLY'}) on ${res.database}: ` +
          `${res.migratedPins} pin images, ${res.migratedUsers} user profiles ` +
          `(already complete: ${res.alreadyCompletePins} pins / ${res.alreadyCompleteUsers} users, ` +
          `missing sources: ${res.missingSources.length}, failed: ${res.failedItems.length}).`
      );
      if (res.missingSources.length > 0) {
        console.warn('Missing sources:', JSON.stringify(res.missingSources));
      }
      if (res.failedItems.length > 0) {
        console.error('Failed items:', JSON.stringify(res.failedItems));
        process.exitCode = 1;
      }
    })
    .catch((error) => {
      console.error('Media backfill failed:', error.message);
      process.exit(1);
    });
}
