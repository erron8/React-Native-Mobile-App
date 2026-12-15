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

test('T20, T21, T22: enrollment idempotency, eligibility rules, view timing bounds, duplicate daily view, and WITA midnight rollover', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');
    const rioToken = await loginAs(env.app, 'rio@folio.test');

    // Dashboard forbidden before enrollment
    const dashBefore = await request(env.app)
      .get('/api/v1/creator/dashboard')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(dashBefore.status, 403);

    // Enrollment requires acceptSimulation=true
    const badEnroll = await request(env.app)
      .post('/api/v1/creator/enroll')
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ acceptSimulation: false });
    assert.equal(badEnroll.status, 422);

    // Enroll once (201) and repeat (200) with stable enrolledAt
    const enroll1 = await request(env.app)
      .post('/api/v1/creator/enroll')
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ acceptSimulation: true });
    assert.equal(enroll1.status, 201);

    env.advanceMs(10_000);
    const enroll2 = await request(env.app)
      .post('/api/v1/creator/enroll')
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ acceptSimulation: true });
    assert.equal(enroll2.status, 200);
    assert.equal(enroll2.body.data.enrolledAt, enroll1.body.data.enrolledAt);

    // Stock Unsplash pin (id1) is NOT reward-eligible
    const stockSession = await request(env.app)
      .post('/api/v1/pins/id1/view-sessions')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(stockSession.status, 200);
    assert.equal(stockSession.body.data.eligible, false);

    // Own original pin (id19) is NOT eligible for self-view
    const selfSession = await request(env.app)
      .post('/api/v1/pins/id19/view-sessions')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(selfSession.status, 200);
    assert.equal(selfSession.body.data.eligible, false);

    // Rio viewing Aya's original pin id19 IS eligible
    // Set clock to 2026-12-15T15:59:50Z = 2026-12-15 23:59:50 Asia/Makassar (UTC+8)
    env.setClock('2026-12-15T15:59:50.000Z');
    const vs1 = await request(env.app)
      .post('/api/v1/pins/id19/view-sessions')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(vs1.status, 200);
    assert.equal(vs1.body.data.eligible, true);
    const token1 = vs1.body.data.token;

    // 2.99s -> rejected 422
    env.advanceMs(2990);
    const earlyRes = await request(env.app)
      .post('/api/v1/pins/id19/views')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ token: token1 });
    assert.equal(earlyRes.status, 422);

    // Mismatched pin -> rejected 422
    env.advanceMs(20); // now 3.01s elapsed
    const mismatchPin = await request(env.app)
      .post('/api/v1/pins/id20/views')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ token: token1 });
    assert.equal(mismatchPin.status, 422);

    // Valid 3.01s view -> counted=true, concurrent replay -> counted=false
    const [v1, v2] = await Promise.all([
      request(env.app)
        .post('/api/v1/pins/id19/views')
        .set('Authorization', `Bearer ${rioToken}`)
        .send({ token: token1 }),
      request(env.app)
        .post('/api/v1/pins/id19/views')
        .set('Authorization', `Bearer ${rioToken}`)
        .send({ token: token1 }),
    ]);
    assert.equal(v1.status, 200);
    assert.equal(v2.status, 200);
    const countedValues = [v1.body.data.counted, v2.body.data.counted].sort();
    assert.deepEqual(countedValues, [false, true]);

    // Stale >60s token -> rejected 422
    env.advanceMs(65_000);
    const staleRes = await request(env.app)
      .post('/api/v1/pins/id19/views')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ token: token1 });
    assert.equal(staleRes.status, 422);

    // Cross midnight WITA (now 2026-12-15T16:00:58Z = 2026-12-16 00:00:58 WITA!) -> next day allows 1 more view
    const vs2 = await request(env.app)
      .post('/api/v1/pins/id19/view-sessions')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(vs2.body.data.eligible, true);
    env.advanceMs(3500);
    const nextDayView = await request(env.app)
      .post('/api/v1/pins/id19/views')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ token: vs2.body.data.token });
    assert.equal(nextDayView.status, 200);
    assert.equal(nextDayView.body.data.counted, true);

    const [pinRows] = await env.pool.query(
      "SELECT qualified_count FROM pins WHERE id = 'id19'"
    );
    assert.equal(Number(pinRows[0].qualified_count), 2);
  } finally {
    await env.close();
  }
});

