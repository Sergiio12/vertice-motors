import React, { useMemo, useState } from "react";
import { usePlatform } from "../context/PlatformContext";

interface FinancingSimulatorProps {
  priceEur: number;
}

export const FinancingSimulator: React.FC<FinancingSimulatorProps> = ({ priceEur }) => {
  const { config, formatPrice, isFeatureEnabled } = usePlatform();

  const regionalCfg = config.sections.regional;
  const tinPct = regionalCfg.reference_tin_pct ?? 6.45;
  const openingFeePct = regionalCfg.opening_fee_pct ?? 1.5;
  const maxMonths = regionalCfg.max_financing_months ?? 96;

  const availableTerms = useMemo(
    () => [24, 36, 48, 60, 72, 84, 96, 108, 120].filter((m) => m <= maxMonths),
    [maxMonths]
  );

  const [downPaymentPct, setDownPaymentPct] = useState<number>(20);
  const [months, setMonths] = useState<number>(availableTerms.includes(60) ? 60 : availableTerms[0] ?? 48);

  if (!isFeatureEnabled("financing_simulator")) {
    return null;
  }

  const downPaymentEur = Math.round((priceEur * downPaymentPct) / 100);
  const principalEur = Math.max(0, priceEur - downPaymentEur);
  const openingFeeEur = Math.round((principalEur * openingFeePct) / 100);
  const monthlyRate = tinPct / 100 / 12;

  const monthlyInstallmentEur =
    monthlyRate <= 0 || months <= 0
      ? Math.round(principalEur / Math.max(1, months))
      : Math.round(
          (principalEur * (monthlyRate * Math.pow(1 + monthlyRate, months))) /
            (Math.pow(1 + monthlyRate, months) - 1)
        );

  const totalInstallmentsEur = monthlyInstallmentEur * months;
  const totalInterestEur = Math.max(0, totalInstallmentsEur - principalEur);
  const totalOwedEur = totalInstallmentsEur + openingFeeEur;
  // Aproximación estándar TAE equivalente incluyendo comisión de apertura linealizada
  const approxTaePct = Number(
    ((Math.pow(1 + monthlyRate, 12) - 1) * 100 + (openingFeePct / Math.max(1, months / 12)) * 0.85).toFixed(2)
  );

  return (
    <section className="vm-panel" style={{ marginTop: "var(--vm-space-6)" }}>
      <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>Simulador orientativo de financiación</h2>
      <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginTop: "4px" }}>
        Cálculo lineal transparente de cuota mensual, capital financiado y coste total referencial.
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
                {pct}% ({formatPrice(Math.round((priceEur * pct) / 100))})
              </option>
            ))}
          </select>
        </div>

        <div className="vm-field">
          <label htmlFor="fin-months" className="vm-label">
            Plazo de amortización
          </label>
          <select
            id="fin-months"
            className="vm-select"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
          >
            {availableTerms.map((m) => (
              <option key={m} value={m}>
                {m} meses ({(m / 12).toFixed(0)} años)
              </option>
            ))}
          </select>
        </div>
      </div>

      <dl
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
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Capital a financiar</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {formatPrice(principalEur)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
            TIN {tinPct}% · TAE orient. {approxTaePct}%
          </dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            Intereses: {formatPrice(totalInterestEur)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Importe total adeudado</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {formatPrice(totalOwedEur)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Cuota mensual estimada</dt>
          <dd
            className="vm-mono"
            style={{ margin: "4px 0 0", fontWeight: 700, fontSize: "1.15rem", color: "var(--vm-accent-ink)" }}
          >
            {formatPrice(monthlyInstallmentEur)}/mes
          </dd>
        </div>
      </dl>

      <p style={{ margin: "12px 0 0", fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
        Simulación meramente orientativa y no vinculante (comisión de apertura estimada {openingFeePct}%:{" "}
        {formatPrice(openingFeeEur)}). Sujeta en su caso a estudio y aprobación de entidad financiera independiente.
      </p>
    </section>
  );
};
