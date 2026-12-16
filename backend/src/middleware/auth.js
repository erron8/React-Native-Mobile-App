import crypto from 'node:crypto';
import { unauthorized } from '../utils/errors.js';
import { toMysqlUtc } from '../utils/serializers.js';

export const hashSessionToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

export const generateSessionToken = () =>
  crypto.randomBytes(32).toString('base64url');

const extractBearerToken = (req) => {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  const token = parts[1].trim();
  return token.length > 0 ? token : null;
};

export const createAuthMiddleware = ({ pool, clock }) => {
  const resolveSession = async (req) => {
    const token = extractBearerToken(req);
    if (!token) return null;

    const tokenHash = hashSessionToken(token);
    const nowMysql = toMysqlUtc(clock());

    const [rows] = await pool.query(
      `SELECT
         s.id AS session_id,
         s.expires_at,
         u.id,
         u.email,
         u.username,
         u.display_name,
         u.bio,
         u.avatar_key,
         u.avatar_revision,
         u.cover_key,
         u.cover_revision,
         ca.status AS creator_status,
         ca.enrolled_at AS creator_enrolled_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN creator_accounts ca ON ca.user_id = u.id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
       LIMIT 1`,
      [tokenHash, nowMysql]
    );

    if (rows.length === 0) {
      return null;
    }

    return rows[0];
  };

  const optionalAuth = async (req, res, next) => {
    try {
      const sessionUser = await resolveSession(req);
      req.user = sessionUser || null;
      req.sessionId = sessionUser ? sessionUser.session_id : null;
      return next();
    } catch (error) {
      return next(error);
    }
  };

  const requireAuth = async (req, res, next) => {
    try {
      const sessionUser = await resolveSession(req);
      if (!sessionUser) {
        return next(unauthorized('Please sign in to continue.'));
      }
      req.user = sessionUser;
      req.sessionId = sessionUser.session_id;
      return next();
    } catch (error) {
      return next(error);
    }
  };

  return { optionalAuth, requireAuth };
};
