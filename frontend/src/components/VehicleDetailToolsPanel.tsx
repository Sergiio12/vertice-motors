import React, { useEffect, useState } from "react";
import { Copy, Download } from "lucide-react";
import { ApiRequestError, apiRequest } from "../api/client";
import type { UserProfile, VehicleListing } from "../types/domain";

export type DetailExtraToolTab = "inspection" | "summary" | "appointment";

interface AvailableSlotItem {
  datetime_local: string;
  label_es: string;
}

interface InspectionGuideData {
  vehicle_slug: string;
  vehicle_title: string;
  powertrain_summary_es: string;
  inspection_points: {
    area: string;
    what_to_look_for_es: string;
    why_it_matters_es: string;
  }[];
  suggested_questions_es: string[];
}

interface InspectionScorecardVerdict {
  checked_count: number;
  total_points: number;
  attention_count: number;
  completion_pct: number;
  readiness_score_pct: number;
  verdict_level: string;
  verdict_title_es: string;
  recommended_next_step_es: string;
  followup_message_es: string;
}

interface SummarySheetData {
  filename: string;
  vehicle_title: string;
  plain_text_summary_es: string;
  highlights?: {
    price_eur: number;
    total_key_in_hand_eur: number;
    monthly_from_eur: number;
    annual_tco_eur: number;
    dgt_label: string;
  };
}

interface SafeDossierData {
  quote?: { transfer?: { region?: string; total_acquisition_eur?: number } };
  buyer_checklist?: { step: number; title: string; detail: string }[];
}

interface ContractDraftData {
  document_kind: string;
  document_title_es: string;
  filename: string;
  agreed_price_eur: number;
  deposit_eur: number;
  pending_balance_eur: number;
  clauses_count: number;
  contract_text_es: string;
}

interface VehicleDetailToolsPanelProps {
  activeTool: DetailExtraToolTab;
  vehicle: VehicleListing;
  user: UserProfile | null;
  appointmentBookingEnabled: boolean;
  senderName: string;
  setSenderName: (v: string) => void;
  senderEmail: string;
  setSenderEmail: (v: string) => void;
  senderPhone: string;
  formatPrice: (eur: number) => string;
  onSelectInquiryQuestion: (questionText: string) => void;
}

