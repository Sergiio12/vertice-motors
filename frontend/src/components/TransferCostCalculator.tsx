import React, { useMemo, useState } from "react";
import { usePlatform } from "../context/PlatformContext";

interface TransferCostCalculatorProps {
  priceEur: number;
  sellerType?: "private" | "dealer";
  defaultRegion?: string;
}

const DEFAULT_RATES: Record<string, number> = {
  Madrid: 4.0,
  Andalucía: 4.0,
  Cataluña: 5.0,
  "Comunidad Valenciana": 6.0,
  Extremadura: 6.0,
  Galicia: 8.0,
  "País Vasco": 4.0,
  "Castilla y León": 5.0,
  Canarias: 5.5,
  "Otras comunidades": 5.0,
};

export const TransferCostCalculator: React.FC<TransferCostCalculatorProps> = ({
  priceEur,
  sellerType = "private",
  defaultRegion = "Madrid",
}) => {
  const { config, formatPrice, isFeatureEnabled } = usePlatform();

  const regionalCfg = config.sections.regional;
  const ratesMap = useMemo(() => {
    const configured = regionalCfg.transfer_tax_rates_by_region;
    if (configured && Object.keys(configured).length > 0) {
      return configured;
    }
    return DEFAULT_RATES;
  }, [regionalCfg.transfer_tax_rates_by_region]);

  const regionNames = useMemo(() => Object.keys(ratesMap), [ratesMap]);
  const initialRegion = regionNames.includes(defaultRegion) ? defaultRegion : regionNames[0] ?? "Madrid";

  const [selectedRegion, setSelectedRegion] = useState<string>(initialRegion);
  const [saleMode, setSaleMode] = useState<"private" | "dealer">("private");

  if (!isFeatureEnabled("transfer_cost_calculator")) {
    return null;
  }

  const dgtFee = regionalCfg.dgt_transfer_fee_eur ?? 55;
  const itpPercent = saleMode === "private" ? (ratesMap[selectedRegion] ?? 5.0) : 0;
  // Estimación orientativa de base fiscal (80 % sobre precio comercial en compraventa entre particulares)
  const estimatedTaxBase = Math.round(priceEur * 0.8);
  const estimatedItpEur = saleMode === "private" ? Math.round((estimatedTaxBase * itpPercent) / 100) : 0;
  const totalEstimatedEur = priceEur + estimatedItpEur + dgtFee;

  return (
    <section className="vm-panel" style={{ marginTop: "var(--vm-space-6)" }}>
      <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>Calculadora orientativa de transferencia</h2>
      <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginTop: "4px" }}>
        Estimación de cambio de titularidad en España según comunidad autónoma y régimen de venta (este anuncio figura como{" "}
        {sellerType === "dealer" ? "profesional / concesionario" : "particular"}).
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
          <label htmlFor="calc-region" className="vm-label">
            Comunidad autónoma del comprador
          </label>
          <select
            id="calc-region"
            className="vm-select"
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
          >
            {regionNames.map((reg) => (
              <option key={reg} value={reg}>
                {reg} ({ratesMap[reg]}%)
              </option>
            ))}
          </select>
        </div>

        <div className="vm-field">
          <label htmlFor="calc-regime" className="vm-label">
            Régimen de transmisión
          </label>
          <select
            id="calc-regime"
            className="vm-select"
            value={saleMode}
            onChange={(e) => setSaleMode(e.target.value as "private" | "dealer")}
          >
            <option value="private">Entre particulares (sujeto a ITP autonómico)</option>
            <option value="dealer">Factura profesional / Concesionario (exento ITP)</option>
          </select>
        </div>
      </div>

      <dl
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "12px",
          marginTop: "18px",
          paddingTop: "14px",
          borderTop: "1px solid var(--vm-border-subtle)",
          marginBottom: 0,
        }}
      >
        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Precio del vehículo</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {formatPrice(priceEur)}
          </dd>
        </div>

        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
            ITP estimado ({itpPercent}%)
          </dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {formatPrice(estimatedItpEur)}
          </dd>
        </div>

        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Tasa oficial DGT</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {formatPrice(dgtFee)}
          </dd>
        </div>

        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Desembolso total estimado</dt>
          <dd
            className="vm-mono"
            style={{ margin: "4px 0 0", fontWeight: 700, color: "var(--vm-accent-ink)" }}
          >
            {formatPrice(totalEstimatedEur)}
          </dd>
        </div>
      </dl>
    </section>
  );
};
