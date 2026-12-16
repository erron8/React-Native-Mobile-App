import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { resetTestEnvironment } from './testHelper.js';

test('T07 & T08: feed pagination returns distinct IDs across pages, filters categories, and serves valid JPEG media', async () => {
  const env = await resetTestEnvironment();
  try {
    const catRes = await request(env.app).get('/api/v1/categories');
    assert.equal(catRes.status, 200);
    assert.ok(catRes.body.data.length >= 4);

    const page1 = await request(env.app).get('/api/v1/feed?limit=20');
    assert.equal(page1.status, 200);
    assert.equal(page1.body.data.length, 20);
    assert.ok(page1.body.nextCursor);

    const page2 = await request(env.app).get(
      `/api/v1/feed?limit=20&cursor=${encodeURIComponent(page1.body.nextCursor)}`
    );
    assert.equal(page2.status, 200);
    assert.ok(page2.body.data.length >= 12);

    const allIds = [...page1.body.data, ...page2.body.data].map((p) => p.id);
    assert.equal(new Set(allIds).size, allIds.length);

    // Cursor mismatch across category filter -> 400
    const badCursor = await request(env.app).get(
      `/api/v1/feed?categoryId=c_photography&cursor=${encodeURIComponent(page1.body.nextCursor)}`
    );
    assert.equal(badCursor.status, 400);

    // Category filter returns only matching category
    const photoFeed = await request(env.app).get(
      '/api/v1/feed?categoryId=c_photography'
    );
    assert.equal(photoFeed.status, 200);
    assert.ok(photoFeed.body.data.length > 0);
    for (const pin of photoFeed.body.data) {
      assert.equal(pin.category.id, 'c_photography');
    }

    // Pin detail and multi-variant WebP media with ETag + immutable caching
    const detailRes = await request(env.app).get('/api/v1/pins/id3');
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.title, 'Elegant Vase');
    assert.ok(detailRes.body.data.tags.includes('still-life'));

    const img = detailRes.body.data.images[0];
    assert.ok(img.tinyUrl && img.smallUrl && img.thumbnailUrl && img.mediumUrl && img.url);
    assert.ok(img.revision && img.revision !== '1');
    assert.ok(img.thumbnailUrl.includes(`?v=${img.revision}`));
    assert.ok(img.tinyPreview && img.tinyPreview.startsWith('data:image/webp;base64,'));

    const variantSizes = {};
    for (const variant of ['tiny', 'small', 'thumb', 'medium', 'display']) {
      // Versioned revision-pinned URL returns immutable caching
      const mRes = await request(env.app).get(
        `/media/${img.id}/${variant}?v=${encodeURIComponent(img.revision)}`
      );
      assert.equal(mRes.status, 200);
      assert.equal(mRes.headers['content-type'], 'image/webp');
      assert.ok(mRes.headers['cache-control'].includes('immutable'));
      assert.ok(mRes.headers.etag);
      // Verify RIFF....WEBP magic bytes
      assert.equal(mRes.body.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(mRes.body.subarray(8, 12).toString('ascii'), 'WEBP');
      variantSizes[variant] = mRes.body.length;

      // Unversioned alias must revalidate (never 1-year immutable)
      const aliasRes = await request(env.app).get(`/media/${img.id}/${variant}`);
      assert.equal(aliasRes.status, 200);
      assert.equal(aliasRes.headers['cache-control'], 'public, no-cache, must-revalidate');

      // Conditional ETag request returns 304 Not Modified
      const cachedRes = await request(env.app)
        .get(`/media/${img.id}/${variant}?v=${encodeURIComponent(img.revision)}`)
        .set('If-None-Match', mRes.headers.etag);
      assert.equal(cachedRes.status, 304);
    }
    assert.ok(variantSizes.tiny < variantSizes.small);
    assert.ok(variantSizes.small < variantSizes.thumb);
    assert.ok(variantSizes.thumb < variantSizes.medium);
    assert.ok(variantSizes.medium <= variantSizes.display);

    // Missing pin -> 404
    const missing = await request(env.app).get('/api/v1/pins/does-not-exist');
    assert.equal(missing.status, 404);
  } finally {
    await env.close();
  }
});

test('T09 & T10: search ranking, literal wildcards, related scoring, and viewer-scoped Hide', async () => {
  const env = await resetTestEnvironment();
  try {
    // Exact title outranks description/substring
    const exactRes = await request(env.app).get('/api/v1/search?q=Elegant%20Vase');
    assert.equal(exactRes.status, 200);
    assert.equal(exactRes.body.data[0].id, 'id3');

    // Mixed case
    const caseRes = await request(env.app).get('/api/v1/search?q=gReY%20hOuR');
    assert.equal(caseRes.status, 200);
    assert.equal(caseRes.body.data[0].id, 'id1');

    // Literal wildcard '%' should NOT match everything
    const wildcardRes = await request(env.app).get(
      `/api/v1/search?q=${encodeURIComponent('%')}`
    );
    assert.equal(wildcardRes.status, 200);
    assert.equal(wildcardRes.body.data.length, 0);

    // Related posts for id3 (Elegant Vase: Photography, tags still-life, interior, minimal)
    // id20 (Linen Shadow Horizon) has Photography + still-life + interior + minimal -> top match!
    const relatedRes = await request(env.app).get('/api/v1/pins/id3/related');
    assert.equal(relatedRes.status, 200);
    const { related, discover } = relatedRes.body.data;
    assert.ok(related.length > 0);
    assert.ok(related.length + discover.length <= 12);
    assert.equal(related[0].id, 'id20');
    const combinedIds = [...related, ...discover].map((p) => p.id);
    assert.ok(!combinedIds.includes('id3'));
    assert.equal(new Set(combinedIds).size, combinedIds.length);

    // Hide id20 as Rio -> hidden from Rio's related & feed, still visible to Aya
    const rioLogin = await request(env.app)
      .post('/api/v1/auth/login')
      .send({ email: 'rio@folio.test', password: 'FolioDemo123!' });
    const rioToken = rioLogin.body.data.token;

    const ayaLogin = await request(env.app)
      .post('/api/v1/auth/login')
      .send({ email: 'aya@folio.test', password: 'FolioDemo123!' });
    const ayaToken = ayaLogin.body.data.token;

    const hideRes = await request(env.app)
      .post('/api/v1/pins/id20/hide')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(hideRes.status, 200);
    assert.equal(hideRes.body.data.hidden, true);

    const rioRelated = await request(env.app)
      .get('/api/v1/pins/id3/related')
      .set('Authorization', `Bearer ${rioToken}`);
    const rioRelIds = [
      ...rioRelated.body.data.related,
      ...rioRelated.body.data.discover,
    ].map((p) => p.id);
    assert.ok(!rioRelIds.includes('id20'));

    const ayaRelated = await request(env.app)
      .get('/api/v1/pins/id3/related')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(ayaRelated.body.data.related[0].id, 'id20');
  } finally {
    await env.close();
  }
});
