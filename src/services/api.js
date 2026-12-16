import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { resolveApiBaseUrl } from '../utils/resolveApiBaseUrl';

const EXPO_HOST_URI =
  Constants.expoConfig?.hostUri ||
  Constants.manifest2?.extra?.expoClient?.hostUri ||
  Constants.manifest?.debuggerHost ||
  null;

export const API_BASE_URL = resolveApiBaseUrl({
  envUrl: process.env.EXPO_PUBLIC_API_URL,
  hostUri: EXPO_HOST_URI,
  platformOS: Platform.OS,
  isDev: typeof __DEV__ !== 'undefined' ? __DEV__ : false,
});

export const PUBLIC_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '');

export const buildSharePinUrl = (pinId) =>
  `${PUBLIC_ORIGIN}/p/${encodeURIComponent(pinId)}`;

export class ApiError extends Error {
  constructor({ status = 0, code = 'NETWORK_ERROR', message = 'Unable to connect to Folio server.', fields = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

let activeToken = null;
let unauthorizedHandler = null;

export const setApiToken = (token) => {
  activeToken = token || null;
};

export const getApiToken = () => activeToken;

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

const request = async (
  path,
  {
    method = 'GET',
    body,
    headers = {},
    signal,
    timeoutMs = 15000,
    tokenOverride,
    skipAuthErrorHandling = false,
  } = {}
) => {
  const url = path.startsWith('/') ? `${API_BASE_URL}${path}` : `${API_BASE_URL}/${path}`;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const token = tokenOverride !== undefined ? tokenOverride : activeToken;

  const finalHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  if (!isFormData && body !== undefined && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers: finalHeaders,
      body: isFormData
        ? body
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
      signal: controller.signal,
    });

    if (response.status === 204) {
      return null;
    }

    let payload = null;
    const text = await response.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      if (
        response.status === 401 &&
        token &&
        !skipAuthErrorHandling &&
        typeof unauthorizedHandler === 'function'
      ) {
        unauthorizedHandler(token);
      }
      throw new ApiError({
        status: response.status,
        code: payload?.error?.code || `HTTP_${response.status}`,
        message: payload?.error?.message || 'Request failed. Please try again.',
        fields: payload?.error?.fields || null,
      });
    }

    return payload;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      throw new ApiError({
        status: 0,
        code: 'ABORTED',
        message: 'Request timed out or was cancelled.',
      });
    }
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn('[Folio API]', method, url, error?.message || error);
    }
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the Folio server. Check your Wi-Fi connection.',
    });
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
};

const toQueryString = (params = {}) => {
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
};

