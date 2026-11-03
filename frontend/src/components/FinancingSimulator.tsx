import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type {
  CashVsFinancingResponse,
  FinancingScenariosResponse,
  FinancingTermScenario,
  ServerVehicleQuoteResponse,
} from "../types/domain";

interface FinancingSimulatorProps {
  slug: string;
  priceEur: number;
}

const DEFAULT_TERMS_LABELED: { months: number; label_es: string }[] = [
  { months: 24, label_es: "24 meses (2 años)" },
  { months: 36, label_es: "36 meses (3 años)" },
  { months: 48, label_es: "48 meses (4 años)" },
  { months: 60, label_es: "60 meses (5 años)" },
  { months: 72, label_es: "72 meses (6 años)" },
  { months: 84, label_es: "84 meses (7 años)" },
  { months: 96, label_es: "96 meses (8 años)" },
];

export const FinancingSimulator: React.FC<FinancingSimulatorProps> = ({ slug, priceEur }) => {
  const { formatPrice, isFeatureEnabled } = usePlatform();

  const [downPaymentPct, setDownPaymentPct] = useState<number>(20);
  const [months, setMonths] = useState<number>(60);
  const [quote, setQuote] = useState<ServerVehicleQuoteResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [scenarios, setScenarios] = useState<FinancingTermScenario[] | null>(null);
  const [loadingScenarios, setLoadingScenarios] = useState<boolean>(false);
  const [cashVsFin, setCashVsFin] = useState<CashVsFinancingResponse | null>(null);
  const [loadingCashVsFin, setLoadingCashVsFin] = useState<boolean>(false);
  const [tradeInOpen, setTradeInOpen] = useState<boolean>(false);
  const [tradeModel, setTradeModel] = useState<string>("Golf");
  const [tradeYear, setTradeYear] = useState<string>("2020");
  const [tradeKm, setTradeKm] = useState<string>("75000");
  const [tradeCv, setTradeCv] = useState<string>("150");
  const [tradeInQuote, setTradeInQuote] = useState<{
    trade_in: { recommended_allowance_eur: number };
    net_difference_eur: number;
    summary_es: string;
  } | null>(null);
  const [loadingTradeIn, setLoadingTradeIn] = useState<boolean>(false);
  const [economyOpen, setEconomyOpen] = useState<boolean>(false);
  const [monthlyNetIncomeEur, setMonthlyNetIncomeEur] = useState<string>("3200");
  const [economyAnnualKm, setEconomyAnnualKm] = useState<number>(15000);
  const [economyLoading, setEconomyLoading] = useState<boolean>(false);
  const [economyCheck, setEconomyCheck] = useState<{
    tier: "comfortable" | "reasonable" | "demanding" | string;
    label_es: string;
    monthly_installment_eur: number;
    monthly_running_cost_eur: number;
    total_monthly_impact_eur: number;
    income_effort_pct: number;
    transfer_taxes_eur: number;
    recommended_down_payment_eur: number;
    plain_verdict_es: string;
  } | null>(null);
  const [targetOpen, setTargetOpen] = useState<boolean>(false);
  const [targetMonthlyInput, setTargetMonthlyInput] = useState<string>("450");
  const [extraPrepayInput, setExtraPrepayInput] = useState<string>("5000");
  const [targetLoading, setTargetLoading] = useState<boolean>(false);
  const [targetPlan, setTargetPlan] = useState<{
    feasible: boolean;
    target_monthly_eur: number;
    months: number;
    required_down_payment_eur: number;
    required_down_payment_pct: number;
    recommended_slider_pct: number;
    resulting_monthly_eur: number;
    extra_prepayment_eur: number;
    interest_saved_with_prepayment_eur: number;
    months_reduced_with_prepayment: number;
    summary_es: string;
  } | null>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    void apiRequest<ServerVehicleQuoteResponse>(`/api/v1/catalog/listings/${slug}/quote/`, {
      method: "POST",
      body: {
        down_payment_pct: downPaymentPct,
        months,
      },
    })
      .then((res) => {
        if (active && res?.financing) {
          setQuote(res);
        }
      })
      .catch(() => {
        // Silencioso en mocks parciales de tests sin endpoint /quote/
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, downPaymentPct, months]);

  if (!isFeatureEnabled("financing_simulator")) {
    return null;
  }

  const termsLabeled = quote?.terms_labeled?.length
    ? quote.terms_labeled
    : quote?.terms_available_months?.length
    ? DEFAULT_TERMS_LABELED.filter((t) => quote.terms_available_months.includes(t.months))
    : DEFAULT_TERMS_LABELED;
  const fin = quote?.financing;

  return (
    <section className="vm-panel vm-surface-enter" style={{ marginTop: "var(--vm-space-6)" }}>
      <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>Simulador orientativo de financiación</h2>
      <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginTop: "4px" }}>
        Elige cuánta entrada prefieres aportar y en cuántos meses quieres pagarlo; nuestro servidor calcula al instante tu cuota exacta y la TAE real sin letra pequeña.
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: "14px",
          marginTop: "14px",
        }}
      >
        <div className="vm-field">
          <label htmlFor="fin-downpayment" className="vm-label">
            Entrada inicial ({downPaymentPct}%)
          </label>
          <select
            id="fin-downpayment"
            className="vm-select"
            value={downPaymentPct}
            onChange={(e) => setDownPaymentPct(Number(e.target.value))}
          >
            {[0, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70]
              .filter((pct) => pct > 0 || downPaymentPct === 0)
              .map((pct) => (
                <option key={pct} value={pct}>
                  {pct}% de entrada {fin && fin.down_payment_pct === pct ? `(${formatPrice(fin.down_payment_eur)})` : ""}
                </option>
              ))}
          </select>
        </div>

        <div className="vm-field">
          <label htmlFor="fin-months" className="vm-label">
            Plazo para pagar cómodamente
          </label>
          <select
            id="fin-months"
            className="vm-select"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
          >
            {termsLabeled.map((t) => (
              <option key={t.months} value={t.months}>
                {t.label_es}
              </option>
            ))}
          </select>
        </div>
      </div>

      <dl
        aria-busy={loading}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
          gap: "12px",
          marginTop: "16px",
          paddingTop: "14px",
          borderTop: "1px solid var(--vm-border-subtle)",
          marginBottom: 0,
        }}
      >
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Importe financiado</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {fin ? formatPrice(fin.principal_eur) : formatPrice(priceEur)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
            {fin ? `TIN ${fin.tin_pct}% · TAE ${fin.tae_pct}%` : "Interés y TAE oficial"}
          </dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {fin ? `Intereses: ${formatPrice(fin.total_interest_eur)}` : "Calculando en servidor..."}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Total a devolver</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {fin ? formatPrice(fin.total_owed_eur) : "Calculando..."}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Tu cuota mensual</dt>
          <dd
            className="vm-mono"
            style={{ margin: "4px 0 0", fontWeight: 700, fontSize: "1.2rem", color: "var(--vm-accent-ink)" }}
          >
            {fin ? `${formatPrice(fin.monthly_installment_eur)}/mes` : "Calculando..."}
          </dd>
        </div>
      </dl>

      {fin && (
        <p style={{ margin: "12px 0 0", fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
          Entrada inicial: {formatPrice(fin.down_payment_eur)} · Comisión de apertura incluida en TAE ({fin.opening_fee_pct}%:{" "}
          {formatPrice(fin.opening_fee_eur)}). Simulación orientativa y no vinculante calculada por el servidor de VÉRTICE Motors.
        </p>
      )}

      {fin?.composition_shares_pct && (
        <div
          data-testid="vm-financing-composition-bar"
          className="vm-surface-enter"
          style={{
            marginTop: "14px",
            padding: "12px 14px",
            borderRadius: "var(--vm-radius-md)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-subtle)",
            display: "grid",
            gap: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: "6px",
              fontSize: "0.78rem",
              color: "var(--vm-text-secondary)",
            }}
          >
            <span>Reparto real de la operación (calculado en servidor)</span>
            <span className="vm-mono" style={{ color: "var(--vm-text-primary)", fontWeight: 600 }}>
              Cuota: {formatPrice(fin.monthly_installment_eur)}/mes
            </span>
          </div>

          <div
            aria-hidden="true"
            style={{
              display: "flex",
              width: "100%",
              height: "10px",
              borderRadius: "999px",
              overflow: "hidden",
              backgroundColor: "var(--vm-bg-surface)",
              border: "1px solid var(--vm-border-subtle)",
              gap: "2px",
            }}
          >
            <span
              style={{
                width: `${fin.composition_shares_pct.down_payment_share_pct}%`,
                backgroundColor: "var(--vm-brand-accent)",
              }}
            />
            <span
              style={{
                width: `${fin.composition_shares_pct.principal_share_pct}%`,
                backgroundColor: "#2563EB",
              }}
            />
            <span
              style={{
                width: `${fin.composition_shares_pct.interest_and_fees_share_pct}%`,
                backgroundColor: "#E5B24A",
              }}
            />
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "8px 14px",
              fontSize: "0.78rem",
              color: "var(--vm-text-secondary)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span
                aria-hidden="true"
                style={{ width: "8px", height: "8px", borderRadius: "999px", backgroundColor: "var(--vm-brand-accent)" }}
              />
              <span>Entrada ({fin.composition_shares_pct.down_payment_share_pct} %)</span>
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span
                aria-hidden="true"
                style={{ width: "8px", height: "8px", borderRadius: "999px", backgroundColor: "#2563EB" }}
              />
              <span>Capital ({fin.composition_shares_pct.principal_share_pct} %)</span>
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span
                aria-hidden="true"
                style={{ width: "8px", height: "8px", borderRadius: "999px", backgroundColor: "#E5B24A" }}
              />
              <span>Intereses y comisión ({fin.composition_shares_pct.interest_and_fees_share_pct} %)</span>
            </span>
          </div>
        </div>
      )}

      <div style={{ marginTop: "14px", display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <button
            type="button"
            disabled={loadingScenarios}
            onClick={async () => {
              if (scenarios) {
                setScenarios(null);
                return;
              }
              setLoadingScenarios(true);
              try {
                const res = await apiRequest<FinancingScenariosResponse>(
                  `/api/v1/catalog/listings/${slug}/financing-scenarios/?down_payment_pct=${downPaymentPct}`
                );
                setScenarios(Array.isArray(res.scenarios) ? res.scenarios : null);
              } catch {
                setScenarios(null);
              } finally {
                setLoadingScenarios(false);
              }
            }}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            {scenarios
              ? "Ocultar comparativa de plazos"
              : "Comparar plazos de un vistazo (36, 60 y 84 meses)"}
          </button>

          <button
            type="button"
            disabled={loadingCashVsFin}
            onClick={async () => {
              if (cashVsFin) {
                setCashVsFin(null);
                return;
              }
              setLoadingCashVsFin(true);
              try {
                const res = await apiRequest<CashVsFinancingResponse>(
                  `/api/v1/catalog/listings/${slug}/cash-vs-financing/`,
                  {
                    method: "POST",
                    body: {
                      down_payment_pct: downPaymentPct,
                      months,
                    },
                  }
                );
                if (res && res.cash_option && res.financed_option) {
                  setCashVsFin(res);
                }
              } catch {
                setCashVsFin(null);
              } finally {
                setLoadingCashVsFin(false);
              }
            }}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            {cashVsFin
              ? "Ocultar diferencia contado vs. financiado"
              : "¿Al contado o financiado? Ver diferencia real"}
          </button>

          <button
            type="button"
            onClick={() => setTradeInOpen((v) => !v)}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            {tradeInOpen
              ? "Ocultar entrega de vehículo actual"
              : "Entregar mi vehículo actual como parte de pago"}
          </button>

          <button
            type="button"
            aria-expanded={economyOpen}
            onClick={() => setEconomyOpen((v) => !v)}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            {economyOpen
              ? "Ocultar encaje en mis ingresos"
              : "Comprobar encaje en mis ingresos"}
          </button>

          <button
            type="button"
            aria-expanded={targetOpen}
            onClick={() => setTargetOpen((v) => !v)}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            {targetOpen
              ? "Ocultar cuota objetivo"
              : "Ajustar entrada para llegar a mi cuota ideal"}
          </button>
        </div>

        {targetOpen && (
          <div
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              display: "grid",
              gap: "10px",
              minWidth: 0,
            }}
          >
            <strong style={{ fontSize: "0.92rem" }}>
              Optimizador de cuota objetivo y amortización anticipada (cálculo en servidor)
            </strong>
            <div className="vm-mobile-pair-grid">
              <div>
                <label
                  htmlFor="fin-target-monthly"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Cuota mensual deseada (€/mes)
                </label>
                <input
                  id="fin-target-monthly"
                  type="number"
                  min={50}
                  step={25}
                  className="vm-input"
                  value={targetMonthlyInput}
                  onChange={(e) => setTargetMonthlyInput(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="fin-extra-prepay"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Amortización extra opcional al mes 12 (€)
                </label>
                <input
                  id="fin-extra-prepay"
                  type="number"
                  min={0}
                  step={500}
                  className="vm-input"
                  value={extraPrepayInput}
                  onChange={(e) => setExtraPrepayInput(e.target.value)}
                />
              </div>
            </div>
            <div>
              <button
                type="button"
                className="vm-btn vm-btn-primary vm-btn-sm"
                disabled={targetLoading}
                onClick={async () => {
                  setTargetLoading(true);
                  try {
                    const res = await apiRequest<NonNullable<typeof targetPlan>>(
                      `/api/v1/catalog/listings/${slug}/target-installment/`,
                      {
                        method: "POST",
                        body: {
                          target_monthly_eur: Math.max(50, Number(targetMonthlyInput) || 450),
                          months,
                          extra_prepayment_eur: Math.max(0, Number(extraPrepayInput) || 0),
                        },
                      }
                    );
                    if (res && typeof res.required_down_payment_eur === "number") {
                      setTargetPlan(res);
                    }
                  } catch {
                    setTargetPlan(null);
                  } finally {
                    setTargetLoading(false);
                  }
                }}
              >
                {targetLoading ? "Calculando en servidor..." : "Calcular entrada necesaria"}
              </button>
            </div>

            {targetPlan && (
              <div
                data-testid="vm-target-installment-panel"
                role="status"
                style={{
                  padding: "12px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-emerald)",
                  display: "grid",
                  gap: "10px",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: "10px",
                  }}
                >
                  <div>
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                      Entrada necesaria ({targetPlan.required_down_payment_pct} %)
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "1.02rem", color: "var(--vm-accent-ink)" }}>
                      {formatPrice(targetPlan.required_down_payment_eur)}
                    </strong>
                  </div>
                  <div>
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                      Cuota resultante ({targetPlan.recommended_slider_pct} %)
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "1.02rem", color: "var(--vm-text-primary)" }}>
                      {formatPrice(targetPlan.resulting_monthly_eur)}/mes
                    </strong>
                  </div>
                  {targetPlan.extra_prepayment_eur > 0 && (
                    <div>
                      <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                        Ahorro amortizando {formatPrice(targetPlan.extra_prepayment_eur)}
                      </span>
                      <strong className="vm-mono" style={{ fontSize: "0.95rem", color: "var(--vm-brand-accent)" }}>
                        {formatPrice(targetPlan.interest_saved_with_prepayment_eur)} · -{targetPlan.months_reduced_with_prepayment} meses
                      </strong>
                    </div>
                  )}
                </div>

                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                  {targetPlan.summary_es}
                </p>

                <div>
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => setDownPaymentPct(targetPlan.recommended_slider_pct)}
                  >
                    <span>Aplicar entrada recomendada</span>{" "}
                    <span className="vm-mono" style={{ fontSize: "0.76rem" }}>
                      ({targetPlan.recommended_slider_pct} %)
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {economyOpen && (
          <div
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              display: "grid",
              gap: "10px",
            }}
          >
            <strong style={{ fontSize: "0.92rem" }}>
              Encaje prudente en tu economía mensual (cuota + mantenimiento real)
            </strong>
            <div className="vm-mobile-pair-grid">
              <div>
                <label
                  htmlFor="fin-net-income"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Ingresos netos mensuales (€)
                </label>
                <input
                  id="fin-net-income"
                  type="number"
                  min={600}
                  step={100}
                  className="vm-input"
                  value={monthlyNetIncomeEur}
                  onChange={(e) => setMonthlyNetIncomeEur(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="fin-economy-km"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Uso anual previsto
                </label>
                <select
                  id="fin-economy-km"
                  className="vm-select"
                  value={economyAnnualKm}
                  onChange={(e) => setEconomyAnnualKm(Number(e.target.value))}
                >
                  <option value={10000}>10.000 km/año</option>
                  <option value={15000}>15.000 km/año</option>
                  <option value={25000}>25.000 km/año</option>
                </select>
              </div>
            </div>
            <div>
              <button
                type="button"
                className="vm-btn vm-btn-primary vm-btn-sm"
                disabled={economyLoading}
                onClick={async () => {
                  setEconomyLoading(true);
                  const dpPayload = fin
                    ? { down_payment_eur: fin.down_payment_eur }
                    : { down_payment_pct: downPaymentPct };
                  try {
                    const res = await apiRequest<NonNullable<typeof economyCheck>>(
                      `/api/v1/catalog/listings/${slug}/economy-check/`,
                      {
                        method: "POST",
                        body: {
                          monthly_net_income_eur: Math.max(600, Number(monthlyNetIncomeEur) || 2400),
                          ...dpPayload,
                          months,
                          annual_km: economyAnnualKm,
                        },
                      }
                    );
                    if (res && res.label_es) {
                      setEconomyCheck(res);
                    }
                  } catch {
                    setEconomyCheck(null);
                  } finally {
                    setEconomyLoading(false);
                  }
                }}
              >
                {economyLoading ? "Analizando en servidor..." : "Calcular esfuerzo mensual"}
              </button>
            </div>
            {economyCheck && (
              <div
                role="status"
                style={{
                  padding: "12px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-emerald)",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <span
                    className="vm-badge vm-badge-accent"
                    style={{ fontWeight: 700 }}
                  >
                    {economyCheck.label_es}
                  </span>
                  <span className="vm-mono" style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                    {formatPrice(economyCheck.total_monthly_impact_eur)}/mes · {economyCheck.income_effort_pct}% de tus ingresos
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-primary)" }}>
                  {economyCheck.plain_verdict_es}
                </p>
              </div>
            )}
          </div>
        )}

        {tradeInOpen && (
          <div
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              display: "grid",
              gap: "10px",
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))", gap: "10px" }}>
              <div>
                <label htmlFor="trd-model" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Modelo actual
                </label>
                <input
                  id="trd-model"
                  className="vm-input"
                  value={tradeModel}
                  onChange={(e) => setTradeModel(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="trd-year" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Año
                </label>
                <input
                  id="trd-year"
                  type="number"
                  min="1990"
                  max="2027"
                  className="vm-input"
                  value={tradeYear}
                  onChange={(e) => setTradeYear(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="trd-km" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Kilometraje (km)
                </label>
                <input
                  id="trd-km"
                  type="number"
                  min="0"
                  className="vm-input"
                  value={tradeKm}
                  onChange={(e) => setTradeKm(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="trd-cv" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Potencia (CV)
                </label>
                <input
                  id="trd-cv"
                  type="number"
                  min="10"
                  className="vm-input"
                  value={tradeCv}
                  onChange={(e) => setTradeCv(e.target.value)}
                />
              </div>
            </div>
            <div>
              <button
                type="button"
                disabled={loadingTradeIn}
                className="vm-btn vm-btn-primary vm-btn-sm"
                onClick={async () => {
                  setLoadingTradeIn(true);
                  try {
                    const res = await apiRequest<{
                      trade_in: { recommended_allowance_eur: number };
                      net_difference_eur: number;
                      summary_es: string;
                    }>(`/api/v1/catalog/listings/${slug}/trade-in-quote/`, {
                      method: "POST",
                      body: {
                        trade_model_name: tradeModel.trim() || "Vehículo actual",
                        trade_year: Number(tradeYear) || 2020,
                        trade_mileage_km: Number(tradeKm) || 75000,
                        trade_power_cv: Number(tradeCv) || 150,
                        months,
                      },
                    });
                    setTradeInQuote(res);
                  } catch {
                    setTradeInQuote(null);
                  } finally {
                    setLoadingTradeIn(false);
                  }
                }}
              >
                {loadingTradeIn ? "Calculando..." : "Calcular descuento por entrega"}
              </button>
            </div>
            {tradeInQuote && (
              <p style={{ margin: 0, fontSize: "0.86rem", fontWeight: 600, color: "var(--vm-text-primary)" }}>
                {tradeInQuote.summary_es}
              </p>
            )}
          </div>
        )}

        {cashVsFin && (
          <div
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              display: "grid",
              gap: "12px",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                gap: "12px",
              }}
            >
              <div
                style={{
                  padding: "12px",
                  borderRadius: "var(--vm-radius-md)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <strong>{cashVsFin.cash_option.label_es}</strong>
                <div className="vm-mono" style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                  {formatPrice(cashVsFin.cash_option.total_outlay_eur)}
                </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                  Vehículo ({formatPrice(cashVsFin.cash_option.vehicle_price_eur)}) + impuestos y DGT (
                  {formatPrice(cashVsFin.cash_option.taxes_and_dgt_eur)})
                </div>
                <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                  {cashVsFin.cash_option.summary_es}
                </p>
              </div>

              <div
                style={{
                  padding: "12px",
                  borderRadius: "var(--vm-radius-md)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <strong>{cashVsFin.financed_option.label_es}</strong>
                <div className="vm-mono" style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                  {formatPrice(cashVsFin.financed_option.total_outlay_eur)}
                </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                  Primer día: {formatPrice(cashVsFin.financed_option.initial_outlay_eur)} · Cuota:{" "}
                  {formatPrice(cashVsFin.financed_option.monthly_installment_eur)}/mes
                </div>
                <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                  {cashVsFin.financed_option.summary_es}
                </p>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.875rem", fontWeight: 600, color: "var(--vm-text-primary)" }}>
              {cashVsFin.recommendation_es}
            </p>
          </div>
        )}

        {scenarios && scenarios.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "12px",
              marginTop: "12px",
            }}
          >
            {scenarios.map((sc) => (
              <div
                key={sc.months}
                style={{
                  padding: "12px 14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                  <strong>{sc.months} meses</strong>
                  <span className="vm-badge vm-badge-accent">{sc.badge_es}</span>
                </div>
                <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                  {formatPrice(sc.monthly_installment_eur)}/mes
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                  TAE {sc.tae_pct}% · Coste total crédito: {formatPrice(sc.total_cost_of_credit_eur)}
                </div>
                <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>{sc.tip_es}</p>
                <button
                  type="button"
                  className={`vm-btn vm-btn-sm ${months === sc.months ? "vm-btn-primary" : "vm-btn-secondary"}`}
                  onClick={() => setMonths(sc.months)}
                >
                  {months === sc.months ? "Plazo seleccionado" : `Elegir ${sc.months} meses`}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
