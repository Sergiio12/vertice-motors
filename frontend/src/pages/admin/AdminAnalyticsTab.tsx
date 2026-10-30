import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiRequest } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import { useAuth } from "../../context/AuthContext";

interface AnalyticsOverview {
  inventory: {
    total: number;
    published: number;
    pendingModeration: number;
    sold: number;
    avgPublishedPriceEur: number;
    publishedPortfolioValueEur: number;
    byCategory: Array<{ name: string; published_count: number; share_pct?: number; bar_width_pct?: number }>;
  };
  inquiries: {
    total: number;
    new: number;
    answered: number;
    responseRatePct: number;
    activeSavedSearchAlerts: number;
  };
  appointments: {
    total: number;
    pending: number;
    confirmed: number;
    completed?: number;
  };
  community: {
    activeBuyers: number;
    activeSellers: number;
    openAbuseReports: number;
    resolvedAbuseReports: number;
  };
}

export const AdminAnalyticsTab: React.FC = () => {
  const { formatPrice } = usePlatform();
  const { hasPerm } = useAuth();
  const [, setSearchParams] = useSearchParams();
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [auditVerify, setAuditVerify] = useState<{
    valid: boolean;
    checked_count: number;
    head_hash: string;
    broken_at_id?: number;
  } | null>(null);
  const [verifyingAudit, setVerifyingAudit] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsOverview>("/api/v1/admin/analytics/overview/");
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleVerifyAuditIntegrity = async () => {
    setVerifyingAudit(true);
    try {
      const res = await apiRequest<{
        valid: boolean;
        checked_count: number;
        head_hash: string;
        broken_at_id?: number;
      }>("/api/v1/admin/audit-logs/verify-integrity/");
      setAuditVerify(res);
    } catch {
      setAuditVerify(null);
    } finally {
      setVerifyingAudit(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (loading) {
    return <div className="vm-panel">Cargando resumen comercial de la tienda...</div>;
  }

  if (!data) {
    return (
      <div className="vm-panel" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <span>No se pudo cargar el resumen comercial en este momento.</span>
        <button type="button" className="vm-btn vm-btn-secondary vm-btn-sm" onClick={() => void loadOverview()}>
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "var(--vm-space-4)",
        }}
      >
        <div className="vm-panel">
          <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
            Vehículos en escaparate
          </span>
          <div style={{ fontSize: "2rem", fontWeight: 700, margin: "6px 0" }}>
            {data.inventory.published}{" "}
            <span style={{ fontSize: "1rem", color: "var(--vm-text-secondary)", fontWeight: 500 }}>
              de {data.inventory.total} registrados
            </span>
          </div>
          <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
            Pendientes de revisión: <strong>{data.inventory.pendingModeration}</strong> · Vendidos:{" "}
            <strong>{data.inventory.sold}</strong>
          </div>
        </div>

        <div className="vm-panel">
          <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
            Valor del stock publicado
          </span>
          <div
            className="vm-mono"
            style={{ fontSize: "1.75rem", fontWeight: 700, margin: "6px 0", color: "var(--vm-accent-ink)" }}
          >
            {formatPrice(data.inventory.publishedPortfolioValueEur)}
          </div>
          <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
            Precio medio de venta:{" "}
            <strong className="vm-mono">{formatPrice(data.inventory.avgPublishedPriceEur)}</strong>
          </div>
        </div>

        <div className="vm-panel">
          <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
            Consultas de interesados
          </span>
          <div style={{ fontSize: "2rem", fontWeight: 700, margin: "6px 0" }}>
            {data.inquiries.total}
          </div>
          <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
            Atendidas: <strong>{data.inquiries.answered}</strong> ({data.inquiries.responseRatePct} %) · Alertas
            activas: <strong>{data.inquiries.activeSavedSearchAlerts}</strong>
          </div>
        </div>

        <div className="vm-panel">
          <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
            Visitas y citas concertadas
          </span>
          <div style={{ fontSize: "2rem", fontWeight: 700, margin: "6px 0" }}>
            {data.appointments.total}{" "}
            <span style={{ fontSize: "1rem", color: "var(--vm-text-secondary)", fontWeight: 500 }}>
              citas solicitadas
            </span>
          </div>
          <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
            Confirmadas: <strong>{data.appointments.confirmed}</strong> · Por confirmar:{" "}
            <strong>{data.appointments.pending}</strong>
          </div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: "var(--vm-space-4)",
        }}
      >
        <section className="vm-panel">
          <h2 style={{ marginTop: 0, marginBottom: "14px", fontSize: "1.125rem" }}>
            Distribución comercial por categoría
          </h2>
          <div style={{ display: "grid", gap: "14px" }}>
            {data.inventory.byCategory.map((cat) => {
              const pct = cat.share_pct ?? 0;
              return (
                <div key={cat.name} style={{ display: "grid", gap: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{cat.name}</strong>
                    <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                      <strong>{cat.published_count}</strong> vehículos ({pct} %)
                    </span>
                  </div>
                  <div
                    style={{
                      height: "8px",
                      borderRadius: "999px",
                      background: "var(--vm-bg-elevated)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${cat.bar_width_pct ?? (pct > 0 ? pct : 4)}%`,
                        height: "100%",
                        background: "var(--vm-brand-accent)",
                        borderRadius: "999px",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="vm-panel" style={{ display: "grid", gap: "12px", alignContent: "start" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Atención y convivencia diaria</h2>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="vm-btn vm-btn-secondary vm-btn-sm"
            >
              Actualizar cifras
            </button>
          </div>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
            Comunidad activa con <strong>{data.community.activeBuyers}</strong> compradores registrados y{" "}
            <strong>{data.community.activeSellers}</strong> vendedores activos.
          </p>
          <div
            style={{
              display: "grid",
              gap: "8px",
              paddingTop: "8px",
              borderTop: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span>
                Anuncios esperando revisión: <strong>{data.inventory.pendingModeration}</strong>
              </span>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => setSearchParams({ tab: "moderation" })}
              >
                Ir a revisión
              </button>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span>
                Avisos de usuarios por atender: <strong>{data.community.openAbuseReports}</strong>
              </span>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => setSearchParams({ tab: "reports" })}
              >
                Revisar avisos
              </button>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span>
                Consultas nuevas pendientes de respuesta: <strong>{data.inquiries.new}</strong>
              </span>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => setSearchParams({ tab: "security" })}
              >
                Ver protección
              </button>
            </div>
            {hasPerm("security.manage_critical") && (
              <div
                style={{
                  display: "grid",
                  gap: "6px",
                  paddingTop: "8px",
                  borderTop: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.86rem" }}>Registro inmutable de actividad administrativa</span>
                  <button
                    type="button"
                    disabled={verifyingAudit}
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => void handleVerifyAuditIntegrity()}
                  >
                    {verifyingAudit ? "Verificando..." : "Comprobar integridad de auditoría"}
                  </button>
                </div>
                {auditVerify && (
                  <div
                    role="status"
                    style={{
                      fontSize: "0.8rem",
                      color: auditVerify.valid ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
                    }}
                  >
                    {auditVerify.valid
                      ? `Cadena íntegra verificada (${auditVerify.checked_count} registros comprobados)`
                      : `Alerta: discrepancia detectada en el registro #${auditVerify.broken_at_id ?? "?"}`}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
