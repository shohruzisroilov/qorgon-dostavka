import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AuthSessionDto } from '@qorgon/types';
import { ApiError } from './api-error';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

/**
 * Sessiya `localStorage` da saqlanadi.
 */
const STORAGE_KEY = 'qorgon:admin-session';

interface AuthState {
  session: AuthSessionDto | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Avtorizatsiya sarlavhasi bilan so'rov. 401 da avto-refresh va retry qiladi. */
  fetchApi: (path: string, options?: RequestInit) => Promise<any>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Server xatosidan foydalanuvchiga ko'rsatiladigan matn.
 */
function extractApiError(json: any): string {
  const err = json?.error;

  const details = err?.details;
  if (Array.isArray(details) && details.length > 0) {
    const lines = details
      .map((d: any) => (typeof d?.message === 'string' ? d.message : null))
      .filter((m: unknown): m is string => typeof m === 'string' && m.length > 0);
    if (lines.length > 0) return lines.join('\n');
  }

  return err?.message ?? json?.message ?? 'So\'rov bajarilmadi';
}

function readStored(): AuthSessionDto | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthSessionDto) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSessionDto | null>(null);
  const [loading, setLoading] = useState(true);

  // session state-ga tayanish closure muammolariga olib kelmasligi uchun ref saqlaymiz
  const sessionRef = useRef<AuthSessionDto | null>(null);
  sessionRef.current = session;

  // Parallel so'rovlar kelganda faqat 1 marta refresh chaqirilishi uchun qulf
  const refreshPromiseRef = useRef<Promise<AuthSessionDto | null> | null>(null);

  useEffect(() => {
    const stored = readStored();
    setSession(stored);
    sessionRef.current = stored;
    setLoading(false);
  }, []);

  const persist = (next: AuthSessionDto | null) => {
    setSession(next);
    sessionRef.current = next;
    try {
      if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* localStorage bloklangan bo'lsa ham ishlashda davom etamiz */
    }
  };

  const login = async (username: string, password: string) => {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const json = await res.json();

    if (!res.ok) {
      throw new Error(extractApiError(json));
    }

    persist(json.data as AuthSessionDto);
  };

  const logout = async () => {
    const cur = sessionRef.current;
    if (cur?.refreshToken) {
      try {
        await fetch(`${API_URL}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cur.accessToken}`,
          },
          body: JSON.stringify({ refreshToken: cur.refreshToken }),
        });
      } catch {
        /* Tarmoq xatosi bo'lsa ham local tozalanaveradi */
      }
    }
    persist(null);
  };

  const doRefreshToken = async (): Promise<AuthSessionDto | null> => {
    const currentSession = sessionRef.current;
    if (!currentSession?.refreshToken) {
      persist(null);
      return null;
    }

    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: currentSession.refreshToken }),
      });

      const json = await res.json();

      if (!res.ok) {
        persist(null);
        return null;
      }

      const newSession = json.data as AuthSessionDto;
      persist(newSession);
      return newSession;
    } catch {
      persist(null);
      return null;
    }
  };

  const fetchApi = async (path: string, options: RequestInit = {}, isRetry = false): Promise<any> => {
    const headers = new Headers(options.headers ?? {});
    if (!(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    const curSession = sessionRef.current;
    if (curSession?.accessToken) {
      headers.set('Authorization', `Bearer ${curSession.accessToken}`);
    }

    const res = await fetch(`${API_URL}${path}`, { ...options, headers });

    // Token eskirgan bo'lsa (401) — orqafonda refresh qilib so'rovni qayta takrorlaymiz
    if (res.status === 401 && !isRetry) {
      if (!refreshPromiseRef.current) {
        refreshPromiseRef.current = doRefreshToken().finally(() => {
          refreshPromiseRef.current = null;
        });
      }

      const newSession = await refreshPromiseRef.current;
      if (newSession) {
        return fetchApi(path, options, true);
      } else {
        throw new Error('Sessiya tugadi, qaytadan kiring');
      }
    }

    if (res.status === 401 && isRetry) {
      persist(null);
      throw new Error('Sessiya tugadi, qaytadan kiring');
    }

    if (res.status === 204) return null;

    const json = await res.json();
    if (!res.ok) throw new ApiError(extractApiError(json), res.status, json?.error?.code);

    return json;
  };

  return (
    <AuthContext.Provider value={{ session, loading, login, logout, fetchApi }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth faqat AuthProvider ichida ishlatiladi');
  return ctx;
}
