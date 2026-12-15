import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { runMigrations } from '../database/migrate.js';
import { seedDatabase } from '../database/seed.js';

export const assertSafeTestTarget = (config) => {
  if (config.nodeEnv !== 'test') {
    throw new Error(`Refusing test teardown: NODE_ENV=${config.nodeEnv}`);
  }
  if (config.db.database !== 'folio_v2_test') {
    throw new Error(
      `Refusing test teardown: DB_NAME must be folio_v2_test (got ${config.db.database})`
    );
  }
  if (!config.uploadDir.endsWith(`${path.sep}uploads${path.sep}test`)) {
    throw new Error(
      `Refusing test teardown: UPLOAD_DIR must end with /uploads/test (got ${config.uploadDir})`
    );
  }
};

export const resetTestEnvironment = async (configOverrides = {}) => {
  const config = loadConfig(configOverrides);
  assertSafeTestTarget(config);

  await runMigrations(config);

  const migratePool = createDbPool(config.db, { useMigrateCredentials: true });
  try {
    await migratePool.query('SET FOREIGN_KEY_CHECKS = 0');
    const tables = [
      'notifications',
      'creator_rewards',
      'pin_views',
      'creator_accounts',
      'reports',
      'hidden_pins',
      'likes',
      'board_pins',
      'boards',
      'pin_tags',
      'pin_images',
      'pins',
      'tags',
      'categories',
      'sessions',
      'users',
    ];
    for (const table of tables) {
      await migratePool.query(`TRUNCATE TABLE ${table}`);
    }
    await migratePool.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await migratePool.end();
  }

  await fs.rm(config.uploadDir, { recursive: true, force: true });
  await seedDatabase(config);

  let currentTime = new Date('2026-12-15T12:00:00.000Z');
  const clock = () => new Date(currentTime.getTime());
  const setClock = (nextDate) => {
    currentTime = nextDate instanceof Date ? nextDate : new Date(nextDate);
  };
  const advanceMs = (ms) => {
    currentTime = new Date(currentTime.getTime() + ms);
  };

  const pool = createDbPool(config.db);
  const app = createApp({ pool, config, clock });

  const close = async () => {
    await pool.end();
  };

  return { config, pool, app, clock, setClock, advanceMs, close };
};

export const makeTestJpeg = async ({ width = 800, height = 600, color = { r: 201, g: 111, b: 75 } } = {}) =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: color,
    },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
