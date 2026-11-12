import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Search } from "lucide-react";
import { ApiRequestError, apiRequest } from "../../api/client";
import type { AdminReportsSummary } from "../../types/domain";

interface AbuseReportItem {
  public_id: string;
  listing_title: string;
  listing_slug: string;
  listing_status: string;
  listing_status_label?: string;
  reporter_identifier: string;
  reason: string;
  reason_label?: string;
  severity_tier?: "high" | "standard";
  severity_label_es?: string;
  open_reports_on_listing?: number;
  details: string;
  status: string;
  status_label?: string;
  resolution_notes: string;
  resolved_at: string | null;
  created_at: string;
}

const LISTING_STATUS_ES: Record<string, string> = {
  draft: "Borrador",
  pending_moderation: "Pendiente de revisión",
  published: "Publicado",
  paused: "Pausado",
  sold: "Vendido",
  rejected: "Devuelto para corrección",
  withdrawn: "Retirado",
};

const REPORT_REASON_ES: Record<string, string> = {
  precio_enganoso: "Precio o condiciones engañosas",
  kilometraje_manipulado: "Inconsistencia de kilometraje o historial",
  suplantacion: "Suplantación o fotografías ajenas",
  datos_incorrectos: "Datos erróneos del vehículo",
  fraud_suspected: "Sospecha de condiciones irregulares",
  otro: "Otra incidencia comunicada",
};

const REPORT_STATUS_ES: Record<string, string> = {
  open: "Pendiente de revisión",
  upheld: "Confirmado y aplicado",
  dismissed: "Desestimado",
};

interface AdminReportsTabProps {
  initialStatusFilter?: string;
  onOpenCountChange: (count: number) => void;
  onFeedback: (fb: { ok: boolean; text: string }) => void;
  onDownloadCsv: (filename: string, headers: string[], rows: string[][]) => void;
}

