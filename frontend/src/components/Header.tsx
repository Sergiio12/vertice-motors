import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CircleHelp, LogOut, Menu, Scale, SunMoon, User, X } from "lucide-react";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";

function isNavItemActive(itemHref: string, pathname: string, search: string): boolean {
  const [targetPath, targetQuery = ""] = itemHref.split("?");
  if (pathname !== targetPath) {
    return false;
  }
  const currentParams = new URLSearchParams(search);
  if (targetQuery) {
    const targetParams = new URLSearchParams(targetQuery);
    for (const [k, v] of targetParams.entries()) {
      if (currentParams.get(k) !== v) {
        return false;
      }
    }
    return true;
  }
  if (targetPath === "/catalogo" && currentParams.has("category")) {
    return false;
  }
  return true;
}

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
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!mobileOpen) {
      document.body.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  const vis = config.sections.visual_identity;
  const contentPages = config.sections.content_pages;
  const op = config.sections.operational_public;

  // Sin acceso directo a Favoritos ni enlaces duplicados hacia la misma ruta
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
  const helpLabel = uiLabel("nav_help", "Ayuda");
  const accessLabel = uiLabel("nav_access", "Acceder");
  const accountLabel = uiLabel("nav_account", "Mi cuenta");
  const publishLabel = uiLabel("cta_publish", "Solicitar publicación");
  const showHelpShortcut = Boolean(helpLabel) && !seenHrefs.has("/ayuda");

  const userFirstName = user?.full_name ? user.full_name.trim().split(/\s+/)[0] : accountLabel;
  const userInitial = (userFirstName || "U").slice(0, 1).toUpperCase();

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate("/");
  };

  return (
    <header className={`vm-luxury-header${mobileOpen ? " is-drawer-open" : ""}`}>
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

      <div className="vm-container vm-luxury-header-inner">
        {/* Ala izquierda (1fr): emblema + identidad corporativa */}
        <Link
          to="/"
          aria-label={vis.brand_name ? undefined : "Inicio"}
          className="vm-header-brand"
        >
          {vis.logo_primary_url ? (
            <img
              src={vis.logo_primary_url}
              alt={vis.brand_name || "Logo"}
              style={{ height: "40px", width: "auto", objectFit: "contain" }}
            />
          ) : (
            <span aria-hidden="true" className="vm-brand-emblem">
              {vis.brand_monogram || "VM"}
            </span>
          )}
          {vis.brand_name && (
            <div className="vm-brand-lockup">
              <span className="vm-brand-wordmark">{vis.brand_name}</span>
            </div>
          )}
        </Link>

        {/* Eje central simétrico (auto): cápsula de navegación y comparador */}
        <nav aria-label="Navegación principal" className="vm-desktop-nav">
          <div className="vm-nav-dock">
            {navLinks.map((item) => {
              const active = isNavItemActive(item.href, location.pathname, location.search);
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`vm-nav-link${active ? " is-active" : ""}`}
                >
                  {item.label}
                </Link>
              );
            })}

            {isFeatureEnabled("vehicle_comparison") && compareLabel && (
              <>
                {navLinks.length > 0 && <span aria-hidden="true" className="vm-nav-divider" />}
                <button
                  type="button"
                  onClick={openCompareModal}
                  className="vm-nav-link"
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
              </>
            )}
          </div>
        </nav>

        {/* Ala derecha (1fr): controles ejecutivos de ayuda y sesión */}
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

          {showHelpShortcut && (
            <Link
              to="/ayuda"
              aria-current={location.pathname === "/ayuda" ? "page" : undefined}
              className={`vm-header-utility-link${location.pathname === "/ayuda" ? " is-active" : ""}`}
            >
              <CircleHelp size={15} aria-hidden="true" />
              <span>{helpLabel}</span>
            </Link>
          )}

          {user ? (
            <div className="vm-session-capsule">
              {accountLabel && (
                <Link
                  to="/mi-cuenta"
                  aria-current={location.pathname === "/mi-cuenta" ? "page" : undefined}
                  className={`vm-account-pill${location.pathname === "/mi-cuenta" ? " is-active" : ""}`}
                >
                  <span className="vm-account-avatar" aria-hidden="true">
                    {userInitial || <User size={14} />}
                  </span>
                  <span>{userFirstName}</span>
                </Link>
              )}

              <button
                type="button"
                className="vm-logout-btn"
                onClick={handleLogout}
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
              >
                <LogOut size={16} aria-hidden="true" />
              </button>
            </div>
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
        <>
          <div
            data-testid="mobile-drawer-backdrop"
            aria-hidden="true"
            className="vm-mobile-drawer-backdrop"
            onClick={() => setMobileOpen(false)}
          />
          <div id="vm-mobile-drawer" className="vm-mobile-drawer">
            <div className="vm-container" style={{ display: "grid", gap: "8px" }}>
            {navLinks.map((item) => {
              const active = isNavItemActive(item.href, location.pathname, location.search);
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`vm-mobile-drawer-link${active ? " is-active" : ""}`}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {isFeatureEnabled("vehicle_comparison") && compareLabel && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openCompareModal();
                }}
                className="vm-mobile-drawer-link"
                style={{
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

            {showHelpShortcut && (
              <Link
                to="/ayuda"
                onClick={() => setMobileOpen(false)}
                className={`vm-mobile-drawer-link${location.pathname === "/ayuda" ? " is-active" : ""}`}
              >
                <span>{helpLabel}</span>
              </Link>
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
                <>
                  <Link
                    to="/acceso"
                    onClick={() => setMobileOpen(false)}
                    className="vm-btn vm-btn-secondary"
                  >
                    {accessLabel || "Acceder"}
                  </Link>
                  {isFeatureEnabled("user_listing_publication") && publishLabel && (
                    <Link
                      to="/acceso?next=/mi-cuenta"
                      onClick={() => setMobileOpen(false)}
                      className="vm-btn vm-btn-primary"
                    >
                      {publishLabel}
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        </>
      )}
    </header>
  );
};
