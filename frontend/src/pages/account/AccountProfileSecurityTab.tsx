import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Copy, Download, Lock, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { apiRequest, ApiRequestError, setCsrfToken } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";

const ReauthModal = React.lazy(() =>
  import("../../components/ReauthModal").then((m) => ({ default: m.ReauthModal }))
);

interface SessionItem {
  session_token: string;
  user_agent: string;
  device_summary_es?: string;
  created_at: string;
  last_seen_at: string;
  is_current: boolean;
}

function formatDateTimeEs(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AccountProfileSecurityTab: React.FC = () => {
  const { user, refreshSession, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [userCity, setUserCity] = useState(user?.city ?? "");
  const [profileMsg, setProfileMsg] = useState("");
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingSensitiveOp, setPendingSensitiveOp] = useState<(() => Promise<void>) | null>(null);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [backupCodesRemaining, setBackupCodesRemaining] = useState<number | null>(null);
  const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);
  const [backupCopied, setBackupCopied] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{ manualEntryKey: string; provisioningUri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaMsg, setMfaMsg] = useState("");
  const [mfaMsgError, setMfaMsgError] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setPhone(user.phone || "");
      setUserCity(user.city || "");
    }
  }, [user]);

  // Cada resultado de una acción de cuenta se anuncia en el aviso global superior.
  useEffect(() => {
    if (!profileMsg) return;
    const isError = /^No se pudo|^No se pudieron/.test(profileMsg);
    notify(profileMsg, isError ? "error" : "success");
  }, [profileMsg, notify]);

  useEffect(() => {
    if (pwdFeedback?.text) notify(pwdFeedback.text, pwdFeedback.ok ? "success" : "error");
  }, [pwdFeedback, notify]);

  useEffect(() => {
    if (mfaMsg) notify(mfaMsg, mfaMsgError ? "error" : "success");
  }, [mfaMsg, mfaMsgError, notify]);

  const loadSecurity = useCallback(async () => {
    try {
      const [res, backupRes] = await Promise.all([
        apiRequest<{ sessions?: SessionItem[]; results?: SessionItem[] }>(
          "/api/v1/auth/sessions/",
          { bypassCache: true }
        ).catch(() => ({ sessions: [] as SessionItem[], results: [] as SessionItem[] })),
        user?.mfa_enabled
          ? apiRequest<{ remaining_count?: number }>("/api/v1/auth/mfa/backup-codes/", {
              bypassCache: true,
            }).catch(() => ({ remaining_count: undefined }))
          : Promise.resolve({ remaining_count: undefined }),
      ]);
      const list = Array.isArray(res?.sessions)
        ? res.sessions
        : Array.isArray(res?.results)
        ? res.results
        : [];
      setSessions(list);
      if (typeof backupRes?.remaining_count === "number") {
        setBackupCodesRemaining(backupRes.remaining_count);
      }
    } catch {
      setSessions([]);
    }
  }, [user?.mfa_enabled]);

  useEffect(() => {
    void loadSecurity();
  }, [loadSecurity]);

  if (!user) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg("");
    try {
      await apiRequest("/api/v1/auth/profile/", {
        method: "PATCH",
        body: { full_name: fullName.trim(), phone: phone.trim(), city: userCity.trim() },
      });
      await refreshSession();
      setProfileMsg("Datos actualizados correctamente.");
    } catch (err) {
      setProfileMsg(err instanceof ApiRequestError ? err.message : "No se pudo actualizar el perfil.");
    }
  };

  const executeGdprExport = async () => {
    const payload = await apiRequest<Record<string, unknown>>("/api/v1/auth/gdpr/export/", {
      bypassCache: true,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vertice-motors-datos-${user.public_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setProfileMsg("Archivo de datos personales descargado.");
  };

  const handleDownloadGdpr = async () => {
    setProfileMsg("");
    try {
      await executeGdprExport();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeGdprExport);
        setReauthOpen(true);
        return;
      }
      setProfileMsg(
        err instanceof ApiRequestError ? err.message : "No se pudo descargar el archivo de portabilidad."
      );
    }
  };

  const executeRegenerateBackupCodes = async () => {
    const res = await apiRequest<{ backup_codes?: string[]; remaining_count?: number }>(
      "/api/v1/auth/mfa/backup-codes/regenerate/",
      { method: "POST" }
    );
    if (Array.isArray(res?.backup_codes)) {
      setGeneratedBackupCodes(res.backup_codes);
    }
    if (typeof res?.remaining_count === "number") {
      setBackupCodesRemaining(res.remaining_count);
    }
    setProfileMsg("Nuevos códigos MFA de respaldo generados. Guárdalos en un lugar seguro.");
  };

  const handleRegenerateBackupCodes = async () => {
    setProfileMsg("");
    try {
      await executeRegenerateBackupCodes();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeRegenerateBackupCodes);
        setReauthOpen(true);
        return;
      }
      setProfileMsg(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudieron regenerar los códigos de respaldo."
      );
    }
  };

  const executeMfaSetup = async () => {
    const res = await apiRequest<{ manualEntryKey: string; provisioningUri: string }>(
      "/api/v1/auth/mfa/setup/",
      { method: "POST" }
    );
    setMfaSetup({ manualEntryKey: res.manualEntryKey, provisioningUri: res.provisioningUri });
    setMfaMsg("");
    setMfaMsgError(false);
  };

  const handleMfaSetup = async () => {
    setMfaMsg("");
    setMfaMsgError(false);
    try {
      await executeMfaSetup();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeMfaSetup);
        setReauthOpen(true);
        return;
      }
      setMfaMsg(err instanceof ApiRequestError ? err.message : "No se pudo iniciar la configuración.");
      setMfaMsgError(true);
    }
  };

  const executeMfaEnable = async () => {
    const res = await apiRequest<{ backup_codes?: string[] }>("/api/v1/auth/mfa/enable/", {
      method: "POST",
      body: { code: mfaCode.trim() },
    });
    if (Array.isArray(res.backup_codes)) {
      setGeneratedBackupCodes(res.backup_codes);
      setBackupCodesRemaining(res.backup_codes.length);
    }
    setMfaSetup(null);
    setMfaCode("");
    setMfaMsg("Verificación en dos pasos activada. Guarda los códigos de respaldo.");
    setMfaMsgError(false);
    await refreshSession();
    await loadSecurity();
  };

  const handleMfaEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    setMfaMsg("");
    setMfaMsgError(false);
    try {
      await executeMfaEnable();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeMfaEnable);
        setReauthOpen(true);
      } else {
        setMfaMsg(err instanceof ApiRequestError ? err.message : "No se pudo activar la verificación en dos pasos.");
        setMfaMsgError(true);
      }
    } finally {
      setMfaBusy(false);
    }
  };

  const executeMfaDisable = async () => {
    await apiRequest("/api/v1/auth/mfa/disable/", { method: "POST", body: {} });
    setGeneratedBackupCodes([]);
    setBackupCodesRemaining(null);
    setMfaMsg("Verificación en dos pasos desactivada.");
    setMfaMsgError(false);
    await refreshSession();
    await loadSecurity();
  };

  const handleMfaDisable = async () => {
    setMfaMsg("");
    setMfaMsgError(false);
    try {
      await executeMfaDisable();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeMfaDisable);
        setReauthOpen(true);
        return;
      }
      setMfaMsg(err instanceof ApiRequestError ? err.message : "No se pudo desactivar.");
      setMfaMsgError(true);
    }
  };

  const handleRevokeSession = async (sessionToken: string) => {
    try {
      await apiRequest(`/api/v1/auth/sessions/${encodeURIComponent(sessionToken)}/revoke/`, {
        method: "POST",
      });
      setProfileMsg("Sesión cerrada correctamente.");
      await loadSecurity();
    } catch {
      setProfileMsg("No se pudo cerrar esa sesión.");
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      await apiRequest("/api/v1/auth/sessions/revoke-others/", { method: "POST" });
      setProfileMsg("Se han cerrado todas las demás sesiones activas.");
      await loadSecurity();
    } catch {
      setProfileMsg("No se pudieron cerrar las demás sesiones.");
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError("");
    try {
      await apiRequest("/api/v1/auth/account/delete/", {
        method: "POST",
        body: { password: deletePassword },
      });
      await logout();
      navigate("/");
    } catch (err) {
      setDeleteError(
        err instanceof ApiRequestError ? err.message : "No se pudo eliminar la cuenta."
      );
    }
  };

  const otherActiveSessionsCount = sessions.filter((s) => !s.is_current).length;

  return (
    <>
      {reauthOpen && (
        <Suspense fallback={null}>
          <ReauthModal
            open={reauthOpen}
            onClose={() => setReauthOpen(false)}
            onVerified={() => {
              setReauthOpen(false);
              if (pendingSensitiveOp) {
                void pendingSensitiveOp().catch(() => {
                  setProfileMsg("No se pudo completar la operación solicitada.");
                });
                setPendingSensitiveOp(null);
              }
            }}
          />
        </Suspense>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
          gap: "20px",
          alignItems: "start",
        }}
      >
        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "16px" }}>
          <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Datos personales</h2>
          <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: "12px" }}>
            <div>
              <label htmlFor="prf-name" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Nombre completo
              </label>
              <input
                id="prf-name"
                className="vm-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="prf-phone" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Teléfono
              </label>
              <input
                id="prf-phone"
                className="vm-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="prf-city" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Ciudad
              </label>
              <input
                id="prf-city"
                className="vm-input"
                value={userCity}
                onChange={(e) => setUserCity(e.target.value)}
              />
            </div>

            {profileMsg && (
              <div role="status" style={{ fontSize: "0.85rem", color: "var(--vm-brand-accent)" }}>
                {profileMsg}
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <button type="submit" className="vm-btn vm-btn-primary">
                Guardar perfil
              </button>
              <button type="button" className="vm-btn vm-btn-secondary" onClick={handleDownloadGdpr}>
                <Download size={15} aria-hidden="true" />
                <span>Descargar mis datos (RGPD)</span>
              </button>
            </div>
          </form>

          <div style={{ paddingTop: "12px", borderTop: "1px solid var(--vm-border-subtle)" }}>
            {!deleteAccountOpen ? (
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                onClick={() => setDeleteAccountOpen(true)}
                style={{ color: "var(--vm-status-danger)", paddingLeft: 0, fontSize: "0.82rem" }}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Solicitar baja y anonimización de cuenta</span>
              </button>
            ) : (
              <form onSubmit={handleDeleteAccount} style={{ display: "grid", gap: "10px" }}>
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                  Esta acción retirará tus anuncios activos, revocará tus sesiones y anonimizará tus datos personales de forma irreversible.
                </p>
                <div>
                  <label htmlFor="del-acc-pwd" style={{ display: "block", fontSize: "0.78rem", marginBottom: "4px" }}>
                    Confirma tu contraseña actual
                  </label>
                  <input
                    id="del-acc-pwd"
                    type="password"
                    required
                    className="vm-input"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                  />
                </div>
                {deleteError && (
                  <div role="alert" style={{ fontSize: "0.82rem", color: "var(--vm-status-danger)" }}>
                    {deleteError}
                  </div>
                )}
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="submit"
                    className="vm-btn vm-btn-secondary"
                    style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                  >
                    Confirmar eliminación definitiva
                  </button>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    onClick={() => {
                      setDeleteAccountOpen(false);
                      setDeletePassword("");
                      setDeleteError("");
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Lock size={18} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Cambiar contraseña</h2>
          </div>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            Al actualizar tu contraseña se mantiene activa esta sesión y se cierran de inmediato el resto de dispositivos abiertos por seguridad.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPwdSaving(true);
              setPwdFeedback(null);
              try {
                const res = await apiRequest<{
                  updated: boolean;
                  revoked_other_sessions: number;
                  csrfToken?: string;
                }>("/api/v1/auth/password/change/", {
                  method: "POST",
                  body: {
                    current_password: currentPassword,
                    new_password: newPassword,
                  },
                });
                if (res.csrfToken) {
                  setCsrfToken(res.csrfToken);
                }
                setCurrentPassword("");
                setNewPassword("");
                const extra = res.revoked_other_sessions || 0;
                setPwdFeedback({
                  ok: true,
                  text:
                    extra > 0
                      ? `Contraseña actualizada correctamente (${extra} sesiones adicionales cerradas).`
                      : "Contraseña actualizada correctamente.",
                });
                await refreshSession();
              } catch (err) {
                setPwdFeedback({
                  ok: false,
                  text:
                    err instanceof ApiRequestError
                      ? err.message
                      : "No se pudo actualizar la contraseña.",
                });
              } finally {
                setPwdSaving(false);
              }
            }}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <div>
              <label htmlFor="pwd-current" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Contraseña actual
              </label>
              <input
                id="pwd-current"
                type="password"
                required
                autoComplete="current-password"
                className="vm-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="pwd-new" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Nueva contraseña (mínimo 10 caracteres)
              </label>
              <input
                id="pwd-new"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                className="vm-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>

            <div>
              <button
                type="submit"
                className="vm-btn vm-btn-primary"
                disabled={pwdSaving}
                style={{ width: "100%" }}
              >
                {pwdSaving ? "Actualizando..." : "Actualizar contraseña"}
              </button>
            </div>
          </form>

          {pwdFeedback && (
            <div
              role={pwdFeedback.ok ? "status" : "alert"}
              className={`vm-alert ${pwdFeedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
            >
              {pwdFeedback.text}
            </div>
          )}
        </section>

        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldCheck size={18} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
              <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Verificación en dos pasos</h2>
            </div>
            <span className="vm-badge">{user.mfa_enabled ? "Activada" : "Desactivada"}</span>
          </div>

          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            Opcional. Usa Microsoft Authenticator, Google Authenticator u otra aplicación TOTP compatible.
            No se envían códigos por correo electrónico.
          </p>

          {mfaMsg && (
            <div
              role={mfaMsgError ? "alert" : "status"}
              className={`vm-alert ${mfaMsgError ? "vm-alert-error" : "vm-alert-success"}`}
            >
              {mfaMsg}
            </div>
          )}

          {!user.mfa_enabled && !mfaSetup && (
            <div>
              <button type="button" className="vm-btn vm-btn-secondary" onClick={() => void handleMfaSetup()}>
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Configurar verificación en dos pasos</span>
              </button>
            </div>
          )}

          {mfaSetup && (
            <form onSubmit={handleMfaEnable} style={{ display: "grid", gap: "10px" }}>
              <p style={{ margin: 0, fontSize: "0.84rem" }}>
                En la aplicación, elige «Agregar cuenta» → «Otra cuenta» y escribe esta clave:
              </p>
              <code className="vm-mono" style={{ fontSize: "0.9rem", wordBreak: "break-all" }}>
                {mfaSetup.manualEntryKey}
              </code>
              <a href={mfaSetup.provisioningUri} style={{ fontSize: "0.82rem" }}>
                Abrir enlace de configuración en el dispositivo
              </a>
              <div>
                <label htmlFor="mfa-enable-code" style={{ display: "block", fontSize: "0.78rem", marginBottom: "4px" }}>
                  Código de 6 dígitos
                </label>
                <input
                  id="mfa-enable-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  className="vm-input vm-mono"
                  placeholder="000000"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button type="submit" className="vm-btn vm-btn-primary" disabled={mfaBusy}>
                  {mfaBusy ? "Activando..." : "Activar verificación"}
                </button>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost"
                  onClick={() => {
                    setMfaSetup(null);
                    setMfaCode("");
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {user.mfa_enabled && !mfaSetup && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                Los códigos de respaldo de un solo uso se gestionan en «Sesiones activas».
              </span>
              <button type="button" className="vm-btn vm-btn-ghost" onClick={() => void handleMfaDisable()}>
                Desactivar
              </button>
            </div>
          )}
        </section>

        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Sesiones activas</h2>
            {otherActiveSessionsCount > 0 && (
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                onClick={handleRevokeOtherSessions}
                style={{ fontSize: "0.8rem" }}
              >
                <LogOut size={14} aria-hidden="true" />
                <span>Cerrar demás sesiones</span>
              </button>
            )}
          </div>

          <div style={{ display: "grid", gap: "10px" }}>
            {sessions.length === 0 ? (
              <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.88rem" }}>
                Sesión actual protegida mediante cookies HttpOnly.
              </p>
            ) : (
              sessions.map((s) => {
                const deviceLabel = s.device_summary_es || s.user_agent || "Navegador web";
                return (
                  <div
                    key={s.session_token}
                    style={{
                      padding: "12px 14px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {deviceLabel}
                        {s.is_current ? " (sesión actual)" : ""}
                      </div>
                      {s.last_seen_at && (
                        <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                          Última actividad: {formatDateTimeEs(s.last_seen_at)}
                        </div>
                      )}
                    </div>

                    {!s.is_current && (
                      <button
                        type="button"
                        aria-label={`Cerrar sesión en ${deviceLabel}`}
                        className="vm-btn vm-btn-secondary"
                        onClick={() => void handleRevokeSession(s.session_token)}
                        style={{ minHeight: "38px", padding: "4px 12px", fontSize: "0.78rem" }}
                      >
                        Cerrar sesión
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {user.mfa_enabled && (
            <div
              style={{
                marginTop: "6px",
                paddingTop: "14px",
                borderTop: "1px solid var(--vm-border-subtle)",
                display: "grid",
                gap: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                    Códigos MFA de respaldo
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                    {backupCodesRemaining !== null
                      ? `${backupCodesRemaining} disponibles para acceso de emergencia`
                      : "Códigos de un solo uso para recuperar el acceso"}
                  </div>
                </div>

                <button
                  type="button"
                  className="vm-btn vm-btn-secondary"
                  style={{ minHeight: "38px", padding: "4px 12px", fontSize: "0.8rem" }}
                  onClick={() => void handleRegenerateBackupCodes()}
                >
                  Regenerar códigos de respaldo
                </button>
              </div>

              {generatedBackupCodes.length > 0 && (
                <div style={{ display: "grid", gap: "8px" }}>
                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-emerald)",
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))",
                      gap: "8px",
                    }}
                  >
                    {generatedBackupCodes.map((code) => (
                      <code
                        key={code}
                        className="vm-mono"
                        style={{
                          fontSize: "0.84rem",
                          fontWeight: 700,
                          color: "var(--vm-accent-ink)",
                          textAlign: "center",
                          padding: "4px 6px",
                          backgroundColor: "var(--vm-bg-surface)",
                          borderRadius: "var(--vm-radius-sm)",
                        }}
                      >
                        {code}
                      </code>
                    ))}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard?.writeText(generatedBackupCodes.join("\n"));
                          setBackupCopied(true);
                          window.setTimeout(() => setBackupCopied(false), 2200);
                        } catch {
                          setBackupCopied(true);
                        }
                      }}
                    >
                      {backupCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{backupCopied ? "Códigos copiados" : "Copiar códigos"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
};
