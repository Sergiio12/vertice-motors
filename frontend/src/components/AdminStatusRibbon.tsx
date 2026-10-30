import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

interface StatusRibbonPayload {
  technical: {
    django_version: string;
    drf_version: string;
    python_version: string;
    db_engine: string;
    db_latency_ms: number;
    cache_status: string;
    crypto_channel: string;
    audit_chain_valid: boolean;
    audit_events_count: number;
    config_version: number;
    has_unpublished_draft: boolean;
  };
  functional: {
    platform_mode: string;
    read_only: boolean;
    maintenance_active: boolean;
    published_listings: number;
    draft_listings: number;
    pending_requests: number;
    active_users: number;
    sanctioned_users: number;
    active_sessions: number;
    open_reports: number;
  };
}

/**
 * Cinta negra superior inspirada en XenForo, visible exclusivamente para el rol Administrador.
 * Estricto cumplimiento: 100 % informativa (técnica y funcional), sin botones, accesos rápidos ni enlaces.
 */
export const AdminStatusRibbon: React.FC = () => {
  const { user } = useAuth();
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
        if (!cancelled && res && res.technical && res.functional) {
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

  if (!isAdmin || !statusData) {
    return null;
  }

  const { technical: tech, functional: fn } = statusData;

  return (
    <div
      data-testid="xenforo-admin-status-ribbon"
      role="status"
      aria-label="Estado técnico y funcional del sistema para administración"
      style={{
        backgroundColor: "#000000",
        color: "#D8E4DD",
        borderBottom: "1px solid rgba(53, 200, 121, 0.28)",
        fontSize: "0.75rem",
        lineHeight: 1.45,
        padding: "6px 16px",
      }}
    >
      <div
        className="vm-container"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px 18px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px 14px",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              color: "#35C879",
              fontWeight: 700,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: "7px",
                height: "7px",
                borderRadius: "999px",
                backgroundColor: fn.maintenance_active ? "#E5B24A" : "#35C879",
              }}
            />
            Estado: {fn.platform_mode}
          </span>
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
        </div>

        <div
          className="vm-mono"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px 14px",
            color: "#A3ADA6",
            fontSize: "0.75rem",
          }}
        >
          <span>Django {tech.django_version} · DRF {tech.drf_version}</span>
          <span>
            {tech.db_engine} {tech.db_latency_ms} ms
          </span>
          <span>{tech.crypto_channel}</span>
          <span style={{ color: tech.audit_chain_valid ? "#35C879" : "#E86A6A" }}>
            SHA-256 {tech.audit_chain_valid ? "íntegro" : "alerta"}
          </span>
          <span>
            Config v{tech.config_version}
            {tech.has_unpublished_draft ? " (borrador)" : ""}
          </span>
        </div>
      </div>
    </div>
  );
};
