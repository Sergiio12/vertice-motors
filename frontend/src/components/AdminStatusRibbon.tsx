import React, { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Shield } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

interface FunctionalStatusData {
  platform_mode: string;
  read_only: boolean;
  maintenance_active: boolean;
  published_listings: number;
  draft_listings: number;
  pending_requests: number;
  pending_valuations?: number;
  active_users: number;
  sanctioned_users: number;
  open_reports: number;
  unread_inquiries?: number;
  pending_inquiries?: number;
  pending_appointments?: number;
  unread_notifications?: number;
  unread_total?: number;
}

/**
 * Barra superior negra (#000000) exclusiva para el rol Administrador:
 * - Tipografía e información 100 % en tono gris sobrio de alto contraste WCAG AA.
 * - Muestra exclusivamente colas útiles pendientes de revisar o sin leer con
 *   cuadradito numérico rojo (> 0) o gris (0), alineadas al borde izquierdo real.
 * - Botón «Administración» completamente independiente (caja roja transparente + texto blanco)
 *   fijo en el extremo derecho real de la ventana.
 */
let adminWorkspaceChunkPrefetched = false;
function prefetchAdminWorkspaceChunk(): void {
  if (adminWorkspaceChunkPrefetched) return;
  adminWorkspaceChunkPrefetched = true;
  void import("../pages/admin/AdminWorkspacePage").catch(() => {
    adminWorkspaceChunkPrefetched = false;
  });
}

