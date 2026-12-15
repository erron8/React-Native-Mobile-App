import crypto from 'node:crypto';
import { badRequest } from './errors.js';

export const parseLimit = (rawLimit, { defaultLimit = 20, maxLimit = 50 } = {}) => {
  if (rawLimit === undefined || rawLimit === null || rawLimit === '') {
    return defaultLimit;
  }
  const num = Number(rawLimit);
  if (!Number.isInteger(num) || num < 1 || num > maxLimit) {
    throw badRequest(`limit must be an integer between 1 and ${maxLimit}.`, 'INVALID_LIMIT');
  }
  return num;
};

export const hashFilterContext = (obj) =>
  crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);

export const encodeCursor = (payload) =>
  Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');

export const decodeCursor = (rawCursor, expectedFilterHash) => {
  if (!rawCursor) return null;
  if (typeof rawCursor !== 'string' || rawCursor.length > 512) {
    throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
  }
  try {
    const decoded = JSON.parse(Buffer.from(rawCursor, 'base64url').toString('utf8'));
    if (!decoded || typeof decoded !== 'object') {
      throw new Error('Bad object');
    }
    if (expectedFilterHash && decoded.f !== expectedFilterHash) {
      throw new Error('Filter mismatch');
    }
    return decoded;
  } catch {
    throw badRequest('Invalid pagination cursor.', 'MALFORMED_CURSOR');
  }
};

export const escapeSqlLike = (value) =>
  value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
