import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { migrateMediaVariants } from '../database/migrateMediaVariants.js';
import {
  processAndStorePinImage,
  resolveSafeMediaPath,
} from '../src/services/media.service.js';
import { makeTestJpeg, resetTestEnvironment } from './testHelper.js';

const loginAs = async (app, email) => {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'FolioDemo123!' });
  assert.equal(res.status, 200);
  return res.body.data.token;
};

test('FIX-001 & IMG-003: pre-generated private download, revision-safe caching, same-ID replacement, and deletion', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');
    const rioToken = await loginAs(env.app, 'rio@folio.test');

    // Upload a fresh pin
    const img1 = await makeTestJpeg({ width: 900, height: 600, color: { r: 210, g: 80, b: 60 } });
    const createRes = await request(env.app)
      .post('/api/v1/pins')
      .set('Authorization', `Bearer ${ayaToken}`)
      .set('Idempotency-Key', 'key-cache-rev-1')
      .field('title', 'Revision Test Pin')
      .field('categoryId', 'c_photography')
      .field('allowDownload', 'true')
      .attach('image', img1, 'rev1.jpg');
    assert.equal(createRes.status, 201);

    const pinId = createRes.body.data.id;
    const media = createRes.body.data.images[0];
    assert.ok(media.revision && media.revision !== '1');
    assert.ok(media.thumbnailUrl.includes(`?v=${media.revision}`));

    // Verify pre-generated download file matches HTTP download response byte-for-byte with private cache policy
    const [imgRows] = await env.pool.query(
      'SELECT download_key FROM pin_images WHERE id = ? LIMIT 1',
      [media.id]
    );
    assert.ok(imgRows[0].download_key);
    const storedDownloadPath = resolveSafeMediaPath(env.config.uploadDir, imgRows[0].download_key);
    const storedDownloadBytes = await fs.readFile(storedDownloadPath);

    const dlRes = await request(env.app)
      .get(`/api/v1/pins/${pinId}/download`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers['content-type'], 'image/jpeg');
    assert.equal(dlRes.headers['cache-control'], 'private, no-store');
    assert.ok(dlRes.headers['content-disposition'].includes('attachment'));
    // Verify JPEG magic bytes and exact match to pre-generated derivative (no per-request re-encode)
    assert.equal(dlRes.body[0], 0xff);
    assert.equal(dlRes.body[1], 0xd8);
    assert.equal(Buffer.compare(dlRes.body, storedDownloadBytes), 0);

    // Versioned URL gets 1-year immutable; unversioned alias gets must-revalidate
    const ver1Res = await request(env.app).get(
      `/media/${media.id}/thumb?v=${encodeURIComponent(media.revision)}`
    );
    assert.equal(ver1Res.status, 200);
    assert.equal(ver1Res.headers['cache-control'], 'public, max-age=31536000, immutable');

    const alias1Res = await request(env.app).get(`/media/${media.id}/thumb`);
    assert.equal(alias1Res.status, 200);
    assert.equal(alias1Res.headers['cache-control'], 'public, no-cache, must-revalidate');
    const etag1 = alias1Res.headers.etag;

    // Replace media bytes under the SAME mediaId with a new revision
    const img2 = await makeTestJpeg({ width: 900, height: 900, color: { r: 20, g: 140, b: 200 } });
    const replaced = await processAndStorePinImage({
      buffer: img2,
      uploadDir: env.config.uploadDir,
      mediaId: media.id,
    });
    assert.notEqual(replaced.revision, media.revision);

    await env.pool.query(
      `UPDATE pin_images
       SET tiny_key = ?, small_key = ?, thumb_key = ?, medium_key = ?,
           display_key = ?, download_key = ?, width = ?, height = ?,
           tiny_data_uri = ?, revision = ?
       WHERE id = ?`,
      [
        replaced.tinyKey,
        replaced.smallKey,
        replaced.thumbKey,
        replaced.mediumKey,
        replaced.displayKey,
        replaced.downloadKey,
        replaced.width,
        replaced.height,
        replaced.tinyDataUri,
        replaced.revision,
        media.id,
      ]
    );

    // Unversioned alias with old ETag must return 200 (not 304) with updated bytes
    const alias2Res = await request(env.app)
      .get(`/media/${media.id}/thumb`)
      .set('If-None-Match', etag1);
    assert.equal(alias2Res.status, 200);
    assert.notEqual(alias2Res.headers.etag, etag1);
    assert.notEqual(Buffer.compare(alias2Res.body, alias1Res.body), 0);

    // Stale ?v=<oldRev> must NOT be served as immutable
    const staleRevRes = await request(env.app).get(
      `/media/${media.id}/thumb?v=${encodeURIComponent(media.revision)}`
    );
    assert.equal(staleRevRes.status, 200);
    assert.equal(staleRevRes.headers['cache-control'], 'public, no-cache, must-revalidate');

    // New ?v=<newRev> returns immutable with new bytes
    const ver2Res = await request(env.app).get(
      `/media/${media.id}/thumb?v=${encodeURIComponent(replaced.revision)}`
    );
    assert.equal(ver2Res.status, 200);
    assert.equal(ver2Res.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(Buffer.compare(ver2Res.body, alias2Res.body), 0);

    // Delete pin -> cached versioned media returns 404 with no-store
    const delRes = await request(env.app)
      .delete(`/api/v1/pins/${pinId}`)
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(delRes.status, 204);

    const deletedMediaRes = await request(env.app).get(
      `/media/${media.id}/thumb?v=${encodeURIComponent(replaced.revision)}`
    );
    assert.equal(deletedMediaRes.status, 404);
    assert.equal(deletedMediaRes.headers['cache-control'], 'no-store');
  } finally {
    await env.close();
  }
});