export const AdminReportsTab: React.FC<AdminReportsTabProps> = ({
  initialStatusFilter = "",
  onOpenCountChange,
  onFeedback,
  onDownloadCsv,
}) => {
  const [abuseReports, setAbuseReports] = useState<AbuseReportItem[]>([]);
  const [abuseReportsSummary, setAbuseReportsSummary] = useState<AdminReportsSummary | null>(null);
  const [reportFilter, setReportFilter] = useState<string>(initialStatusFilter);
  const [reportSearch, setReportSearch] = useState<string>("");
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [bulkResolvingReports, setBulkResolvingReports] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  useEffect(() => {
    if (initialStatusFilter) {
      setReportFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  const loadAbuseReports = useCallback(async () => {
    try {
      const res = await apiRequest<{ results: AbuseReportItem[]; summary?: AdminReportsSummary }>(
        "/api/v1/admin/moderation/reports/",
        { bypassCache: true }
      );
      const list = res?.results ?? [];
      setAbuseReports(list);
      setAbuseReportsSummary(res?.summary ?? null);
      const openIds = new Set(list.filter((r) => r.status === "open").map((r) => r.public_id));
      setSelectedReportIds((prev) => prev.filter((id) => openIds.has(id)));
      onOpenCountChange(openIds.size);
    } catch (err) {
      onFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudieron cargar los avisos de usuarios.",
      });
    } finally {
      setHasLoadedOnce(true);
    }
  }, [onFeedback, onOpenCountChange]);

  useEffect(() => {
    void loadAbuseReports();
  }, [loadAbuseReports]);

  const filteredAbuseReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return abuseReports.filter((r) => {
      if (reportFilter === "open" && r.status !== "open") return false;
      if (reportFilter === "resolved" && r.status === "open") return false;
      if (reportFilter === "high" && r.severity_tier !== "high") return false;
      if (!q) return true;
      const reasonText = (r.reason_label ?? REPORT_REASON_ES[r.reason] ?? r.reason).toLowerCase();
      return (
        (r.listing_title ?? "").toLowerCase().includes(q) ||
        (r.details ?? "").toLowerCase().includes(q) ||
        (r.reporter_identifier ?? "").toLowerCase().includes(q) ||
        reasonText.includes(q)
      );
    });
  }, [abuseReports, reportFilter, reportSearch]);

  return (
    <section style={{ display: "grid", gap: "var(--vm-space-4)", minWidth: 0, maxWidth: "100%" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
          minWidth: 0,
        }}
      >
        <h2 style={{ margin: 0, minWidth: 0 }}>
          Avisos e incidencias comunicados por usuarios ({filteredAbuseReports.length})
        </h2>
        <div
          className="vm-pill-rail"
          tabIndex={0}
          role="region"
          aria-label="Filtros de avisos e incidencias"
          style={{ minWidth: 0, maxWidth: "100%" }}
        >
          {[
            ["", "Todos"],
            ["open", "Pendientes"],
            ["high", "Prioridad alta"],
            ["resolved", "Resueltos"],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              style={{ flexShrink: 0, whiteSpace: "nowrap" }}
              className={`vm-btn vm-btn-sm ${reportFilter === val ? "vm-btn-primary" : "vm-btn-ghost"}`}
              onClick={() => setReportFilter(val)}
            >
              {label}
            </button>
          ))}
          {filteredAbuseReports.length > 0 && (
            <button
              type="button"
              style={{ flexShrink: 0, whiteSpace: "nowrap" }}
              className="vm-btn vm-btn-secondary vm-btn-sm"
              onClick={() =>
                onDownloadCsv(
                  "avisos-incidencias.csv",
                  ["Anuncio", "Motivo", "Estado", "Comunicado por", "Detalle", "Resolución"],
                  filteredAbuseReports.map((r) => [
                    r.listing_title,
                    r.reason_label ?? REPORT_REASON_ES[r.reason] ?? r.reason,
                    r.status_label ?? REPORT_STATUS_ES[r.status] ?? r.status,
                    r.reporter_identifier,
                    r.details,
                    r.resolution_notes ?? "",
                  ])
                )
              }
            >
              <Download size={14} aria-hidden="true" /> Exportar avisos CSV
            </button>
          )}
        </div>
      </div>

      {abuseReportsSummary && (
        <div
          data-testid="vm-admin-reports-triage-strip"
          className="vm-panel"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "12px",
            padding: "14px 16px",
            borderColor: "var(--vm-border-emerald)",
          }}
        >
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
              Avisos abiertos
            </div>
            <strong className="vm-mono" style={{ fontSize: "1.2rem" }}>
              {abuseReportsSummary.open_count}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
              Prioridad alta
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "2px" }}>
              <strong
                className="vm-mono"
                style={{
                  fontSize: "1.2rem",
                  color:
                    (abuseReportsSummary.high_priority_open_count ?? 0) > 0
                      ? "var(--vm-status-danger)"
                      : "var(--vm-text-primary)",
                }}
              >
                {abuseReportsSummary.high_priority_open_count ?? 0}
              </strong>
              {(abuseReportsSummary.high_priority_open_count ?? 0) > 0 && reportFilter !== "high" && (
                <button
                  type="button"
                  data-testid="btn-filter-high-priority-reports"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  style={{ minHeight: "28px", padding: "3px 10px", fontSize: "0.75rem" }}
                  onClick={() => setReportFilter("high")}
                >
                  Ver urgentes
                </button>
              )}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
              Anuncios en cuarentena
            </div>
            <strong className="vm-mono" style={{ fontSize: "1.2rem", color: "var(--vm-brand-accent)" }}>
              {abuseReportsSummary.quarantined_listings_count ?? 0}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
              Umbral auto-cuarentena
            </div>
            <strong className="vm-mono" style={{ fontSize: "1.2rem" }}>
              {abuseReportsSummary.auto_quarantine_threshold ?? 3} avisos
            </strong>
          </div>
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 260px", minWidth: 0 }}>
          <Search
            size={15}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: "12px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--vm-text-secondary)",
            }}
          />
          <input
            type="search"
            aria-label="Filtrar avisos e incidencias"
            className="vm-input"
            style={{ paddingLeft: "36px" }}
            placeholder="Buscar por título del vehículo, motivo, detalle o correo..."
            value={reportSearch}
            onChange={(e) => setReportSearch(e.target.value)}
          />
        </div>
        {reportSearch && (
          <button
            type="button"
            className="vm-btn vm-btn-ghost vm-btn-sm"
            onClick={() => setReportSearch("")}
          >
            Limpiar búsqueda
          </button>
        )}
      </div>

      {(() => {
        const openFilteredIds = filteredAbuseReports
          .filter((r) => r.status === "open")
          .map((r) => r.public_id);
        if (openFilteredIds.length === 0) return null;
        const allSelected =
          openFilteredIds.length > 0 &&
          openFilteredIds.every((id) => selectedReportIds.includes(id));

        const handleBulkResolve = async (
          nextStatus: "dismissed" | "upheld",
          listingAction?: "withdraw" | "draft"
        ) => {
          if (selectedReportIds.length === 0) return;
          setBulkResolvingReports(true);
          try {
            const res = await apiRequest<{ resolved_count: number; listings_updated_count: number }>(
              "/api/v1/admin/moderation/reports/bulk-resolve/",
              {
                method: "POST",
                body: {
                  public_ids: selectedReportIds,
                  status: nextStatus,
                  ...(listingAction ? { listing_action: listingAction } : {}),
                  resolution_notes:
                    nextStatus === "dismissed"
                      ? "Desestimados en lote tras comprobación sin anomalías."
                      : "Incidencia confirmada en revisión por lote.",
                },
              }
            );
            setSelectedReportIds([]);
            await loadAbuseReports();
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
            }
            onFeedback({
              ok: true,
              text:
                nextStatus === "dismissed"
                  ? `${res.resolved_count} avisos desestimados en lote.`
                  : `${res.resolved_count} avisos confirmados y ${res.listings_updated_count} anuncios retirados.`,
            });
          } catch (err) {
            onFeedback({
              ok: false,
              text:
                err instanceof ApiRequestError
                  ? err.message
                  : "No se pudo completar la resolución en lote.",
            });
          } finally {
            setBulkResolvingReports(false);
          }
        };

        return (
          <div
            className="vm-panel"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              padding: "10px 14px",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                data-testid="btn-select-open-reports"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() =>
                  setSelectedReportIds(allSelected ? [] : openFilteredIds)
                }
              >
                {allSelected
                  ? "Deseleccionar todos"
                  : `Seleccionar pendientes (${openFilteredIds.length})`}
              </button>
              {selectedReportIds.length > 0 && (
                <span className="vm-mono" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                  {selectedReportIds.length} seleccionados
                </span>
              )}
            </div>

            {selectedReportIds.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  data-testid="btn-bulk-dismiss-reports"
                  disabled={bulkResolvingReports}
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  onClick={() => void handleBulkResolve("dismissed")}
                >
                  Desestimar seleccionados ({selectedReportIds.length})
                </button>
                <button
                  type="button"
                  data-testid="btn-bulk-uphold-reports"
                  disabled={bulkResolvingReports}
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={() => void handleBulkResolve("upheld", "withdraw")}
                >
                  Confirmar y retirar anuncios ({selectedReportIds.length})
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {!hasLoadedOnce ? (
        <div
          className="vm-skeleton"
          role="status"
          aria-live="polite"
          style={{ height: "140px", borderRadius: "var(--vm-radius-md)" }}
        />
      ) : filteredAbuseReports.length === 0 ? (
        <div className="vm-panel">No existen avisos ni incidencias en esta vista.</div>
      ) : (
        filteredAbuseReports.map((rep) => (
          <div key={rep.public_id} className="vm-panel" style={{ display: "grid", gap: "10px", minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", alignItems: "center" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                {rep.status === "open" && (
                  <input
                    type="checkbox"
                    aria-label={`Seleccionar aviso de ${rep.listing_title}`}
                    checked={selectedReportIds.includes(rep.public_id)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelectedReportIds((prev) =>
                        checked
                          ? [...prev, rep.public_id]
                          : prev.filter((id) => id !== rep.public_id)
                      );
                    }}
                    style={{ width: "18px", height: "18px", accentColor: "var(--vm-brand-accent)", cursor: "pointer" }}
                  />
                )}
                <strong>{rep.listing_title}</strong> ·{" "}
                <span>{rep.reason_label ?? REPORT_REASON_ES[rep.reason] ?? "Incidencia reportada"}</span>
                {rep.listing_slug && (
                  <Link
                    to={`/vehiculo/${rep.listing_slug}`}
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.78rem" }}
                  >
                    Ver anuncio afectado
                  </Link>
                )}
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {rep.severity_label_es && (
                  <span className={`vm-badge ${rep.severity_tier === "high" ? "vm-badge-sold" : ""}`}>
                    {rep.severity_label_es}
                  </span>
                )}
                {typeof rep.open_reports_on_listing === "number" && rep.open_reports_on_listing > 1 && (
                  <span className="vm-badge vm-mono">{rep.open_reports_on_listing} avisos abiertos</span>
                )}
                <span className="vm-badge">
                  {rep.listing_status_label ?? LISTING_STATUS_ES[rep.listing_status] ?? "En revisión"}
                </span>
                <span className="vm-badge vm-badge-accent">
                  {rep.status_label ?? REPORT_STATUS_ES[rep.status] ?? "Pendiente"}
                </span>
              </div>
            </div>
            <p style={{ margin: 0 }}>{rep.details}</p>
            <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
              Comunicado por: <strong>{rep.reporter_identifier}</strong>
              {rep.status !== "open" && rep.resolution_notes
                ? ` · Resolución: ${rep.resolution_notes}`
                : ""}
            </div>

            {rep.status === "open" && (
              <div style={{ display: "grid", gap: "8px", marginTop: "4px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                  <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                    Notas rápidas:
                  </span>
                  {[
                    "Incidencia verificada y corregida",
                    "Anuncio retirado cautelarmente por incumplimiento",
                    "Comprobado sin anomalías aparentes",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.76rem" }}
                      onClick={() => setReportNotes({ ...reportNotes, [rep.public_id]: preset })}
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <input
                    type="text"
                    aria-label={`Nota de resolución para aviso ${rep.public_id}`}
                    placeholder="Explicación de la decisión adoptada..."
                    className="vm-input"
                    style={{ flex: 1, minWidth: "220px" }}
                    value={reportNotes[rep.public_id] ?? ""}
                    onChange={(e) => setReportNotes({ ...reportNotes, [rep.public_id]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="vm-btn vm-btn-primary vm-btn-sm"
                    onClick={async () => {
                      await apiRequest(`/api/v1/admin/moderation/reports/${rep.public_id}/`, {
                        method: "PATCH",
                        body: { status: "upheld", resolution_notes: reportNotes[rep.public_id] ?? "" },
                      });
                      await loadAbuseReports();
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                      }
                      onFeedback({ ok: true, text: "Incidencia confirmada y gestionada." });
                    }}
                  >
                    Confirmar incidencia
                  </button>
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={async () => {
                      await apiRequest(`/api/v1/admin/moderation/reports/${rep.public_id}/`, {
                        method: "PATCH",
                        body: {
                          status: "upheld",
                          listing_action: "withdraw",
                          resolution_notes: reportNotes[rep.public_id] ?? "",
                        },
                      });
                      await loadAbuseReports();
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                      }
                      onFeedback({
                        ok: true,
                        text: "Incidencia confirmada y anuncio retirado cautelarmente del escaparate.",
                      });
                    }}
                  >
                    Confirmar y retirar anuncio
                  </button>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={async () => {
                      await apiRequest(`/api/v1/admin/moderation/reports/${rep.public_id}/`, {
                        method: "PATCH",
                        body: { status: "dismissed", resolution_notes: reportNotes[rep.public_id] ?? "" },
                      });
                      await loadAbuseReports();
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                      }
                      onFeedback({ ok: true, text: "Aviso desestimado tras comprobación." });
                    }}
                  >
                    Desestimar
                  </button>
                </div>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
};
