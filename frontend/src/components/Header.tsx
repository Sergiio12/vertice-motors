import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  Heart,
  HelpCircle,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Scale,
  Shield,
  Sun,
  User,
  X,
} from "lucide-react";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";

export const Header: React.FC = () => {
  const {
    config,
    previewMode,
    enablePreviewMode,
    isFeatureEnabled,
    userThemeOverride,
    setUserThemeOverride,
  } = usePlatform();
  const { user, logout, hasPerm } = useAuth();
  const { compared: compareItems } = useCompare();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [buyMenuOpen, setBuyMenuOpen] = useState(false);
  const buyMenuRef = useRef<HTMLDivElement | null>(null);

  const vis = config.sections.visual_identity;
  const content = config.sections.content_pages;
  const ops = config.sections.operational_public;

  useEffect(() => {
    setMobileMenuOpen(false);
    setBuyMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (buyMenuRef.current && !buyMenuRef.current.contains(ev.target as Node)) {
        setBuyMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const canAccessAdmin =
    Boolean(user) &&
    (hasPerm("moderation.review_listings") ||
      hasPerm("config.view") ||
      hasPerm("analytics.view") ||
      hasPerm("cms.manage_pages"));

  const currentTheme = userThemeOverride ?? vis.theme_mode ?? "dark";
  const publishHref = user ? "/mi-cuenta?tab=publicar" : "/acceso";
  const favoritesHref = user ? "/mi-cuenta?tab=favoritos" : "/acceso";

  return (
    <>
      {previewMode && (
        <div
          role="region"
          aria-label="Modo previsualización de borrador"
          style={{
            backgroundColor: "var(--vm-brand-accent)",
            color: "var(--vm-text-on-accent)",
            padding: "8px 16px",
            fontSize: "0.85rem",
            fontWeight: 700,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <span>Vista previa activa: cambios de configuración en borrador pendientes de publicar.</span>
          <button
            type="button"
            className="vm-btn"
            style={{
              minHeight: "34px",
              padding: "4px 12px",
              background: "#050706",
              color: "#EDF3EF",
            }}
            onClick={() => void enablePreviewMode(false)}
          >
            Salir de vista previa
          </button>
        </div>
      )}

      {ops.maintenance_banner_active && ops.maintenance_message && (
        <div
          role="status"
          style={{
            backgroundColor: "rgba(229, 178, 74, 0.14)",
            borderBottom: "1px solid rgba(229, 178, 74, 0.36)",
            color: "var(--vm-text-primary)",
            padding: "8px 16px",
            textAlign: "center",
            fontSize: "0.85rem",
          }}
        >
          {ops.maintenance_message}
        </div>
      )}

      {content.announcement_enabled && content.announcement_text && (
        <div
          style={{
            background: "linear-gradient(90deg, #050706 0%, #071C15 50%, #050706 100%)",
            borderBottom: "1px solid var(--vm-border-subtle)",
            color: "var(--vm-text-secondary)",
            fontSize: "0.78rem",
            letterSpacing: "0.02em",
            padding: "7px 16px",
            textAlign: "center",
          }}
        >
          {content.announcement_text}
        </div>
      )}

      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          background:
            "linear-gradient(180deg, rgba(5, 7, 6, 0.92) 0%, rgba(7, 28, 21, 0.84) 100%)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          borderBottom: "1px solid rgba(53, 200, 121, 0.16)",
        }}
      >
        <div
          className="vm-container"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: "74px",
            gap: "var(--vm-space-4)",
          }}
        >
          {/* Logotipo y monograma Black Emerald */}
          <Link
            to="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "12px",
              flexShrink: 0,
            }}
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
                  width: "40px",
                  height: "40px",
                  borderRadius: "var(--vm-radius-md)",
                  background: "linear-gradient(145deg, #103D2B 0%, #071C15 100%)",
                  border: "1px solid rgba(53, 200, 121, 0.45)",
                  color: "var(--vm-brand-accent)",
                  fontFamily: "var(--vm-font-display)",
                  fontWeight: 800,
                  fontSize: "0.95rem",
                  letterSpacing: "0.04em",
                }}
              >
                {vis.brand_monogram}
              </span>
            )}
            <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
              <span
                style={{
                  fontFamily: "var(--vm-font-display)",
                  fontWeight: 700,
                  fontSize: "1.125rem",
                  letterSpacing: "-0.02em",
                  color: "var(--vm-text-primary)",
                }}
              >
                {vis.brand_name}
              </span>
              <span
                style={{
                  fontSize: "0.75rem",
                  letterSpacing: "0.02em",
                  color: "var(--vm-text-secondary)",
                }}
              >
                Atelier Automovilístico
              </span>
            </span>
          </Link>

          {/* Navegación principal minimalista y ejecutiva */}
          <nav
            aria-label="Navegación principal"
            className="vm-desktop-nav"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "22px",
            }}
          >
            <Link
              to="/catalogo"
              style={{
                fontSize: "0.9125rem",
                fontWeight: 600,
                color:
                  location.pathname === "/catalogo" && !location.search
                    ? "var(--vm-brand-accent)"
                    : "var(--vm-text-secondary)",
              }}
            >
              Vehículos
            </Link>

            {/* Desplegable refinado Comprar */}
            <div ref={buyMenuRef} style={{ position: "relative" }}>
              <button
                type="button"
                aria-expanded={buyMenuOpen}
                aria-haspopup="true"
                onClick={() => setBuyMenuOpen((prev) => !prev)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  background: "transparent",
                  border: "none",
                  padding: "6px 2px",
                  cursor: "pointer",
                  fontFamily: "var(--vm-font-body)",
                  fontSize: "0.9125rem",
                  fontWeight: 600,
                  color: buyMenuOpen ? "var(--vm-brand-accent)" : "var(--vm-text-secondary)",
                }}
              >
                Comprar
                <ChevronDown size={15} aria-hidden="true" />
              </button>

              {buyMenuOpen && (
                <div
                  role="menu"
                  aria-label="Opciones de compra"
                  style={{
                    position: "absolute",
                    top: "calc(100% + 10px)",
                    left: 0,
                    minWidth: "260px",
                    background: "linear-gradient(180deg, #090D0A 0%, #050706 100%)",
                    border: "1px solid var(--vm-border-strong)",
                    borderRadius: "var(--vm-radius-lg)",
                    boxShadow: "var(--vm-shadow-elevated)",
                    padding: "10px",
                    display: "grid",
                    gap: "4px",
                    zIndex: 70,
                  }}
                >
                  {[
                    { label: "Catálogo completo", sub: "Todos los automóviles y motos", href: "/catalogo" },
                    { label: "Coches de alta gama", sub: "Deportivos, berlinas y SUV", href: "/catalogo?category=coches" },
                    { label: "Motocicletas seleccionadas", sub: "Superbike, trail y clásicas", href: "/catalogo?category=motos" },
                    { label: "Híbridos y eléctricos", sub: "Distintivo DGT 0 y ECO", href: "/catalogo?fuel_type=hibrido" },
                  ].map((opt) => (
                    <Link
                      key={opt.href + opt.label}
                      role="menuitem"
                      to={opt.href}
                      style={{
                        display: "block",
                        padding: "9px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "transparent",
                      }}
                    >
                      <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--vm-text-primary)" }}>
                        {opt.label}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--vm-text-muted)" }}>{opt.sub}</div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <Link
              to={publishHref}
              style={{
                fontSize: "0.9125rem",
                fontWeight: 600,
                color: "var(--vm-text-secondary)",
              }}
            >
              Vender
            </Link>

            {isFeatureEnabled("favorites") && (
              <Link
                to={favoritesHref}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.9125rem",
                  fontWeight: 600,
                  color: "var(--vm-text-secondary)",
                }}
              >
                <Heart size={15} aria-hidden="true" />
                Favoritos
              </Link>
            )}

            {isFeatureEnabled("vehicle_comparison") && (
              <Link
                to="/comparar"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.9125rem",
                  fontWeight: 600,
                  color:
                    location.pathname === "/comparar" || compareItems.length > 0
                      ? "var(--vm-brand-accent)"
                      : "var(--vm-text-secondary)",
                }}
              >
                <Scale size={15} aria-hidden="true" />
                Comparador{compareItems.length > 0 ? ` (${compareItems.length})` : ""}
              </Link>
            )}

            <Link
              to="/ayuda"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                fontSize: "0.875rem",
                fontWeight: 500,
                color: location.pathname === "/ayuda" ? "var(--vm-brand-accent)" : "var(--vm-text-muted)",
              }}
            >
              <HelpCircle size={14} aria-hidden="true" />
              Ayuda
            </Link>
          </nav>

          {/* Acciones de cuenta y CTA destacado Publicar vehículo */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {vis.allow_user_theme_toggle && (
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                aria-label={
                  currentTheme === "dark"
                    ? "Cambiar a variante bosque profundo"
                    : "Cambiar a variante negro absoluto"
                }
                style={{ paddingInline: "10px" }}
                onClick={() => setUserThemeOverride(currentTheme === "dark" ? "light" : "dark")}
              >
                {currentTheme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
              </button>
            )}

            {user ? (
              <>
                {canAccessAdmin && (
                  <Link
                    to="/panel-admin"
                    className="vm-btn vm-btn-secondary vm-hide-mobile"
                    style={{ paddingInline: "12px", whiteSpace: "nowrap" }}
                  >
                    <Shield size={16} aria-hidden="true" />
                    <span>Administración</span>
                  </Link>
                )}
                <Link
                  to="/mi-cuenta"
                  className="vm-btn vm-btn-secondary vm-hide-mobile"
                  aria-label="Centro de control de cuenta"
                  style={{ paddingInline: "12px", whiteSpace: "nowrap" }}
                >
                  <User size={16} aria-hidden="true" />
                  <span>{user.full_name.split(" ")[0]}</span>
                </Link>
                <Link
                  to="/mi-cuenta?tab=publicar"
                  className="vm-btn vm-btn-primary vm-hide-mobile"
                  style={{ whiteSpace: "nowrap" }}
                >
                  <PlusCircle size={16} aria-hidden="true" />
                  <span>Publicar vehículo</span>
                </Link>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-hide-mobile"
                  aria-label="Cerrar sesión"
                  onClick={async () => {
                    await logout();
                    navigate("/");
                  }}
                >
                  <LogOut size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <Link to="/acceso" className="vm-btn vm-btn-ghost vm-hide-mobile" style={{ whiteSpace: "nowrap" }}>
                  <User size={16} aria-hidden="true" />
                  <span>Acceso a cuenta</span>
                </Link>
                <Link to="/acceso" className="vm-btn vm-btn-primary vm-hide-mobile" style={{ whiteSpace: "nowrap" }}>
                  <PlusCircle size={16} aria-hidden="true" />
                  <span>Publicar vehículo</span>
                </Link>
              </>
            )}

            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-mobile-toggle"
              aria-label={mobileMenuOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              style={{ paddingInline: "10px" }}
            >
              {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Panel de navegación móvil impecable */}
        {mobileMenuOpen && (
          <div
            role="region"
            aria-label="Menú móvil"
            style={{
              background: "linear-gradient(180deg, #090D0A 0%, #050706 100%)",
              borderTop: "1px solid var(--vm-border-subtle)",
              padding: "16px 20px 24px",
            }}
          >
            <div style={{ display: "grid", gap: "8px", marginBottom: "16px" }}>
              {[
                { label: "Vehículos disponibles", href: "/catalogo" },
                { label: "Comprar coches", href: "/catalogo?category=coches" },
                { label: "Comprar motocicletas", href: "/catalogo?category=motos" },
                { label: "Vender mi vehículo", href: publishHref },
                { label: "Favoritos guardados", href: favoritesHref },
                {
                  label: `Comparador técnico${compareItems.length > 0 ? ` (${compareItems.length})` : ""}`,
                  href: "/comparar",
                },
                { label: "Guía práctica de uso", href: "/ayuda" },
              ].map((mItem) => (
                <Link
                  key={mItem.href + mItem.label}
                  to={mItem.href}
                  style={{
                    padding: "11px 14px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "rgba(16, 61, 43, 0.2)",
                    border: "1px solid var(--vm-border-subtle)",
                    fontWeight: 600,
                    fontSize: "0.9375rem",
                    color: "var(--vm-text-primary)",
                  }}
                >
                  {mItem.label}
                </Link>
              ))}
            </div>

            <div style={{ display: "grid", gap: "10px" }}>
              {user ? (
                <>
                  <Link to="/mi-cuenta" className="vm-btn vm-btn-secondary" style={{ width: "100%" }}>
                    Centro de control ({user.full_name.split(" ")[0]})
                  </Link>
                  {canAccessAdmin && (
                    <Link to="/panel-admin" className="vm-btn vm-btn-secondary" style={{ width: "100%" }}>
                      Consola de Administración
                    </Link>
                  )}
                  <Link to="/mi-cuenta?tab=publicar" className="vm-btn vm-btn-primary" style={{ width: "100%" }}>
                    Publicar vehículo
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/acceso" className="vm-btn vm-btn-secondary" style={{ width: "100%" }}>
                    Acceso a cuenta
                  </Link>
                  <Link to="/acceso" className="vm-btn vm-btn-primary" style={{ width: "100%" }}>
                    Publicar vehículo
                  </Link>
                </>
              )}
            </div>
          </div>
        )}

        <style>{`
          .vm-mobile-toggle { display: none; }
          @media (max-width: 1020px) {
            .vm-desktop-nav { display: none !important; }
            .vm-hide-mobile { display: none !important; }
            .vm-mobile-toggle { display: inline-flex !important; }
          }
        `}</style>
      </header>
    </>
  );
};
