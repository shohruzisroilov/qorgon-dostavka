import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthSessionDto } from '@qorgon/types';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

/**
 * Sessiya `localStorage` da saqlanadi.
 *
 * Bu XSS oldida zaif — token o'g'irlanishi mumkin. To'g'riroq yechim
 * `HttpOnly` cookie bo'lardi, lekin u backend'da CSRF himoyasi va
 * cookie sozlamalarini talab qiladi. Hozircha mini-app bilan bir xil
 * yondashuv ishlatilyapti; XSS'ning o'zi esa React'ning standart
 * ekranlash xatti-harakati bilan cheklanadi.
 */
const STORAGE_KEY = 'qorgon:admin-session';

interface AuthState {
  session: AuthSessionDto | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  /** Avtorizatsiya sarlavhasi bilan so'rov. 401 da sessiyani tozalaydi. */
  fetchApi: (path: string, options?: RequestInit) => Promise<any>;
}

const AuthContext = createContext<AuthState | null>(null);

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

  useEffect(() => {
    setSession(readStored());
    setLoading(false);
  }, []);

  const persist = (next: AuthSessionDto | null) => {
    setSession(next);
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
      throw new Error(json.error?.message ?? 'Kirish amalga oshmadi');
    }

    persist(json.data as AuthSessionDto);
  };

  const logout = () => persist(null);

  const fetchApi = async (path: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers ?? {});
    headers.set('Content-Type', 'application/json');

    if (session?.accessToken) {
      headers.set('Authorization', `Bearer ${session.accessToken}`);
    }
    if (session?.activeRole?.role) {
      headers.set('X-Active-Role', session.activeRole.role);
    }

    const res = await fetch(`${API_URL}${path}`, { ...options, headers });

    // Token eskirgan yoki bekor qilingan — sessiyani tozalaymiz, aks
    // holda foydalanuvchi har amalda xato ko'rib, sababini tushunmasdi.
    if (res.status === 401) {
      persist(null);
      throw new Error('Sessiya tugadi, qaytadan kiring');
    }

    if (res.status === 204) return null;

    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message ?? 'So\'rov bajarilmadi');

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
