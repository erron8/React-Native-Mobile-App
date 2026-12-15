import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { runMigrations } from '../database/migrate.js';
import { seedDatabase } from '../database/seed.js';
import { resetTestEnvironment } from './testHelper.js';

test('T01: migrations and seeds are repeatable and preserve id1-id4 with 30+ pins', async () => {
  const env = await resetTestEnvironment();
  try {
    const mig2 = await runMigrations(env.config);
    assert.equal(mig2.applied.length, 0);

    const seed2 = await seedDatabase(env.config);
    assert.ok(seed2.pins >= 30);
    assert.ok(seed2.users >= 2);

    const [rows] = await env.pool.query(
      "SELECT id, title FROM pins WHERE id IN ('id1','id2','id3','id4') ORDER BY id ASC"
    );
    assert.deepEqual(
      rows.map((r) => [r.id, r.title]),
      [
        ['id1', 'Grey Hour'],
        ['id2', 'Realistic Art'],
        ['id3', 'Elegant Vase'],
        ['id4', 'Shapes'],
      ]
    );
  } finally {
    await env.close();
  }
});

test('T04 & T05: register, duplicate 409, login, logout revocation, expiry, and public projection', async () => {
  const env = await resetTestEnvironment();
  try {
    // Register new user
    const regRes = await request(env.app).post('/api/v1/auth/register').send({
      email: 'Nadia@Folio.Test',
      username: 'Nadia_Visual',
      password: '  SecurePass123!  ', // intentionally padded to verify password is not trimmed
      displayName: 'Nadia Putri',
    });
    assert.equal(regRes.status, 201);
    assert.ok(regRes.body.data.token);
    assert.equal(regRes.body.data.user.email, 'nadia@folio.test');
    assert.equal(regRes.body.data.user.username, 'nadia_visual');
    assert.equal(regRes.body.data.user.password_hash, undefined);
    assert.equal(regRes.body.data.user.passwordHash, undefined);

    // Duplicate email -> 409
    const dupEmail = await request(env.app).post('/api/v1/auth/register').send({
      email: 'nadia@folio.test',
      username: 'another_user',
      password: 'Password123!',
    });
    assert.equal(dupEmail.status, 409);

    // Duplicate username -> 409
    const dupUser = await request(env.app).post('/api/v1/auth/register').send({
      email: 'other@folio.test',
      username: 'nadia_visual',
      password: 'Password123!',
    });
    assert.equal(dupUser.status, 409);

    // Wrong password -> 401 generic
    const badLogin = await request(env.app).post('/api/v1/auth/login').send({
      email: 'nadia@folio.test',
      password: 'SecurePass123!', // trimmed mismatch
    });
    assert.equal(badLogin.status, 401);

    // Correct password -> 200
    const goodLogin = await request(env.app).post('/api/v1/auth/login').send({
      email: 'nadia@folio.test',
      password: '  SecurePass123!  ',
    });
    assert.equal(goodLogin.status, 200);
    const token = goodLogin.body.data.token;

    // GET /auth/me works with valid token
    const meRes = await request(env.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.email, 'nadia@folio.test');
    assert.equal(meRes.body.data.creatorStatus, 'none');

    // Public user projection hides email
    const pubRes = await request(env.app).get(
      `/api/v1/users/${meRes.body.data.id}`
    );
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.email, undefined);
    assert.equal(pubRes.body.data.displayName, 'Nadia Putri');

    // Logout revokes token
    const logoutRes = await request(env.app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(logoutRes.status, 204);

    const afterLogout = await request(env.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(afterLogout.status, 401);

    // Expiry check using controlled clock (>30 days)
    const expLogin = await request(env.app).post('/api/v1/auth/login').send({
      email: 'aya@folio.test',
      password: 'FolioDemo123!',
    });
    assert.equal(expLogin.status, 200);
    const expToken = expLogin.body.data.token;

    env.advanceMs(31 * 24 * 60 * 60 * 1000);
    const expiredRes = await request(env.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expToken}`);
    assert.equal(expiredRes.status, 401);
  } finally {
    await env.close();
  }
});
