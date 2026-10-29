import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, revokeActiveCryptoChannel, setCsrfToken } from "../api/client";
import type { UserProfile } from "../types/domain";

interface MeResponse {
  authenticated: boolean;
  mfaSatisfied?: boolean;
  reauthenticatedRecently?: boolean;
  csrfToken?: string;
  user?: UserProfile;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  mfaSatisfied: boolean;
  reauthenticatedRecently: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  hasPerm: (permCode: string) => boolean;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfaSatisfied, setMfaSatisfied] = useState(false);
  const [reauthenticatedRecently, setReauthenticatedRecently] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<MeResponse>("/api/v1/auth/me/");
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      if (data.authenticated && data.user) {
        setUser(data.user);
        setMfaSatisfied(Boolean(data.mfaSatisfied));
        setReauthenticatedRecently(Boolean(data.reauthenticatedRecently));
      } else {
        setUser(null);
        setMfaSatisfied(false);
        setReauthenticatedRecently(false);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/api/v1/auth/logout/", { method: "POST", body: {} });
    } finally {
      await revokeActiveCryptoChannel();
      setUser(null);
      setMfaSatisfied(false);
      setReauthenticatedRecently(false);
    }
  }, []);

  const hasPerm = useCallback(
    (permCode: string) => {
      if (!user) return false;
      return user.permissions.includes(permCode);
    },
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      mfaSatisfied,
      reauthenticatedRecently,
      refreshSession,
      logout,
      hasPerm,
    }),
    [user, loading, mfaSatisfied, reauthenticatedRecently, refreshSession, logout, hasPerm]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
