import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError, setCsrfToken } from "../../api/client";
import { ResponsiveImage } from "../../components/ResponsiveImage";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import { useToast } from "../../context/ToastContext";

type AuthMode = "login" | "register" | "mfa";

function resolveNext(raw: string | null): string {
  if (!raw) return "";
  const value = raw.trim();
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) return value;
  return "";
}

export const SimpleAuthPage: React.FC = () => {
  const { user, refreshSession } = useAuth();
  const { config } = usePlatform();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = resolveNext(searchParams.get("next"));
  const requireLogin = config.sections.modules_features?.require_login === true;
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [manualKey, setManualKey] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = "Acceso — " + (config.sections.visual_identity.brand_name || "VÉRTICE Motors");
  }, [config.sections.visual_identity.brand_name]);

  const targetAfterAuth = (role?: string): string => {
    if (nextPath) return nextPath;
    return role === "admin" ? "/panel-admin" : "/catalogo";
  };

  useEffect(() => {
    if (user) {
      navigate(targetAfterAuth(user.role_slug), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, navigate]);

  const finishAccess = async (role?: string) => {
    await refreshSession();
    navigate(targetAfterAuth(role), { replace: true });
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await apiRequest<{
        authenticated: boolean;
        mfaRequired?: boolean;
        mfaSetupRequired?: boolean;
        manualEntryKey?: string;
        csrfToken?: string;
        user?: { role_slug?: string };
      }>("/api/v1/auth/login/", {
        method: "POST",
        body: { email: email.trim(), password },
      });

      if (response.csrfToken) setCsrfToken(response.csrfToken);
      if (response.mfaRequired) {
        setManualKey(response.manualEntryKey ?? "");
        setMode("mfa");
        return;
      }

      await finishAccess(response.user?.role_slug);
      notify("Sesión iniciada correctamente.", "success");
    } catch (caught) {
      const message = caught instanceof ApiRequestError ? caught.message : "No se pudo iniciar sesión.";
      setError(message);
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!acceptTerms) {
      const message = "Debes aceptar las condiciones y la política de privacidad.";
      setError(message);
      notify(message, "error");
      return;
    }
    setSubmitting(true);
    try {
      const response = await apiRequest<{
        authenticated?: boolean;
        csrfToken?: string;
        user?: { role_slug?: string };
      }>("/api/v1/auth/register/", {
        method: "POST",
        body: {
          full_name: fullName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim(),
          city: city.trim(),
          account_kind: "user",
          seller_type: "private",
          accept_terms: true,
          marketing_opt_in: false,
        },
      });
      if (response.csrfToken) setCsrfToken(response.csrfToken);
      await finishAccess(response.user?.role_slug ?? "user");
      notify("Cuenta creada. Ya puedes consultar el catálogo.", "success");
    } catch (caught) {
      const message = caught instanceof ApiRequestError ? caught.message : "No se pudo crear la cuenta.";
      setError(message);
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await apiRequest<{
        csrfToken?: string;
        user?: { role_slug?: string };
      }>("/api/v1/auth/mfa/verify/", {
        method: "POST",
        body: useBackupCode ? { backup_code: mfaCode.trim() } : { code: mfaCode.trim() },
      });
      if (response.csrfToken) setCsrfToken(response.csrfToken);
      await finishAccess(response.user?.role_slug);
      notify("Verificación completada.", "success");
    } catch (caught) {
      const message =
        caught instanceof ApiRequestError ? caught.message : "Código de verificación no válido.";
      setError(message);
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="vm-container vm-simple-auth">
      {!requireLogin && (
        <Link to="/catalogo" className="vm-simple-back">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Volver al catálogo</span>
        </Link>
      )}

      <div className="vm-simple-auth-shell">
        <aside className="vm-simple-auth-visual" aria-hidden="true">
          <ResponsiveImage
            src="/media/vehicles/triumph-cafe-racer.jpg"
            alt=""
            sizes="(max-width: 900px) 100vw, 44vw"
            widths={[760, 1100]}
            loading="eager"
            fetchPriority="high"
          />
          <div className="vm-simple-auth-visual-copy">
            <span>{config.sections.visual_identity.brand_name || "VÉRTICE Motors"}</span>
            <strong>Compra y venta con trato directo.</strong>
            <p>Consulta el catálogo y solicita información del vehículo que te interesa.</p>
          </div>
        </aside>

        <div className="vm-simple-auth-card">
        <ShieldCheck size={28} aria-hidden="true" className="vm-simple-auth-icon" />
        <h1 className="vm-simple-auth-title">
          {mode === "login" ? "Accede a tu cuenta" : mode === "register" ? "Crea tu cuenta" : "Verificación en dos pasos"}
        </h1>
        <p className="vm-simple-auth-copy">
          {mode === "login"
            ? "Inicia sesión para consultar el catálogo y solicitar información."
            : mode === "register"
              ? "Regístrate para consultar vehículos y enviar solicitudes."
              : "Introduce el código de tu aplicación autenticadora."}
        </p>

        {mode === "login" && (
          <form onSubmit={handleLogin} className="vm-simple-auth-form">
            <div>
              <label htmlFor="simple-login-email">Email</label>
              <input
                id="simple-login-email"
                className="vm-input"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="simple-login-password">Contraseña</label>
              <input
                id="simple-login-password"
                className="vm-input"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {error && (
              <div role="alert" className="vm-alert vm-alert-error">
                {error}
              </div>
            )}
            <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
              {submitting ? "Accediendo..." : "Entrar"}
            </button>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              ¿No tienes cuenta? Crear una cuenta
            </button>
            <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.78rem" }}>
              ¿Has olvidado tu contraseña? Contacta con administración.
            </p>
          </form>
        )}

        {mode === "register" && (
          <form onSubmit={handleRegister} className="vm-simple-auth-form">
            <div>
              <label htmlFor="simple-register-name">Nombre completo</label>
              <input
                id="simple-register-name"
                className="vm-input"
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="simple-register-email">Email</label>
              <input
                id="simple-register-email"
                className="vm-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="simple-register-password">Contraseña (mínimo 10 caracteres)</label>
              <input
                id="simple-register-password"
                className="vm-input"
                type="password"
                autoComplete="new-password"
                minLength={10}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="simple-register-phone">Teléfono (opcional)</label>
              <input
                id="simple-register-phone"
                className="vm-input"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="simple-register-city">Ciudad (opcional)</label>
              <input
                id="simple-register-city"
                className="vm-input"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </div>
            <label className="vm-simple-auth-check">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(event) => setAcceptTerms(event.target.checked)}
              />
              <span>
                Acepto las <Link to="/p/aviso-legal-operador">condiciones legales</Link> y la{" "}
                <Link to="/p/privacidad">política de privacidad</Link>.
              </span>
            </label>
            {error && (
              <div role="alert" className="vm-alert vm-alert-error">
                {error}
              </div>
            )}
            <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
              {submitting ? "Creando cuenta..." : "Crear cuenta"}
            </button>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              ¿Ya tienes cuenta? Entrar
            </button>
          </form>
        )}

        {mode === "mfa" && (
          <form onSubmit={handleVerifyMfa} className="vm-simple-auth-form">
            {manualKey && (
              <div className="vm-alert">
                <strong>Configura tu aplicación:</strong>
                <code className="vm-mono">{manualKey}</code>
              </div>
            )}
            <div>
              <label htmlFor="simple-mfa-code">
                {useBackupCode ? "Código de respaldo" : "Código de 6 dígitos"}
              </label>
              <input
                id="simple-mfa-code"
                className="vm-input vm-mono"
                inputMode={useBackupCode ? "text" : "numeric"}
                maxLength={useBackupCode ? 20 : 6}
                required
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
              />
            </div>
            {error && (
              <div role="alert" className="vm-alert vm-alert-error">
                {error}
              </div>
            )}
            <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
              {submitting ? "Verificando..." : "Verificar"}
            </button>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setUseBackupCode((value) => !value);
                setMfaCode("");
              }}
            >
              {useBackupCode ? "Usar código de 6 dígitos" : "Usar código de respaldo"}
            </button>
          </form>
        )}
        </div>
      </div>
    </div>
  );
};
