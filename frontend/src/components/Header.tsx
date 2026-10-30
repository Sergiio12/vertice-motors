import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { LogOut, Menu, Scale, Shield, SunMoon, User, X } from "lucide-react";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";

export const Header: React.FC = () => {
  const {
    config,
    userThemeOverride,
    setUserThemeOverride,
    isFeatureEnabled,
    previewMode,
    refreshPublicConfig,
    uiLabel,
  } = usePlatform();
  const { user, logout } = useAuth();
  const { compared, openCompareModal } = useCompare();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const vis = config.sections.visual_identity;
  const contentPages = config.sections.content_pages;
  const op = config.sections.operational_public;

  const isAdmin = Boolean(user && user.role_slug === "admin");

  // Eliminamos cualquier acceso directo a Favoritos o enlaces duplicados hacia la misma ruta
  const seenHrefs = new Set<string>();
  const navLinks = (contentPages.header_links ?? []).filter((item) => {
    const labelClean = (item.label ?? "").trim();
    const hrefClean = (item.href ?? "").trim();
    if (!labelClean || !hrefClean) return false;
    if (/favorit/i.test(labelClean) || hrefClean.includes("tab=favorites")) return false;
    if (seenHrefs.has(hrefClean)) return false;
    seenHrefs.add(hrefClean);
    return true;
  });

  const compareLabel = uiLabel("cta_compare", "Comparador");
  const accessLabel = uiLabel("nav_access", "Acceder");
  const accountLabel = uiLabel("nav_account", "Mi cuenta");
  const adminLabel = uiLabel("nav_admin", "Administración");
  const publishLabel = uiLabel("cta_publish", "Solicitar publicación");

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate("/");
  };

  return (
    <header className="vm-luxury-header">
      {previewMode && (
        <div
          role="region"
          aria-label="Aviso de vista previa de configuración"
          style={{
            background: "rgba(16, 61, 43, 0.94)",
            borderBottom: "1px solid rgba(53, 200, 121, 0.35)",
            padding: "8px 16px",
            fontSize: "0.82rem",
          }}
        >
          <div
            className="vm-container"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <span>Vista previa activa del borrador de configuración (no publicada aún).</span>
            <button
              type="button"
              className="vm-btn vm-btn-secondary"
              style={{ minHeight: "36px", padding: "4px 12px", fontSize: "0.78rem" }}
              onClick={() => refreshPublicConfig(false)}
            >
              Salir de vista previa
            </button>
          </div>
        </div>
      )}

      {op.maintenance_banner_active && op.maintenance_message && (
        <div
          role="status"
          style={{
            background: "rgba(229, 178, 74, 0.14)",
            borderBottom: "1px solid rgba(229, 178, 74, 0.36)",
            color: "#F3D999",
            padding: "8px 16px",
            textAlign: "center",
            fontSize: "0.85rem",
          }}
        >
          {op.maintenance_message}
        </div>
      )}

      {contentPages.announcement_enabled && contentPages.announcement_text && (
        <div
          style={{
            background: "rgba(16, 61, 43, 0.48)",
            borderBottom: "1px solid rgba(53, 200, 121, 0.2)",
            padding: "7px 16px",
            textAlign: "center",
            fontSize: "0.8125rem",
            color: "var(--vm-text-primary)",
          }}
        >
          {contentPages.announcement_text}
        </div>
      )}

      <div className="vm-container vm-luxury-header-inner">
        <Link
          to="/"
          aria-label={vis.brand_name || "Inicio"}
          style={{ display: "inline-flex", alignItems: "center", gap: "12px" }}
        >
          {vis.logo_primary_url ? (
            <img
              src={vis.logo_primary_url}
              alt={vis.brand_name || "Logo"}
              style={{ height: "36px", width: "auto", objectFit: "contain" }}
            />
          ) : (
            <span
              aria-hidden="true"
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-brand-forest)",
                border: "1px solid var(--vm-border-emerald)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "var(--vm-font-display)",
                fontWeight: 700,
                fontSize: "0.85rem",
                color: "var(--vm-brand-accent)",
              }}
            >
              {vis.brand_monogram || "VM"}
            </span>
          )}
          {(vis.brand_name || vis.brand_tagline) && (
            <div>
              {vis.brand_name && (
                <div
                  style={{
                    fontFamily: "var(--vm-font-display)",
                    fontWeight: 700,
                    fontSize: "1.02rem",
                    letterSpacing: "0.02em",
                    lineHeight: 1.1,
                  }}
                >
                  {vis.brand_name}
                </div>
              )}
              {vis.brand_tagline && (
                <div
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--vm-text-secondary)",
                    marginTop: "2px",
                  }}
                >
                  {vis.brand_tagline}
                </div>
              )}
            </div>
          )}
        </Link>

        {/* Navegación principal simplificada (sin Favoritos ni acciones duplicadas) */}
        <nav aria-label="Navegación principal" className="vm-desktop-nav">
          {navLinks.map((item) => (
            <NavLink
              key={item.href}
              to={item.href}
              className={({ isActive }) => `vm-nav-link${isActive ? " is-active" : ""}`}
            >
              {item.label}
            </NavLink>
          ))}

          {isFeatureEnabled("vehicle_comparison") && compareLabel && (
            <button
              type="button"
              onClick={openCompareModal}
              className="vm-nav-link"
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
              aria-label={
                compared.length > 0
                  ? `${compareLabel} (${compared.length} vehículos seleccionados)`
                  : compareLabel
              }
            >
              <Scale size={15} aria-hidden="true" />
              <span>{compareLabel}</span>
              {compared.length > 0 && (
                <span className="vm-nav-counter" aria-hidden="true">
                  {compared.length}
                </span>
              )}
            </button>
          )}
        </nav>

        {/* Acciones de sesión sin duplicidades */}
        <div className="vm-desktop-actions">
          {vis.allow_user_theme_toggle && (
            <button
              type="button"
              className="vm-btn vm-btn-ghost"
              onClick={() => {
                const current = userThemeOverride ?? vis.theme_mode;
                setUserThemeOverride(current === "dark" ? "light" : "dark");
              }}
              aria-label={
                (userThemeOverride ?? vis.theme_mode) === "dark"
                  ? "Cambiar a variante esmeralda"
                  : "Cambiar a variante negro profundo"
              }
              style={{ padding: "0.5rem 0.7rem" }}
            >
              <SunMoon size={18} aria-hidden="true" />
            </button>
          )}

          {user ? (
            <>
              {isAdmin && adminLabel && (
                <Link to="/panel-admin" className="vm-btn vm-btn-secondary">
                  <Shield size={16} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
                  <span>{adminLabel}</span>
                </Link>
              )}

              {accountLabel && (
                <Link to="/mi-cuenta" className="vm-btn vm-btn-secondary">
                  <User size={16} aria-hidden="true" />
                  <span>{user.full_name ? user.full_name.split(" ")[0] : accountLabel}</span>
                </Link>
              )}

              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                onClick={handleLogout}
                aria-label="Cerrar sesión"
                style={{ padding: "0.55rem 0.7rem" }}
              >
                <LogOut size={17} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              {accessLabel && (
                <Link to="/acceso" className="vm-btn vm-btn-secondary">
                  {accessLabel}
                </Link>
              )}
              {isFeatureEnabled("user_listing_publication") && publishLabel && (
                <Link to="/acceso?next=/mi-cuenta" className="vm-btn vm-btn-primary">
                  {publishLabel}
                </Link>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          className="vm-btn vm-btn-secondary vm-mobile-menu-toggle"
          aria-expanded={mobileOpen}
          aria-controls="vm-mobile-drawer"
          aria-label={mobileOpen ? "Cerrar menú" : "Abrir menú"}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>

      {mobileOpen && (
        <div id="vm-mobile-drawer" className="vm-mobile-drawer">
          <div className="vm-container" style={{ display: "grid", gap: "8px" }}>
            {navLinks.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                onClick={() => setMobileOpen(false)}
                className="vm-mobile-drawer-link"
              >
                <span>{item.label}</span>
              </Link>
            ))}

            {isFeatureEnabled("vehicle_comparison") && compareLabel && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openCompareModal();
                }}
                className="vm-mobile-drawer-link"
                style={{
                  background: "transparent",
                  border: "none",
                  width: "100%",
                  textAlign: "left",
                  fontFamily: "inherit",
                  cursor: "pointer",
                }}
              >
                <span>
                  {compareLabel} ({compared.length}/3)
                </span>
              </button>
            )}

            <div
              style={{
                borderTop: "1px solid var(--vm-border-subtle)",
                paddingTop: "12px",
                marginTop: "4px",
                display: "grid",
                gap: "10px",
              }}
            >
              {user ? (
                <>
                  {isAdmin && adminLabel && (
                    <Link
                      to="/panel-admin"
                      onClick={() => setMobileOpen(false)}
                      className="vm-btn vm-btn-secondary"
                    >
                      {adminLabel}
                    </Link>
                  )}
                  <Link
                    to="/mi-cuenta"
                    onClick={() => setMobileOpen(false)}
                    className="vm-btn vm-btn-primary"
                  >
                    {accountLabel || "Mi cuenta"}
                  </Link>
                  <button type="button" onClick={handleLogout} className="vm-btn vm-btn-ghost">
                    Cerrar sesión
                  </button>
                </>
              ) : (
                <Link
                  to="/acceso"
                  onClick={() => setMobileOpen(false)}
                  className="vm-btn vm-btn-primary"
                >
                  {accessLabel || "Acceder"}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
