import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, CircleHelp, Menu, Moon, Scale, ShieldCheck, Sun, User, X } from "lucide-react";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";

export const Header: React.FC = () => {
  const {
    config,
    previewMode,
    enablePreviewMode,
    userThemeOverride,
    setUserThemeOverride,
    isFeatureEnabled,
  } = usePlatform();
  const { user, hasPerm } = useAuth();
  const { compared } = useCompare();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const vis = config.sections.visual_identity;
  const content = config.sections.content_pages;
  const ops = config.sections.operational_public;
  const currentTheme = userThemeOverride ?? vis.theme_mode;

  const canAccessBackoffice =
    hasPerm("moderation.review_listings") ||
    hasPerm("config.view_admin") ||
    hasPerm("users.view_directory") ||
    hasPerm("legal_internal.view_developer_liability_notice");

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        backgroundColor: "var(--vm-bg-primary)",
        borderBottom: "1px solid var(--vm-border-subtle)",
      }}
    >
      <a href="#contenido-principal" className="skip-link">
        Saltar al contenido principal
      </a>

      {previewMode && (
        <div
          role="region"
          aria-label="Modo de previsualización de borrador"
          style={{
            backgroundColor: "var(--vm-brand-accent)",
            color: "var(--vm-text-on-accent)",
            padding: "8px 16px",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          <div
            className="vm-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <span>
              Vista previa activa: está viendo los cambios guardados en borrador antes de su publicación pública.
            </span>
            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              <Link
                to="/panel-admin?tab=config"
                style={{ textDecoration: "underline", fontWeight: 700 }}
              >
                Volver a configuración
              </Link>
              <button
                type="button"
                onClick={() => void enablePreviewMode(false)}
                className="vm-btn vm-btn-sm"
                style={{
                  backgroundColor: "var(--vm-text-on-accent)",
                  color: "var(--vm-brand-accent)",
                }}
              >
                Salir de vista previa
              </button>
            </div>
          </div>
        </div>
      )}

      {ops.maintenance_banner_active && ops.maintenance_message && (
        <div
          role="status"
          style={{
            backgroundColor: "var(--vm-bg-elevated)",
            borderBottom: "1px solid var(--vm-border-subtle)",
            padding: "8px 16px",
            fontSize: "0.875rem",
            textAlign: "center",
          }}
        >
          {ops.maintenance_message}
        </div>
      )}

      {content.announcement_enabled && content.announcement_text && !previewMode && (
        <div
          style={{
            backgroundColor: "var(--vm-bg-surface)",
            borderBottom: "1px solid var(--vm-border-subtle)",
            padding: "6px 16px",
            fontSize: "0.8125rem",
            color: "var(--vm-text-secondary)",
          }}
        >
          <div className="vm-container" style={{ display: "flex", justifyContent: "space-between", gap: "16px" }}>
            <span>{content.announcement_text}</span>
            <span>{content.corporate_info.contact_phone}</span>
          </div>
        </div>
      )}

      <div
        className="vm-container"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: "72px",
          gap: "20px",
        }}
      >
        <Link
          to="/"
          style={{ display: "flex", alignItems: "center", gap: "12px", fontWeight: 700 }}
          aria-label={`${vis.brand_name} — Inicio`}
        >
          {vis.logo_primary_url ? (
            <img
              src={vis.logo_primary_url}
              alt={vis.brand_name}
              style={{ height: "36px", width: "auto" }}
            />
          ) : (
            <span
              aria-hidden="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "38px",
                height: "38px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-brand-accent)",
                color: "var(--vm-text-on-accent)",
                fontFamily: "var(--vm-font-display)",
                fontWeight: 700,
                fontSize: "0.95rem",
              }}
            >
              {vis.brand_monogram || "VM"}
            </span>
          )}
          <span
            style={{
              fontFamily: "var(--vm-font-display)",
              fontSize: "1.125rem",
              letterSpacing: "-0.02em",
            }}
          >
            {vis.brand_name}
          </span>
        </Link>

        <nav
          aria-label="Navegación principal"
          className="vm-desktop-nav"
          style={{ display: "flex", alignItems: "center", gap: "24px" }}
        >
          {content.header_links.map((item) => {
            const active = location.pathname + location.search === item.href;
            return item.external ? (
              <a
                key={item.href + item.label}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: "0.9375rem",
                  fontWeight: 500,
                  color: "var(--vm-text-secondary)",
                }}
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.href + item.label}
                to={item.href}
                style={{
                  fontSize: "0.9375rem",
                  fontWeight: active ? 700 : 500,
                  color: active ? "var(--vm-accent-ink)" : "var(--vm-text-secondary)",
                }}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            to="/ayuda"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.9375rem",
              fontWeight: location.pathname === "/ayuda" ? 700 : 500,
              color: location.pathname === "/ayuda" ? "var(--vm-accent-ink)" : "var(--vm-text-secondary)",
            }}
          >
            <CircleHelp size={16} aria-hidden="true" />
            <span>Guía fácil</span>
          </Link>
        </nav>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {isFeatureEnabled("vehicle_comparison") && compared.length > 0 && (
            <Link
              to="/comparar"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              aria-label={`Comparar ${compared.length} vehículos seleccionados`}
            >
              <Scale size={16} aria-hidden="true" />
              <span>Comparar ({compared.length})</span>
            </Link>
          )}

          {vis.allow_user_theme_toggle && (
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => setUserThemeOverride(currentTheme === "dark" ? "light" : "dark")}
              aria-label={currentTheme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            >
              {currentTheme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            </button>
          )}

          {canAccessBackoffice && (
            <Link to="/panel-admin" className="vm-btn vm-btn-secondary vm-btn-sm">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Administración</span>
            </Link>
          )}

          {user && isFeatureEnabled("notifications_center") && (
            <Link
              to="/mi-cuenta?tab=notifications"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              aria-label="Centro de notificaciones y alertas"
            >
              <Bell size={17} aria-hidden="true" />
            </Link>
          )}

          {user ? (
            <Link to="/mi-cuenta" className="vm-btn vm-btn-primary vm-btn-sm">
              <User size={16} aria-hidden="true" />
              <span>{user.full_name.split(" ")[0]}</span>
            </Link>
          ) : (
            <Link to="/acceso" className="vm-btn vm-btn-primary vm-btn-sm">
              Acceder
            </Link>
          )}

          <button
            type="button"
            className="vm-btn vm-btn-ghost vm-btn-sm vm-mobile-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
            style={{ display: "none" }}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          aria-label="Menú móvil"
          style={{
            borderTop: "1px solid var(--vm-border-subtle)",
            backgroundColor: "var(--vm-bg-surface)",
            padding: "16px 24px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          {content.header_links.map((item) => (
            <Link
              key={item.href + item.label}
              to={item.href}
              onClick={() => setMobileMenuOpen(false)}
              style={{ fontSize: "1rem", fontWeight: 600 }}
            >
              {item.label}
            </Link>
          ))}
          <Link
            to="/ayuda"
            onClick={() => setMobileMenuOpen(false)}
            style={{ fontSize: "1rem", fontWeight: 600 }}
          >
            Guía fácil de uso
          </Link>
        </nav>
      )}

      <style>{`
        @media (max-width: 900px) {
          .vm-desktop-nav { display: none !important; }
          .vm-mobile-toggle { display: inline-flex !important; }
        }
      `}</style>
    </header>
  );
};
