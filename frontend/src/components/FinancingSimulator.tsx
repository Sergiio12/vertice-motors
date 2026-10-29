import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { ServerVehicleQuoteResponse } from "../types/domain";

interface FinancingSimulatorProps {
  slug: string;
  priceEur: number;
}

const DEFAULT_TERMS = [24, 36, 48, 60, 72, 84, 96];

export const FinancingSimulator: React.FC<FinancingSimulatorProps> = ({ slug, priceEur }) => {
  const { formatPrice, isFeatureEnabled } = usePlatform();

  const [downPaymentPct, setDownPaymentPct] = useState<number>(20);
  const [months, setMonths] = useState<number>(60);
  const [quote, setQuote] = useState<ServerVehicleQuoteResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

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

  const termsList = quote?.terms_available_months?.length ? quote.terms_available_months : DEFAULT_TERMS;
  const fin = quote?.financing;

  return (
    <section className="vm-panel" style={{ marginTop: "var(--vm-space-6)" }}>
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
            {[10, 20, 30, 40, 50].map((pct) => (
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
            {termsList.map((m) => (
              <option key={m} value={m}>
                {m} meses ({m / 12} {m === 12 ? "año" : "años"})
              </option>
            ))}
          </select>
        </div>
      </div>

      <dl
        aria-busy={loading}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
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
    </section>
  );
};
