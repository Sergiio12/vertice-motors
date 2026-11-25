import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, Download, RefreshCw, ShieldCheck } from "lucide-react";
import { apiRequest } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import { useAuth } from "../../context/AuthContext";

interface PriorityQueueItem {
  public_id: string;
  title: string;
  slug: string;
  price_eur: number;
  city: string;
  seller_name: string;
  created_at: string;
}

interface RecentActivityItem {
  id: number;
  actor_identifier: string;
  actor_role_label?: string;
  domain_label?: string;
  action_label?: string;
  outcome: string;
  outcome_label?: string;
  summary: string;
  created_at: string;
}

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
  catalogHealth?: {
    featuredPublished: number;
    listingsWithoutPhotos: number;
    activeBrands: number;
    dynamicAttributes: number;
  };
  marketMix?: {
    ecoAndZeroPublished: number;
    ecoAndZeroSharePct: number;
    byFuelType: Array<{
      fuel_type: string;
      label: string;
      published_count: number;
      share_pct: number;
      bar_width_pct: number;
    }>;
    topInquiredListing?: {
      title: string;
      slug: string;
      inquiries_count: number;
    } | null;
  };
  priorityQueue?: PriorityQueueItem[];
  recentActivity?: RecentActivityItem[];
}

interface AdminInquirySummaryRow {
  id: number;
  listing_title: string;
  listing_slug: string;
  sender_name: string;
  topic: string;
  status: string;
  status_label: string;
  created_at: string;
}

interface AdminAppointmentSummaryRow {
  public_id: string;
  listing_title: string;
  listing_slug: string;
  requester_name: string;
  appointment_kind_label: string;
  scheduled_for: string;
  status: string;
  status_label: string;
  created_at: string;
}

