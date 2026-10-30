import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, revokeActiveCryptoChannel, setCsrfToken } from "../api/client";
import type { UserProfile } from "../types/domain";

interface MeResponse {
  authenticated: boolean;
  mfaPending?: boolean;
  mfaSatisfied?: boolean;
  reauthenticatedRecently?: boolean;
  reauthRemainingSeconds?: number;
  reauthValidUntil?: string | null;
  csrfToken?: string;
  user?: UserProfile;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  mfaSatisfied: boolean;
  reauthenticatedRecently: boolean;
  reauthRemainingSeconds: number;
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
  const [reauthRemainingSeconds, setReauthRemainingSeconds] = useState(0);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<MeResponse>("/api/v1/auth/me/");
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      if (data.authenticated && data.user) {
        setUser(data.user);
        const satisfied = data.mfaPending === true ? false : data.mfaSatisfied !== false;
        const remaining =
          typeof data.reauthRemainingSeconds === "number"
            ? Math.max(0, Math.floor(data.reauthRemainingSeconds))
            : data.reauthenticatedRecently
              ? 600
              : 0;
        setMfaSatisfied(satisfied);
        setReauthenticatedRecently(Boolean(data.reauthenticatedRecently) || remaining > 0);
        setReauthRemainingSeconds(remaining);
      } else {
        setUser(null);
        setMfaSatisfied(false);
        setReauthenticatedRecently(false);
        setReauthRemainingSeconds(0);
      }
    } catch {
      setUser(null);
      setMfaSatisfied(false);
      setReauthenticatedRecently(false);
      setReauthRemainingSeconds(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (reauthRemainingSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setReauthRemainingSeconds((prev) => {
        if (prev <= 1) {
          setReauthenticatedRecently(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [reauthRemainingSeconds]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/api/v1/auth/logout/", { method: "POST", body: {} });
    } finally {
      await revokeActiveCryptoChannel();
      setUser(null);
      setMfaSatisfied(false);
      setReauthenticatedRecently(false);
      setReauthRemainingSeconds(0);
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
      reauthRemainingSeconds,
      refreshSession,
      logout,
      hasPerm,
    }),
    [user, loading, mfaSatisfied, reauthenticatedRecently, reauthRemainingSeconds, refreshSession, logout, hasPerm]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
