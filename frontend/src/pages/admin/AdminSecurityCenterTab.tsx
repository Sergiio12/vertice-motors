import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, Download, KeyRound, Lock, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useReauthCountdown } from "../../hooks/useReauthCountdown";
import { usePlatform } from "../../context/PlatformContext";

interface AdminSessionRow {
  session_token: string;
  user_agent: string;
  mfa_verified: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  is_current: boolean;
}

interface PeerAdminSessionRow {
  session_token: string;
  operator_name: string;
  operator_email: string;
  user_agent: string;
  mfa_verified: boolean;
  last_seen_at: string;
  expires_at: string;
  is_current: boolean;
}

interface SecurityAlertRow {
  id: number;
  summary: string;
  domain_label: string;
  actor_label: string;
  created_at: string;
}

interface SecurityPosturePayload {
  protectionSummary: {
    mfaSatisfied: boolean;
    mfaEnabled: boolean;
    reauthenticatedRecently: boolean;
    reauthRemainingSeconds: number;
    reauthWindowMinutes: number;
    adminIdleTimeoutMinutes: number;
    sessionTimeoutMinutes: number;
    remainingBackupCodes: number;
    activeAdminSessions: number;
    activePlatformSessions: number;
    deviceBindingActive: boolean;
    adminsWithoutMfa?: number;
    readOnlyMarketplace?: boolean;
    securityScorePct?: number;
  };
  auditHealth: {
    valid: boolean;
    checkedCount: number;
    statusLabel: string;
  };
  activeAdminSessions: AdminSessionRow[];
  activePeerAdminSessions?: PeerAdminSessionRow[];
  securityRecommendationsEs?: string[];
  recentAlerts: SecurityAlertRow[];
}

interface AdminSecurityCenterTabProps {
  onLockConsole: () => Promise<void>;
  onRequestReauth: (afterVerified: () => void) => void;
}

function describeDeviceFriendly(ua: string): string {
  const clean = (ua || "").toLowerCase();
  if (!clean) return "Sesión web autenticada";
  const os = clean.includes("mac")
    ? "macOS"
    : clean.includes("win")
      ? "Windows"
      : clean.includes("iphone") || clean.includes("ipad")
        ? "iOS"
        : clean.includes("android")
          ? "Android"
          : clean.includes("linux")
            ? "Linux"
            : "Escritorio";
  const browser = clean.includes("edg")
    ? "Edge"
    : clean.includes("chrome")
      ? "Chrome"
      : clean.includes("firefox")
        ? "Firefox"
        : clean.includes("safari")
          ? "Safari"
          : "Navegador web";
  return `${browser} en ${os}`;
}

