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
    has_unpublished_draft?: boolean;
  };
}

/**
 * Barra superior negra inspirada en XenForo, visible exclusivamente para el rol Administrador.
 * Muestra únicamente información funcional desplazada a la izquierda (sin detalles técnicos)
 * y sitúa a la derecha el botón independiente de Administración (siempre caja roja transparente con texto blanco).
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

  return (
    <div
      data-testid="xenforo-admin-status-ribbon"
      role="region"
      aria-label="Estado funcional de la plataforma y acceso de administración"
      style={{
        width: "100%",
        backgroundColor: "#000000",
        color: "#D8E4DD",
        borderBottom: "1px solid rgba(255, 255, 255, 0.12)",
        fontSize: "0.78rem",
        lineHeight: 1.4,
        padding: "6px 20px",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px 20px",
      }}
    >
      {/* Bloque funcional alineado al extremo izquierdo, sin ningún detalle técnico */}
      <div
        data-testid="xenforo-admin-functional-info"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: "6px 16px",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            color: fn?.maintenance_active ? "#E5B24A" : "#35C879",
            fontWeight: 700,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "999px",
              backgroundColor: fn?.maintenance_active ? "#E5B24A" : "#35C879",
            }}
          />
          Estado: {fn?.platform_mode ?? "Operativa"}
        </span>

        {fn && (
          <>
            <span>
              Inventario: <strong style={{ color: "#EDF3EF" }}>{fn.published_listings} publicados</strong> ·{" "}
              {fn.draft_listings} borradores
            </span>
            <span>
              Solicitudes:{" "}
              <strong style={{ color: fn.pending_requests > 0 ? "#E5B24A" : "#EDF3EF" }}>
                {fn.pending_requests} pendientes
              </strong>
            </span>
            <span>
              Usuarios: <strong style={{ color: "#EDF3EF" }}>{fn.active_users} activos</strong>
              {fn.sanctioned_users > 0 ? ` · ${fn.sanctioned_users} sancionados` : ""}
            </span>
            {fn.open_reports > 0 && (
              <span>
                Avisos: <strong style={{ color: "#E5B24A" }}>{fn.open_reports} abiertos</strong>
              </span>
            )}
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
        }}
      >
        <Shield size={14} aria-hidden="true" style={{ color: "#FFFFFF", flexShrink: 0 }} />
        <span style={{ color: "#FFFFFF" }}>{adminLabel}</span>
      </Link>
    </div>
  );
};
