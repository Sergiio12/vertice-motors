import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest, ApiRequestError, setCsrfToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";

type AuthMode = "login" | "register" | "recover" | "mfa";

export const AuthPage: React.FC = () => {
  const { refreshSession } = useAuth();
  const { config, isFeatureEnabled } = usePlatform();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>("login");
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Login / MFA
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [mfaManualKey, setMfaManualKey] = useState("");

  // Registro
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [accountKind, setAccountKind] = useState<"buyer" | "seller">("buyer");
  const [sellerType, setSellerType] = useState<"private" | "dealer">("private");
  const [companyName, setCompanyName] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  const formsCfg = config.sections.forms_workflows;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        authenticated: boolean;
        mfaRequired?: boolean;
        mfaSetupRequired?: boolean;
        manualEntryKey?: string;
        csrfToken?: string;
      }>("/api/v1/auth/login/", {
        method: "POST",
        body: { email, password },
      });

      if (res.csrfToken) setCsrfToken(res.csrfToken);

      if (res.mfaRequired) {
        setMfaManualKey(res.manualEntryKey ?? "");
        setMode("mfa");
        return;
      }

      await refreshSession();
      navigate("/mi-cuenta");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Error al iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ csrfToken?: string }>("/api/v1/auth/mfa/verify/", {
        method: "POST",
        body: useBackupCode ? { backup_code: mfaCode } : { code: mfaCode },
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refreshSession();
      navigate("/panel-admin");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Código MFA inválido.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ csrfToken?: string }>("/api/v1/auth/register/", {
        method: "POST",
        body: {
          email,
          password,
          full_name: fullName,
          phone,
          city,
          account_kind: accountKind,
          seller_type: sellerType,
          company_name: companyName,
          accept_terms: acceptTerms,
        },
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refreshSession();
      navigate("/mi-cuenta");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No fue posible completar el registro.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/v1/auth/password-reset/request/", {
        method: "POST",
        body: { email },
      });
      setInfoMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo solicitar la recuperación.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)", maxWidth: "520px" }}>
      <div className="vm-panel">
        {mode !== "mfa" && (
          <div style={{ display: "flex", gap: "8px", marginBottom: "var(--vm-space-5)" }}>
            <button
              type="button"
              className={`vm-btn vm-btn-sm ${mode === "login" ? "vm-btn-primary" : "vm-btn-ghost"}`}
              onClick={() => {
                setMode("login");
                setError("");
                setInfoMessage("");
              }}
              style={{ flex: 1 }}
            >
              Iniciar sesión
            </button>
            {isFeatureEnabled("user_registration") && (
              <button
                type="button"
                className={`vm-btn vm-btn-sm ${mode === "register" ? "vm-btn-primary" : "vm-btn-ghost"}`}
                onClick={() => {
                  setMode("register");
                  setError("");
                  setInfoMessage("");
                }}
                style={{ flex: 1 }}
              >
                Crear cuenta
              </button>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="vm-alert vm-alert-error" style={{ marginBottom: "16px" }}>
            {error}
          </div>
        )}
        {infoMessage && (
          <div role="status" className="vm-alert vm-alert-success" style={{ marginBottom: "16px" }}>
            {infoMessage}
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin} style={{ display: "grid", gap: "16px" }}>
            <h1 style={{ fontSize: "1.6rem", marginBottom: "4px" }}>Acceso a su cuenta</h1>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", marginBottom: "4px" }}>
              Gestione favoritos, anuncios publicados o administración autorizada.
            </p>

            <div className="vm-field">
              <label htmlFor="login-email" className="vm-label">
                Correo electrónico
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                className="vm-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="login-password" className="vm-label">
                Contraseña
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                className="vm-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
              {submitting ? "Comprobando credenciales..." : "Entrar"}
            </button>

            <button
              type="button"
              onClick={() => setMode("recover")}
              className="vm-btn vm-btn-ghost vm-btn-sm"
            >
              Recuperar contraseña
            </button>
          </form>
        )}

        {mode === "mfa" && (
          <form onSubmit={handleVerifyMfa} style={{ display: "grid", gap: "16px" }}>
            <h1 style={{ fontSize: "1.5rem", marginBottom: "4px" }}>Verificación MFA administrativa</h1>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
              Las cuentas administrativas exigen un segundo factor temporal TOTP de 6 dígitos.
            </p>

            {mfaManualKey && (
              <div className="vm-alert">
                <strong>Configuración inicial TOTP:</strong> registre esta clave en su aplicación autenticadora:{" "}
                <code className="vm-mono">{mfaManualKey}</code>
              </div>
            )}

            <div className="vm-field">
              <label htmlFor="mfa-code" className="vm-label">
                Código de 6 dígitos
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode={useBackupCode ? "text" : "numeric"}
                maxLength={useBackupCode ? 16 : 6}
                required
                className="vm-input vm-mono"
                placeholder={useBackupCode ? "XXXX-XXXX-XXXX" : "000000"}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
              {submitting ? "Verificando MFA..." : "Confirmar código MFA"}
            </button>

            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setUseBackupCode((v) => !v);
                setMfaCode("");
              }}
            >
              {useBackupCode
                ? "Usar código temporal de 6 dígitos (TOTP)"
                : "Usar código de respaldo de emergencia"}
            </button>
          </form>
        )}

        {mode === "register" && (
          <form onSubmit={handleRegister} style={{ display: "grid", gap: "14px" }}>
            <h1 style={{ fontSize: "1.6rem", marginBottom: "4px" }}>Crear cuenta en VÉRTICE Motors</h1>

            <div className="vm-field">
              <label htmlFor="reg-name" className="vm-label">
                Nombre completo
              </label>
              <input
                id="reg-name"
                type="text"
                required
                className="vm-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="reg-email" className="vm-label">
                Correo electrónico
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                className="vm-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="reg-password" className="vm-label">
                Contraseña (mínimo 10 caracteres)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                className="vm-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div className="vm-field">
                <label htmlFor="reg-phone" className="vm-label">
                  Teléfono {formsCfg.registration_require_phone ? "*" : ""}
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required={formsCfg.registration_require_phone}
                  className="vm-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="vm-field">
                <label htmlFor="reg-city" className="vm-label">
                  Ciudad
                </label>
                <input
                  id="reg-city"
                  type="text"
                  className="vm-input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            {formsCfg.allow_seller_self_registration && (
              <div className="vm-field">
                <label htmlFor="reg-kind" className="vm-label">
                  Finalidad principal de la cuenta
                </label>
                <select
                  id="reg-kind"
                  className="vm-select"
                  value={accountKind}
                  onChange={(e) => setAccountKind(e.target.value as "buyer" | "seller")}
                >
                  <option value="buyer">Comprar y guardar favoritos</option>
                  <option value="seller">Publicar y vender vehículos</option>
                </select>
              </div>
            )}

            {accountKind === "seller" && (
              <div style={{ display: "grid", gap: "12px" }}>
                <div className="vm-field">
                  <label htmlFor="reg-seller-type" className="vm-label">
                    Tipo de anunciante
                  </label>
                  <select
                    id="reg-seller-type"
                    className="vm-select"
                    value={sellerType}
                    onChange={(e) => setSellerType(e.target.value as "private" | "dealer")}
                  >
                    <option value="private">Propietario particular</option>
                    <option value="dealer">Concesionario / Profesional</option>
                  </select>
                </div>
                {sellerType === "dealer" && (
                  <div className="vm-field">
                    <label htmlFor="reg-company" className="vm-label">
                      Nombre comercial del concesionario
                    </label>
                    <input
                      id="reg-company"
                      type="text"
                      required
                      className="vm-input"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            <label style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "0.875rem" }}>
              <input
                type="checkbox"
                required
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                style={{ marginTop: "4px" }}
              />
              <span>
                He leído y acepto las condiciones generales del operador y la política de privacidad.
              </span>
            </label>

            <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
              {submitting ? "Creando cuenta..." : "Completar registro"}
            </button>
          </form>
        )}

        {mode === "recover" && (
          <form onSubmit={handleRecover} style={{ display: "grid", gap: "16px" }}>
            <h1 style={{ fontSize: "1.5rem", marginBottom: "4px" }}>Recuperar acceso</h1>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
              Introduzca su correo electrónico para recibir un enlace temporal de restablecimiento.
            </p>
            <div className="vm-field">
              <label htmlFor="rec-email" className="vm-label">
                Correo electrónico
              </label>
              <input
                id="rec-email"
                type="email"
                required
                className="vm-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
              Enviar instrucciones
            </button>
            <button
              type="button"
              onClick={() => setMode("login")}
              className="vm-btn vm-btn-ghost vm-btn-sm"
            >
              Volver a iniciar sesión
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
