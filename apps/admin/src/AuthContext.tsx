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

/**
 * Server xatosidan foydalanuvchiga ko'rsatiladigan matn.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  `details` MAYDON XATOLARI ham chiqariladi
 *
 *  Backend validatsiya xatosida `error.details` ichida har bir maydon
 *  bo'yicha alohida xabar qaytaradi (masalan "Parol kamida 10 belgi
 *  bo'lishi kerak"). Ilgari faqat umumiy `error.message` ("So'rov
 *  ma'lumotlari noto'g'ri") olinardi va aynan nima xato ekani
 *  foydalanuvchiga KO'RINMASDI. Endi barcha maydon xabarlari yig'iladi.
 * ══════════════════════════════════════════════════════════════════════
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
      throw new Error(extractApiError(json));
    }

    persist(json.data as AuthSessionDto);
  };

  const logout = () => persist(null);

  const fetchApi = async (path: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers ?? {});
    // `FormData` (fayl yuklashda) o'ziga xos `multipart/form-data;
    // boundary=...` sarlavhasini brauzer o'zi qo'yishi kerak — biz
    // uni qo'lda `application/json` bilan almashtirib qo'ysak,
    // server multipart tanani parslay olmay qoladi.
    if (!(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    if (session?.accessToken) {
      headers.set('Authorization', `Bearer ${session.accessToken}`);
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
    if (!res.ok) throw new Error(extractApiError(json));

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