export const VehicleDetailToolsPanel: React.FC<VehicleDetailToolsPanelProps> = ({
  activeTool,
  vehicle,
  user,
  appointmentBookingEnabled,
  senderName,
  setSenderName,
  senderEmail,
  setSenderEmail,
  senderPhone,
  formatPrice,
  onSelectInquiryQuestion,
}) => {
  const [inspectionGuide, setInspectionGuide] = useState<InspectionGuideData | null>(null);
  const [inspectionLoading, setInspectionLoading] = useState(false);
  const [inspectionChecks, setInspectionChecks] = useState<
    Record<string, "ok" | "attention" | "pending">
  >({});
  const [inspectionVerdict, setInspectionVerdict] = useState<InspectionScorecardVerdict | null>(
    null
  );
  const [inspectionVerdictLoading, setInspectionVerdictLoading] = useState(false);

  const [summarySheet, setSummarySheet] = useState<SummarySheetData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [dossierData, setDossierData] = useState<SafeDossierData | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);

  const [contractOpen, setContractOpen] = useState(false);
  const [contractKind, setContractKind] = useState<"compraventa" | "senal_reserva">("compraventa");
  const [contractPrice, setContractPrice] = useState<string>("");
  const [contractDeposit, setContractDeposit] = useState<string>("1500");
  const [contractBuyerName, setContractBuyerName] = useState<string>("");
  const [contractLoading, setContractLoading] = useState(false);
  const [contractCopied, setContractCopied] = useState(false);
  const [contractDraft, setContractDraft] = useState<ContractDraftData | null>(null);

  const [availableSlots, setAvailableSlots] = useState<AvailableSlotItem[]>([]);
  const [appointmentKind, setAppointmentKind] = useState<
    "visita_presencial" | "prueba_dinamica" | "videollamada"
  >("visita_presencial");
  const [scheduledFor, setScheduledFor] = useState<string>(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    tomorrow.setHours(11, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T11:00`;
  });
  const [apptNotes, setApptNotes] = useState("");
  const [apptStatus, setApptStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [bookedPass, setBookedPass] = useState<{
    reference_code: string;
    ics_filename: string;
    ics_content: string;
  } | null>(null);
  const [bookingAppt, setBookingAppt] = useState(false);

  useEffect(() => {
    setInspectionChecks({});
    setInspectionVerdict(null);
    setDossierData(null);
    setContractOpen(false);
    setContractDraft(null);
    setApptStatus(null);
    setBookedPass(null);
  }, [vehicle.slug]);

  useEffect(() => {
    if (activeTool !== "appointment" || !appointmentBookingEnabled) return;
    let active = true;
    apiRequest<{ slots?: AvailableSlotItem[] }>(
      `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/available-slots/`
    )
      .then((res) => {
        if (active && Array.isArray(res?.slots)) {
          setAvailableSlots(res.slots);
          if (res.slots[0]?.datetime_local) {
            setScheduledFor(res.slots[0].datetime_local);
          }
        }
      })
      .catch(() => {
        if (active) setAvailableSlots([]);
      });
    return () => {
      active = false;
    };
  }, [activeTool, appointmentBookingEnabled, vehicle.slug]);

  useEffect(() => {
    let active = true;
    if (
      activeTool === "inspection" &&
      !inspectionLoading &&
      (!inspectionGuide || inspectionGuide.vehicle_slug !== vehicle.slug)
    ) {
      setInspectionLoading(true);
      apiRequest<InspectionGuideData>(
        `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/inspection-guide/`
      )
        .then((res) => {
          if (active) setInspectionGuide(res);
        })
        .catch(() => {
          if (active) setInspectionGuide(null);
        })
        .finally(() => {
          if (active) setInspectionLoading(false);
        });
    } else if (
      activeTool === "summary" &&
      !summaryLoading &&
      (!summarySheet || summarySheet.vehicle_title !== vehicle.title)
    ) {
      setSummaryCopied(false);
      setSummaryLoading(true);
      apiRequest<SummarySheetData>(
        `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/summary-sheet/`
      )
        .then((res) => {
          if (active) setSummarySheet(res);
        })
        .catch(() => {
          if (active) setSummarySheet(null);
        })
        .finally(() => {
          if (active) setSummaryLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [activeTool, vehicle.slug, vehicle.title]);

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingAppt(true);
    setApptStatus(null);
    setBookedPass(null);
    try {
      const isoDate = scheduledFor.length === 16 ? `${scheduledFor}:00` : scheduledFor;
      const res = await apiRequest<{
        reference_code?: string;
        ics_filename?: string;
        ics_content?: string;
      }>(`/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/appointments/`, {
        method: "POST",
        body: {
          appointment_kind: appointmentKind,
          scheduled_for: isoDate,
          requester_name: senderName.trim() || user?.full_name || "Interesado",
          requester_email: senderEmail.trim() || user?.email || "",
          requester_phone: senderPhone.trim(),
          notes: apptNotes.trim(),
        },
      });
      setApptNotes("");
      if (res && res.reference_code && res.ics_content) {
        setBookedPass({
          reference_code: res.reference_code,
          ics_filename: res.ics_filename || `cita-${vehicle.slug}.ics`,
          ics_content: res.ics_content,
        });
      }
      setApptStatus({
        ok: true,
        text: "Solicitud de cita registrada. Puedes añadirla ahora a tu calendario o consultarla desde Mi cuenta.",
      });
    } catch (err) {
      setApptStatus({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudo reservar ese tramo horario.",
      });
    } finally {
      setBookingAppt(false);
    }
  };

  if (activeTool === "inspection") {
    return (
      <section
        className="vm-card vm-surface-enter"
        style={{ padding: "22px", display: "grid", gap: "14px", minWidth: 0 }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Guía práctica de revisión</h2>
          <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            Puntos recomendados según su motorización y kilometraje antes de formalizar la operación. Marca cada apartado durante la visita o videollamada.
          </p>
        </div>
        {inspectionLoading ? (
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            Preparando puntos de comprobación...
          </p>
        ) : inspectionGuide ? (
          <>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vm-text-primary)", fontWeight: 500 }}>
              {inspectionGuide.powertrain_summary_es}
            </p>
            <div style={{ display: "grid", gap: "10px" }}>
              {(inspectionGuide.inspection_points ?? []).map((pt, idx) => {
                const currentState = inspectionChecks[pt.area] ?? "pending";
                return (
                  <div
                    key={`${pt.area}-${idx}`}
                    style={{
                      padding: "12px 14px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border:
                        currentState === "ok"
                          ? "1px solid var(--vm-border-emerald)"
                          : currentState === "attention"
                            ? "1px solid var(--vm-status-warning)"
                            : "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "8px",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>{pt.area}</div>
                      <div style={{ marginTop: "4px", fontSize: "0.84rem", color: "var(--vm-text-primary)" }}>
                        {pt.what_to_look_for_es}
                      </div>
                      <div style={{ marginTop: "3px", fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                        {pt.why_it_matters_es}
                      </div>
                    </div>

                    <div
                      role="group"
                      aria-label={`Estado de comprobación: ${pt.area}`}
                      style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
                    >
                      <button
                        type="button"
                        aria-pressed={currentState === "ok"}
                        aria-label={`Marcar correcto en ${pt.area}`}
                        onClick={() => {
                          setInspectionChecks((prev) => ({ ...prev, [pt.area]: "ok" }));
                          setInspectionVerdict(null);
                        }}
                        className={`vm-btn vm-btn-sm ${
                          currentState === "ok" ? "vm-btn-primary" : "vm-btn-secondary"
                        }`}
                        style={{ minHeight: "36px", padding: "5px 10px", fontSize: "0.76rem" }}
                      >
                        Correcto
                      </button>

                      <button
                        type="button"
                        aria-pressed={currentState === "attention"}
                        aria-label={`Marcar observación en ${pt.area}`}
                        onClick={() => {
                          setInspectionChecks((prev) => ({ ...prev, [pt.area]: "attention" }));
                          setInspectionVerdict(null);
                        }}
                        className={`vm-btn vm-btn-sm ${
                          currentState === "attention" ? "vm-btn-primary" : "vm-btn-secondary"
                        }`}
                        style={{ minHeight: "36px", padding: "5px 10px", fontSize: "0.76rem" }}
                      >
                        Observación
                      </button>

                      <button
                        type="button"
                        aria-pressed={currentState === "pending"}
                        aria-label={`Dejar pendiente en ${pt.area}`}
                        onClick={() => {
                          setInspectionChecks((prev) => ({ ...prev, [pt.area]: "pending" }));
                          setInspectionVerdict(null);
                        }}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        style={{ minHeight: "36px", padding: "5px 10px", fontSize: "0.76rem" }}
                      >
                        Pendiente
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {(inspectionGuide.inspection_points ?? []).length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  paddingTop: "4px",
                }}
              >
                <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                  Evalúa en servidor tus comprobaciones para recibir recomendación y consulta lista.
                </span>
                <button
                  type="button"
                  disabled={inspectionVerdictLoading}
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={async () => {
                    setInspectionVerdictLoading(true);
                    try {
                      const checksPayload = (inspectionGuide.inspection_points ?? []).map(
                        (pt) => ({
                          area: pt.area,
                          status: inspectionChecks[pt.area] ?? "pending",
                        })
                      );
                      const res = await apiRequest<InspectionScorecardVerdict>(
                        `/api/v1/catalog/listings/${vehicle.slug}/inspection-score/`,
                        {
                          method: "POST",
                          body: { checks: checksPayload },
                        }
                      );
                      if (res && typeof res.readiness_score_pct === "number") {
                        setInspectionVerdict(res);
                      }
                    } catch {
                      setInspectionVerdict(null);
                    } finally {
                      setInspectionVerdictLoading(false);
                    }
                  }}
                >
                  {inspectionVerdictLoading
                    ? "Evaluando revisión..."
                    : "Obtener dictamen de visita"}
                </button>
              </div>
            )}

            {inspectionVerdict && (
              <div
                data-testid="vm-inspection-scorecard-verdict"
                className="vm-surface-enter"
                style={{
                  padding: "14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-emerald)",
                  display: "grid",
                  gap: "8px",
                }}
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
                  <h3 style={{ margin: 0, fontSize: "0.96rem" }}>
                    {inspectionVerdict.verdict_title_es}
                  </h3>
                  <span className="vm-badge vm-badge-accent">
                    Índice de revisión: {inspectionVerdict.readiness_score_pct}/100 ·{" "}
                    {inspectionVerdict.completion_pct} % completado
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                  {inspectionVerdict.recommended_next_step_es}
                </p>

                {inspectionVerdict.followup_message_es && (
                  <div>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => onSelectInquiryQuestion(inspectionVerdict.followup_message_es)}
                    >
                      Pasar observaciones a la consulta
                    </button>
                  </div>
                )}
              </div>
            )}

            {(inspectionGuide.suggested_questions_es ?? []).length > 0 && (
              <div>
                <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "8px" }}>
                  Preguntas útiles (pulsa una para copiarla al formulario de consulta):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {inspectionGuide.suggested_questions_es.map((question, qIdx) => (
                    <button
                      key={qIdx}
                      type="button"
                      className="vm-btn vm-btn-secondary"
                      style={{
                        minHeight: "38px",
                        padding: "6px 12px",
                        fontSize: "0.8rem",
                        textAlign: "left",
                      }}
                      onClick={() => onSelectInquiryQuestion(question)}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            No se pudo cargar la guía de revisión en este momento.
          </p>
        )}
      </section>
    );
  }

  if (activeTool === "summary") {
    return (
      <section className="vm-card" style={{ padding: "22px", display: "grid", gap: "14px", minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Resumen claro del vehículo</h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
              Ficha en texto llano y hoja de compra segura paso a paso para revisarla o imprimirla con calma.
            </p>
          </div>
          <div className="vm-no-print" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {summarySheet && (
              <>
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary"
                  onClick={async () => {
                    const txt =
                      summarySheet.plain_text_summary_es ||
                      (summarySheet as { plain_text_es?: string }).plain_text_es ||
                      "";
                    try {
                      await navigator.clipboard?.writeText(txt);
                    } catch {
                      // fallback silencioso en entornos sin portapapeles
                    }
                    setSummaryCopied(true);
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>{summaryCopied ? "Resumen copiado" : "Copiar resumen"}</span>
                </button>
                <button
                  type="button"
                  className="vm-btn vm-btn-primary"
                  onClick={() => {
                    const txt =
                      summarySheet.plain_text_summary_es ||
                      (summarySheet as { plain_text_es?: string }).plain_text_es ||
                      "";
                    const blob = new Blob([txt], {
                      type: "text/plain;charset=utf-8",
                    });
                    const href = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = href;
                    a.download = summarySheet.filename || `resumen-${vehicle.slug}.txt`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(href);
                  }}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Descargar (.txt)</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="vm-btn vm-btn-ghost"
              onClick={() => {
                if (typeof window !== "undefined" && typeof window.print === "function") {
                  window.print();
                }
              }}
            >
              <span>Imprimir ficha</span>
            </button>
          </div>
        </div>
        {summaryLoading ? (
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            Generando resumen claro...
          </p>
        ) : summarySheet ? (
          <pre
            style={{
              margin: 0,
              padding: "14px",
              maxWidth: "100%",
              minWidth: 0,
              overflowX: "auto",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              color: "var(--vm-text-primary)",
              fontFamily: "var(--vm-font-mono)",
              fontSize: "0.8rem",
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
              lineHeight: 1.55,
            }}
          >
            {summarySheet.plain_text_summary_es ||
              (summarySheet as { plain_text_es?: string }).plain_text_es ||
              ""}
          </pre>
        ) : (
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            No se pudo generar el resumen en este momento.
          </p>
        )}

        <div style={{ paddingTop: "8px", borderTop: "1px solid var(--vm-border-subtle)", display: "grid", gap: "12px" }}>
          <div className="vm-no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <span style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
              Guía legal oficial de compra segura y cambio de titularidad en España:
            </span>
            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              disabled={dossierLoading}
              onClick={async () => {
                if (dossierData) {
                  setDossierData(null);
                  return;
                }
                setDossierLoading(true);
                try {
                  const res = await apiRequest<SafeDossierData>(
                    `/api/v1/catalog/listings/${vehicle.slug}/dossier/`,
                    {
                      method: "POST",
                      body: {
                        region: vehicle.province || "Madrid",
                        sale_mode:
                          vehicle.seller?.seller_type === "professional" ? "professional" : "private",
                        down_payment_pct: 20,
                        months: 60,
                      },
                    }
                  );
                  if (res && Array.isArray(res.buyer_checklist)) {
                    setDossierData(res);
                  }
                } catch {
                  setDossierData(null);
                } finally {
                  setDossierLoading(false);
                }
              }}
            >
              {dossierData
                ? "Ocultar hoja de compra segura"
                : "Ver hoja de compra segura paso a paso"}
            </button>
          </div>

          {dossierData && Array.isArray(dossierData.buyer_checklist) && (
            <div
              style={{
                padding: "14px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-emerald)",
                display: "grid",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <strong style={{ fontSize: "0.94rem" }}>
                  Pasos verificados para cerrar la operación con total seguridad
                </strong>
                {typeof dossierData.quote?.transfer?.total_acquisition_eur === "number" && (
                  <span className="vm-mono" style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                    Total llave en mano ({dossierData.quote.transfer.region || "España"}):{" "}
                    {formatPrice(dossierData.quote.transfer.total_acquisition_eur)}
                  </span>
                )}
              </div>
              <ol style={{ margin: 0, paddingLeft: "20px", display: "grid", gap: "8px" }}>
                {dossierData.buyer_checklist.map((item) => (
                  <li key={item.step} style={{ fontSize: "0.86rem", color: "var(--vm-text-primary)" }}>
                    <strong>{item.title}:</strong>{" "}
                    <span style={{ color: "var(--vm-text-secondary)" }}>{item.detail}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="vm-no-print" style={{ paddingTop: "8px", borderTop: "1px solid var(--vm-border-subtle)", display: "grid", gap: "10px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                Documento bilateral orientativo listo para revisar entre comprador y vendedor:
              </span>
              <button
                type="button"
                aria-expanded={contractOpen}
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => {
                  setContractOpen((prev) => !prev);
                  if (!contractPrice) {
                    setContractPrice(String(vehicle.price_eur));
                  }
                }}
              >
                {contractOpen
                  ? "Ocultar borrador de contrato"
                  : "Generar borrador de contrato o reserva"}
              </button>
            </div>

            {contractOpen && (
              <div
                style={{
                  padding: "14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "12px",
                  minWidth: 0,
                }}
              >
                <div className="vm-mobile-pair-grid">
                  <div>
                    <label htmlFor="vm-cnt-kind" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Tipo de documento
                    </label>
                    <select
                      id="vm-cnt-kind"
                      className="vm-select"
                      value={contractKind}
                      onChange={(e) => {
                        setContractKind(e.target.value as "compraventa" | "senal_reserva");
                        setContractDraft(null);
                      }}
                    >
                      <option value="compraventa">Contrato de compraventa</option>
                      <option value="senal_reserva">Acuerdo de señal y reserva</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="vm-cnt-price" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Precio pactado (€)
                    </label>
                    <input
                      id="vm-cnt-price"
                      type="number"
                      min={250}
                      step={100}
                      className="vm-input"
                      value={contractPrice || String(vehicle.price_eur)}
                      onChange={(e) => setContractPrice(e.target.value)}
                    />
                  </div>

                  {contractKind === "senal_reserva" && (
                    <div>
                      <label htmlFor="vm-cnt-dep" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                        Señal de reserva (€)
                      </label>
                      <input
                        id="vm-cnt-dep"
                        type="number"
                        min={100}
                        step={50}
                        className="vm-input"
                        value={contractDeposit}
                        onChange={(e) => setContractDeposit(e.target.value)}
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="vm-cnt-buyer" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Nombre comprador/a (opcional)
                    </label>
                    <input
                      id="vm-cnt-buyer"
                      type="text"
                      className="vm-input"
                      placeholder="Se deja hueco si está vacío"
                      value={contractBuyerName}
                      onChange={(e) => setContractBuyerName(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <button
                    type="button"
                    className="vm-btn vm-btn-primary vm-btn-sm"
                    disabled={contractLoading}
                    onClick={async () => {
                      setContractLoading(true);
                      setContractCopied(false);
                      try {
                        const res = await apiRequest<ContractDraftData>(
                          `/api/v1/catalog/listings/${vehicle.slug}/contract-template/`,
                          {
                            method: "POST",
                            body: {
                              document_kind: contractKind,
                              agreed_price_eur: Number(contractPrice) || vehicle.price_eur,
                              deposit_eur: Number(contractDeposit) || 1500,
                              region: vehicle.province || "Madrid",
                              buyer_full_name: contractBuyerName.trim(),
                            },
                          }
                        );
                        if (res && res.contract_text_es) {
                          setContractDraft(res);
                        }
                      } catch {
                        setContractDraft(null);
                      } finally {
                        setContractLoading(false);
                      }
                    }}
                  >
                    {contractLoading ? "Generando en servidor..." : "Generar documento orientativo"}
                  </button>

                  {contractDraft && (
                    <>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={async () => {
                          try {
                            await navigator.clipboard?.writeText(contractDraft.contract_text_es);
                          } catch {
                            // silencioso
                          }
                          setContractCopied(true);
                        }}
                      >
                        <Copy size={13} aria-hidden="true" />
                        <span>{contractCopied ? "Borrador copiado" : "Copiar borrador"}</span>
                      </button>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() => {
                          const blob = new Blob([contractDraft.contract_text_es], {
                            type: "text/plain;charset=utf-8",
                          });
                          const href = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = href;
                          a.download = contractDraft.filename || `contrato-${vehicle.slug}.txt`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(href);
                        }}
                      >
                        <Download size={13} aria-hidden="true" />
                        <span>Descargar borrador (.txt)</span>
                      </button>
                    </>
                  )}
                </div>

                {contractDraft && (
                  <pre
                    style={{
                      margin: 0,
                      padding: "12px",
                      maxWidth: "100%",
                      minWidth: 0,
                      overflowX: "auto",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-emerald)",
                      color: "var(--vm-text-primary)",
                      fontFamily: "var(--vm-font-mono)",
                      fontSize: "0.78rem",
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                      lineHeight: 1.5,
                    }}
                  >
                    {contractDraft.contract_text_es}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (activeTool === "appointment" && appointmentBookingEnabled) {
    return (
      <section className="vm-card" style={{ padding: "22px", display: "grid", gap: "14px" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Solicitar visita, prueba o videollamada</h2>
          <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
            Elige uno de los próximos tramos libres o selecciona fecha y hora preferidas.
          </p>
        </div>

        {availableSlots.length > 0 && (
          <div>
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "8px" }}>
              Próximos huecos disponibles:
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {availableSlots.map((slot) => {
                const selected = scheduledFor === slot.datetime_local;
                return (
                  <button
                    key={slot.datetime_local}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setScheduledFor(slot.datetime_local)}
                    className={`vm-btn ${selected ? "vm-btn-primary" : "vm-btn-secondary"}`}
                    style={{ minHeight: "38px", padding: "6px 12px", fontSize: "0.8rem" }}
                  >
                    {slot.label_es}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleBookAppointment} style={{ display: "grid", gap: "12px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" }}>
            <div>
              <label htmlFor="appt-kind" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                Modalidad
              </label>
              <select
                id="appt-kind"
                className="vm-select"
                value={appointmentKind}
                onChange={(e) =>
                  setAppointmentKind(
                    e.target.value as "visita_presencial" | "prueba_dinamica" | "videollamada"
                  )
                }
              >
                <option value="visita_presencial">Visita presencial</option>
                <option value="prueba_dinamica">Prueba dinámica</option>
                <option value="videollamada">Inspección por videollamada</option>
              </select>
            </div>

            <div>
              <label htmlFor="appt-dt" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                Fecha y hora
              </label>
              <input
                id="appt-dt"
                type="datetime-local"
                required
                className="vm-input"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" }}>
            <div>
              <label htmlFor="appt-name" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                Nombre
              </label>
              <input
                id="appt-name"
                required
                className="vm-input"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="appt-email" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                Correo electrónico
              </label>
              <input
                id="appt-email"
                type="email"
                required
                className="vm-input"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="appt-notes" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
              Observaciones (opcional)
            </label>
            <input
              id="appt-notes"
              className="vm-input"
              placeholder="Preferencia horaria o detalles que desees revisar..."
              value={apptNotes}
              onChange={(e) => setApptNotes(e.target.value)}
            />
          </div>

          {apptStatus && (
            <div
              role="status"
              style={{
                fontSize: "0.85rem",
                color: apptStatus.ok ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
              }}
            >
              {apptStatus.text}
            </div>
          )}

          {bookedPass && (
            <div
              data-testid="vm-booked-appointment-pass"
              style={{
                padding: "12px 14px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-emerald)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.82rem", color: "var(--vm-text-primary)" }}>
                Referencia de reserva:{" "}
                <strong className="vm-mono" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {bookedPass.reference_code}
                </strong>
              </div>
              <button
                type="button"
                data-testid="vm-download-booked-ics-btn"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => {
                  const blob = new Blob([bookedPass.ics_content], {
                    type: "text/calendar;charset=utf-8",
                  });
                  const href = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = href;
                  a.download = bookedPass.ics_filename;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(href);
                }}
              >
                <Download size={14} aria-hidden="true" />
                <span>Añadir cita al calendario (.ics)</span>
              </button>
            </div>
          )}

          <div>
            <button type="submit" className="vm-btn vm-btn-primary" disabled={bookingAppt}>
              {bookingAppt ? "Reservando..." : "Confirmar solicitud de cita"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  return null;
};