export const api = {
  getHealth: () => request('/health'),

  // Auth
  register: (data) =>
    request('/auth/register', { method: 'POST', body: data, skipAuthErrorHandling: true }),
  login: (data) =>
    request('/auth/login', { method: 'POST', body: data, skipAuthErrorHandling: true }),
  logout: (tokenOverride) =>
    request('/auth/logout', { method: 'POST', tokenOverride, skipAuthErrorHandling: true }),
  getMe: (tokenOverride) =>
    request('/auth/me', { tokenOverride, skipAuthErrorHandling: true }),

  // Categories & Feed & Search
  getCategories: () => request('/categories'),
  getFeed: ({ categoryId, limit = 20, cursor } = {}, signal) =>
    request(`/feed${toQueryString({ categoryId, limit, cursor })}`, { signal }),
  searchPins: ({ q, categoryId, limit = 20, cursor } = {}, signal) =>
    request(`/search${toQueryString({ q, categoryId, limit, cursor })}`, { signal }),

  // Pins
  getPin: (pinId, signal) =>
    request(`/pins/${encodeURIComponent(pinId)}`, { signal }),
  getRelatedPins: (pinId, signal) =>
    request(`/pins/${encodeURIComponent(pinId)}/related`, { signal }),
  createPin: ({ formData, idempotencyKey }) =>
    request('/pins', {
      method: 'POST',
      body: formData,
      headers: { 'Idempotency-Key': idempotencyKey },
      timeoutMs: 30000,
    }),
  updatePin: (pinId, body) =>
    request(`/pins/${encodeURIComponent(pinId)}`, { method: 'PATCH', body }),
  deletePin: (pinId) =>
    request(`/pins/${encodeURIComponent(pinId)}`, { method: 'DELETE' }),
  getPinDownloadUrl: (pinId) =>
    `${API_BASE_URL}/pins/${encodeURIComponent(pinId)}/download`,

  // Interactions
  likePin: (pinId) =>
    request(`/pins/${encodeURIComponent(pinId)}/like`, { method: 'PUT' }),
  unlikePin: (pinId) =>
    request(`/pins/${encodeURIComponent(pinId)}/like`, { method: 'DELETE' }),
  hidePin: (pinId) =>
    request(`/pins/${encodeURIComponent(pinId)}/hide`, { method: 'POST' }),
  reportPin: (pinId, reason) =>
    request(`/pins/${encodeURIComponent(pinId)}/report`, {
      method: 'POST',
      body: { reason },
    }),

  // Boards
  getOwnedBoards: ({ q, limit = 50, cursor } = {}, signal) =>
    request(`/boards${toQueryString({ q, limit, cursor })}`, { signal }),
  createBoard: (body) => request('/boards', { method: 'POST', body }),
  getBoardDetail: (boardId, { limit = 20, cursor } = {}, signal) =>
    request(`/boards/${encodeURIComponent(boardId)}${toQueryString({ limit, cursor })}`, { signal }),
  updateBoard: (boardId, body) =>
    request(`/boards/${encodeURIComponent(boardId)}`, { method: 'PATCH', body }),
  deleteBoard: (boardId) =>
    request(`/boards/${encodeURIComponent(boardId)}`, { method: 'DELETE' }),
  savePinToBoard: (boardId, pinId) =>
    request(
      `/boards/${encodeURIComponent(boardId)}/pins/${encodeURIComponent(pinId)}`,
      { method: 'PUT' }
    ),
  removePinFromBoard: (boardId, pinId) =>
    request(
      `/boards/${encodeURIComponent(boardId)}/pins/${encodeURIComponent(pinId)}`,
      { method: 'DELETE' }
    ),

  // Users
  getUser: (userId, signal) =>
    request(`/users/${encodeURIComponent(userId)}`, { signal }),
  updateProfile: (body) =>
    request('/users/me', { method: 'PATCH', body }),
  uploadAvatar: (formData) =>
    request('/users/me/avatar', { method: 'POST', body: formData, timeoutMs: 30000 }),
  uploadCover: (formData) =>
    request('/users/me/cover', { method: 'POST', body: formData, timeoutMs: 30000 }),
  getUserPins: (userId, { limit = 20, cursor } = {}, signal) =>
    request(`/users/${encodeURIComponent(userId)}/pins${toQueryString({ limit, cursor })}`, { signal }),
  getUserBoards: (userId, { limit = 20, cursor } = {}, signal) =>
    request(`/users/${encodeURIComponent(userId)}/boards${toQueryString({ limit, cursor })}`, { signal }),
  getSavedPins: ({ limit = 20, cursor } = {}, signal) =>
    request(`/users/me/saved${toQueryString({ limit, cursor })}`, { signal }),

  // Notifications
  getNotifications: ({ limit = 30, cursor } = {}, signal) =>
    request(`/notifications${toQueryString({ limit, cursor })}`, { signal }),
  markNotificationRead: (notificationId) =>
    request(`/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
    }),
  markAllNotificationsRead: () =>
    request('/notifications/read-all', { method: 'POST' }),

  // Creator Program
  enrollCreator: () =>
    request('/creator/enroll', {
      method: 'POST',
      body: { acceptSimulation: true },
    }),
  createViewSession: (pinId) =>
    request(`/pins/${encodeURIComponent(pinId)}/view-sessions`, { method: 'POST' }),
  submitQualifiedView: (pinId, token) =>
    request(`/pins/${encodeURIComponent(pinId)}/views`, {
      method: 'POST',
      body: { token },
    }),
  getCreatorDashboard: (period = '30d', signal) =>
    request(`/creator/dashboard${toQueryString({ period })}`, { signal }),
  getCreatorPins: ({ pinId, limit = 20, cursor } = {}, signal) =>
    request(`/creator/pins${toQueryString({ pinId, limit, cursor })}`, { signal }),
  getCreatorRewards: ({ limit = 30, cursor } = {}, signal) =>
    request(`/creator/rewards${toQueryString({ limit, cursor })}`, { signal }),
};
