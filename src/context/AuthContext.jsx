import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  setApiToken,
  setUnauthorizedHandler,
} from '../services/api';

const TOKEN_STORAGE_KEY = 'folio_session_token';

const ALLOWED_INTENT_ACTIONS = new Set([
  'save',
  'like',
  'download',
  'hide',
  'report',
  'add',
  'notifications',
  'create_board',
  'creator',
]);

const sanitizeIntent = (intent) => {
  if (!intent || typeof intent !== 'object') return null;
  if (!ALLOWED_INTENT_ACTIONS.has(intent.action)) return null;
  const returnPath =
    typeof intent.returnPath === 'string' && intent.returnPath.startsWith('/')
      ? intent.returnPath
      : '/';
  const pinId =
    typeof intent.pinId === 'string' && intent.pinId.length > 0 && intent.pinId.length <= 64
      ? intent.pinId
      : null;
  return {
    action: intent.action,
    pinId,
    returnPath,
    reason: typeof intent.reason === 'string' ? intent.reason : '',
  };
};

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState(null);
  const [pendingIntent, setPendingIntent] = useState(null);
  const [sessionNotice, setSessionNotice] = useState(null);
  const generationRef = useRef(0);

  const resetClientSessionState = useCallback(async () => {
    generationRef.current += 1;
    setApiToken(null);
    setUser(null);
    await queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  const restoreSession = useCallback(async () => {
    const gen = ++generationRef.current;
    setIsRestoring(true);
    setRestoreError(null);

    try {
      const storedToken = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
      if (gen !== generationRef.current) return;

      if (!storedToken) {
        setApiToken(null);
        setUser(null);
        setIsRestoring(false);
        return;
      }

      setApiToken(storedToken);
      const response = await api.getMe(storedToken);
      if (gen !== generationRef.current) return;

      setUser(response.data);
      setIsRestoring(false);
    } catch (error) {
      if (gen !== generationRef.current) return;

      if (error?.status === 401) {
        await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
        await resetClientSessionState();
        setSessionNotice('Your previous session expired. Sign in again to continue.');
      } else {
        setApiToken(null);
        setUser(null);
        setRestoreError(
          error?.message || 'Unable to verify your saved session while offline.'
        );
      }
      setIsRestoring(false);
    }
  }, [resetClientSessionState]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    setUnauthorizedHandler(async (expiredToken) => {
      const stored = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY).catch(() => null);
      if (stored && stored === expiredToken) {
        await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
      }
      await resetClientSessionState();
      setSessionNotice('Your session expired. Please sign in again.');
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [resetClientSessionState]);

  const establishSession = useCallback(
    async (sessionPayload) => {
      const gen = ++generationRef.current;
      await queryClient.cancelQueries();
      queryClient.clear();
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, sessionPayload.token);
      if (gen !== generationRef.current) return;
      setApiToken(sessionPayload.token);
      setUser(sessionPayload.user);
      setRestoreError(null);
      setSessionNotice(null);
    },
    [queryClient]
  );

  const login = useCallback(
    async ({ email, password }) => {
      const response = await api.login({ email, password });
      await establishSession(response.data);
      return response.data.user;
    },
    [establishSession]
  );

  const register = useCallback(
    async ({ email, username, password, displayName }) => {
      const response = await api.register({
        email,
        username,
        password,
        ...(displayName ? { displayName } : {}),
      });
      await establishSession(response.data);
      return response.data.user;
    },
    [establishSession]
  );

  const logout = useCallback(async () => {
    const tokenToRevoke = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY).catch(
      () => null
    );
    await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
    setPendingIntent(null);
    await resetClientSessionState();

    let serverRevoked = true;
    if (tokenToRevoke) {
      try {
        await api.logout(tokenToRevoke);
      } catch {
        serverRevoked = false;
      }
    }

    if (!serverRevoked) {
      setSessionNotice(
        'Signed out on this device. Server revocation could not be confirmed while offline.'
      );
    } else {
      setSessionNotice(null);
    }

    return { serverRevoked };
  }, [resetClientSessionState]);

  const refreshMe = useCallback(async () => {
    const gen = generationRef.current;
    try {
      const response = await api.getMe();
      if (gen === generationRef.current) {
        setUser(response.data);
      }
      return response.data;
    } catch {
      return null;
    }
  }, []);

  const updateCurrentUser = useCallback((nextUser) => {
    setUser(nextUser);
  }, []);

  const savePendingIntent = useCallback((intent) => {
    const safe = sanitizeIntent(intent);
    setPendingIntent(safe);
    return safe;
  }, []);

  const clearPendingIntent = useCallback(() => {
    setPendingIntent(null);
  }, []);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      accountScope: user ? user.id : 'guest',
      isRestoring,
      restoreError,
      sessionNotice,
      pendingIntent,
      login,
      register,
      logout,
      refreshMe,
      restoreSession,
      updateCurrentUser,
      savePendingIntent,
      clearPendingIntent,
      clearSessionNotice,
    }),
    [
      user,
      isRestoring,
      restoreError,
      sessionNotice,
      pendingIntent,
      login,
      register,
      logout,
      refreshMe,
      restoreSession,
      updateCurrentUser,
      savePendingIntent,
      clearPendingIntent,
      clearSessionNotice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
};
