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
  redeemInvite: (code: string) => Promise<any>;
  logout: () => void;
  fetchApi: (path: string, options?: RequestInit) => Promise<any>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000/api/v1';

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

    const res = await fetch(`${API_URL}${path}`, {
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
      const res = await fetch(`${API_URL}/auth/telegram`, {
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
        const updated = {
          ...session,
          role: meRes.data.role,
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
