import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import {
  ensureUploadDirs,
  processAndStorePinImage,
} from '../src/services/media.service.js';
import { generateOriginalArtworkBuffer, seedDatabase } from './seed.js';

export const DEMO_MILESTONE_PIN_ID = 'pin_demo_milestone';

export const seedCreatorDemo = async (config = loadConfig()) => {
  if (config.db.database !== 'folio_v2_demo' || !config.allowCreatorDemoSeed) {
    throw new Error(
      'Refusing to run creator demo seed: requires DB_NAME=folio_v2_demo and ALLOW_CREATOR_DEMO_SEED=true.'
    );
  }

  await seedDatabase(config);
  await ensureUploadDirs(config.uploadDir);

  const pool = createDbPool(config.db);

  try {
    // Enroll Aya in Creator Program (idempotent)
    await pool.query(
      `INSERT INTO creator_accounts (user_id, enrolled_at, status)
       VALUES ('u_aya', '2026-12-01 00:00:00.000', 'active')
       ON DUPLICATE KEY UPDATE status = 'active'`
    );

    // Create 10 synthetic historical viewer accounts (kept distinct from u_rio)
    const histPassHash = await argon2.hash('HistoricalViewer123!', {
      type: argon2.argon2id,
    });
    const historicalViewerIds = [];
    for (let i = 1; i <= 10; i += 1) {
      const id = `u_hist_${String(i).padStart(2, '0')}`;
      historicalViewerIds.push(id);
      await pool.query(
        `INSERT INTO users (id, email, username, display_name, bio, password_hash)
         VALUES (?, ?, ?, ?, '', ?)
         ON DUPLICATE KEY UPDATE display_name = VALUES(display_name)`,
        [
          id,
          `hist${i}@demo.invalid`,
          `hist_viewer_${i}`,
          `Demo Viewer ${i}`,
          histPassHash,
        ]
      );
    }

    // Create original eligible demo pin at 999 qualified views
    const artworkBuffer = await generateOriginalArtworkBuffer({
      width: 1000,
      height: 1400,
      palette: ['#FAF6F2', '#C96F4B', '#241F20', '#E8D5C4'],
      shape: 'orbit',
      label: 'CREATOR DEMO 999',
    });

    const processed = await processAndStorePinImage({
      buffer: artworkBuffer,
      uploadDir: config.uploadDir,
      mediaId: 'm_demo_milestone',
    });

    await pool.query(
      `INSERT INTO pins (
         id, creator_id, category_id, title, description,
         status, published_at, allow_download, reward_eligible, qualified_count
       )
       VALUES (
         ?, 'u_aya', 'c_art_form', 'Morning Horizon Study',
         'Original studio artwork prepared at 999 qualified views for the Folio V2 Creator Program demonstration.',
         'published', '2026-12-10 08:00:00.000', 1, 1, 999
       )
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         reward_eligible = 1,
         deleted_at = NULL`,
      [DEMO_MILESTONE_PIN_ID]
    );

    await pool.query(
      `INSERT INTO pin_images (
         id, pin_id, display_key, thumb_key, tiny_key, small_key, medium_key,
         download_key, revision, width, height, tiny_data_uri, position
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
       ON DUPLICATE KEY UPDATE
         display_key = VALUES(display_key),
         thumb_key = VALUES(thumb_key),
         tiny_key = VALUES(tiny_key),
         small_key = VALUES(small_key),
         medium_key = VALUES(medium_key),
         download_key = VALUES(download_key),
         revision = VALUES(revision),
         width = VALUES(width),
         height = VALUES(height),
         tiny_data_uri = VALUES(tiny_data_uri)`,
      [
        processed.id,
        DEMO_MILESTONE_PIN_ID,
        processed.displayKey,
        processed.thumbKey,
        processed.tinyKey,
        processed.smallKey,
        processed.mediumKey,
        processed.downloadKey,
        processed.revision,
        processed.width,
        processed.height,
        processed.tinyDataUri,
      ]
    );

    // Clear existing demo milestone views/rewards/notifications so demo is reset cleanly to 999
    await pool.query(
      'DELETE FROM notifications WHERE pin_id = ? AND type = ?',
      [DEMO_MILESTONE_PIN_ID, 'creator_milestone']
    );
    await pool.query('DELETE FROM creator_rewards WHERE pin_id = ?', [
      DEMO_MILESTONE_PIN_ID,
    ]);
    await pool.query('DELETE FROM pin_views WHERE pin_id = ?', [
      DEMO_MILESTONE_PIN_ID,
    ]);

    // Insert exactly 999 unique historical (pin_id, viewer_id, local_day) rows
    // 10 viewers x 100 historical days (starting 2026-06-01), stopping at 999
    const startDay = new Date('2026-06-01T00:00:00.000Z');
    const values = [];
    let count = 0;
    for (let dayOffset = 0; dayOffset < 100 && count < 999; dayOffset += 1) {
      const dayDate = new Date(startDay.getTime() + dayOffset * 86400 * 1000);
      const localDay = dayDate.toISOString().slice(0, 10);
      const qualifiedAt = `${localDay} 12:00:00.000`;
      for (const viewerId of historicalViewerIds) {
        if (count >= 999) break;
        count += 1;
        values.push([
          `pv_demo_${String(count).padStart(4, '0')}`,
          DEMO_MILESTONE_PIN_ID,
          viewerId,
          localDay,
          qualifiedAt,
        ]);
      }
    }

    const batchSize = 200;
    for (let i = 0; i < values.length; i += batchSize) {
      const batch = values.slice(i, i + batchSize);
      const placeholders = batch.map(() => '(?, ?, ?, ?, ?)').join(', ');
      await pool.query(
        `INSERT INTO pin_views (id, pin_id, viewer_id, local_day, qualified_at)
         VALUES ${placeholders}`,
        batch.flat()
      );
    }

    await pool.query('UPDATE pins SET qualified_count = 999 WHERE id = ?', [
      DEMO_MILESTONE_PIN_ID,
    ]);

    return {
      database: config.db.database,
      pinId: DEMO_MILESTONE_PIN_ID,
      qualifiedCount: 999,
      creatorId: 'u_aya',
      readyViewerId: 'u_rio',
    };
  } finally {
    await pool.end();
  }
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  seedCreatorDemo()
    .then((result) => {
      console.log(
        `Creator demo seed complete on ${result.database}: pin ${result.pinId} ready at ${result.qualifiedCount} qualified views (creator=${result.creatorId}, unused viewer=${result.readyViewerId}).`
      );
    })
    .catch((error) => {
      console.error('Creator demo seed failed:', error.message);
      process.exit(1);
    });
}
