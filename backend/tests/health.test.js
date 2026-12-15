import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';

test('GET /api/v1/health returns 200 when MySQL is connected', async () => {
  const config = loadConfig();
  const pool = createDbPool(config.db);
  const app = createApp({ pool, config });

  try {
    const res = await request(app).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok', database: 'connected' });
    assert.ok(res.headers['x-request-id']);
  } finally {
    await pool.end();
  }
});

test('GET /api/v1/health returns sanitized 503 when database query fails', async () => {
  const config = loadConfig();
  const brokenPool = {
    query: async () => {
      const err = new Error('connect ECONNREFUSED 127.0.0.1:9999 secret_password');
      err.code = 'ECONNREFUSED';
      throw err;
    },
  };
  const app = createApp({ pool: brokenPool, config });

  const res = await request(app).get('/api/v1/health');
  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'DATABASE_UNAVAILABLE');
  assert.ok(!JSON.stringify(res.body).includes('secret_password'));
  assert.ok(!JSON.stringify(res.body).includes('ECONNREFUSED'));
});