export const AdminAnalyticsTab: React.FC = () => {
  const { formatPrice } = usePlatform();
  const { hasPerm } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const inboxParam = searchParams.get("inbox");
  const inboxHandledRef = useRef<string>("");
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [commOpen, setCommOpen] = useState(
    () => inboxParam === "inquiries" || inboxParam === "appointments"
  );
  const [commLoading, setCommLoading] = useState(false);
  const [communications, setCommunications] = useState<{
    inquiries: AdminInquirySummaryRow[];
    appointments: AdminAppointmentSummaryRow[];
  } | null>(null);
  const [auditVerify, setAuditVerify] = useState<{
    valid: boolean;
    checked_count: number;
    head_hash: string;
    broken_at_id?: number;
  } | null>(null);
  const [verifyingAudit, setVerifyingAudit] = useState(false);

  const loadOverview = useCallback(async (includeCommunications = false) => {
    setLoading(true);
    try {
      const res = await apiRequest<
        AnalyticsOverview & {
          communications?: {
            inquiries: AdminInquirySummaryRow[];
            appointments: AdminAppointmentSummaryRow[];
          };
        }>(
        includeCommunications
          ? "/api/v1/admin/analytics/overview/?include_communications=1"
          : "/api/v1/admin/analytics/overview/"
      );
      setData(res);
      if (res?.communications) {
        // La bandeja comercial llega dentro del resumen: el enlace directo se resuelve en 1 petición.
        const bundled = {
          inquiries: res.communications.inquiries ?? [],
          appointments: res.communications.appointments ?? [],
        };
        setCommunications(bundled);
        return bundled;
      }
      return null;
    } catch {
      setData(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCommunicationsInbox = useCallback(async () => {
    setCommLoading(true);
    try {
      const res = await apiRequest<{
        inquiries: AdminInquirySummaryRow[];
        appointments: AdminAppointmentSummaryRow[];
      }>("/api/v1/admin/operations/communications/");
      setCommunications({
        inquiries: res?.inquiries ?? [],
        appointments: res?.appointments ?? [],
      });
    } catch {
      setCommunications({ inquiries: [], appointments: [] });
    } finally {
      setCommLoading(false);
    }
  }, []);

  // Enlace directo desde el ribbon estando ya dentro del panel: 1 sola petición con la bandeja embebida.
  useEffect(() => {
    const wantsInbox = inboxParam === "inquiries" || inboxParam === "appointments";
    if (!wantsInbox || inboxHandledRef.current === inboxParam) return;
    inboxHandledRef.current = inboxParam ?? "";
    setCommOpen(true);
    if (communications) return;
    void loadOverview(true).then((bundled) => {
      if (!bundled) void loadCommunicationsInbox();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxParam]);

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

  const handleToggleCommunicationsInbox = async () => {
    if (commOpen) {
      setCommOpen(false);
      return;
    }
    setCommOpen(true);
    if (!communications) {
      await loadCommunicationsInbox();
    }
  };

  const handleUpdateAppointment = async (
    publicId: string,
    status: "confirmed" | "completed" | "cancelled"
  ) => {
    const res = await apiRequest<{ status: string; status_label: string }>(
      `/api/v1/admin/operations/appointments/${publicId}/`,
      {
        method: "PATCH",
        body: { status },
      }
    );
    setCommunications((prev) =>
      prev
        ? {
            ...prev,
            appointments: prev.appointments.map((a) =>
              a.public_id === publicId ? { ...a, status: res.status, status_label: res.status_label } : a
            ),
          }
        : prev
    );
    void loadOverview();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
    }
  };

  const handleUpdateInquiry = async (id: number, status: "read" | "answered" | "archived") => {
    const res = await apiRequest<{ status: string; status_label: string }>(
      `/api/v1/admin/operations/inquiries/${id}/`,
      {
        method: "PATCH",
        body: { status },
      }
    );
    setCommunications((prev) =>
      prev
        ? {
            ...prev,
            inquiries: prev.inquiries.map((inq) =>
              inq.id === id ? { ...inq, status: res.status, status_label: res.status_label } : inq
            ),
          }
        : prev
    );
    void loadOverview();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
    }
  };

  const handleBulkAnswerInquiries = async () => {
    setCommLoading(true);
    try {
      await apiRequest("/api/v1/admin/operations/inquiries/bulk-answer/", {
        method: "POST",
        body: {},
      });
      await loadCommunicationsInbox();
    } catch {
      // Silencioso: la bandeja conserva su estado real
    } finally {
      setCommLoading(false);
    }
  };

  const handleBulkConfirmAppointments = async () => {
    setCommLoading(true);
    try {
      await apiRequest("/api/v1/admin/operations/appointments/bulk-confirm/", {
        method: "POST",
        body: {},
      });
      await loadCommunicationsInbox();
    } catch {
      // Silencioso: la bandeja conserva su estado real
    } finally {
      setCommLoading(false);
    }
  };

  const handleExportCommunicationsCsv = () => {
    if (!communications) return;
    const esc = (raw: string) => {
      const trimmed = raw.trimStart();
      const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      ["Tipo", "Solicitante", "Vehículo", "Motivo o modalidad", "Estado", "Fecha"].map(esc).join(","),
      ...communications.inquiries.map((inq) =>
        [
          "Consulta comercial",
          inq.sender_name,
          inq.listing_title,
          inq.topic,
          inq.status_label,
          inq.created_at,
        ]
          .map((c) => esc(String(c ?? "")))
          .join(",")
      ),
      ...communications.appointments.map((appt) =>
        [
          "Cita de visita",
          appt.requester_name,
          appt.listing_title,
          appt.appointment_kind_label,
          appt.status_label,
          appt.scheduled_for,
        ]
          .map((c) => esc(String(c ?? "")))
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bandeja-comercial-consultas-citas.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const wantsInbox = inboxParam === "inquiries" || inboxParam === "appointments";
    if (wantsInbox) {
      setCommOpen(true);
      inboxHandledRef.current = inboxParam ?? "";
    }
    // 1 sola petición: resumen ejecutivo (+ bandeja comercial cuando el enlace directo la abre).
    void loadOverview(wantsInbox).then((bundled) => {
      if (!wantsInbox) return;
      if (bundled) {
        setCommLoading(false);
        return;
      }
      // Red de seguridad si el backend aún no embebe la bandeja.
      void loadCommunicationsInbox();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadOverview]);

  if (loading) {
    return <div className="vm-panel">Cargando resumen comercial de la tienda...</div>;
  }

  if (!data) {
    return (
      <div
        className="vm-panel"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <span>No se pudo cargar el resumen comercial en este momento.</span>
        <button
          type="button"
          className="vm-btn vm-btn-secondary vm-btn-sm"
          onClick={() => void loadOverview()}
        >
          Reintentar
        </button>
      </div>
    );
  }

  const priorityQueue = data.priorityQueue ?? [];
  const recentActivity = data.recentActivity ?? [];

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
      <div className="vm-admin-kpi-grid vm-stagger-grid">
        <div className="vm-admin-kpi-card">
          <span className="vm-admin-kpi-label">Vehículos en escaparate</span>
          <div className="vm-admin-kpi-value vm-mono">
            {data.inventory.published}{" "}
            <span style={{ fontSize: "0.95rem", color: "var(--vm-text-secondary)", fontWeight: 500 }}>
              de {data.inventory.total} registrados
            </span>
          </div>
          <div className="vm-admin-kpi-meta">
            Pendientes de revisión: <strong>{data.inventory.pendingModeration}</strong> · Vendidos:{" "}
            <strong>{data.inventory.sold}</strong>
          </div>
        </div>

        <div className="vm-admin-kpi-card">
          <span className="vm-admin-kpi-label">Valor del stock publicado</span>
          <div className="vm-admin-kpi-value vm-mono" style={{ color: "var(--vm-accent-ink)" }}>
            {formatPrice(data.inventory.publishedPortfolioValueEur)}
          </div>
          <div className="vm-admin-kpi-meta">
            Precio medio de venta:{" "}
            <strong className="vm-mono">{formatPrice(data.inventory.avgPublishedPriceEur)}</strong>
          </div>
        </div>

        <div className="vm-admin-kpi-card">
          <span className="vm-admin-kpi-label">Consultas de interesados</span>
          <div className="vm-admin-kpi-value vm-mono">{data.inquiries.total}</div>
          <div className="vm-admin-kpi-meta">
            Atendidas: <strong>{data.inquiries.answered}</strong> ({data.inquiries.responseRatePct} %) · Alertas
            activas: <strong>{data.inquiries.activeSavedSearchAlerts}</strong>
          </div>
        </div>

        <div className="vm-admin-kpi-card">
          <span className="vm-admin-kpi-label">Visitas y citas concertadas</span>
          <div className="vm-admin-kpi-value vm-mono">
            {data.appointments.total}{" "}
            <span style={{ fontSize: "0.95rem", color: "var(--vm-text-secondary)", fontWeight: 500 }}>
              citas solicitadas
            </span>
          </div>
          <div className="vm-admin-kpi-meta">
            Confirmadas: <strong>{data.appointments.confirmed}</strong> · Por confirmar:{" "}
            <strong>{data.appointments.pending}</strong>
          </div>
        </div>
      </div>

      {data.catalogHealth && (
        <section className="vm-panel" style={{ display: "grid", gap: "12px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Salud del catálogo y calidad de fichas</h2>
            {hasPerm("catalog.manage_schema") && (
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => setSearchParams({ tab: "schema" })}
              >
                <span>Gestionar marcas y características</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="vm-admin-health-strip">
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Destacados en portada</div>
              <strong className="vm-mono" style={{ fontSize: "1.35rem" }}>
                {data.catalogHealth.featuredPublished}
              </strong>
            </div>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                Publicados sin fotografías
              </div>
              <strong
                className="vm-mono"
                style={{
                  fontSize: "1.35rem",
                  color:
                    data.catalogHealth.listingsWithoutPhotos > 0
                      ? "var(--vm-status-warning, var(--vm-text-primary))"
                      : "var(--vm-accent-ink)",
                }}
              >
                {data.catalogHealth.listingsWithoutPhotos}
              </strong>
            </div>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Marcas activas</div>
              <strong className="vm-mono" style={{ fontSize: "1.35rem" }}>
                {data.catalogHealth.activeBrands}
              </strong>
            </div>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                Características activas
              </div>
              <strong className="vm-mono" style={{ fontSize: "1.35rem" }}>
                {data.catalogHealth.dynamicAttributes}
              </strong>
            </div>
          </div>
        </section>
      )}

      {data.marketMix && (
        <section
          data-testid="vm-admin-market-mix"
          className="vm-panel vm-surface-enter"
          style={{ display: "grid", gap: "12px", minWidth: 0 }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
                Mix energético y tracción comercial en escaparate
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                Reparto real por motorización y peso de etiquetas ambientales ECO / 0 Emisiones.
              </p>
            </div>
            <span className="vm-badge vm-badge-accent">
              {data.marketMix.ecoAndZeroSharePct} % ECO / 0 ({data.marketMix.ecoAndZeroPublished} uds.)
            </span>
          </div>

          {data.marketMix.byFuelType.length > 0 && (
            <div style={{ display: "grid", gap: "8px" }}>
              {data.marketMix.byFuelType.map((row) => (
                <div key={row.fuel_type} style={{ display: "grid", gap: "4px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "0.82rem",
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{row.label}</span>
                    <span className="vm-mono" style={{ color: "var(--vm-text-secondary)" }}>
                      {row.published_count} ({row.share_pct} %)
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    style={{
                      height: "6px",
                      borderRadius: "999px",
                      backgroundColor: "var(--vm-bg-elevated)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        backgroundColor: "var(--vm-brand-accent)",
                        transform: `scaleX(${Math.max(0.06, Math.min(1, row.bar_width_pct / 100))})`,
                        transformOrigin: "left",
                        transition: "transform 280ms var(--vm-ease-out)",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.marketMix.topInquiredListing && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
              }}
            >
              <div style={{ fontSize: "0.84rem" }}>
                <span style={{ color: "var(--vm-text-secondary)" }}>Unidad con mayor interés: </span>
                <strong>{data.marketMix.topInquiredListing.title}</strong>{" "}
                <span className="vm-mono" style={{ color: "var(--vm-brand-accent)" }}>
                  ({data.marketMix.topInquiredListing.inquiries_count} consultas)
                </span>
              </div>
              <Link
                to={`/vehiculo/${data.marketMix.topInquiredListing.slug}`}
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                <span>Ver ficha pública</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>
      )}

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
                    <span className="vm-mono" style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                      <strong>{cat.published_count}</strong> vehículos ({pct} %)
                    </span>
                  </div>
                  <div className="vm-readiness-track">
                    <div
                      className="vm-readiness-fill"
                      style={{
                        transform: `scaleX(${Math.min(1, Math.max(0.04, (cat.bar_width_pct ?? (pct > 0 ? pct : 4)) / 100))})`,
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
              <RefreshCw size={14} aria-hidden="true" />
              <span>Actualizar cifras</span>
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
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => void handleToggleCommunicationsInbox()}
              >
                {commOpen ? "Ocultar bandeja comercial" : "Consultar bandeja comercial"}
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
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: "0.86rem" }}>Registro inmutable de actividad administrativa</span>
                  <button
                    type="button"
                    disabled={verifyingAudit}
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => void handleVerifyAuditIntegrity()}
                  >
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>
                      {verifyingAudit ? "Verificando..." : "Comprobar integridad de auditoría"}
                    </span>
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

      {(priorityQueue.length > 0 || recentActivity.length > 0) && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "var(--vm-space-4)",
          }}
        >
          <section className="vm-panel" style={{ display: "grid", gap: "12px", alignContent: "start" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Cola prioritaria pendiente de revisión</h2>
              <button
                type="button"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => setSearchParams({ tab: "moderation" })}
              >
                Abrir cola completa
              </button>
            </div>
            {priorityQueue.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                <CheckCircle2
                  size={15}
                  aria-hidden="true"
                  style={{ verticalAlign: "text-bottom", marginRight: "6px", color: "var(--vm-brand-accent)" }}
                />
                No hay anuncios esperando revisión editorial en este momento.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "8px" }}>
                {priorityQueue.map((item) => (
                  <div
                    key={item.public_id}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      background: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{item.title}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                        <Clock size={12} aria-hidden="true" style={{ verticalAlign: "middle", marginRight: "4px" }} />
                        {item.seller_name} · {item.city} ·{" "}
                        <strong className="vm-mono" style={{ color: "var(--vm-accent-ink)" }}>
                          {formatPrice(item.price_eur)}
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={() => setSearchParams({ tab: "moderation" })}
                    >
                      Revisar ficha
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="vm-panel" style={{ display: "grid", gap: "12px", alignContent: "start" }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Pulso reciente de actividad</h2>
            {recentActivity.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                Sin eventos administrativos recientes registrados.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "8px" }}>
                {recentActivity.map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      background: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "4px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                      }}
                    >
                      <strong style={{ fontSize: "0.85rem" }}>
                        {ev.action_label ?? "Operación administrativa"}
                      </strong>
                      <span
                        className={`vm-badge ${ev.outcome === "success" ? "vm-badge-accent" : "vm-badge-sold"}`}
                      >
                        {ev.outcome_label ?? (ev.outcome === "success" ? "Completado" : "No permitido")}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>{ev.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {commOpen && (
        <section className="vm-panel" style={{ display: "grid", gap: "14px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Bandeja comercial de consultas y citas</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                Seguimiento reciente de solicitudes de información y visitas concertadas en la exposición.
              </p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              {communications &&
                (communications.inquiries.length > 0 || communications.appointments.length > 0) && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={handleExportCommunicationsCsv}
                  >
                    <Download size={14} aria-hidden="true" /> Exportar bandeja CSV
                  </button>
                )}
              {(communications?.inquiries ?? []).some((inq) => inq.status === "new") && (
                <button
                  type="button"
                  data-testid="btn-bulk-answer-inquiries"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void handleBulkAnswerInquiries()}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Atender toda la bandeja (
                  {(communications?.inquiries ?? []).filter((inq) => inq.status === "new").length})
                </button>
              )}
              {(communications?.appointments ?? []).some((appt) => appt.status === "pending") && (
                <button
                  type="button"
                  data-testid="btn-bulk-confirm-appointments"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void handleBulkConfirmAppointments()}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Confirmar toda la agenda (
                  {(communications?.appointments ?? []).filter((appt) => appt.status === "pending").length})
                </button>
              )}
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => setCommOpen(false)}
              >
                Cerrar bandeja
              </button>
            </div>
          </div>

          {commLoading ? (
            <div style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
              Cargando consultas y citas registradas...
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                gap: "var(--vm-space-4)",
              }}
            >
              <div style={{ display: "grid", gap: "8px", alignContent: "start" }}>
                <strong style={{ fontSize: "0.9rem" }}>
                  Últimas consultas ({communications?.inquiries.length ?? 0})
                </strong>
                {(communications?.inquiries ?? []).length === 0 ? (
                  <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                    Sin consultas registradas recientemente.
                  </span>
                ) : (
                  (communications?.inquiries ?? []).map((inq) => (
                    <div
                      key={inq.id}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-sm)",
                        background: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "grid",
                        gap: "6px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.875rem" }}>{inq.sender_name}</strong>
                        <span className={`vm-badge ${inq.status === "new" ? "vm-badge-accent" : ""}`}>
                          {inq.status_label}
                        </span>
                      </div>
                      <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                        {inq.listing_title} · {inq.topic}
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                        <Link
                          to={`/vehiculo/${inq.listing_slug}`}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                        >
                          Ver vehículo
                        </Link>
                        {inq.status === "new" && (
                          <button
                            type="button"
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                            onClick={() => void handleUpdateInquiry(inq.id, "answered")}
                          >
                            Marcar atendida
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div style={{ display: "grid", gap: "8px", alignContent: "start" }}>
                <strong style={{ fontSize: "0.9rem" }}>
                  Próximas visitas y citas ({communications?.appointments.length ?? 0})
                </strong>
                {(communications?.appointments ?? []).length === 0 ? (
                  <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                    Sin citas registradas recientemente.
                  </span>
                ) : (
                  (communications?.appointments ?? []).map((appt) => (
                    <div
                      key={appt.public_id}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-sm)",
                        background: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "grid",
                        gap: "6px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.875rem" }}>{appt.requester_name}</strong>
                        <span className={`vm-badge ${appt.status === "confirmed" ? "vm-badge-accent" : ""}`}>
                          {appt.status_label}
                        </span>
                      </div>
                      <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                        {appt.listing_title} · {appt.appointment_kind_label}
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                        <Link
                          to={`/vehiculo/${appt.listing_slug}`}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                        >
                          Ver vehículo
                        </Link>
                        {appt.status === "pending" && (
                          <>
                            <button
                              type="button"
                              className="vm-btn vm-btn-primary vm-btn-sm"
                              style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                              onClick={() => void handleUpdateAppointment(appt.public_id, "confirmed")}
                            >
                              Confirmar cita
                            </button>
                            <button
                              type="button"
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                              onClick={() => void handleUpdateAppointment(appt.public_id, "cancelled")}
                            >
                              Cancelar cita
                            </button>
                          </>
                        )}
                        {appt.status === "confirmed" && (
                          <>
                            <button
                              type="button"
                              className="vm-btn vm-btn-primary vm-btn-sm"
                              style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                              onClick={() => void handleUpdateAppointment(appt.public_id, "completed")}
                            >
                              Marcar realizada
                            </button>
                            <button
                              type="button"
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                              onClick={() => void handleUpdateAppointment(appt.public_id, "cancelled")}
                            >
                              Cancelar cita
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
