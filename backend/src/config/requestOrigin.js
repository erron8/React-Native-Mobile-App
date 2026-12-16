import { AsyncLocalStorage } from 'node:async_hooks';

const originStore = new AsyncLocalStorage();

const SAFE_HOST_PATTERN = /^[a-zA-Z0-9._-]+(?::\d{1,5})?$/;

export const createRequestOriginMiddleware = (config) => (req, _res, next) => {
  if (config?.nodeEnv !== 'development') {
    next();
    return;
  }

  const host = typeof req.headers?.host === 'string' ? req.headers.host.trim() : '';
  if (!host || !SAFE_HOST_PATTERN.test(host)) {
    next();
    return;
  }

  const protocol = req.protocol === 'https' ? 'https' : 'http';
  originStore.run(`${protocol}://${host}`, next);
};

export const resolvePublicBaseUrl = (fallbackBaseUrl) => {
  const activeOrigin = originStore.getStore();
  return (activeOrigin || fallbackBaseUrl || '').replace(/\/+$/, '');
};
