const PRIVATE_IPV4_RE =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/;

export const isLocalOrLanHost = (hostname) => {
  if (!hostname || typeof hostname !== 'string') return false;
  const host = hostname.trim().toLowerCase();
  return (
    host === 'localhost' ||
    host.endsWith('.local') ||
    PRIVATE_IPV4_RE.test(host)
  );
};

export const extractHostFromUri = (uri) => {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  try {
    const normalized = trimmed.includes('://') ? trimmed : `http://${trimmed}`;
    const parsed = new URL(normalized);
    return parsed.hostname || null;
  } catch {
    const hostPart = trimmed.split('/')[0].split(':')[0];
    return hostPart || null;
  }
};

export const resolveApiBaseUrl = ({
  envUrl,
  hostUri,
  platformOS = 'ios',
  isDev = false,
} = {}) => {
  const defaultUrl =
    platformOS === 'android'
      ? 'http://10.0.2.2:3000/api/v1'
      : 'http://127.0.0.1:3000/api/v1';

  let devHost = extractHostFromUri(hostUri);
  if (devHost && platformOS === 'android' && (devHost === 'localhost' || devHost === '127.0.0.1')) {
    devHost = '10.0.2.2';
  }
  const usableDevHost = isDev && devHost && isLocalOrLanHost(devHost) ? devHost : null;

  const trimmedEnv = typeof envUrl === 'string' ? envUrl.trim().replace(/\/+$/, '') : '';
  if (trimmedEnv) {
    if (usableDevHost) {
      try {
        const parsed = new URL(trimmedEnv);
        if (isLocalOrLanHost(parsed.hostname) && parsed.hostname !== usableDevHost) {
          parsed.hostname = usableDevHost;
          return parsed.toString().replace(/\/+$/, '');
        }
      } catch {
        // Fall through to trimmedEnv if URL parsing fails.
      }
    }
    return trimmedEnv;
  }

  if (usableDevHost) {
    return `http://${usableDevHost}:3000/api/v1`;
  }

  return defaultUrl;
};
