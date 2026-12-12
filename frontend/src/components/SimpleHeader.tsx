import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import { useToast } from "../context/ToastContext";

export const SimpleHeader: React.FC = () => {
  const { config } = usePlatform();
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const vis = config.sections.visual_identity;
  const requireLogin = config.sections.modules_features?.require_login === true;
  const isAuthPage = location.pathname === "/acceso";

  return (
    <header className="vm-simple-header">
      <div className="vm-container vm-simple-header-inner">
        <Link to="/" className="vm-simple-brand" aria-label={vis.brand_name || "Inicio"}>
          {vis.logo_primary_url ? (
            <img src={vis.logo_primary_url} alt={vis.brand_name || "Logo"} style={{ height: "32px", width: "auto" }} />
          ) : (
            <span aria-hidden="true" className="vm-brand-emblem">
              {vis.brand_monogram || "VM"}
            </span>
          )}
          <span className="vm-simple-brand-name">{vis.brand_name || "VÉRTICE Motors"}</span>
        </Link>

        {(!requireLogin || user) && (
          <nav className="vm-simple-nav" aria-label="Navegación principal">
            <Link to="/catalogo" aria-current={location.pathname === "/catalogo" ? "page" : undefined}>
              Catálogo
            </Link>
            <a href="#contacto">Contacto</a>
          </nav>
        )}

        <div className="vm-simple-actions">
          {user ? (
            <>
              <Link to="/mi-cuenta" className="vm-btn vm-btn-ghost vm-btn-sm">
                Mi cuenta
              </Link>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={async () => {
                  await logout();
                  notify("Sesión cerrada.", "info");
                }}
              >
                Salir
              </button>
            </>
          ) : (
            !isAuthPage && (
              <Link to="/acceso" className="vm-btn vm-btn-secondary vm-btn-sm">
                Acceso
              </Link>
            )
          )}
        </div>
      </div>
    </header>
  );
};
