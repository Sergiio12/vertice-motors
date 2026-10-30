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
 * y sitúa el botón de Administrador en el extremo derecho.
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

  return (
    <div
      data-testid="xenforo-admin-status-ribbon"
      role="region"
      aria-label="Estado funcional de la plataforma y acceso de administración"
      style={{
        width: "100%",
        backgroundColor: "#000000",
        color: "#D8E4DD",
        borderBottom: "1px solid rgba(53, 200, 121, 0.28)",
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

      {/* Botón de Administrador situado en el extremo derecho del header negro */}
      <Link
        to="/panel-admin"
        className="vm-admin-ribbon-btn"
        style={{
          marginLeft: "auto",
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          minHeight: "30px",
          padding: "4px 12px",
          borderRadius: "var(--vm-radius-sm)",
          backgroundColor:
            location.pathname.startsWith("/panel-admin")
              ? "rgba(53, 200, 121, 0.22)"
              : "rgba(16, 61, 43, 0.65)",
          border: "1px solid rgba(53, 200, 121, 0.48)",
          color: "#EDF3EF",
          fontSize: "0.78rem",
          fontWeight: 600,
          textDecoration: "none",
          whiteSpace: "nowrap",
        }}
      >
        <Shield size={14} aria-hidden="true" style={{ color: "#35C879" }} />
        <span>{adminLabel}</span>
      </Link>
    </div>
  );
};
