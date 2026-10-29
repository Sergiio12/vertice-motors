import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";

interface AnalyticsOverviewPayload {
  inventory: {
    total: number;
    published: number;
    pendingModeration: number;
    sold: number;
    avgPublishedPriceEur: number;
    publishedPortfolioValueEur: number;
    byCategory: { slug: string; name: string; published_count: number }[];
  };
  inquiries: {
    total: number;
    new: number;
    answered: number;
    activeSavedSearchAlerts: number;
  };
  outbox: {
    pending: number;
    delivered: number;
    dead_letter: number;
  };
  activeSessions: number;
  auditIntegrity: {
    valid: boolean;
    checked_count: number;
    broken_at_id: number | null;
    head_hash: string;
  };
}

export const AdminAnalyticsTab: React.FC = () => {
  const { formatPrice } = usePlatform();
  const [data, setData] = useState<AnalyticsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [verifyingChain, setVerifyingChain] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<AnalyticsOverviewPayload>("/api/v1/admin/analytics/overview/");
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : "No se pudieron recuperar los indicadores operativos."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleReverifyAuditChain = async () => {
    setVerifyingChain(true);
    try {
      const auditIntegrity = await apiRequest<AnalyticsOverviewPayload["auditIntegrity"]>(
        "/api/v1/admin/audit-logs/verify-integrity/"
      );
      setData((prev) => (prev ? { ...prev, auditIntegrity } : prev));
    } finally {
      setVerifyingChain(false);
    }
  };

  if (loading) {
    return <div className="vm-panel">Calculando telemetría operativa e integridad de auditoría...</div>;
  }

  if (error || !data) {
    return (
      <div className="vm-alert vm-alert-error" role="alert">
        {error || "Sin datos disponibles."}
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
        <section className="vm-panel">
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>Vehículos publicados</div>
          <div className="vm-mono" style={{ fontSize: "1.8rem", fontWeight: 700, marginTop: "6px" }}>
            {data.inventory.published} <span style={{ fontSize: "0.95rem", fontWeight: 400 }}>/ {data.inventory.total}</span>
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "6px" }}>
            En cola de moderación: <strong className="vm-mono">{data.inventory.pendingModeration}</strong>
          </div>
        </section>

        <section className="vm-panel">
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>Valor cartera publicada</div>
          <div
            className="vm-mono"
            style={{ fontSize: "1.65rem", fontWeight: 700, color: "var(--vm-accent-ink)", marginTop: "6px" }}
          >
            {formatPrice(data.inventory.publishedPortfolioValueEur)}
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "6px" }}>
            Ticket medio: <strong className="vm-mono">{formatPrice(data.inventory.avgPublishedPriceEur)}</strong>
          </div>
        </section>

        <section className="vm-panel">
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>Demanda y alertas activas</div>
          <div className="vm-mono" style={{ fontSize: "1.8rem", fontWeight: 700, marginTop: "6px" }}>
            {data.inquiries.total}
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "6px" }}>
            Respondidas: <strong className="vm-mono">{data.inquiries.answered}</strong> · Alertas:{" "}
            <strong className="vm-mono">{data.inquiries.activeSavedSearchAlerts}</strong>
          </div>
        </section>

        <section className="vm-panel">
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>Cola asíncrona Outbox</div>
          <div className="vm-mono" style={{ fontSize: "1.8rem", fontWeight: 700, marginTop: "6px" }}>
            {data.outbox.pending} <span style={{ fontSize: "0.95rem", fontWeight: 400 }}>pendientes</span>
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "6px" }}>
            Entregados: <strong className="vm-mono">{data.outbox.delivered}</strong> · Fallidos:{" "}
            <strong className="vm-mono">{data.outbox.dead_letter}</strong>
          </div>
        </section>
      </div>

      <section className="vm-panel">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldCheck size={18} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>
                {data.auditIntegrity.valid
                  ? "Cadena criptográfica íntegra (SHA-256)"
                  : "Alerta crítica: alteración detectada en auditoría"}
              </h2>
            </div>
            <p style={{ margin: "6px 0 0", fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
              Eventos verificados: <strong className="vm-mono">{data.auditIntegrity.checked_count}</strong> · Sesiones
              activas: <strong className="vm-mono">{data.activeSessions}</strong> · Hash cabecera:{" "}
              <code className="vm-mono">{data.auditIntegrity.head_hash.slice(0, 16)}</code>
            </p>
          </div>

          <button
            type="button"
            disabled={verifyingChain}
            onClick={() => void handleReverifyAuditChain()}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{verifyingChain ? "Verificando..." : "Reverificar cadena SHA-256"}</span>
          </button>
        </div>
      </section>

      <section className="vm-panel">
        <h2 style={{ marginTop: 0, fontSize: "1.2rem" }}>Distribución de inventario por categoría</h2>
        <div style={{ display: "grid", gap: "10px", marginTop: "12px" }}>
          {data.inventory.byCategory.map((cat) => (
            <div
              key={cat.slug}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingBottom: "8px",
                borderBottom: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <strong>{cat.name}</strong>
                <span className="vm-badge">Categoría activa</span>
              </div>
              <span className="vm-mono" style={{ fontWeight: 600 }}>
                {cat.published_count} unidades publicadas
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
