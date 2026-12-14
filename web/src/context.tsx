import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api, getToken, setToken } from './api';
import type { Tenant } from './types';

interface AuthState {
  tenant: Tenant | null;
  loading: boolean;
  refresh: () => Promise<Tenant | null>;
  setTenant: (tenant: Tenant) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  tenant: null,
  loading: true,
  refresh: async () => null,
  setTenant: () => undefined,
  logout: async () => undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [tenant, setTenantState] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<Tenant | null> => {
    if (!getToken()) {
      setTenantState(null);
      setLoading(false);
      return null;
    }
    try {
      const res = await api<{ tenant: Tenant }>('/auth/me');
      setTenantState(res.tenant);
      return res.tenant;
    } catch {
      setToken(null);
      setTenantState(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setTenant = useCallback((next: Tenant) => {
    setTenantState(next);
    setLoading(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST', json: {} });
    } catch {
      /* token may already be invalid */
    }
    setToken(null);
    setTenantState(null);
  }, []);

  return (
    <AuthContext.Provider value={{ tenant, loading, refresh, setTenant, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
