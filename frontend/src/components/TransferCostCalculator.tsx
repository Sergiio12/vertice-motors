import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { ServerVehicleQuoteResponse } from "../types/domain";

interface TransferCostCalculatorProps {
  slug: string;
  priceEur: number;
  sellerType?: "private" | "professional";
  defaultRegion?: string;
}

const REGION_OPTIONS_FALLBACK = [
  "Madrid",
  "Andalucía",
  "Cataluña",
  "Comunidad Valenciana",
  "Extremadura",
  "Galicia",
  "País Vasco",
  "Castilla y León",
  "Canarias",
  "Otras comunidades",
];

export const TransferCostCalculator: React.FC<TransferCostCalculatorProps> = ({
  slug,
  priceEur,
  sellerType = "private",
  defaultRegion = "Madrid",
}) => {
  const { config, formatPrice, isFeatureEnabled } = usePlatform();
  const configuredRegions = Object.keys(config.sections.regional.transfer_tax_rates_by_region ?? {});
  const initialRegions = configuredRegions.length > 0 ? configuredRegions : REGION_OPTIONS_FALLBACK;
  const startRegion = initialRegions.includes(defaultRegion) ? defaultRegion : initialRegions[0] ?? "Madrid";

  const [selectedRegion, setSelectedRegion] = useState<string>(startRegion);
  const [saleMode, setSaleMode] = useState<"private" | "professional">(
    sellerType === "professional" ? "professional" : "private"
  );
  const [quote, setQuote] = useState<ServerVehicleQuoteResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    setSaleMode(sellerType === "professional" ? "professional" : "private");
  }, [slug, sellerType]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    void apiRequest<ServerVehicleQuoteResponse>(`/api/v1/catalog/listings/${slug}/quote/`, {
      method: "POST",
      body: {
        region: selectedRegion,
        sale_mode: saleMode,
        down_payment_pct: 20,
        months: 60,
      },
    })
      .then((res) => {
        if (active && res?.transfer) {
          setQuote(res);
        }
      })
      .catch(() => {
        // Silencioso en mocks parciales sin endpoint de cotización
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, selectedRegion, saleMode]);

  if (!isFeatureEnabled("transfer_cost_calculator")) {
    return null;
  }

  const regionsList = quote?.regions_available?.length ? quote.regions_available : initialRegions;
  const transfer = quote?.transfer;

  return (
    <section id="calculadora-impuestos" className="vm-panel" style={{ marginTop: "var(--vm-space-6)" }}>
      <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>
        Calculadora orientativa de transferencia y cambio de nombre
      </h2>
      <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginTop: "4px" }}>
        Cálculo oficial procesado en servidor según tu comunidad autónoma y tipo de vendedor (este anuncio es de{" "}
        {sellerType === "professional" ? "un vendedor profesional" : "un vendedor particular"}).
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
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
            {regionsList.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>
        </div>

        <div className="vm-field">
          <label htmlFor="calc-regime" className="vm-label">
            Tipo de compraventa
          </label>
          <select
            id="calc-regime"
            className="vm-select"
            value={saleMode}
            onChange={(e) => setSaleMode(e.target.value as "private" | "professional")}
          >
            <option value="private">Particular (con impuesto ITP)</option>
            <option value="professional">Vendedor profesional con factura (sin ITP)</option>
          </select>
        </div>
      </div>

      <dl
        aria-busy={loading}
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
            {formatPrice(transfer ? transfer.price_eur : priceEur)}
          </dd>
        </div>

        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
            ITP estimado {transfer ? `(${transfer.itp_rate_pct}%)` : ""}
          </dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {transfer ? formatPrice(transfer.itp_tax_eur) : "Calculando..."}
          </dd>
        </div>

        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Tasa Tráfico (DGT)</dt>
          <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
            {transfer ? formatPrice(transfer.dgt_fee_eur) : "Calculando..."}
          </dd>
        </div>

        <div>
          <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Precio final llave en mano</dt>
          <dd
            className="vm-mono"
            style={{ margin: "4px 0 0", fontWeight: 700, fontSize: "1.125rem", color: "var(--vm-accent-ink)" }}
          >
            {transfer ? formatPrice(transfer.total_acquisition_eur) : formatPrice(priceEur)}
          </dd>
        </div>
      </dl>
    </section>
  );
};
