import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { resetTestEnvironment } from './testHelper.js';

const loginAs = async (app, email) => {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'FolioDemo123!' });
  assert.equal(res.status, 200);
  return res.body.data.token;
};

test('T11 & T18 & T19: parallel likes, self-like silence, notifications isolation, and duplicate report control', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');
    const rioToken = await loginAs(env.app, 'rio@folio.test');

    // Parallel PUT likes by Rio on Aya's pin id15 -> 1 like, 1 notification
    const [l1, l2] = await Promise.all([
      request(env.app)
        .put('/api/v1/pins/id15/like')
        .set('Authorization', `Bearer ${rioToken}`),
      request(env.app)
        .put('/api/v1/pins/id15/like')
        .set('Authorization', `Bearer ${rioToken}`),
    ]);
    assert.equal(l1.status, 200);
    assert.equal(l2.status, 200);
    assert.equal(l1.body.data.likeCount, 1);

    // Self-like by Aya on id15 creates NO notification
    const selfLike = await request(env.app)
      .put('/api/v1/pins/id15/like')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(selfLike.status, 200);
    assert.equal(selfLike.body.data.likeCount, 2);

    const ayaNotifs = await request(env.app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(ayaNotifs.status, 200);
    assert.equal(ayaNotifs.body.data.length, 1);
    assert.equal(ayaNotifs.body.unreadCount, 1);
    assert.equal(ayaNotifs.body.data[0].type, 'like');
    assert.equal(ayaNotifs.body.data[0].actor.username, 'rio');

    // Rio cannot read Aya's notification
    const notifId = ayaNotifs.body.data[0].id;
    const crossRead = await request(env.app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(crossRead.status, 404);

    // Aya marks read -> timestamp stays stable on second read
    const read1 = await request(env.app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(read1.status, 200);
    assert.ok(read1.body.data.readAt);
    env.advanceMs(5000);
    const read2 = await request(env.app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(read2.body.data.readAt, read1.body.data.readAt);

    // Parallel reports by Rio on id15 -> 1 open report row
    const [r1, r2] = await Promise.all([
      request(env.app)
        .post('/api/v1/pins/id15/report')
        .set('Authorization', `Bearer ${rioToken}`)
        .send({ reason: 'Off-topic content' }),
      request(env.app)
        .post('/api/v1/pins/id15/report')
        .set('Authorization', `Bearer ${rioToken}`)
        .send({ reason: 'Off-topic content' }),
    ]);
    assert.ok([200, 201].includes(r1.status));
    assert.ok([200, 201].includes(r2.status));
    const [repRows] = await env.pool.query(
      "SELECT COUNT(*) AS c FROM reports WHERE reporter_id = 'u_rio' AND pin_id = 'id15' AND status = 'open'"
    );
    assert.equal(Number(repRows[0].c), 1);

    // Pin detail exposes NO reporter info
    const pinRes = await request(env.app).get('/api/v1/pins/id15');
    assert.equal(pinRes.body.data.reports, undefined);
  } finally {
    await env.close();
  }
});

test('T12 & T13: board privacy, CRUD, deduplicated Saved, Undo, and atomic create-with-initial-pin rollback', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');
    const rioToken = await loginAs(env.app, 'rio@folio.test');

    // Atomic rollback when initialPinId does not exist -> NO empty board created
    const failCreate = await request(env.app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({
        title: 'Should Rollback',
        isPrivate: true,
        initialPinId: 'non_existent_pin',
      });
    assert.equal(failCreate.status, 404);
    const [ghostBoards] = await env.pool.query(
      "SELECT COUNT(*) AS c FROM boards WHERE title = 'Should Rollback'"
    );
    assert.equal(Number(ghostBoards[0].c), 0);

    // Create private board B1 with initialPinId id1 (Aya's pin)
    const b1Res = await request(env.app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({
        title: 'Secret Interior Mood',
        isPrivate: true,
        initialPinId: 'id1',
      });
    assert.equal(b1Res.status, 201);
    const b1Id = b1Res.body.data.id;
    assert.equal(b1Res.body.data.isPrivate, true);
    assert.equal(b1Res.body.data.pinCount, 1);

    // Aya gets save notification WITHOUT private board name/id
    const ayaNotifs = await request(env.app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${ayaToken}`);
    const saveEvt = ayaNotifs.body.data.find((e) => e.type === 'save');
    assert.ok(saveEvt);
    assert.ok(!JSON.stringify(saveEvt).includes('Secret Interior Mood'));
    assert.ok(!JSON.stringify(saveEvt).includes(b1Id));

    // Aya (non-owner) gets 404 on Rio's private board
    const privRead = await request(env.app)
      .get(`/api/v1/boards/${b1Id}`)
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(privRead.status, 404);

    // Create second board B2 and save same pin id1 -> Saved deduplicates id1!
    const b2Res = await request(env.app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ title: 'Public Reference', isPrivate: false });
    assert.equal(b2Res.status, 201);
    const b2Id = b2Res.body.data.id;

    const save2 = await request(env.app)
      .put(`/api/v1/boards/${b2Id}/pins/id1`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(save2.status, 200);

    const savedList = await request(env.app)
      .get('/api/v1/users/me/saved')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(savedList.status, 200);
    const id1Matches = savedList.body.data.filter((p) => p.id === 'id1');
    assert.equal(id1Matches.length, 1);

    // Undo save on B1 removes ONLY B1 membership, keeps B2
    const undoRes = await request(env.app)
      .delete(`/api/v1/boards/${b1Id}/pins/id1`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(undoRes.status, 204);

    const pinCheck = await request(env.app)
      .get('/api/v1/pins/id1')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.deepEqual(pinCheck.body.data.savedBoardIds, [b2Id]);

    // Switch B1 to public -> Aya can read it, cannot edit (403)
    const patchPub = await request(env.app)
      .patch(`/api/v1/boards/${b1Id}`)
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ isPrivate: false, title: 'Open Interior Mood' });
    assert.equal(patchPub.status, 200);
    assert.equal(patchPub.body.data.isPrivate, false);

    const ayaReadPub = await request(env.app)
      .get(`/api/v1/boards/${b1Id}`)
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(ayaReadPub.status, 200);

    const ayaEditPub = await request(env.app)
      .patch(`/api/v1/boards/${b1Id}`)
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ title: 'Hijack' });
    assert.equal(ayaEditPub.status, 403);

    // Delete B2 preserves original pin id1
    const delB2 = await request(env.app)
      .delete(`/api/v1/boards/${b2Id}`)
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(delB2.status, 204);

    const id1StillThere = await request(env.app).get('/api/v1/pins/id1');
    assert.equal(id1StillThere.status, 200);
  } finally {
    await env.close();
  }
});
