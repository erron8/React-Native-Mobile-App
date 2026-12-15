import crypto from 'node:crypto';
import argon2 from 'argon2';
import { z } from 'zod';
import { conflict, unauthorized } from '../utils/errors.js';
import {
  generateSessionToken,
  hashSessionToken,
} from '../middleware/auth.js';
import {
  serializeOwnUser,
  toIsoUtc,
  toMysqlUtc,
} from '../utils/serializers.js';

const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.')
    .max(255, 'Email is too long.'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters.')
    .max(30, 'Username must be 30 characters or fewer.')
    .regex(
      /^[a-z0-9_]+$/,
      'Username may only contain letters, numbers, and underscores.'
    ),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name cannot be empty.')
    .max(60, 'Display name must be 60 characters or fewer.')
    .optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

const createSessionRow = async (pool, userId, clock) => {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const sessionId = `ses_${crypto.randomUUID().replace(/-/g, '')}`;
  const now = clock();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);

  await pool.query(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [sessionId, userId, tokenHash, toMysqlUtc(expiresAt), toMysqlUtc(now)]
  );

  return { token, expiresAt: toIsoUtc(expiresAt) };
};

export const createAuthService = ({ pool, config, clock }) => {
  const register = async (input) => {
    const data = registerSchema.parse(input);
    const displayName = data.displayName || data.username;

    const [existing] = await pool.query(
      'SELECT email, username FROM users WHERE email = ? OR username = ? LIMIT 1',
      [data.email, data.username]
    );
    if (existing.length > 0) {
      if (existing[0].email === data.email) {
        throw conflict('An account with this email already exists.', 'CONFLICT', {
          email: 'Email is already registered.',
        });
      }
      throw conflict('This username is already taken.', 'CONFLICT', {
        username: 'Username is already taken.',
      });
    }

    const passwordHash = await argon2.hash(data.password, {
      type: argon2.argon2id,
    });
    const userId = `u_${crypto.randomUUID().replace(/-/g, '')}`;
    const nowMysql = toMysqlUtc(clock());

    try {
      await pool.query(
        `INSERT INTO users (id, email, username, display_name, bio, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', ?, ?, ?)`,
        [userId, data.email, data.username, displayName, passwordHash, nowMysql, nowMysql]
      );
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        throw conflict('Email or username is already registered.');
      }
      throw error;
    }

    const session = await createSessionRow(pool, userId, clock);
    const [userRows] = await pool.query(
      `SELECT u.*, ca.status AS creator_status, ca.enrolled_at AS creator_enrolled_at
       FROM users u
       LEFT JOIN creator_accounts ca ON ca.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [userId]
    );

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: serializeOwnUser(userRows[0], config.publicBaseUrl),
    };
  };

  const login = async (input) => {
    const data = loginSchema.parse(input);

    const [rows] = await pool.query(
      `SELECT u.*, ca.status AS creator_status, ca.enrolled_at AS creator_enrolled_at
       FROM users u
       LEFT JOIN creator_accounts ca ON ca.user_id = u.id
       WHERE u.email = ? LIMIT 1`,
      [data.email]
    );

    if (rows.length === 0) {
      throw unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const userRow = rows[0];
    const valid = await argon2.verify(userRow.password_hash, data.password);
    if (!valid) {
      throw unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const session = await createSessionRow(pool, userRow.id, clock);

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: serializeOwnUser(userRow, config.publicBaseUrl),
    };
  };

  const logout = async (sessionId) => {
    await pool.query(
      'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
      [toMysqlUtc(clock()), sessionId]
    );
  };

  const getCurrentUser = (userRow) =>
    serializeOwnUser(userRow, config.publicBaseUrl);

  return { register, login, logout, getCurrentUser };
};