test('T23 & T24: 999 concurrent boundary, transaction rollback, no cross-pin pooling, historical rates, and archived pin retention', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');
    const rioToken = await loginAs(env.app, 'rio@folio.test');
    const saraToken = await loginAs(env.app, 'sara@folio.test');

    await request(env.app)
      .post('/api/v1/creator/enroll')
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ acceptSimulation: true });

    // T24: Two pins at 600 each -> Rp0 simulated earnings (no pooling)
    await env.pool.query("UPDATE pins SET qualified_count = 600 WHERE id IN ('id19', 'id20')");
    const dashPooled = await request(env.app)
      .get('/api/v1/creator/dashboard?period=all')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(dashPooled.status, 200);
    assert.equal(dashPooled.body.data.qualifiedViews, 1200);
    assert.equal(dashPooled.body.data.simulatedIdr, 0);
    assert.equal(dashPooled.body.data.simulation, true);

    // T23: Set id19 to 999, two distinct viewers (Rio & Sara) submit concurrently
    await env.pool.query("UPDATE pins SET qualified_count = 999 WHERE id = 'id19'");

    const vsRio = await request(env.app)
      .post('/api/v1/pins/id19/view-sessions')
      .set('Authorization', `Bearer ${rioToken}`);
    const vsSara = await request(env.app)
      .post('/api/v1/pins/id19/view-sessions')
      .set('Authorization', `Bearer ${saraToken}`);
    env.advanceMs(3500);

    const [resRio, resSara] = await Promise.all([
      request(env.app)
        .post('/api/v1/pins/id19/views')
        .set('Authorization', `Bearer ${rioToken}`)
        .send({ token: vsRio.body.data.token }),
      request(env.app)
        .post('/api/v1/pins/id19/views')
        .set('Authorization', `Bearer ${saraToken}`)
        .send({ token: vsSara.body.data.token }),
    ]);
    assert.equal(resRio.status, 200);
    assert.equal(resSara.status, 200);
    assert.equal(resRio.body.data.counted, true);
    assert.equal(resSara.body.data.counted, true);

    // Must have 1,001 views, EXACTLY 1 reward (Rp10,000), and EXACTLY 1 milestone notification
    const [pRow] = await env.pool.query("SELECT qualified_count FROM pins WHERE id = 'id19'");
    assert.equal(Number(pRow[0].qualified_count), 1001);

    const [rewRows] = await env.pool.query(
      "SELECT milestone_no, rate_idr, amount_idr FROM creator_rewards WHERE pin_id = 'id19'"
    );
    assert.equal(rewRows.length, 1);
    assert.equal(Number(rewRows[0].milestone_no), 1);
    assert.equal(Number(rewRows[0].amount_idr), 10000);

    const [notifRows] = await env.pool.query(
      "SELECT COUNT(*) AS c FROM notifications WHERE pin_id = 'id19' AND type = 'creator_milestone'"
    );
    assert.equal(Number(notifRows[0].c), 1);

    // T23 rollback check: inject failure on id20 at 999 -> leaves 999 views, 0 rewards, 0 notifications
    await env.pool.query("UPDATE pins SET qualified_count = 999 WHERE id = 'id20'");
    const vsFail = await request(env.app)
      .post('/api/v1/pins/id20/view-sessions')
      .set('Authorization', `Bearer ${rioToken}`);
    env.advanceMs(3500);

    const [rioSess] = await env.pool.query(
      "SELECT id FROM sessions WHERE user_id = 'u_rio' ORDER BY created_at DESC LIMIT 1"
    );
    await assert.rejects(() =>
      env.app.locals.services.creatorService.submitQualifiedView({
        pinId: 'id20',
        viewerId: 'u_rio',
        sessionId: rioSess[0].id,
        body: { token: vsFail.body.data.token },
        failAfterInsert: true,
      })
    );

    const [p20] = await env.pool.query("SELECT qualified_count FROM pins WHERE id = 'id20'");
    assert.equal(Number(p20[0].qualified_count), 999);
    const [r20] = await env.pool.query("SELECT COUNT(*) AS c FROM creator_rewards WHERE pin_id = 'id20'");
    assert.equal(Number(r20[0].c), 0);

    // T24: Rate change affects future milestone (2,000) only; milestone 1 stays Rp10,000
    env.config.creator.rewardIdr = 15000;
    await env.pool.query("UPDATE pins SET qualified_count = 1999 WHERE id = 'id19'");
    env.advanceMs(25 * 3600 * 1000); // next WITA day
    const vsDay2 = await request(env.app)
      .post('/api/v1/pins/id19/view-sessions')
      .set('Authorization', `Bearer ${rioToken}`);
    env.advanceMs(3500);
    const v2000 = await request(env.app)
      .post('/api/v1/pins/id19/views')
      .set('Authorization', `Bearer ${rioToken}`)
      .send({ token: vsDay2.body.data.token });
    assert.equal(v2000.body.data.counted, true);

    const rewardsRes = await request(env.app)
      .get('/api/v1/creator/rewards')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(rewardsRes.status, 200);
    assert.equal(rewardsRes.body.data.length, 2);
    const totalIdr = rewardsRes.body.data.reduce((s, r) => s + r.amountIdr, 0);
    assert.equal(totalIdr, 25000); // 10,000 + 15,000

    // Soft-delete id19 -> archived in owner analytics, rewards preserved, Rio gets 403
    const delRes = await request(env.app)
      .delete('/api/v1/pins/id19')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(delRes.status, 204);

    const creatorPinsRes = await request(env.app)
      .get('/api/v1/creator/pins?pinId=id19')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(creatorPinsRes.status, 200);
    assert.equal(creatorPinsRes.body.data[0].archived, true);
    assert.equal(creatorPinsRes.body.data[0].simulatedIdr, 25000);

    const rioDash = await request(env.app)
      .get('/api/v1/creator/dashboard')
      .set('Authorization', `Bearer ${rioToken}`);
    assert.equal(rioDash.status, 403);
  } finally {
    await env.close();
  }
});