test('IMG-003: media backfill dry-run is read-only, isolates failures safely, and skips complete items on rerun', async () => {
  const env = await resetTestEnvironment();
  try {
    // Prepare one legacy pin row needing backfill and one row with a missing source file
    const [[legacyRow]] = await env.pool.query(
      'SELECT id, display_key, thumb_key, revision FROM pin_images WHERE id = ? LIMIT 1',
      ['m_id1']
    );
    assert.ok(legacyRow);

    await env.pool.query(
      "UPDATE pin_images SET revision = '1', download_key = NULL WHERE id = ?",
      ['m_id1']
    );
    await env.pool.query(
      "UPDATE pin_images SET revision = '1', display_key = 'pins/missing-source.webp', download_key = NULL WHERE id = ?",
      ['m_id2']
    );

    const filesBeforeDryRun = (await fs.readdir(path.join(env.config.uploadDir, 'pins'))).sort();

    // 1. Dry-run must not mutate DB or disk
    const dryReport = await migrateMediaVariants(env.config, { dryRun: true });
    assert.equal(dryReport.dryRun, true);
    assert.equal(dryReport.migratedPins, 1);
    assert.equal(dryReport.missingSources.length, 1);
    assert.equal(dryReport.missingSources[0].id, 'm_id2');
    assert.equal(dryReport.failedItems.length, 0);

    const filesAfterDryRun = (await fs.readdir(path.join(env.config.uploadDir, 'pins'))).sort();
    assert.deepEqual(filesAfterDryRun, filesBeforeDryRun);

    const [[afterDryRow]] = await env.pool.query(
      'SELECT revision, download_key FROM pin_images WHERE id = ? LIMIT 1',
      ['m_id1']
    );
    assert.equal(afterDryRow.revision, '1');
    assert.equal(afterDryRow.download_key, null);

    // 2. Injected failure keeps old files readable and cleans up staged outputs
    const failReport = await migrateMediaVariants(env.config, {
      dryRun: false,
      injectFailureForId: 'm_id1',
    });
    assert.equal(failReport.failedItems.length, 1);
    assert.equal(failReport.failedItems[0].id, 'm_id1');
    assert.equal(failReport.missingSources.length, 1);

    // Old media still readable via HTTP 200
    const oldStillReadable = await request(env.app).get('/media/m_id1/thumb');
    assert.equal(oldStillReadable.status, 200);
    const filesAfterFailure = (await fs.readdir(path.join(env.config.uploadDir, 'pins'))).sort();
    assert.deepEqual(filesAfterFailure, filesBeforeDryRun);

    // 3. Real apply migrates m_id1 cleanly while reporting m_id2 missing source
    const applyReport = await migrateMediaVariants(env.config, { dryRun: false });
    assert.equal(applyReport.migratedPins, 1);
    assert.equal(applyReport.failedItems.length, 0);
    assert.equal(applyReport.missingSources.length, 1);

    const [[migratedRow]] = await env.pool.query(
      'SELECT revision, download_key FROM pin_images WHERE id = ? LIMIT 1',
      ['m_id1']
    );
    assert.notEqual(migratedRow.revision, '1');
    assert.ok(migratedRow.download_key);

    // 4. Rerun skips already completed items
    const rerunReport = await migrateMediaVariants(env.config, { dryRun: false });
    assert.equal(rerunReport.migratedPins, 0);
    assert.ok(rerunReport.alreadyCompletePins >= 31);
    assert.equal(rerunReport.missingSources.length, 1);
  } finally {
    await env.close();
  }
});
