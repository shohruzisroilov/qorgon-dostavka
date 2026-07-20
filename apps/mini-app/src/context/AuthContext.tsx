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
  roles: RoleAssignment[];
  activeRole: RoleAssignment;
  permissions: string[];
}

interface AuthContextType {
  session: AuthSession | null;
  loading: boolean;
  error: string | null;
  login: (initData: string) => Promise<void>;
  switchRole: (userRoleId: string) => Promise<void>;
  redeemInvite: (code: string) => Promise<any>;
  logout: () => void;
  mockLogin: (role: string) => Promise<void>;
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
    
    if (session?.activeRole?.role) {
      headers.set('X-Active-Role', session.activeRole.role);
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

  const mockLogin = async (role: string) => {
    // ONLY FOR DEVELOPMENT / WEB PREVIEW outside Telegram
    try {
      setLoading(true);
      setError(null);
      
      // Let's create a simulated session based on the requested role
      const mockSession: AuthSession = {
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
        user: {
          id: 'mock-user-123',
          telegramId: '987654321',
          firstName: 'Shohruz',
          lastName: 'Isroilov',
          phoneNumber: '+998901234567',
        },
        roles: [
          {
            userRoleId: 'ur-customer-id',
            role: 'CUSTOMER',
            neighborhoodId: 'n-1',
            neighborhoodName: 'Qo\'rg\'on Mahallasi',
            storeId: null,
            courierId: null,
          },
          {
            userRoleId: 'ur-store-owner-id',
            role: 'STORE_OWNER',
            neighborhoodId: 'n-1',
            neighborhoodName: 'Qo\'rg\'on Mahallasi',
            storeId: 'store-123',
            courierId: null,
          }
        ],
        activeRole: {
          userRoleId: role === 'CUSTOMER' ? 'ur-customer-id' : 'ur-store-owner-id',
          role: role,
          neighborhoodId: 'n-1',
          neighborhoodName: 'Qo\'rg\'on Mahallasi',
          storeId: role === 'STORE_OWNER' ? 'store-123' : null,
          courierId: null,
        },
        permissions: role === 'STORE_OWNER' 
          ? ['order:read:own', 'order:confirm', 'order:reject', 'order:assign_courier', 'store:read', 'store:manage:own', 'courier:read:neighborhood', 'balance:read:own', 'neighborhood:read']
          : ['order:create', 'order:read:own', 'order:cancel:own', 'store:read', 'product:read', 'neighborhood:read', 'invite:redeem'],
      };
      
      setSession(mockSession);
      localStorage.setItem('auth_session', JSON.stringify(mockSession));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const switchRole = async (userRoleId: string) => {
    try {
      if (session?.accessToken === 'mock-access-token') {
        // Mock role switch
        const target = session.roles.find(r => r.userRoleId === userRoleId);
        if (target) {
          const updated = {
            ...session,
            activeRole: target,
            permissions: target.role === 'STORE_OWNER'
              ? ['order:read:own', 'order:confirm', 'order:reject', 'order:assign_courier', 'store:read', 'store:manage:own', 'courier:read:neighborhood', 'balance:read:own', 'neighborhood:read']
              : ['order:create', 'order:read:own', 'order:cancel:own', 'store:read', 'product:read', 'neighborhood:read', 'invite:redeem'],
          };
          setSession(updated);
          localStorage.setItem('auth_session', JSON.stringify(updated));
        }
        return;
      }

      setError(null);
      const res = await fetchApi('/auth/roles/switch', {
        method: 'POST',
        body: JSON.stringify({ userRoleId }),
      });
      
      if (session) {
        const updated = {
          ...session,
          activeRole: res.data.activeRole,
          permissions: res.data.permissions,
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
      if (session?.accessToken === 'mock-access-token') {
        // Mock redeem: append STORE_OWNER role to mock roles
        const storeOwnerRole: RoleAssignment = {
          userRoleId: 'ur-store-owner-id',
          role: 'STORE_OWNER',
          neighborhoodId: 'n-1',
          neighborhoodName: 'Qo\'rg\'on Mahallasi',
          storeId: 'store-123',
          courierId: null,
        };
        const updated = {
          ...session,
          roles: [...session.roles.filter(r => r.role !== 'STORE_OWNER'), storeOwnerRole],
          activeRole: storeOwnerRole,
        };
        setSession(updated);
        localStorage.setItem('auth_session', JSON.stringify(updated));
        return { data: storeOwnerRole };
      }

      const res = await fetchApi('/invite-codes/redeem', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });

      // Refetch profiles to update roles list
      const meRes = await fetchApi('/auth/me');
      if (session) {
        const updated = {
          ...session,
          roles: meRes.data.roles,
          activeRole: meRes.data.activeRole,
          permissions: meRes.data.permissions,
        };
        setSession(updated);
        localStorage.setItem('auth_session', JSON.stringify(updated));
      }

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
          } else {
            // Default to mock customer role for development in browser
            await mockLogin('CUSTOMER');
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
        switchRole,
        redeemInvite,
        logout,
        mockLogin,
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
