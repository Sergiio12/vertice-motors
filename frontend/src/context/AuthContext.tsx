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
  /** Marca temporal (epoch ms) en la que caduca la confirmación reforzada. 0 si no hay ventana activa. */
  reauthDeadlineTs: number;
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
  // Instantánea del último refresco (sin temporizador global): la cuenta atrás vive en los
  // componentes que la muestran mediante `useReauthCountdown`, de modo que el árbol completo
  // de la aplicación deja de re-renderizarse una vez por segundo durante 10 minutos.
  const [reauthRemainingSeconds, setReauthRemainingSeconds] = useState(0);
  const [reauthDeadlineTs, setReauthDeadlineTs] = useState(0);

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
        setReauthDeadlineTs(remaining > 0 ? Date.now() + remaining * 1000 : 0);
      } else {
        setUser(null);
        setMfaSatisfied(false);
        setReauthenticatedRecently(false);
        setReauthRemainingSeconds(0);
        setReauthDeadlineTs(0);
      }
    } catch {
      setUser(null);
      setMfaSatisfied(false);
      setReauthenticatedRecently(false);
      setReauthRemainingSeconds(0);
      setReauthDeadlineTs(0);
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
      setReauthRemainingSeconds(0);
      setReauthDeadlineTs(0);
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
      reauthDeadlineTs,
      refreshSession,
      logout,
      hasPerm,
    }),
    [
      user,
      loading,
      mfaSatisfied,
      reauthenticatedRecently,
      reauthRemainingSeconds,
      reauthDeadlineTs,
      refreshSession,
      logout,
      hasPerm,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