export const AdminStatusRibbon: React.FC<{ simpleMode?: boolean }> = ({ simpleMode = false }) => {
  const { user, mfaSatisfied } = useAuth();
  const location = useLocation();
  const [data, setData] = useState<FunctionalStatusData | null>(null);

  const isAdminSession = Boolean(user && user.role_slug === "admin" && mfaSatisfied);

  const fetchRibbonStatus = useCallback(
    (forceFresh = false) => {
      if (!isAdminSession) {
        setData(null);
        return;
      }
      apiRequest<{ functional: FunctionalStatusData }>(
        "/api/v1/admin/status-ribbon/",
        forceFresh ? { bypassCache: true } : undefined
      )
        .then((res) => {
          if (res?.functional) setData(res.functional);
        })
        .catch(() => {
          // Silencioso si expira la sesión
        });
    },
    [isAdminSession]
  );

  useEffect(() => {
    fetchRibbonStatus(false);
  }, [fetchRibbonStatus, location.pathname, location.search]);

  useEffect(() => {
    if (!isAdminSession || typeof window === "undefined") return;
    const onRefresh = () => fetchRibbonStatus(true);
    window.addEventListener("vm:admin-ribbon-refresh", onRefresh);
    return () => window.removeEventListener("vm:admin-ribbon-refresh", onRefresh);
  }, [isAdminSession, fetchRibbonStatus]);

  if (!isAdminSession) {
    return null;
  }

  const fn = data;
  const pendingAds = fn?.pending_requests ?? 0;
  const pendingValuations = fn?.pending_valuations ?? 0;
  const openReports = fn?.open_reports ?? 0;
  const unreadInquiries = fn?.unread_inquiries ?? fn?.unread_total ?? 0;
  const pendingInquiries = fn?.pending_inquiries ?? unreadInquiries;
  const sanctionedUsers = fn?.sanctioned_users ?? 0;
  const pendingAppts = fn?.pending_appointments ?? 0;

  return (
    <div
      data-testid="xenforo-admin-status-ribbon"
      role="region"
      aria-label={
        simpleMode
          ? "Resumen y acceso al panel de administración"
          : "Colas pendientes de revisión y acceso de administración"
      }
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
      {/* Información exclusivamente útil y accionable alineada al extremo izquierdo */}
      <div
        data-testid="xenforo-admin-functional-info"
        role="group"
        aria-label={simpleMode ? "Resumen de elementos pendientes" : "Elementos por revisar y sin leer"}
        tabIndex={0}
        className="vm-admin-ribbon-metrics"
      >
        {simpleMode ? (
          <>
            <Link
              to="/panel-admin?tab=inquiries"
              onPointerEnter={prefetchAdminWorkspaceChunk}
              onFocus={prefetchAdminWorkspaceChunk}
              className="vm-admin-ribbon-item vm-admin-ribbon-link"
            >
              <span className="vm-admin-ribbon-label">Solicitudes pendientes</span>{" "}
              <span
                data-testid="admin-sq-pending-requests"
                data-unread={pendingAds > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${pendingAds > 0 ? "is-unread" : "is-clear"}`}
              >
                {pendingAds}
              </span>
            </Link>

            <span aria-hidden="true" className="vm-admin-ribbon-sep" />

            <Link
              to="/panel-admin?tab=inquiries"
              onPointerEnter={prefetchAdminWorkspaceChunk}
              onFocus={prefetchAdminWorkspaceChunk}
              className="vm-admin-ribbon-item vm-admin-ribbon-link"
            >
              <span className="vm-admin-ribbon-label">Consultas pendientes</span>{" "}
              <span
                data-testid="admin-sq-pending-inquiries"
                data-unread={pendingInquiries > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${pendingInquiries > 0 ? "is-unread" : "is-clear"}`}
              >
                {pendingInquiries}
              </span>
            </Link>

            <span aria-hidden="true" className="vm-admin-ribbon-sep" />

            <Link
              to="/panel-admin?tab=users"
              onPointerEnter={prefetchAdminWorkspaceChunk}
              onFocus={prefetchAdminWorkspaceChunk}
              className="vm-admin-ribbon-item vm-admin-ribbon-link"
            >
              <span className="vm-admin-ribbon-label">Cuentas suspendidas</span>{" "}
              <span
                data-testid="admin-sq-sanctioned-users"
                data-unread={sanctionedUsers > 0 ? "true" : "false"}
                className={`vm-admin-sq-badge ${sanctionedUsers > 0 ? "is-unread" : "is-clear"}`}
              >
                {sanctionedUsers}
              </span>
            </Link>
          </>
        ) : (
          <>
        <Link
          to="/panel-admin?tab=moderation&status=pending_moderation"
          onPointerEnter={prefetchAdminWorkspaceChunk}
          onFocus={prefetchAdminWorkspaceChunk}
          className="vm-admin-ribbon-item vm-admin-ribbon-link"
        >
          <span className="vm-admin-ribbon-label">Anuncios por revisar</span>{" "}
          <span
            data-testid="admin-sq-pending-requests"
            data-unread={pendingAds > 0 ? "true" : "false"}
            className={`vm-admin-sq-badge ${pendingAds > 0 ? "is-unread" : "is-clear"}`}
          >
            {pendingAds}
          </span>
        </Link>

        <span aria-hidden="true" className="vm-admin-ribbon-sep" />

        <Link
          to="/panel-admin?tab=valuations&status=pending"
          onPointerEnter={prefetchAdminWorkspaceChunk}
          onFocus={prefetchAdminWorkspaceChunk}
          className="vm-admin-ribbon-item vm-admin-ribbon-link"
        >
          <span className="vm-admin-ribbon-label">Tasaciones por revisar</span>{" "}
          <span
            data-testid="admin-sq-pending-valuations"
            data-unread={pendingValuations > 0 ? "true" : "false"}
            className={`vm-admin-sq-badge ${pendingValuations > 0 ? "is-unread" : "is-clear"}`}
          >
            {pendingValuations}
          </span>
        </Link>

        <span aria-hidden="true" className="vm-admin-ribbon-sep" />

        <Link
          to="/panel-admin?tab=reports&status=open"
          onPointerEnter={prefetchAdminWorkspaceChunk}
          onFocus={prefetchAdminWorkspaceChunk}
          className="vm-admin-ribbon-item vm-admin-ribbon-link"
        >
          <span className="vm-admin-ribbon-label">Reportes por revisar</span>{" "}
          <span
            data-testid="admin-sq-open-reports"
            data-unread={openReports > 0 ? "true" : "false"}
            className={`vm-admin-sq-badge ${openReports > 0 ? "is-unread" : "is-clear"}`}
          >
            {openReports}
          </span>
        </Link>

        <span aria-hidden="true" className="vm-admin-ribbon-sep" />

        <Link
          to="/panel-admin?tab=analytics&inbox=inquiries"
          onPointerEnter={prefetchAdminWorkspaceChunk}
          onFocus={prefetchAdminWorkspaceChunk}
          className="vm-admin-ribbon-item vm-admin-ribbon-link"
        >
          <span className="vm-admin-ribbon-label">Consultas sin leer</span>{" "}
          <span
            data-testid="admin-sq-unread-items"
            data-unread={unreadInquiries > 0 ? "true" : "false"}
            className={`vm-admin-sq-badge ${unreadInquiries > 0 ? "is-unread" : "is-clear"}`}
          >
            {unreadInquiries}
          </span>
        </Link>

        <span aria-hidden="true" className="vm-admin-ribbon-sep" />

        <Link
          to="/panel-admin?tab=analytics&inbox=appointments"
          onPointerEnter={prefetchAdminWorkspaceChunk}
          onFocus={prefetchAdminWorkspaceChunk}
          className="vm-admin-ribbon-item vm-admin-ribbon-link"
        >
          <span className="vm-admin-ribbon-label">Citas por confirmar</span>{" "}
          <span
            data-testid="admin-sq-pending-appointments"
            data-unread={pendingAppts > 0 ? "true" : "false"}
            className={`vm-admin-sq-badge ${pendingAppts > 0 ? "is-unread" : "is-clear"}`}
          >
            {pendingAppts}
          </span>
        </Link>

        {(fn?.maintenance_active || fn?.read_only) && (
          <>
            <span aria-hidden="true" className="vm-admin-ribbon-sep" />
            <span className="vm-admin-ribbon-item">
              <span className="vm-admin-ribbon-value">{fn.platform_mode}</span>
            </span>
          </>
        )}
          </>
        )}
      </div>

      {/* Botón independiente fijo en el extremo derecho: caja roja transparente + texto blanco */}
      <Link
        to="/panel-admin"
        onPointerEnter={prefetchAdminWorkspaceChunk}
        onFocus={prefetchAdminWorkspaceChunk}
        data-testid="admin-independent-btn"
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
          backgroundColor: "rgba(220, 38, 38, 0.30)",
          border: "1px solid rgba(248, 113, 113, 0.68)",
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
        <span style={{ color: "#FFFFFF" }}>
          {simpleMode ? "Panel de administración" : "Administración"}
        </span>
      </Link>
    </div>
  );
};
