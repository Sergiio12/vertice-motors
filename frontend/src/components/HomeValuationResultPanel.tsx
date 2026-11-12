import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";

export interface HomeValuationEstimateResult {
  min_recommended_eur: number;
  ideal_recommended_eur: number;
  max_recommended_eur: number;
  estimated_buyer_monthly_eur?: number;
  suggested_title?: string;
  explanation_es: string;
}

interface HomeValuationResultPanelProps {
  valResult: HomeValuationEstimateResult;
  valCategory: "coches" | "motos";
  effectiveValBrand: string;
  valModel: string;
  valYear: string;
  valKm: string;
  valCv: string;
  valFuel: string;
}

export const HomeValuationResultPanel: React.FC<HomeValuationResultPanelProps> = ({
  valResult,
  valCategory,
  effectiveValBrand,
  valModel,
  valYear,
  valKm,
  valCv,
  valFuel,
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { formatPrice } = usePlatform();

  const [valRequestOpen, setValRequestOpen] = useState(false);
  const [valReqName, setValReqName] = useState("");
  const [valReqEmail, setValReqEmail] = useState("");
  const [valReqPhone, setValReqPhone] = useState("");
  const [valReqNotes, setValReqNotes] = useState("");
  const [valReqSending, setValReqSending] = useState(false);
  const [valReqFeedback, setValReqFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSubmitValuationReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (valReqName || user?.full_name || "").trim();
    const cleanEmail = (valReqEmail || user?.email || "").trim();
    if (!cleanName || !cleanEmail) {
      setValReqFeedback({ ok: false, text: "Indica tu nombre y correo electrónico de contacto." });
      return;
    }
    setValReqSending(true);
    setValReqFeedback(null);
    try {
      const res = await apiRequest<{ reference_code: string }>("/api/v1/catalog/valuation-requests/", {
        method: "POST",
        body: {
          category_slug: valCategory,
          brand_slug: effectiveValBrand,
          model_name: valModel.trim() || "Modelo",
          year: Number(valYear) || 2023,
          mileage_km: Number(valKm) || 24000,
          power_cv: Number(valCv) || 250,
          fuel_type: valFuel || "gasolina",
          requester_name: cleanName,
          requester_email: cleanEmail,
          requester_phone: valReqPhone.trim(),
          notes: valReqNotes.trim(),
        },
      });
      setValReqFeedback({
        ok: true,
        text: `Solicitud registrada (${res.reference_code}). Administración revisará tu tasación.`,
      });
      setValRequestOpen(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
    } catch {
      setValReqFeedback({ ok: false, text: "No se pudo registrar la solicitud de tasación." });
    } finally {
      setValReqSending(false);
    }
  };

  const handlePrefillPublishFromValuation = () => {
    const params = new URLSearchParams();
    params.set("tab", "publish");
    params.set("category", valCategory);
    params.set("brand", effectiveValBrand);
    if (valModel.trim()) params.set("model", valModel.trim());
    params.set("year", valYear);
    params.set("km", valKm);
    params.set("cv", valCv);
    params.set("fuel", valFuel || "gasolina");
    if (valResult?.ideal_recommended_eur) {
      params.set("price", String(valResult.ideal_recommended_eur));
    }
    if (valResult?.suggested_title) {
      params.set("title", valResult.suggested_title);
    }
    const target = `/mi-cuenta?${params.toString()}`;
    if (!user) {
      navigate(`/acceso?next=${encodeURIComponent(target)}`);
      return;
    }
    navigate(target);
  };

  return (
    <div
      role="status"
      className="vm-surface-enter"
      style={{
        padding: "16px",
        borderRadius: "var(--vm-radius-md)",
        backgroundColor: "var(--vm-bg-elevated)",
        border: "1px solid var(--vm-border-emerald)",
        display: "grid",
        gap: "12px",
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
          gap: "10px",
        }}
      >
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "var(--vm-bg-surface)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
            Venta ágil
          </div>
          <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: "2px" }}>
            {formatPrice(valResult.min_recommended_eur)}
          </div>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "rgba(16, 61, 43, 0.42)",
            border: "1px solid var(--vm-border-emerald)",
          }}
        >
          <div style={{ fontSize: "0.76rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
            Precio recomendado
          </div>
          <div
            className="vm-mono"
            style={{ fontWeight: 700, fontSize: "1.2rem", color: "var(--vm-accent-ink)", marginTop: "2px" }}
          >
            {formatPrice(valResult.ideal_recommended_eur)}
          </div>
          {typeof valResult.estimated_buyer_monthly_eur === "number" &&
            valResult.estimated_buyer_monthly_eur > 0 && (
              <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)", marginTop: "3px" }}>
                Cuota comprador: desde {formatPrice(valResult.estimated_buyer_monthly_eur)}/mes
              </div>
            )}
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "var(--vm-bg-surface)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
            Techo de mercado
          </div>
          <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: "2px" }}>
            {formatPrice(valResult.max_recommended_eur)}
          </div>
        </div>
      </div>

      <div
        data-testid="vm-home-valuation-gauge"
        style={{ display: "grid", gap: "6px" }}
      >
        <div data-testid="vm-valuation-range-gauge" className="vm-valuation-gauge" aria-hidden="true">
          <div className="vm-valuation-gauge-fill" />
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "0.75rem",
            color: "var(--vm-text-secondary)",
          }}
        >
          <span>Liquidez rápida</span>
          <span style={{ color: "var(--vm-brand-accent)", fontWeight: 700 }}>Punto óptimo</span>
          <span>Máximo mercado</span>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
          {valResult.explanation_es}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <button
            type="button"
            className="vm-btn vm-btn-secondary"
            aria-expanded={valRequestOpen}
            onClick={() => setValRequestOpen((prev) => !prev)}
          >
            Solicitar revisión de tasación
          </button>
          <button
            type="button"
            className="vm-btn vm-btn-primary"
            onClick={handlePrefillPublishFromValuation}
          >
            <span>Solicitar publicación con estos datos</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {valReqFeedback && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: "var(--vm-radius-sm)",
            border: `1px solid ${valReqFeedback.ok ? "var(--vm-border-emerald)" : "rgba(232, 106, 106, 0.45)"}`,
            backgroundColor: valReqFeedback.ok ? "rgba(16, 61, 43, 0.28)" : "rgba(127, 29, 29, 0.24)",
            fontSize: "0.84rem",
            color: "var(--vm-text-primary)",
          }}
        >
          {valReqFeedback.text}
        </div>
      )}

      {valRequestOpen && (
        <form
          onSubmit={handleSubmitValuationReview}
          style={{
            display: "grid",
            gap: "10px",
            padding: "14px",
            borderRadius: "var(--vm-radius-md)",
            backgroundColor: "var(--vm-bg-surface)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "10px",
            }}
          >
            <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
              <label htmlFor="val-req-name" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                Tu nombre
              </label>
              <input
                id="val-req-name"
                type="text"
                className="vm-input"
                value={valReqName}
                onChange={(e) => setValReqName(e.target.value)}
                placeholder={user?.full_name || "Nombre y apellidos"}
                required={!user?.full_name}
              />
            </div>
            <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
              <label htmlFor="val-req-email" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                Correo de contacto
              </label>
              <input
                id="val-req-email"
                type="email"
                className="vm-input"
                value={valReqEmail}
                onChange={(e) => setValReqEmail(e.target.value)}
                placeholder={user?.email || "tu@correo.es"}
                required={!user?.email}
              />
            </div>
            <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
              <label htmlFor="val-req-phone" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                Teléfono (opcional)
              </label>
              <input
                id="val-req-phone"
                type="tel"
                className="vm-input"
                value={valReqPhone}
                onChange={(e) => setValReqPhone(e.target.value)}
                placeholder="+34 600 000 000"
              />
            </div>
          </div>
          <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
            <label htmlFor="val-req-notes" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
              Estado o equipamiento relevante (opcional)
            </label>
            <input
              id="val-req-notes"
              type="text"
              className="vm-input"
              value={valReqNotes}
              onChange={(e) => setValReqNotes(e.target.value)}
              placeholder="Ej.: libro oficial al día, único propietario, neumáticos nuevos..."
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <button
              type="submit"
              className="vm-btn vm-btn-primary"
              disabled={valReqSending}
            >
              {valReqSending ? "Enviando..." : "Enviar tasación a revisión"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default HomeValuationResultPanel;
