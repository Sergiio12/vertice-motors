import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Scale } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";
import type { VehicleListing } from "../types/domain";

interface CatalogDecisionToolsPanelProps {
  advisorOpen: boolean;
  affordabilityOpen: boolean;
  category: string;
  onCloseAffordability: () => void;
  onApplyMaxPriceFilter: (maxPriceEur: number) => void;
}

export const CatalogDecisionToolsPanel: React.FC<CatalogDecisionToolsPanelProps> = ({
  advisorOpen,
  affordabilityOpen,
  category,
  onCloseAffordability,
  onApplyMaxPriceFilter,
}) => {
  const { config, formatPrice, isFeatureEnabled } = usePlatform();
  const { addToCompare, clearCompare, openCompareModal } = useCompare();
  const navigate = useNavigate();

  const [advisorUsage, setAdvisorUsage] = useState("ciudad_diario");
  const [advisorMonthlyEur, setAdvisorMonthlyEur] = useState("550");
  const [advisorNeedsZbe, setAdvisorNeedsZbe] = useState(false);
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorResult, setAdvisorResult] = useState<{
    advisor_summary_es: string;
    results: VehicleListing[];
  } | null>(null);

  const [affordabilityMonthly, setAffordabilityMonthly] = useState("480");
  const [affordabilitySavings, setAffordabilitySavings] = useState("8500");
  const [affordabilityTermMonths, setAffordabilityTermMonths] = useState("60");
  const [affordabilityRegion, setAffordabilityRegion] = useState("Madrid");
  const [affordabilityLoading, setAffordabilityLoading] = useState(false);
  const [affordabilityResult, setAffordabilityResult] = useState<{
    max_monthly_eur: number;
    down_payment_eur: number;
    months: number;
    region: string;
    max_vehicle_price_eur: number;
    max_total_budget_eur: number;
    max_financed_principal_eur?: number;
    estimated_transfer_eur: number;
    matching_vehicles_count?: number;
    summary_es: string;
    recommended_listings?: VehicleListing[];
  } | null>(null);

  const canCompare = isFeatureEnabled("vehicle_comparison");

  const handleOpenCompareBatch = (items: VehicleListing[]) => {
    const slice = items.slice(0, 3);
    if (slice.length < 2) return;
    clearCompare();
    slice.forEach((item) => addToCompare(item));
    openCompareModal();
  };

  return (
    <>
      {advisorOpen && isFeatureEnabled("advanced_search") && (
        <section
          aria-label="Asistente de recomendación"
          className="vm-card vm-surface-enter"
          style={{ padding: "18px", marginBottom: "18px", display: "grid", gap: "14px" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <div>
              <label
                htmlFor="adv-usage"
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  marginBottom: "6px",
                }}
              >
                Uso habitual
              </label>
              <select
                id="adv-usage"
                className="vm-select"
                value={advisorUsage}
                onChange={(e) => setAdvisorUsage(e.target.value)}
              >
                <option value="ciudad_diario">Ciudad y trayectos diarios</option>
                <option value="viajes_familia">Viajes largos y espacio</option>
                <option value="mixto_polivalente">Uso mixto polivalente</option>
                <option value="disfrute_deportivo">Conducción deportiva / ocio</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="adv-monthly"
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  marginBottom: "6px",
                }}
              >
                Cuota orientativa máx. (€/mes)
              </label>
              <input
                id="adv-monthly"
                type="number"
                min="100"
                step="25"
                className="vm-input"
                value={advisorMonthlyEur}
                onChange={(e) => setAdvisorMonthlyEur(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minHeight: "42px" }}>
              <input
                id="adv-zbe"
                type="checkbox"
                checked={advisorNeedsZbe}
                onChange={(e) => setAdvisorNeedsZbe(e.target.checked)}
              />
              <label htmlFor="adv-zbe" style={{ fontSize: "0.84rem" }}>
                Necesito acceso libre a ZBE
              </label>
            </div>
            <div>
              <button
                type="button"
                disabled={advisorLoading}
                className="vm-btn vm-btn-primary"
                onClick={async () => {
                  setAdvisorLoading(true);
                  try {
                    const res = await apiRequest<{
                      advisor_summary_es: string;
                      results: VehicleListing[];
                    }>("/api/v1/catalog/advisor/", {
                      method: "POST",
                      body: {
                        usage_profile: advisorUsage,
                        payment_mode: "monthly",
                        max_monthly_eur: Number(advisorMonthlyEur) || 550,
                        needs_zbe_access: advisorNeedsZbe,
                      },
                    });
                    setAdvisorResult(res);
                  } catch {
                    setAdvisorResult(null);
                  } finally {
                    setAdvisorLoading(false);
                  }
                }}
              >
                {advisorLoading ? "Calculando..." : "Ver recomendaciones"}
              </button>
            </div>
          </div>

          {advisorResult && (
            <div
              style={{
                display: "grid",
                gap: "12px",
                paddingTop: "10px",
                borderTop: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--vm-text-primary)", fontWeight: 500 }}>
                  {advisorResult.advisor_summary_es}
                </p>
                {canCompare && advisorResult.results.length >= 2 && (
                  <button
                    type="button"
                    data-testid="btn-compare-advisor-results"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => handleOpenCompareBatch(advisorResult.results)}
                  >
                    <Scale size={14} aria-hidden="true" />
                    <span>Comparar recomendadas ({Math.min(3, advisorResult.results.length)})</span>
                  </button>
                )}
              </div>

              {advisorResult.results.length > 0 && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))",
                    gap: "12px",
                  }}
                >
                  {advisorResult.results.slice(0, 3).map((rec) => (
                    <div
                      key={rec.public_id}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "grid",
                        gap: "6px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <strong style={{ fontSize: "0.9rem" }}>{rec.title}</strong>
                        {typeof rec.match_score_pct === "number" && (
                          <span className="vm-badge vm-badge-accent">{rec.match_score_pct} % de encaje</span>
                        )}
                      </div>
                      <div className="vm-mono" style={{ fontSize: "0.86rem", color: "var(--vm-brand-accent)" }}>
                        {formatPrice(rec.price_eur)}
                      </div>
                      {(rec.match_reasons_es ?? []).length > 0 && (
                        <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                          {rec.match_reasons_es?.join(" · ")}
                        </div>
                      )}
                      <div>
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          onClick={() => navigate(`/vehiculo/${rec.slug}`)}
                        >
                          Ver ficha
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {affordabilityOpen && (
        <section
          aria-label="Calculadora inversa de presupuesto mensual"
          className="vm-card vm-surface-enter"
          style={{
            padding: "18px",
            marginBottom: "18px",
            display: "grid",
            gap: "14px",
            borderColor: "var(--vm-border-emerald)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Calculadora de presupuesto real</h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                Calcula el precio máximo orientativo del vehículo descontando mantenimiento, seguro e impuestos autonómicos.
              </p>
            </div>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={onCloseAffordability}
            >
              Cerrar
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <div>
              <label
                htmlFor="aff-monthly"
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  marginBottom: "6px",
                }}
              >
                Presupuesto total (€/mes)
              </label>
              <input
                id="aff-monthly"
                type="number"
                min="120"
                step="20"
                className="vm-input"
                value={affordabilityMonthly}
                onChange={(e) => setAffordabilityMonthly(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="aff-savings"
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  marginBottom: "6px",
                }}
              >
                Entrada disponible (€)
              </label>
              <input
                id="aff-savings"
                type="number"
                min="0"
                step="500"
                className="vm-input"
                value={affordabilitySavings}
                onChange={(e) => setAffordabilitySavings(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="aff-term"
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  marginBottom: "6px",
                }}
              >
                Plazo de financiación
              </label>
              <select
                id="aff-term"
                className="vm-select"
                value={affordabilityTermMonths}
                onChange={(e) => setAffordabilityTermMonths(e.target.value)}
              >
                {[36, 48, 60, 72, 84].map((m) => (
                  <option key={m} value={m}>
                    {m} meses
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="aff-region"
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  marginBottom: "6px",
                }}
              >
                Comunidad autónoma
              </label>
              <select
                id="aff-region"
                className="vm-select"
                value={affordabilityRegion}
                onChange={(e) => setAffordabilityRegion(e.target.value)}
              >
                {Object.keys(config.sections.regional?.transfer_tax_rates_by_region ?? { Madrid: 4.0 }).map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                className="vm-btn vm-btn-primary"
                disabled={affordabilityLoading}
                style={{ width: "100%" }}
                onClick={async () => {
                  setAffordabilityLoading(true);
                  try {
                    const res = await apiRequest<NonNullable<typeof affordabilityResult>>(
                      "/api/v1/catalog/affordability/",
                      {
                        method: "POST",
                        body: {
                          max_monthly_eur: Number(affordabilityMonthly) || 480,
                          down_payment_eur: Number(affordabilitySavings) || 0,
                          months: Number(affordabilityTermMonths) || 60,
                          region: affordabilityRegion,
                          category_slug: category,
                        },
                      }
                    );
                    setAffordabilityResult(res);
                  } catch {
                    setAffordabilityResult(null);
                  } finally {
                    setAffordabilityLoading(false);
                  }
                }}
              >
                {affordabilityLoading ? "Calculando..." : "Calcular presupuesto real"}
              </button>
            </div>
          </div>

          {affordabilityResult && (
            <div
              style={{
                display: "grid",
                gap: "12px",
                paddingTop: "12px",
                borderTop: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
                  gap: "10px",
                }}
              >
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>Precio máx. vehículo</div>
                  <div
                    className="vm-mono"
                    style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--vm-brand-accent)", marginTop: "2px" }}
                  >
                    {formatPrice(affordabilityResult.max_vehicle_price_eur)}
                  </div>
                </div>
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                    Presupuesto total llave en mano
                  </div>
                  <div className="vm-mono" style={{ fontSize: "1.02rem", fontWeight: 700, marginTop: "2px" }}>
                    {formatPrice(affordabilityResult.max_total_budget_eur)}
                  </div>
                </div>
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                    Impuestos y cambio nombre
                  </div>
                  <div className="vm-mono" style={{ fontSize: "1.02rem", fontWeight: 700, marginTop: "2px" }}>
                    {formatPrice(affordabilityResult.estimated_transfer_eur)}
                  </div>
                </div>
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>Vehículos en rango</div>
                  <div className="vm-mono" style={{ fontSize: "1.02rem", fontWeight: 700, marginTop: "2px" }}>
                    {affordabilityResult.matching_vehicles_count ?? 0} disponibles
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-primary)" }}>
                {affordabilityResult.summary_es}
              </p>

              {(affordabilityResult.recommended_listings ?? []).length > 0 && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 240px), 1fr))",
                    gap: "10px",
                  }}
                >
                  {(affordabilityResult.recommended_listings ?? []).slice(0, 3).map((rec) => (
                    <div
                      key={rec.public_id}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong
                          style={{
                            display: "block",
                            fontSize: "0.86rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {rec.title}
                        </strong>
                        <span className="vm-mono" style={{ fontSize: "0.82rem", color: "var(--vm-brand-accent)" }}>
                          {formatPrice(rec.price_eur)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() => navigate(`/vehiculo/${rec.slug}`)}
                      >
                        Ver ficha
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button
                  type="button"
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={() => onApplyMaxPriceFilter(Math.round(affordabilityResult.max_vehicle_price_eur))}
                >
                  Filtrar catálogo hasta este importe
                </button>
                {canCompare && (affordabilityResult.recommended_listings ?? []).length >= 2 && (
                  <button
                    type="button"
                    data-testid="btn-compare-affordability-results"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => handleOpenCompareBatch(affordabilityResult.recommended_listings ?? [])}
                  >
                    <Scale size={14} aria-hidden="true" />
                    <span>
                      Comparar en presupuesto ({Math.min(3, (affordabilityResult.recommended_listings ?? []).length)})
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
};