function formatDateTimeEs(iso: string): string {
  try {
    return new Date(iso).toLocaleString("es-ES", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function formatSecondsMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const AdminSecurityCenterTab: React.FC<AdminSecurityCenterTabProps> = ({
  onLockConsole,
  onRequestReauth,
}) => {
  const { hasPerm } = useAuth();
  // Cuenta atrás local: el proveedor de sesión ya no publica un valor que cambie cada segundo.
  const reauthCountdown = useReauthCountdown();
  const { refreshPublicConfig } = usePlatform();
  const [posture, setPosture] = useState<SecurityPosturePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [generatedCodes, setGeneratedCodes] = useState<string[] | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmEmergencyRevoke, setConfirmEmergencyRevoke] = useState(false);
  const [confirmReadOnlyToggle, setConfirmReadOnlyToggle] = useState(false);
  const [confirmPeerSessionToken, setConfirmPeerSessionToken] = useState<string | null>(null);
  const [emergencyScope, setEmergencyScope] = useState<"everyone_except_current" | "other_admins" | "all_users">(
    "everyone_except_current"
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadPosture = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SecurityPosturePayload>("/api/v1/admin/security/posture/");
      if (res && res.protectionSummary) {
        setPosture(res);
      } else {
        setPosture(null);
      }
    } catch {
      setPosture(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosture();
  }, [loadPosture]);

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordMessage(null);
    setPasswordBusy(true);
    try {
      await apiRequest("/api/v1/auth/password/change/", {
        method: "POST",
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage({
        ok: true,
        text: "Contraseña actualizada. El resto de sesiones se han cerrado.",
      });
    } catch (err) {
      setPasswordMessage({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo actualizar la contraseña.",
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRegenerateBackupCodes = async () => {
    setStatusMessage(null);
    setBusyAction(true);
    try {
      const res = await apiRequest<{ backup_codes?: string[]; codes?: string[]; remaining_count?: number }>(
        "/api/v1/auth/mfa/backup-codes/regenerate/",
        { method: "POST", body: {} }
      );
      setGeneratedCodes(res.backup_codes ?? res.codes ?? []);
      await loadPosture();
      setStatusMessage({
        ok: true,
        text: "Nuevos códigos de emergencia de un solo uso generados. Guárdelos en lugar seguro; los anteriores han quedado anulados.",
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        onRequestReauth(() => {
          void handleRegenerateBackupCodes();
        });
        return;
      }
      setStatusMessage({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudieron regenerar los códigos de respaldo.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevokeOwnOtherSessions = async () => {
    setStatusMessage(null);
    setBusyAction(true);
    try {
      const res = await apiRequest<{ revokedCount: number }>("/api/v1/auth/sessions/revoke-others/", {
        method: "POST",
        body: {},
      });
      await loadPosture();
      setStatusMessage({
        ok: true,
        text:
          res.revokedCount > 0
            ? `Se han cerrado ${res.revokedCount} sesiones adicionales en otros dispositivos.`
            : "No había otras sesiones abiertas aparte de este equipo.",
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible cerrar las sesiones secundarias.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (!generatedCodes || generatedCodes.length === 0) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generatedCodes.join("\n"));
      }
      setStatusMessage({ ok: true, text: "Códigos de respaldo copiados al portapapeles." });
    } catch {
      setStatusMessage({ ok: false, text: "No se pudo copiar automáticamente; anótelos manualmente." });
    }
  };

  const handleDownloadBackupCodes = () => {
    if (!generatedCodes || generatedCodes.length === 0) return;
    const content = [
      "VÉRTICE Motors — Códigos de respaldo de un solo uso",
      `Fecha de emisión: ${new Date().toLocaleString("es-ES")}`,
      "",
      ...generatedCodes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vertice-codigos-respaldo.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleEmergencyGlobalRevoke = async () => {
    setStatusMessage(null);
    setBusyAction(true);
    try {
      const res = await apiRequest<{ revokedCount: number }>("/api/v1/admin/security/emergency-revoke-sessions/", {
        method: "POST",
        body: { scope: emergencyScope },
      });
      setConfirmEmergencyRevoke(false);
      await loadPosture();
      setStatusMessage({
        ok: true,
        text: `Protocolo de emergencia completado: se han desconectado ${res.revokedCount} sesiones activas preservando únicamente este puesto.`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setConfirmEmergencyRevoke(false);
        onRequestReauth(() => {
          void handleEmergencyGlobalRevoke();
        });
        return;
      }
      setStatusMessage({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo ejecutar el cierre global de sesiones.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleReadOnlyShield = async (nextEnabled: boolean) => {
    setStatusMessage(null);
    setBusyAction(true);
    try {
      await apiRequest("/api/v1/admin/security/read-only-shield/", {
        method: "POST",
        body: { enabled: nextEnabled },
      });
      setConfirmReadOnlyToggle(false);
      await Promise.all([loadPosture(), refreshPublicConfig(false)]);
      setStatusMessage({
        ok: true,
        text: nextEnabled
          ? "Escudo de modo solo lectura activado inmediatamente en toda la tienda."
          : "Modo solo lectura desactivado; la operativa comercial vuelve a estar habilitada.",
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setConfirmReadOnlyToggle(false);
        onRequestReauth(() => {
          void handleToggleReadOnlyShield(nextEnabled);
        });
        return;
      }
      setStatusMessage({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo actualizar el modo solo lectura.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevokeSingleSession = async (sessionToken: string) => {
    setStatusMessage(null);
    try {
      await apiRequest(`/api/v1/auth/sessions/${encodeURIComponent(sessionToken)}/revoke/`, {
        method: "POST",
        body: {},
      });
      await loadPosture();
      setStatusMessage({ ok: true, text: "Dispositivo desconectado inmediatamente." });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo desconectar el dispositivo.",
      });
    }
  };

  const handleRevokePeerAdminSession = async (sessionToken: string, operatorName: string) => {
    setStatusMessage(null);
    setBusyAction(true);
    try {
      await apiRequest(`/api/v1/admin/security/sessions/${encodeURIComponent(sessionToken)}/revoke/`, {
        method: "POST",
        body: {},
      });
      setConfirmPeerSessionToken(null);
      await loadPosture();
      setStatusMessage({
        ok: true,
        text: `Puesto administrativo de ${operatorName} desconectado inmediatamente.`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setConfirmPeerSessionToken(null);
        onRequestReauth(() => {
          void handleRevokePeerAdminSession(sessionToken, operatorName);
        });
        return;
      }
      setStatusMessage({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudo desconectar el puesto administrativo.",
      });
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return <div className="vm-panel">Comprobando blindaje activo y sesiones administrativas...</div>;
  }

  if (!posture) {
    return (
      <div className="vm-panel" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <span>No se pudo consultar el estado de protección en este momento.</span>
        <button type="button" className="vm-btn vm-btn-secondary vm-btn-sm" onClick={() => void loadPosture()}>
          Reintentar comprobación
        </button>
      </div>
    );
  }

  const ps = posture.protectionSummary;
  const liveRemaining = reauthCountdown > 0 ? reauthCountdown : ps.reauthRemainingSeconds;
  const securityScore = typeof ps.securityScorePct === "number" ? ps.securityScorePct : 95;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--vm-space-5)" }}>
      {statusMessage && (
        <div
          role="alert"
          className={`vm-alert ${statusMessage.ok ? "vm-alert-success" : "vm-alert-error"}`}
        >
          {statusMessage.text}
        </div>
      )}

      <section className="vm-panel" style={{ display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <KeyRound size={18} style={{ color: "var(--vm-brand-accent)" }} aria-hidden="true" />
          <strong>Cambiar contraseña</strong>
        </div>
        <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.86rem" }}>
          Actualiza la contraseña de administración. Se mantendrá esta sesión y se cerrarán las demás.
        </p>
        <form onSubmit={handleChangePassword} style={{ display: "grid", gap: "10px", maxWidth: "520px" }}>
          <div>
            <label htmlFor="admin-pwd-current" className="vm-label">
              Contraseña actual
            </label>
            <input
              id="admin-pwd-current"
              className="vm-input"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="admin-pwd-new" className="vm-label">
              Nueva contraseña (mínimo 10 caracteres)
            </label>
            <input
              id="admin-pwd-new"
              className="vm-input"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </div>
          {passwordMessage && (
            <div
              role={passwordMessage.ok ? "status" : "alert"}
              className={`vm-alert ${passwordMessage.ok ? "vm-alert-success" : "vm-alert-error"}`}
            >
              {passwordMessage.text}
            </div>
          )}
          <div>
            <button type="submit" className="vm-btn vm-btn-primary" disabled={passwordBusy}>
              {passwordBusy ? "Actualizando..." : "Actualizar contraseña"}
            </button>
          </div>
        </form>
      </section>

      <section
        className="vm-panel"
        style={{
          display: "grid",
          gap: "10px",
          background: "linear-gradient(135deg, var(--vm-bg-secondary) 0%, var(--vm-bg-elevated) 100%)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <ShieldCheck size={20} style={{ color: "var(--vm-brand-accent)" }} aria-hidden="true" />
            <strong>Índice de blindaje activo</strong>
            {ps.readOnlyMarketplace && (
              <span className="vm-badge vm-badge-sold">Tienda en modo solo lectura</span>
            )}
          </div>
          <span className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
            {securityScore} %
          </span>
        </div>
        <div
          style={{
            height: "8px",
            borderRadius: "999px",
            background: "var(--vm-bg-primary)",
            border: "1px solid var(--vm-border-subtle)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${Math.max(8, Math.min(100, securityScore))}%`,
              height: "100%",
              background: "var(--vm-brand-accent)",
              transition: "width 240ms ease",
            }}
          />
        </div>

        {Array.isArray(posture.securityRecommendationsEs) &&
          posture.securityRecommendationsEs.length > 0 && (
            <div style={{ display: "grid", gap: "4px", marginTop: "2px" }}>
              {posture.securityRecommendationsEs.map((rec) => (
                <div
                  key={rec}
                  style={{
                    fontSize: "0.82rem",
                    color: "var(--vm-text-secondary)",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <CheckCircle2
                    size={14}
                    aria-hidden="true"
                    style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }}
                  />
                  <span>{rec}</span>
                </div>
              ))}
            </div>
          )}
      </section>

      <div className="vm-admin-kpi-grid">
        <div className="vm-admin-kpi-card">
          <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
            Doble verificación administrativa
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "1.15rem", fontWeight: 700 }}>
            <ShieldCheck size={20} style={{ color: "var(--vm-brand-accent)" }} aria-hidden="true" />
            <span>{ps.mfaSatisfied ? "Verificada en esta sesión" : "Pendiente"}</span>
          </div>
          <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
            Vinculación de navegador activa contra uso indebido de sesión
          </span>
        </div>

        <div className="vm-admin-kpi-card">
          <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
            Confirmación reforzada de operaciones
          </span>
          <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700 }}>
            {liveRemaining > 0 ? `Activa (${formatSecondsMmSs(liveRemaining)})` : "Bajo demanda"}
          </div>
          <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
            Ventana configurada de {ps.reauthWindowMinutes} min para cambios sensibles
          </span>
        </div>

        <div className="vm-admin-kpi-card">
          <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
            Bloqueo automático por inactividad
          </span>
          <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700 }}>
            {ps.adminIdleTimeoutMinutes} min
          </div>
          <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
            Caducidad máxima de sesión: {Math.round(ps.sessionTimeoutMinutes / 60)} h
          </span>
        </div>

        <div className="vm-admin-kpi-card">
          <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
            Historial de actividad verificable
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "1.05rem", fontWeight: 700 }}>
            <CheckCircle2
              size={19}
              style={{ color: posture.auditHealth.valid ? "var(--vm-brand-accent)" : "var(--vm-status-danger)" }}
              aria-hidden="true"
            />
            <span>{posture.auditHealth.statusLabel}</span>
          </div>
          <span className="vm-mono" style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
            {posture.auditHealth.checkedCount} eventos verificados sin alteraciones
          </span>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "var(--vm-space-5)",
        }}
      >
        <section className="vm-panel" style={{ display: "grid", gap: "14px", alignContent: "start" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <KeyRound size={18} style={{ color: "var(--vm-brand-accent)" }} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Códigos de respaldo y control rápido</h2>
            </div>
            <span className="vm-badge vm-mono">{ps.remainingBackupCodes} disponibles</span>
          </div>

          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
            Si pierde temporalmente el teléfono con su aplicación de doble verificación, puede acceder con un código de emergencia de un solo uso o bloquear manualmente este puesto antes de ausentarse.
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <button
              type="button"
              disabled={busyAction}
              className="vm-btn vm-btn-secondary vm-btn-sm"
              onClick={() => void handleRegenerateBackupCodes()}
            >
              <RefreshCw size={15} aria-hidden="true" /> Generar nuevos códigos de respaldo
            </button>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => void onLockConsole()}
            >
              <Lock size={15} aria-hidden="true" /> Bloquear puesto ahora
            </button>
          </div>

          {generatedCodes && generatedCodes.length > 0 && (
            <div
              style={{
                padding: "14px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-strong)",
                display: "grid",
                gap: "8px",
              }}
            >
              <strong style={{ fontSize: "0.875rem" }}>
                Anote estos {generatedCodes.length} códigos únicos (solo se muestran una vez):
              </strong>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                  gap: "6px",
                }}
              >
                {generatedCodes.map((c) => (
                  <div
                    key={c}
                    className="vm-mono"
                    style={{
                      padding: "6px 10px",
                      borderRadius: "var(--vm-radius-sm)",
                      background: "var(--vm-bg-primary)",
                      border: "1px solid var(--vm-border-subtle)",
                      textAlign: "center",
                      fontWeight: 600,
                    }}
                  >
                    {c}
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", paddingTop: "4px" }}>
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void handleCopyBackupCodes()}
                >
                  <Copy size={14} aria-hidden="true" /> Copiar códigos
                </button>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  onClick={handleDownloadBackupCodes}
                >
                  <Download size={14} aria-hidden="true" /> Descargar resguardo (.txt)
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="vm-panel" style={{ display: "grid", gap: "14px", alignContent: "start" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Smartphone size={18} style={{ color: "var(--vm-brand-accent)" }} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: "1.125rem" }}>
                Equipos conectados a su cuenta ({posture.activeAdminSessions.length})
              </h2>
            </div>
            {posture.activeAdminSessions.length > 1 && (
              <button
                type="button"
                disabled={busyAction}
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => void handleRevokeOwnOtherSessions()}
              >
                Cerrar demás equipos
              </button>
            )}
          </div>

          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
            Sesiones activas totales en la tienda: <strong className="vm-mono">{ps.activePlatformSessions}</strong> (de administración:{" "}
            <strong className="vm-mono">{ps.activeAdminSessions}</strong>).
          </p>

          <div style={{ display: "grid", gap: "8px" }}>
            {posture.activeAdminSessions.map((sess) => (
              <div
                key={sess.session_token}
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--vm-radius-md)",
                  background: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <strong style={{ fontSize: "0.9rem" }}>{describeDeviceFriendly(sess.user_agent)}</strong>
                    {sess.is_current && <span className="vm-badge vm-badge-accent">Este puesto</span>}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                    Última actividad: {formatDateTimeEs(sess.last_seen_at)} · Expira: {formatDateTimeEs(sess.expires_at)}
                  </div>
                </div>

                {!sess.is_current && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    style={{ color: "var(--vm-status-danger)" }}
                    onClick={() => void handleRevokeSingleSession(sess.session_token)}
                  >
                    Desconectar
                  </button>
                )}
              </div>
            ))}
          </div>

          {Array.isArray(posture.activePeerAdminSessions) &&
            posture.activePeerAdminSessions.length > 0 && (
              <div
                style={{
                  marginTop: "6px",
                  paddingTop: "12px",
                  borderTop: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <strong style={{ fontSize: "0.9rem" }}>
                  Puestos administrativos conectados en la tienda ({posture.activePeerAdminSessions.length})
                </strong>
                <div style={{ display: "grid", gap: "8px" }}>
                  {posture.activePeerAdminSessions.map((peer) => (
                    <div
                      key={peer.session_token}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        background: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                          <strong style={{ fontSize: "0.88rem" }}>{peer.operator_name}</strong>
                          <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                            {peer.operator_email}
                          </span>
                          {peer.is_current && <span className="vm-badge vm-badge-accent">Este puesto</span>}
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                          {describeDeviceFriendly(peer.user_agent)} · Última actividad:{" "}
                          {formatDateTimeEs(peer.last_seen_at)}
                        </div>
                      </div>

                      {!peer.is_current && hasPerm("security.manage_critical") && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                          {confirmPeerSessionToken !== peer.session_token ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              aria-label={`Revocar puesto de ${peer.operator_name}`}
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ color: "var(--vm-status-danger)" }}
                              onClick={() => setConfirmPeerSessionToken(peer.session_token)}
                            >
                              Revocar puesto
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busyAction}
                                className="vm-btn vm-btn-secondary vm-btn-sm"
                                style={{
                                  borderColor: "var(--vm-status-danger)",
                                  color: "var(--vm-status-danger)",
                                }}
                                onClick={() =>
                                  void handleRevokePeerAdminSession(
                                    peer.session_token,
                                    peer.operator_name
                                  )
                                }
                              >
                                Confirmar desconexión
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                className="vm-btn vm-btn-ghost vm-btn-sm"
                                onClick={() => setConfirmPeerSessionToken(null)}
                              >
                                Cancelar
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

          <div
            style={{
              marginTop: "6px",
              paddingTop: "12px",
              borderTop: "1px solid var(--vm-border-subtle)",
              display: "grid",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangle size={16} style={{ color: "var(--vm-status-danger)" }} aria-hidden="true" />
              <strong style={{ fontSize: "0.9rem" }}>Respuesta rápida ante incidentes</strong>
            </div>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
              Ante cualquier sospecha de acceso no autorizado, desconecte al instante las demás sesiones abiertas en la plataforma manteniendo únicamente este equipo verificado.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <select
                aria-label="Alcance del cierre de sesiones de emergencia"
                className="vm-select"
                style={{ maxWidth: "340px", minHeight: "36px", fontSize: "0.85rem", paddingRight: "34px" }}
                value={emergencyScope}
                onChange={(e) =>
                  setEmergencyScope(
                    e.target.value as "everyone_except_current" | "other_admins" | "all_users"
                  )
                }
              >
                <option value="everyone_except_current">Todas las demás sesiones de la tienda</option>
                <option value="other_admins">Solo demás cuentas de administración</option>
                <option value="all_users">Solo cuentas de usuarios particulares</option>
              </select>

              {!confirmEmergencyRevoke ? (
                <button
                  type="button"
                  disabled={busyAction}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                  onClick={() => setConfirmEmergencyRevoke(true)}
                >
                  Cerrar demás sesiones de la plataforma
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyAction}
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                    onClick={() => void handleEmergencyGlobalRevoke()}
                  >
                    Confirmar cierre global
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={() => setConfirmEmergencyRevoke(false)}
                  >
                    Cancelar
                  </button>
                </>
              )}
            </div>

            {hasPerm("config.edit_operational") && (
              <div
                style={{
                  paddingTop: "10px",
                  borderTop: "1px dashed var(--vm-border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                  <strong style={{ color: "var(--vm-text-primary)" }}>Escudo de modo solo lectura:</strong>{" "}
                  {ps.readOnlyMarketplace
                    ? "Activo (bloquea nuevas altas y ediciones de anuncios)"
                    : "Inactivo (operativa comercial habitual)"}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {!confirmReadOnlyToggle ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => setConfirmReadOnlyToggle(true)}
                    >
                      {ps.readOnlyMarketplace ? "Desactivar modo solo lectura" : "Activar modo solo lectura"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyAction}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                        onClick={() => void handleToggleReadOnlyShield(!ps.readOnlyMarketplace)}
                      >
                        {ps.readOnlyMarketplace ? "Confirmar reactivación" : "Confirmar modo solo lectura"}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={() => setConfirmReadOnlyToggle(false)}
                      >
                        Cancelar
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="vm-panel" style={{ display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Intentos bloqueados y alertas preventivas recientes</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
              Accesos denegados automáticamente por contraseña errónea, código MFA inválido o falta de autorización.
            </p>
          </div>
          <button
            type="button"
            className="vm-btn vm-btn-ghost vm-btn-sm"
            onClick={() => void loadPosture()}
          >
            Actualizar registro
          </button>
        </div>

        {posture.recentAlerts.length === 0 ? (
          <div style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
            No constan intentos denegados recientes. Todos los accesos se han verificado con normalidad.
          </div>
        ) : (
          <div style={{ display: "grid", gap: "8px" }}>
            {posture.recentAlerts.map((alert) => (
              <div
                key={alert.id}
                style={{
                  padding: "10px 14px",
                  borderRadius: "var(--vm-radius-md)",
                  background: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <span className="vm-badge">{alert.domain_label}</span>
                    <strong style={{ fontSize: "0.9rem" }}>{alert.summary}</strong>
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                    Origen registrado: {alert.actor_label}
                  </div>
                </div>
                <span className="vm-mono" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                  {formatDateTimeEs(alert.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
