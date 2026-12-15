import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeTestJpeg, resetTestEnvironment } from './testHelper.js';

const loginAs = async (app, email) => {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'FolioDemo123!' });
  assert.equal(res.status, 200);
  return res.body.data.token;
};

test('T14, T15, T16, T17: upload validation, idempotent publish, edit/delete, downloads, and escaped LAN preview', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');
    const rioToken = await loginAs(env.app, 'rio@folio.test');

    // T14: corrupt bytes rejected with 415
    const corruptRes = await request(env.app)
      .post('/api/v1/pins')
      .set('Authorization', `Bearer ${ayaToken}`)
      .set('Idempotency-Key', 'key-corrupt-1')
      .field('title', 'Bad File')
      .field('categoryId', 'c_photography')
      .attach('image', Buffer.from('not-an-image-at-all'), 'fake.jpg');
    assert.equal(corruptRes.status, 415);

    // T15: valid upload with Idempotency-Key + retry + conflict
    const jpegBuf = await makeTestJpeg({ width: 1200, height: 800 });
    const pub1 = await request(env.app)
      .post('/api/v1/pins')
      .set('Authorization', `Bearer ${ayaToken}`)
      .set('Idempotency-Key', 'key-sunrise-01')
      .field('title', 'Sunrise <script>alert(1)</script>')
      .field('description', 'Morning light & calm shadow.')
      .field('categoryId', 'c_photography')
      .field('tags', JSON.stringify(['morning', 'light']))
      .field('allowDownload', 'false')
      .attach('image', jpegBuf, 'sunrise.jpg');
    assert.equal(pub1.status, 201);
    const pinId = pub1.body.data.id;
    const mediaId = pub1.body.data.images[0].id;
    assert.equal(pub1.body.data.allowDownload, false);
    assert.equal(pub1.body.data.rewardEligible, true);

    // Exact retry returns 200 with SAME pin ID
    const pubRetry = await request(env.app)
      .post('/api/v1/pins')
      .set('Authorization', `Bearer ${ayaToken}`)
      .set('Idempotency-Key', 'key-sunrise-01')
      .field('title', 'Sunrise <script>alert(1)</script>')
      .field('description', 'Morning light & calm shadow.')
      .field('categoryId', 'c_photography')
      .field('tags', JSON.stringify(['morning', 'light']))
      .field('allowDownload', 'false')
      .attach('image', jpegBuf, 'sunrise.jpg');
    assert.equal(pubRetry.status, 200);
    assert.equal(pubRetry.body.data.id, pinId);

    // Conflicting body under same key returns 409
    const pubConflict = await request(env.app)
      .post('/api/v1/pins')
      .set('Authorization', `Bearer ${ayaToken}`)
      .set('Idempotency-Key', 'key-sunrise-01')
      .field('title', 'Different Title')
      .field('categoryId', 'c_photography')
      .attach('image', jpegBuf, 'sunrise.jpg');
    assert.equal(pubConflict.status, 409);

    // T17: LAN preview escapes HTML properly
    const previewRes = await request(env.app).get(`/p/${pinId}`);
    assert.equal(previewRes.status, 200);
    assert.ok(!previewRes.text.includes('<script>alert(1)</script>'));
    assert.ok(previewRes.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    // T17: Download denied (403) when allowDownload=false
    const dlDenied = await request(env.app)
      .get(`/api/v1/pins/${pinId}/download`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(dlDenied.status, 403);

    // T16: Non-owner (Rio) cannot edit Aya's pin (403)
    const rioEdit = await request(env.app)
      .patch(`/api/v1/pins/${pinId}`)
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ title: 'Rio Edited' });
    assert.equal(rioEdit.status, 403);

    // Owner enables allowDownload and edits title
    const ownerEdit = await request(env.app)
      .patch(`/api/v1/pins/${pinId}`)
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ title: 'Sunrise Study', allowDownload: true });
    assert.equal(ownerEdit.status, 200);
    assert.equal(ownerEdit.body.data.allowDownload, true);

    // Now Rio can download bytes
    const dlOk = await request(env.app)
      .get(`/api/v1/pins/${pinId}/download`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(dlOk.status, 200);
    assert.equal(dlOk.headers['content-type'], 'image/jpeg');
    assert.ok(dlOk.headers['content-disposition'].includes('attachment'));

    // Profile update + avatar upload
    const profRes = await request(env.app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ displayName: 'Aya Studio', bio: 'Updated bio' });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.body.data.displayName, 'Aya Studio');

    const avatarRes = await request(env.app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${ayaToken}`)
      .attach('image', jpegBuf, 'avatar.jpg');
    assert.equal(avatarRes.status, 200);
    assert.ok(avatarRes.body.data.avatarUrl);

    // Owner soft-deletes pin -> pin, media, preview, download all return 404
    const delRes = await request(env.app)
      .delete(`/api/v1/pins/${pinId}`)
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(delRes.status, 204);

    assert.equal((await request(env.app).get(`/api/v1/pins/${pinId}`)).status, 404);
    assert.equal((await request(env.app).get(`/media/${mediaId}/display`)).status, 404);
    assert.equal((await request(env.app).get(`/p/${pinId}`)).status, 404);
    assert.equal(
      (
        await request(env.app)
          .get(`/api/v1/pins/${pinId}/download`)
          .set('Authorization', `Bearer ${rioToken}`)
      ).status,
      404
    );
  } finally {
    await env.close();
  }
});
