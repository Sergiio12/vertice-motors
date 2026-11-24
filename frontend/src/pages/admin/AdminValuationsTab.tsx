import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckSquare } from "lucide-react";
import { ApiRequestError, apiRequest } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";

export interface ValuationQueueItem {
  public_id: string;
  reference_code: string;
  category_slug: string;
  brand_name: string;
  brand_slug?: string;
  model_name: string;
  year: number;
  mileage_km: number;
  power_cv: number;
  fuel_type: string;
  transmission: string;
  estimated_min_eur: number;
  estimated_ideal_eur: number;
  estimated_max_eur: number;
  requester_name: string;
  requester_email: string;
  requester_phone: string;
  notes: string;
  status: "pending" | "reviewed" | "archived";
  status_label_es: string;
  admin_appraised_eur: number | null;
  admin_notes: string;
  created_at: string;
  reviewed_at: string | null;
}

interface AdminValuationsTabProps {
  initialStatusFilter?: string;
  onPendingCountChange: (count: number) => void;
  onFeedback: (fb: { ok: boolean; text: string } | null) => void;
  onDownloadCsv: (filename: string, headers: string[], rows: string[][]) => void;
}

export const AdminValuationsTab: React.FC<AdminValuationsTabProps> = ({
  initialStatusFilter = "",
  onPendingCountChange,
  onFeedback,
  onDownloadCsv,
}) => {
  const { formatPrice, formatMileage } = usePlatform();
  const [valuationsList, setValuationsList] = useState<ValuationQueueItem[]>([]);
  const [valuationsSummary, setValuationsSummary] = useState<{
    pending_count: number;
    reviewed_count: number;
    total_count: number;
  } | null>(null);
  const [valFilterStatus, setValFilterStatus] = useState<"pending" | "reviewed" | "">(() =>
    initialStatusFilter === "pending" || initialStatusFilter === "reviewed"
      ? initialStatusFilter
      : ""
  );
  const [valSearch, setValSearch] = useState<string>("");
  const [valAmountDrafts, setValAmountDrafts] = useState<Record<string, string>>({});
  const [valNotesDrafts, setValNotesDrafts] = useState<Record<string, string>>({});
  const [bulkValuationsSaving, setBulkValuationsSaving] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  useEffect(() => {
    if (initialStatusFilter === "pending" || initialStatusFilter === "reviewed") {
      setValFilterStatus(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  const loadValuations = useCallback(async () => {
    try {
      const qs = valFilterStatus ? `?status=${encodeURIComponent(valFilterStatus)}` : "";
      const res = await apiRequest<{
        summary: { pending_count: number; reviewed_count: number; total_count: number };
        results: ValuationQueueItem[];
      }>(`/api/v1/admin/valuations/${qs}`, { bypassCache: true });
      const list = res?.results ?? [];
      setValuationsList(list);
      setValuationsSummary(res?.summary ?? null);
      const pendingCount =
        typeof res?.summary?.pending_count === "number"
          ? res.summary.pending_count
          : list.filter((v) => v.status === "pending").length;
      onPendingCountChange(pendingCount);
    } catch (err) {
      onFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudieron cargar las solicitudes de tasación.",
      });
    } finally {
      setHasLoadedOnce(true);
    }
  }, [valFilterStatus, onFeedback, onPendingCountChange]);

  useEffect(() => {
    void loadValuations();
  }, [loadValuations]);

  const filteredValuations = useMemo(() => {
    const q = valSearch.trim().toLowerCase();
    if (!q) return valuationsList;
    return valuationsList.filter(
      (v) =>
        (v.reference_code ?? "").toLowerCase().includes(q) ||
        (v.brand_name ?? "").toLowerCase().includes(q) ||
        (v.model_name ?? "").toLowerCase().includes(q) ||
        (v.requester_email ?? "").toLowerCase().includes(q) ||
        (v.requester_name ?? "").toLowerCase().includes(q)
    );
  }, [valuationsList, valSearch]);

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
          Tasaciones solicitadas por revisar ({valuationsList.length})
        </h2>
        <div
          className="vm-pill-rail"
          tabIndex={0}
          role="region"
          aria-label="Filtros de tasaciones"
          style={{ minWidth: 0, maxWidth: "100%" }}
        >
          {(
            [
              { k: "", label: "Todas" },
              { k: "pending", label: "Pendientes" },
              { k: "reviewed", label: "Revisadas" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.k || "all"}
              type="button"
              className={`vm-segment-pill ${valFilterStatus === opt.k ? "is-active" : ""}`}
              aria-pressed={valFilterStatus === opt.k}
              onClick={() => setValFilterStatus(opt.k)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {valuationsSummary && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: "12px",
          }}
        >
          <div className="vm-card" style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
              Pendientes por revisar
            </div>
            <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>
              {valuationsSummary.pending_count}
            </div>
          </div>
          <div className="vm-card" style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
              Tasaciones revisadas
            </div>
            <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>
              {valuationsSummary.reviewed_count}
            </div>
          </div>
          <div className="vm-card" style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
              Total recibidas
            </div>
            <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>
              {valuationsSummary.total_count}
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <input
          type="search"
          className="vm-input"
          aria-label="Buscar en tasaciones recibidas"
          placeholder="Filtrar por referencia, marca, modelo o correo..."
          value={valSearch}
          onChange={(e) => setValSearch(e.target.value)}
          style={{ flex: "1 1 260px", maxWidth: "460px" }}
        />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
          {(() => {
            const pendingVisibleIds = filteredValuations
              .filter((v) => v.status === "pending")
              .map((v) => v.public_id);
            if (pendingVisibleIds.length < 2) return null;
            return (
              <button
                type="button"
                data-testid="btn-bulk-confirm-optimal-valuations"
                className="vm-btn vm-btn-primary vm-btn-sm"
                disabled={bulkValuationsSaving}
                onClick={async () => {
                  onFeedback(null);
                  setBulkValuationsSaving(true);
                  try {
                    const res = await apiRequest<{ processed_count: number }>(
                      "/api/v1/admin/valuations/bulk-review/",
                      {
                        method: "POST",
                        body: {
                          public_ids: pendingVisibleIds,
                          decision: "review",
                        },
                      }
                    );
                    await loadValuations();
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                    }
                    onFeedback({
                      ok: true,
                      text: `Se han confirmado ${res?.processed_count ?? pendingVisibleIds.length} tasaciones pendientes en su punto óptimo de mercado.`,
                    });
                  } catch (err) {
                    onFeedback({
                      ok: false,
                      text:
                        err instanceof ApiRequestError
                          ? err.message
                          : "No se pudo completar la confirmación en lote de tasaciones.",
                    });
                  } finally {
                    setBulkValuationsSaving(false);
                  }
                }}
              >
                <CheckSquare size={14} aria-hidden="true" />
                <span>
                  {bulkValuationsSaving
                    ? "Confirmando..."
                    : `Confirmar pendientes en punto óptimo (${pendingVisibleIds.length})`}
                </span>
              </button>
            );
          })()}
          {filteredValuations.length > 0 && (
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() =>
                onDownloadCsv(
                  "tasaciones-vertice-motors.csv",
                  [
                    "Referencia",
                    "Estado",
                    "Marca",
                    "Modelo",
                    "Año",
                    "Kilometraje",
                    "Solicitante",
                    "Correo",
                    "Óptimo estimado EUR",
                    "Tasado admin EUR",
                  ],
                  filteredValuations.map((v) => [
                    v.reference_code,
                    v.status_label_es,
                    v.brand_name,
                    v.model_name,
                    String(v.year),
                    String(v.mileage_km),
                    v.requester_name,
                    v.requester_email,
                    String(v.estimated_ideal_eur),
                    String(v.admin_appraised_eur ?? ""),
                  ])
                )
              }
            >
              Exportar CSV
            </button>
          )}
        </div>
      </div>

      {!hasLoadedOnce ? (
        <div
          className="vm-skeleton"
          role="status"
          aria-live="polite"
          style={{ height: "160px", borderRadius: "var(--vm-radius-md)" }}
        />
      ) : filteredValuations.length === 0 ? (
        <div className="vm-card" style={{ padding: "24px", color: "var(--vm-text-secondary)" }}>
          No hay solicitudes de tasación en esta bandeja.
        </div>
      ) : (
        <div style={{ display: "grid", gap: "12px" }}>
          {filteredValuations.map((val) => {
            const draftAmt =
              valAmountDrafts[val.public_id] ??
              String(val.admin_appraised_eur ?? val.estimated_ideal_eur);
            const draftNotes = valNotesDrafts[val.public_id] ?? val.admin_notes ?? "";
            const handleDecide = async (decision: "review" | "archive") => {
              onFeedback(null);
              try {
                await apiRequest(`/api/v1/admin/valuations/${val.public_id}/review/`, {
                  method: "POST",
                  body: {
                    decision,
                    admin_appraised_eur: Number(draftAmt) || val.estimated_ideal_eur,
                    admin_notes: draftNotes,
                  },
                });
                await loadValuations();
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                }
                onFeedback({
                  ok: true,
                  text:
                    decision === "review"
                      ? `Tasación ${val.reference_code} confirmada.`
                      : `Tasación ${val.reference_code} archivada.`,
                });
              } catch (err) {
                onFeedback({
                  ok: false,
                  text:
                    err instanceof ApiRequestError
                      ? err.message
                      : "No se pudo actualizar la tasación.",
                });
              }
            };

            const handleQuickConfirmOptimal = async () => {
              onFeedback(null);
              try {
                const optimalNote =
                  draftNotes.trim() ||
                  "Valoración confirmada en el punto óptimo de mercado según referencias actuales para año, potencia y kilometraje.";
                await apiRequest(`/api/v1/admin/valuations/${val.public_id}/review/`, {
                  method: "POST",
                  body: {
                    decision: "review",
                    admin_appraised_eur: val.estimated_ideal_eur,
                    admin_notes: optimalNote,
                  },
                });
                await loadValuations();
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                }
                onFeedback({
                  ok: true,
                  text: `Tasación ${val.reference_code} confirmada en punto óptimo (${formatPrice(val.estimated_ideal_eur)}).`,
                });
              } catch (err) {
                onFeedback({
                  ok: false,
                  text:
                    err instanceof ApiRequestError
                      ? err.message
                      : "No se pudo actualizar la tasación.",
                });
              }
            };

            return (
              <article
                key={val.public_id}
                className="vm-card"
                style={{ padding: "16px", display: "grid", gap: "12px", minWidth: 0 }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <span className="vm-badge">{val.reference_code}</span>
                    <strong style={{ fontSize: "1rem" }}>
                      {val.brand_name} {val.model_name} ({val.year})
                    </strong>
                    <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                      {formatMileage(val.mileage_km)} · {val.power_cv} CV · {val.fuel_type}
                    </span>
                  </div>
                  <span className="vm-badge">{val.status_label_es}</span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "14px",
                    fontSize: "0.84rem",
                    color: "var(--vm-text-secondary)",
                  }}
                >
                  <span>
                    Solicitante:{" "}
                    <strong style={{ color: "var(--vm-text-primary)" }}>{val.requester_name}</strong>
                  </span>
                  <span>{val.requester_email}</span>
                  {val.requester_phone && <span>{val.requester_phone}</span>}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "14px",
                    fontSize: "0.84rem",
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-primary)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <span>Mínimo: <strong>{formatPrice(val.estimated_min_eur)}</strong></span>
                  <span style={{ color: "var(--vm-brand-accent)" }}>
                    Punto óptimo: <strong>{formatPrice(val.estimated_ideal_eur)}</strong>
                  </span>
                  <span>Máximo: <strong>{formatPrice(val.estimated_max_eur)}</strong></span>
                </div>

                {val.notes && (
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                    Notas del propietario: {val.notes}
                  </p>
                )}

                {val.status === "pending" && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "10px",
                      alignItems: "end",
                    }}
                  >
                    <div style={{ display: "grid", gap: "4px" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                        <label
                          htmlFor={`val-amt-${val.public_id}`}
                          style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}
                        >
                          Importe tasado (€)
                        </label>
                        <div style={{ display: "inline-flex", gap: "4px" }}>
                          {[
                            { label: "Óptimo", valEur: val.estimated_ideal_eur },
                            {
                              label: "-3 %",
                              valEur: Math.round((val.estimated_ideal_eur * 0.97) / 100) * 100,
                            },
                            {
                              label: "+3 %",
                              valEur: Math.round((val.estimated_ideal_eur * 1.03) / 100) * 100,
                            },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ minHeight: "26px", padding: "2px 6px", fontSize: "0.75rem" }}
                              onClick={() =>
                                setValAmountDrafts((prev) => ({
                                  ...prev,
                                  [val.public_id]: String(preset.valEur),
                                }))
                              }
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        id={`val-amt-${val.public_id}`}
                        type="number"
                        className="vm-input"
                        value={draftAmt}
                        onChange={(e) =>
                          setValAmountDrafts((prev) => ({
                            ...prev,
                            [val.public_id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div style={{ display: "grid", gap: "6px" }}>
                      <label
                        htmlFor={`val-note-${val.public_id}`}
                        style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}
                      >
                        Observaciones de tasación
                      </label>
                      <div
                        role="group"
                        aria-label="Plantillas rápidas de valoración"
                        style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
                      >
                        {[
                          {
                            testId: "btn-val-note-optimal",
                            label: "En línea con mercado",
                            note: "Valoración alineada con referencias reales de mercado para año, potencia y kilometraje declarados.",
                          },
                          {
                            testId: "btn-val-note-inspection",
                            label: "Sujeto a revisión física",
                            note: "Horquilla orientativa confirmada, sujeta a verificación presencial de estado estético, neumáticos y libro de mantenimiento.",
                          },
                          {
                            testId: "btn-val-note-mileage",
                            label: "Ajustado por kilometraje",
                            note: "Importe ponderado conforme al kilometraje acumulado y la rotación actual del segmento.",
                          },
                        ].map((tpl) => (
                          <button
                            key={tpl.testId}
                            type="button"
                            data-testid={tpl.testId}
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{ minHeight: "30px", padding: "3px 9px", fontSize: "0.75rem" }}
                            onClick={() =>
                              setValNotesDrafts((prev) => ({
                                ...prev,
                                [val.public_id]: tpl.note,
                              }))
                            }
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>
                      <input
                        id={`val-note-${val.public_id}`}
                        type="text"
                        className="vm-input"
                        value={draftNotes}
                        placeholder="Nota interna o valoración revisada"
                        onChange={(e) =>
                          setValNotesDrafts((prev) => ({
                            ...prev,
                            [val.public_id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      <button
                        type="button"
                        className="vm-btn vm-btn-primary"
                        onClick={() => void handleDecide("review")}
                      >
                        Confirmar tasación
                      </button>
                      <button
                        type="button"
                        data-testid="btn-quick-confirm-optimal-valuation"
                        className="vm-btn vm-btn-secondary"
                        onClick={() => void handleQuickConfirmOptimal()}
                      >
                        Confirmar en punto óptimo ({formatPrice(val.estimated_ideal_eur)})
                      </button>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary"
                        onClick={() => void handleDecide("archive")}
                      >
                        Archivar
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default AdminValuationsTab;
