import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Shield } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";

interface StatusRibbonPayload {
  functional: {
    platform_mode: string;
    read_only: boolean;
    maintenance_active: boolean;
    published_listings: number;
    draft_listings: number;
    pending_requests: number;
    active_users: number;
    sanctioned_users: number;
    open_reports: number;
    unread_inquiries?: number;
    pending_appointments?: number;
    unread_notifications?: number;
    unread_total?: number;
    has_unpublished_draft?: boolean;
  };
}

/**
 * Barra superior negra inspirada en XenForo, visible exclusivamente para el rol Administrador.
 * Toda la tipografía e información contextual se presenta en gris sobrio de alto contraste;
 * los elementos sin leer o pendientes de revisión muestran un cuadradito rojo (> 0) o gris (0),
 * manteniendo a la derecha el botón independiente de Administración (caja roja transparente + texto blanco).
 */
export const AdminStatusRibbon: React.FC = () => {
  const { user } = useAuth();
  const { uiLabel } = usePlatform();
  const location = useLocation();
  const [statusData, setStatusData] = useState<StatusRibbonPayload | null>(null);

  const isAdmin = Boolean(user && user.role_slug === "admin");

  useEffect(() => {
    if (!isAdmin) {
      setStatusData(null);
      return;
    }
    let cancelled = false;
    apiRequest<StatusRibbonPayload>("/api/v1/admin/status-ribbon/", { bypassCache: true })
      .then((res) => {
        if (!cancelled && res && res.functional) {
          setStatusData(res);
        }
      })
      .catch(() => {
        // Silencioso si la sesión requiere completar verificación MFA
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, location.pathname]);

  if (!isAdmin) {
    return null;
  }

  const fn = statusData?.functional;
  const adminLabel = uiLabel("nav_admin", "Administración") || "Administración";
  const inAdminPanel = location.pathname.startsWith("/panel-admin");

  const pendingCount = fn?.pending_requests ?? 0;
  const reportsCount = fn?.open_reports ?? 0;
  const unreadTotal =
    typeof fn?.unread_total === "number"
      ? fn.unread_total
      : (fn?.unread_inquiries ?? 0) + (fn?.unread_notifications ?? 0);
  const pendingApptsCount = fn?.pending_appointments ?? 0;

  return (
    <div
      data-testid="xenforo-admin-status-ribbon"
      role="region"
      aria-label="Estado funcional de la plataforma y acceso de administración"
      className="vm-admin-ribbon-bar vm-admin-ribbon-inner"
      style={{
        width: "100%",
        backgroundColor: "#000000",
        color: "#9CA3AF",
        borderBottom: "1px solid #1C2026",
        fontSize: "0.78rem",
        lineHeight: 1.4,
      }}
    >
      {/* Bloque funcional en gris sobrio alineado a la izquierda: primero cuadraditos por revisar / sin leer */}
      <div
        data-testid="xenforo-admin-functional-info"
        role="group"
        aria-label="Resumen operativo de plataforma"
        tabIndex={0}
        className="vm-admin-ribbon-metrics"
      >
        {fn && (
          <>
            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-label">Solicitudes</span>{" "}
              <span
                data-testid="admin-sq-pending-requests"
                data-unread={pendingCount > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${pendingCount > 0 ? "is-unread" : "is-clear"}`}
              >
                {pendingCount}
              </span>{" "}
              <span className="vm-admin-ribbon-muted">pendientes</span>
            </span>

            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-label">Avisos</span>{" "}
              <span
                data-testid="admin-sq-open-reports"
                data-unread={reportsCount > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${reportsCount > 0 ? "is-unread" : "is-clear"}`}
              >
                {reportsCount}
              </span>
            </span>

            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-label">Sin leer</span>{" "}
              <span
                data-testid="admin-sq-unread-items"
                data-unread={unreadTotal > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${unreadTotal > 0 ? "is-unread" : "is-clear"}`}
              >
                {unreadTotal}
              </span>
            </span>

            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-label">Citas</span>{" "}
              <span
                data-testid="admin-sq-pending-appointments"
                data-unread={pendingApptsCount > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${pendingApptsCount > 0 ? "is-unread" : "is-clear"}`}
              >
                {pendingApptsCount}
              </span>
            </span>

            <span aria-hidden="true" className="vm-admin-ribbon-sep" />
          </>
        )}

        <span className="vm-admin-ribbon-item">
          <span aria-hidden="true" className="vm-admin-ribbon-dot" />
          <span className="vm-admin-ribbon-label">Estado:</span>{" "}
          <span className="vm-admin-ribbon-value">{fn?.platform_mode ?? "Operativa"}</span>
        </span>

        {fn && (
          <>
            <span aria-hidden="true" className="vm-admin-ribbon-sep" />

            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-label">Inventario:</span>{" "}
              <span className="vm-admin-ribbon-value">{fn.published_listings} publicados</span>
              <span className="vm-admin-ribbon-muted"> · {fn.draft_listings} borradores</span>
            </span>

            <span aria-hidden="true" className="vm-admin-ribbon-sep" />

            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-label">Usuarios:</span>{" "}
              <span className="vm-admin-ribbon-value">{fn.active_users} activos</span>
              {fn.sanctioned_users > 0 && (
                <span className="vm-admin-ribbon-muted"> · {fn.sanctioned_users} sancionados</span>
              )}
            </span>
          </>
        )}
      </div>

      {/* Botón independiente de Administrador: siempre caja roja transparente con texto e icono blancos */}
      <Link
        to="/panel-admin"
        data-testid="admin-independent-btn"
        aria-current={inAdminPanel ? "page" : undefined}
        className="vm-admin-independent-btn"
        style={{
          marginLeft: "auto",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "6px",
          minHeight: "30px",
          padding: "4px 13px",
          borderRadius: "6px",
          backgroundColor: inAdminPanel ? "rgba(220, 38, 38, 0.44)" : "rgba(220, 38, 38, 0.30)",
          border: inAdminPanel
            ? "1px solid rgba(252, 165, 165, 0.92)"
            : "1px solid rgba(248, 113, 113, 0.68)",
          color: "#FFFFFF",
          fontSize: "0.78rem",
          fontWeight: 600,
          lineHeight: 1.2,
          textDecoration: "none",
          whiteSpace: "nowrap",
          flexShrink: 0,
        }}
      >
        <Shield size={14} aria-hidden="true" style={{ color: "#FFFFFF", flexShrink: 0 }} />
        <span style={{ color: "#FFFFFF" }}>{adminLabel}</span>
      </Link>
    </div>
  );
};
