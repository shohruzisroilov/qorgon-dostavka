import React, { createContext, useContext, useState, useEffect } from 'react';

export interface RoleAssignment {
  userRoleId: string;
  role: string;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  storeId: string | null;
  courierId: string | null;
}

export interface User {
  id: string;
  telegramId: string;
  firstName: string;
  lastName: string | null;
  phoneNumber: string | null;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: User;
  /** Yagona rol — Mini App shu asosda qaysi interfeysni ochishni hal qiladi. */
  role: RoleAssignment;
  permissions: string[];
}

interface AuthContextType {
  session: AuthSession | null;
  loading: boolean;
  error: string | null;
  login: (initData: string) => Promise<void>;
  /** Rol o'zgargan bo'lishi mumkin bo'lgan amaldan keyin sessiyani yangilaydi. */
  refreshSession: () => Promise<void>;
  /**
   * Mijoz profilini yangilaydi (onboarding: ism, telefon, mahalla) va
   * sessiyani darhol yangilaydi — shunda onboarding gate qayta baholanadi.
   */
  updateProfile: (input: UpdateProfileInput) => Promise<void>;
  redeemInvite: (code: string) => Promise<any>;
  logout: () => void;
  fetchApi: (path: string, options?: RequestInit) => Promise<any>;
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string | null;
  phoneNumber?: string;
  neighborhoodId?: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000/api/v1';
const DEFAULT_TIMEOUT_MS = 12_000;

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort());
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (err: any) {
    if (err.name === 'AbortError') {
      throw new Error('Tarmoq taymauti: Server o\'z vaqtida javob bermadi. Qayta urinib ko\'ring.');
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
}

/**
 * `GET /auth/me` qaytaradigan rol.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  BU `RoleAssignment` EMAS.
 *
 *  Login javobi DTO quradi va mahalla nomini alohida so'rov bilan
 *  qo'shadi. `/auth/me` esa ichki `AuthContext.activeRole` ni
 *  borligicha qaytaradi (`apps/api/src/modules/auth/auth.routes.ts`):
 *  u yerda `neighborhoodName` YO'Q, o'rniga `status` bor.
 *
 *  Ikkalasini bir xil deb hisoblab, `/auth/me` javobini sessiyaga
 *  to'g'ridan-to'g'ri yozish mahalla nomini jimgina o'chirib
 *  yuborardi — `neighborhoodId` joyida qolgani uchun hech qanday
 *  xato ko'rinmasdi, faqat ekrandan nom g'oyib bo'lardi.
 * ══════════════════════════════════════════════════════════════════════
 */
interface ActiveRole {
  userRoleId: string;
  role: string;
  status: string;
  neighborhoodId: string | null;
  storeId: string | null;
  courierId: string | null;
}

/** `/auth/me` dagi rolni sessiya shakliga o'giradi. Nom TASHQARIDAN keladi. */
function toRoleAssignment(active: ActiveRole, neighborhoodName: string | null): RoleAssignment {
  return {
    userRoleId: active.userRoleId,
    role: active.role,
    neighborhoodId: active.neighborhoodId ?? null,
    neighborhoodName,
    storeId: active.storeId ?? null,
    courierId: active.courierId ?? null,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Set up API client fetch wrapper that automatically appends auth headers
  const fetchApi = async (path: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers || {});
    
    if (session?.accessToken) {
      headers.set('Authorization', `Bearer ${session.accessToken}`);
    }
    
    headers.set('Content-Type', 'application/json');

    const res = await fetchWithTimeout(`${API_URL}${path}`, {
      ...options,
      headers,
    });

    if (res.status === 204) {
      return null;
    }

    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error?.message || json.message || 'API request failed');
    }

    return json;
  };

  const login = async (initData: string) => {
    try {
      setError(null);
      const res = await fetchWithTimeout(`${API_URL}/auth/telegram`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || 'Login failed');
      }
      setSession(json.data);
      localStorage.setItem('auth_session', JSON.stringify(json.data));
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  };



  /**
   * Mahalla nomini profildan oladi.
   *
   * Nom kelmasa xato OTMAYMIZ: mahalla `id` si baribir to'g'ri va
   * do'konlar ro'yxati shu asosda filtrlanadi. Nom faqat sarlavhada
   * ko'rinadi va keyingi yangilanishda o'rniga tushadi — buning
   * uchun butun amalni bekor qilish nomutanosib bo'lardi.
   */
  const fetchNeighborhoodName = async (neighborhoodId: string | null): Promise<string | null> => {
    if (!neighborhoodId) return null;

    try {
      const res = await fetchApi('/users/me');
      return res?.data?.neighborhoodName ?? null;
    } catch {
      return null;
    }
  };

  /**
   * Serverdagi joriy rolni qayta o'qiydi.
   *
   * Rol foydalanuvchining o'zi tomonidan EMAS, server tomonidan
   * o'zgaradi: SUPER_ADMIN uni kuryer qilib belgilaydi yoki profilga
   * kiritilgan telefon raqami mavjud kuryer yozuviga mos tushadi.
   * Ikkala holatda ham client buni faqat qayta so'rab bilib oladi.
   */
  const refreshSession = async () => {
    try {
      setError(null);
      const meRes = await fetchApi('/auth/me');

      if (session) {
        const active = meRes.data.role as ActiveRole;

        // Mahalla nomini `/auth/me` bermaydi (`ActiveRole` izohiga
        // qarang). Odatda mahalla o'zgarmaydi, shuning uchun avval
        // saqlangan nomni ishlatamiz va qo'shimcha so'rov FAQAT
        // haqiqatan boshqa mahallaga o'tilganda ketadi — masalan
        // taklif kodi rolni almashtirgandan keyin.
        const neighborhoodName =
          session.role?.neighborhoodId === active.neighborhoodId
            ? (session.role?.neighborhoodName ?? null)
            : await fetchNeighborhoodName(active.neighborhoodId);

        const updated = {
          ...session,
          role: toRoleAssignment(active, neighborhoodName),
          permissions: meRes.data.permissions,
        };
        setSession(updated);
        localStorage.setItem('auth_session', JSON.stringify(updated));
      }
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  };

  /**
   * Profilni yangilaydi va sessiyani joyida yangilaydi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  IKKI SO'ROV, IKKI SABAB
   *
   *  `PATCH /users/me` javobi — mahalla `id` va NOMI hamda
   *  normallashtirilgan telefon. Nomni aynan shundan olamiz:
   *  `/auth/me` uni bermaydi (`ActiveRole` izohiga qarang).
   *
   *  `GET /auth/me` — rol va ruxsatlar. Ular shu yerda O'ZGARGAN
   *  bo'lishi mumkin: server telefon saqlangach `claimByPhone` ni
   *  chaqiradi va administrator o'sha raqamga oldindan kuryer
   *  biriktirgan bo'lsa, mijoz roli o'shanga almashadi.
   * ══════════════════════════════════════════════════════════════════
   *
   * Ism va telefon `User` da — ularni javobdan olamiz, chunki server
   * telefonni normallashtiradi.
   */
  const updateProfile = async (input: UpdateProfileInput) => {
    try {
      setError(null);
      const patchRes = await fetchApi('/users/me', {
        method: 'PATCH',
        body: JSON.stringify(input),
      });

      const meRes = await fetchApi('/auth/me');

      // Maydonlar javobdan TO'G'RIDAN-TO'G'RI olinadi, `??` bilan emas:
      // `lastName` ataylab `null` bo'lishi mumkin ("familiyani
      // o'chirdim") va `??` uni eski qiymatga qaytarib yuborardi.
      const profileData = patchRes.data;

      setSession((prev) => {
        if (!prev) return prev;
        const updated: AuthSession = {
          ...prev,
          role: toRoleAssignment(
            meRes.data.role as ActiveRole,
            profileData.neighborhoodName ?? null,
          ),
          permissions: meRes.data.permissions,
          user: {
            ...prev.user,
            firstName: profileData.firstName,
            lastName: profileData.lastName,
            phoneNumber: profileData.phoneNumber,
          },
        };
        localStorage.setItem('auth_session', JSON.stringify(updated));
        return updated;
      });
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  };

  const redeemInvite = async (code: string) => {
    try {
      setError(null);


      const res = await fetchApi('/invite-codes/redeem', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });

      // Kod ishlatilgach rol almashgan bo'ladi — sessiyani yangilaymiz.
      await refreshSession();

      return res;
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  };

  const logout = () => {
    setSession(null);
    localStorage.removeItem('auth_session');
  };

  // Auto load session or login with Telegram
  useEffect(() => {
    const init = async () => {
      try {
        // Try reading Telegram WebApp initData
        const tg = (window as any).Telegram?.WebApp;
        if (tg && tg.initData) {
          tg.expand();
          tg.ready();
          await login(tg.initData);
        } else {
          // Check local storage
          const stored = localStorage.getItem('auth_session');
          if (stored) {
            setSession(JSON.parse(stored));
          }
        }
      } catch (e) {
        console.error('Initialization error:', e);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        error,
        login,
        refreshSession,
        updateProfile,
        redeemInvite,
        logout,
        fetchApi,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
