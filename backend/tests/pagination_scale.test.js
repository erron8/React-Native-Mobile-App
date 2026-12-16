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

const fetchAllCursorPages = async ({ app, path, token, extractItems, extractCursor }) => {
  const allItems = [];
  let cursor = null;
  let pages = 0;

  while (true) {
    const sep = path.includes('?') ? '&' : '?';
    const url = cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path;
    const req = request(app).get(url);
    if (token) req.set('Authorization', `Bearer ${token}`);
    const res = await req;
    assert.equal(res.status, 200, `Expected 200 for ${url}, got ${res.status}`);
    pages += 1;

    const items = extractItems(res.body);
    allItems.push(...items);
    cursor = extractCursor(res.body);
    if (!cursor) break;
    assert.ok(pages < 20, 'Pagination loop guard exceeded');
  }

  return { items: allItems, pages };
};

test('FIX-003: cursor pagination walks past 50+ items cleanly across boards, saved, created, board detail, picker search, notifications, creator studio, and rewards', async () => {
  const env = await resetTestEnvironment();
  try {
    const ayaToken = await loginAs(env.app, 'aya@folio.test');

    // Enroll Aya as Creator so creatorPins and creatorRewards endpoints are active
    const enrollRes = await request(env.app)
      .post('/api/v1/creator/enroll')
      .set('Authorization', `Bearer ${ayaToken}`)
      .send({ acceptSimulation: true });
    assert.ok(enrollRes.status === 200 || enrollRes.status === 201);

    // Seed 55 extra published pins for u_aya, 55 extra boards (30 public matching "Gallery", 25 private),
    // 55 pins saved into one board, 55 notifications, and 55 reward rows in SQL for fast, deterministic scale testing.
    const baseMs = new Date('2026-12-01T00:00:00.000Z').getTime();
    const fmt = (ms) => new Date(ms).toISOString().slice(0, 23).replace('T', ' ');

    const [[refImg]] = await env.pool.query(
      'SELECT display_key, download_key, thumb_key, tiny_key, small_key, medium_key, tiny_data_uri, revision, width, height FROM pin_images WHERE id = ? LIMIT 1',
      ['m_id1']
    );

    const extraPinIds = [];
    for (let i = 1; i <= 55; i += 1) {
      const pinId = `pin_scale_${String(i).padStart(3, '0')}`;
      const imgId = `img_scale_${String(i).padStart(3, '0')}`;
      const ts = fmt(baseMs + i * 60_000);
      extraPinIds.push(pinId);

      await env.pool.query(
        `INSERT INTO pins (id, creator_id, category_id, title, description, status, published_at, allow_download, reward_eligible, qualified_count, created_at, updated_at)
         VALUES (?, 'u_aya', 'c_photography', ?, 'Scale test pin', 'published', ?, 1, 1, ?, ?, ?)`,
        [pinId, `Scale Pin ${i}`, ts, i * 10, ts, ts]
      );
      await env.pool.query(
        `INSERT INTO pin_images (id, pin_id, display_key, download_key, thumb_key, tiny_key, small_key, medium_key, tiny_data_uri, revision, width, height, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          imgId,
          pinId,
          refImg.display_key,
          refImg.download_key,
          refImg.thumb_key,
          refImg.tiny_key,
          refImg.small_key,
          refImg.medium_key,
          refImg.tiny_data_uri,
          refImg.revision,
          refImg.width,
          refImg.height,
          ts,
        ]
      );
    }

    // 55 extra boards for u_aya
    const bigBoardId = 'brd_scale_001';
    for (let i = 1; i <= 55; i += 1) {
      const boardId = `brd_scale_${String(i).padStart(3, '0')}`;
      const isPrivate = i > 30 ? 1 : 0;
      const title = i <= 30 ? `Gallery Collection ${i}` : `Private Vault ${i}`;
      const ts = fmt(baseMs + i * 60_000);
      await env.pool.query(
        `INSERT INTO boards (id, owner_id, title, description, is_private, created_at, updated_at)
         VALUES (?, 'u_aya', ?, 'Scale board', ?, ?, ?)`,
        [boardId, title, isPrivate, ts, ts]
      );
    }

    // Save all 55 extra pins into bigBoardId
    for (let i = 0; i < extraPinIds.length; i += 1) {
      const ts = fmt(baseMs + (i + 1) * 60_000);
      await env.pool.query(
        'INSERT IGNORE INTO board_pins (board_id, pin_id, saved_at) VALUES (?, ?, ?)',
        [bigBoardId, extraPinIds[i], ts]
      );
    }

    // 55 notifications for u_aya (all unread)
    for (let i = 1; i <= 55; i += 1) {
      const ts = fmt(baseMs + i * 60_000);
      await env.pool.query(
        `INSERT INTO notifications (id, recipient_id, actor_id, type, pin_id, created_at)
         VALUES (?, 'u_aya', 'u_rio', 'like', 'id1', ?)`,
        [`ntf_scale_${String(i).padStart(3, '0')}`, ts]
      );
    }

    // 55 reward grants for u_aya on pin_scale_001
    for (let i = 1; i <= 55; i += 1) {
      const ts = fmt(baseMs + i * 60_000);
      await env.pool.query(
        `INSERT INTO creator_rewards (id, creator_id, pin_id, milestone_no, rate_idr, amount_idr, awarded_at, created_at)
         VALUES (?, 'u_aya', ?, ?, 10000, 10000, ?, ?)`,
        [`rew_scale_${String(i).padStart(3, '0')}`, extraPinIds[0], i, ts, ts]
      );
    }

    // 1. Owned boards pagination (55 + 2 seeded = 57 total)
    const ownedAll = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/boards?limit=20',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.equal(ownedAll.items.length, 57);
    assert.equal(new Set(ownedAll.items.map((x) => x.id)).size, 57);
    assert.ok(ownedAll.pages >= 3);

    // 2. Owned boards picker search with q=Gallery (30 matches, page size 12 -> 3 pages)
    const pickerFiltered = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/boards?q=Gallery&limit=12',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.equal(pickerFiltered.items.length, 30);
    assert.equal(new Set(pickerFiltered.items.map((x) => x.id)).size, 30);
    assert.equal(pickerFiltered.pages, 3);

    // 3. Public creator boards (30 public scale + 1 seeded public = 31)
    const publicBoards = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/users/u_aya/boards?limit=15',
      token: null,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.equal(publicBoards.items.length, 31);
    assert.equal(new Set(publicBoards.items.map((x) => x.id)).size, 31);

    // 4. User created pins past 50
    const createdPins = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/users/u_aya/pins?limit=20',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.ok(createdPins.items.length >= 65);
    assert.equal(new Set(createdPins.items.map((x) => x.id)).size, createdPins.items.length);

    // 5. Saved pins past 50
    const savedPins = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/users/me/saved?limit=20',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.ok(savedPins.items.length >= 60);
    assert.equal(new Set(savedPins.items.map((x) => x.id)).size, savedPins.items.length);

    // 6. Nested Board Detail response (data.pins + data.nextCursor + board.pinCount === 55)
    const boardDetailPages = await fetchAllCursorPages({
      app: env.app,
      path: `/api/v1/boards/${bigBoardId}?limit=20`,
      token: ayaToken,
      extractItems: (b) => b.data.pins,
      extractCursor: (b) => b.data.nextCursor,
    });
    assert.equal(boardDetailPages.items.length, 55);
    assert.equal(new Set(boardDetailPages.items.map((x) => x.id)).size, 55);
    assert.equal(boardDetailPages.pages, 3);

    // 7. Notifications pagination past 50 + unreadCount consistency
    const firstNotifRes = await request(env.app)
      .get('/api/v1/notifications?limit=20')
      .set('Authorization', `Bearer ${ayaToken}`);
    assert.equal(firstNotifRes.status, 200);
    assert.equal(firstNotifRes.body.unreadCount, 55);

    const allNotifs = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/notifications?limit=20',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.equal(allNotifs.items.length, 55);
    assert.equal(new Set(allNotifs.items.map((x) => x.id)).size, 55);

    // 8. Creator Studio posts past 50
    const creatorPins = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/creator/pins?limit=20',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.ok(creatorPins.items.length >= 65);
    assert.equal(new Set(creatorPins.items.map((x) => x.pinId)).size, creatorPins.items.length);

    // 9. Creator Rewards history past 50
    const creatorRewards = await fetchAllCursorPages({
      app: env.app,
      path: '/api/v1/creator/rewards?limit=20',
      token: ayaToken,
      extractItems: (b) => b.data,
      extractCursor: (b) => b.nextCursor,
    });
    assert.equal(creatorRewards.items.length, 55);
    assert.equal(new Set(creatorRewards.items.map((x) => x.id)).size, 55);
  } finally {
    await env.close();
  }
});
