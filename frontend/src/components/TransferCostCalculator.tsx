import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { RegionalTransferMatrixResponse, ServerVehicleQuoteResponse } from "../types/domain";

interface TransferCostCalculatorProps {
  slug: string;
  priceEur: number;
  sellerType?: "private" | "professional";
  defaultRegion?: string;
  defaultCity?: string;
}

interface OwnershipCostResult {
  annual_km: number;
  total_annual_eur: number;
  total_monthly_eur: number;
  breakdown: { concept: string; annual_eur: number; detail: string }[];
}

interface ZbeMobilityResult {
  city: string;
  badge_code: string;
  badge_label_es: string;
  verdict_title_es: string;
  explanation_es: string;
  ser_parking_discount_pct: number;
  ivtm_tax_discount_pct: number;
  estimated_annual_urban_saving_eur: number;
}

interface ResidualValueResult {
  current_price_eur: number;
  horizon_years: number;
  annual_km: number;
  value_1y_eur: number;
  value_3y_eur: number;
  value_5y_eur: number;
  retention_3y_pct: number;
  retention_5y_pct: number;
  monthly_net_depreciation_eur: number;
  retention_tier: string;
  retention_tier_label_es: string;
  yearly_curve: {
    year_offset: number;
    projected_mileage_km: number;
    estimated_value_eur: number;
    cumulative_depreciation_eur: number;
  }[];
  plain_summary_es: string;
}

interface DeliveryEstimateResult {
  origin_city: string;
  destination_city: string;
  distance_km: number;
  is_local: boolean;
  personal_pickup_eur: number;
  open_carrier_eur: number;
  enclosed_carrier_eur: number;
  estimated_days_min: number;
  estimated_days_max: number;
  supported_cities?: string[];
  summary_es: string;
}

interface TripEnergyEstimateResult {
  consumption_label_es: string;
  unit_price_label_es: string;
  cost_per_100km_eur: number;
  trip_distance_km: number;
  trip_one_way_eur: number;
  trip_round_trip_eur: number;
  monthly_distance_km: number;
  monthly_energy_eur: number;
  summary_es: string;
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
  defaultCity = "Madrid",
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

  const [annualKm, setAnnualKm] = useState<number>(15000);
  const [ownershipCost, setOwnershipCost] = useState<OwnershipCostResult | null>(null);
  const [loadingOwnership, setLoadingOwnership] = useState<boolean>(false);

  const [zbeCity, setZbeCity] = useState<string>(defaultCity || defaultRegion || "Madrid");
  const [zbeResult, setZbeResult] = useState<ZbeMobilityResult | null>(null);
  const [loadingZbe, setLoadingZbe] = useState<boolean>(false);

  const [residualResult, setResidualResult] = useState<ResidualValueResult | null>(null);
  const [loadingResidual, setLoadingResidual] = useState<boolean>(false);

  const [deliveryCity, setDeliveryCity] = useState<string>("Cáceres");
  const [deliveryResult, setDeliveryResult] = useState<DeliveryEstimateResult | null>(null);
  const [loadingDelivery, setLoadingDelivery] = useState<boolean>(false);

  const [regionalMatrix, setRegionalMatrix] = useState<RegionalTransferMatrixResponse | null>(null);
  const [loadingRegionalMatrix, setLoadingRegionalMatrix] = useState<boolean>(false);

  const [tripDistanceKm, setTripDistanceKm] = useState<number>(300);
  const [monthlyDistanceKm, setMonthlyDistanceKm] = useState<number>(1200);
  const [tripEnergyResult, setTripEnergyResult] = useState<TripEnergyEstimateResult | null>(null);
  const [loadingTripEnergy, setLoadingTripEnergy] = useState<boolean>(false);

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
    <section id="calculadora-impuestos" className="vm-panel vm-surface-enter" style={{ marginTop: "var(--vm-space-6)" }}>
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
          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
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

      <div style={{ marginTop: "16px", display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <button
            type="button"
            disabled={loadingOwnership}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={async () => {
              if (ownershipCost) {
                setOwnershipCost(null);
                return;
              }
              setLoadingOwnership(true);
              try {
                const res = await apiRequest<OwnershipCostResult>(
                  `/api/v1/catalog/listings/${slug}/ownership-cost/`,
                  {
                    method: "POST",
                    body: { annual_km: annualKm },
                  }
                );
                setOwnershipCost(res);
              } catch {
                setOwnershipCost(null);
              } finally {
                setLoadingOwnership(false);
              }
            }}
          >
            {ownershipCost
              ? "Ocultar coste anual de uso"
              : "Ver coste anual de mantenimiento y uso"}
          </button>

          <button
            type="button"
            disabled={loadingZbe}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={async () => {
              if (zbeResult) {
                setZbeResult(null);
                return;
              }
              setLoadingZbe(true);
              try {
                const res = await apiRequest<ZbeMobilityResult>(
                  `/api/v1/catalog/listings/${slug}/zbe-mobility-check/`,
                  {
                    method: "POST",
                    body: { city: zbeCity, parks_on_street: true },
                  }
                );
                setZbeResult(res);
              } catch {
                setZbeResult(null);
              } finally {
                setLoadingZbe(false);
              }
            }}
          >
            {zbeResult
              ? "Ocultar movilidad ZBE"
              : "Comprobar acceso ZBE y aparcamiento urbano"}
          </button>

          <button
            type="button"
            disabled={loadingResidual}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={async () => {
              if (residualResult) {
                setResidualResult(null);
                return;
              }
              setLoadingResidual(true);
              try {
                const res = await apiRequest<ResidualValueResult>(
                  `/api/v1/catalog/listings/${slug}/residual-value/`,
                  {
                    method: "POST",
                    body: { annual_km: annualKm, horizon_years: 5 },
                  }
                );
                if (res && typeof res.value_5y_eur === "number") {
                  setResidualResult(res);
                }
              } catch {
                setResidualResult(null);
              } finally {
                setLoadingResidual(false);
              }
            }}
          >
            {residualResult
              ? "Ocultar valor futuro"
              : "Proyección de valor futuro y depreciación"}
          </button>

          <button
            type="button"
            disabled={loadingDelivery}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={async () => {
              if (deliveryResult) {
                setDeliveryResult(null);
                return;
              }
              setLoadingDelivery(true);
              try {
                const res = await apiRequest<DeliveryEstimateResult>(
                  `/api/v1/catalog/listings/${slug}/delivery-estimate/`,
                  {
                    method: "POST",
                    body: { destination_city: deliveryCity },
                  }
                );
                if (res && typeof res.open_carrier_eur === "number") {
                  setDeliveryResult(res);
                }
              } catch {
                setDeliveryResult(null);
              } finally {
                setLoadingDelivery(false);
              }
            }}
          >
            {deliveryResult
              ? "Ocultar cálculo de entrega"
              : "Calcular recogida o envío a mi ciudad"}
          </button>

          <button
            type="button"
            disabled={loadingRegionalMatrix}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={async () => {
              if (regionalMatrix) {
                setRegionalMatrix(null);
                return;
              }
              setLoadingRegionalMatrix(true);
              try {
                const res = await apiRequest<RegionalTransferMatrixResponse>(
                  `/api/v1/catalog/listings/${slug}/regional-transfer-matrix/?sale_mode=${saleMode}`
                );
                if (res && Array.isArray(res.regions)) {
                  setRegionalMatrix(res);
                }
              } catch {
                setRegionalMatrix(null);
              } finally {
                setLoadingRegionalMatrix(false);
              }
            }}
          >
            {regionalMatrix
              ? "Ocultar comparativa autonómica"
              : "Comparar impuesto por Comunidad Autónoma"}
          </button>

          <button
            type="button"
            disabled={loadingTripEnergy}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={async () => {
              if (tripEnergyResult) {
                setTripEnergyResult(null);
                return;
              }
              setLoadingTripEnergy(true);
              try {
                const res = await apiRequest<TripEnergyEstimateResult>(
                  `/api/v1/catalog/listings/${slug}/trip-energy-estimate/`,
                  {
                    method: "POST",
                    body: {
                      trip_distance_km: tripDistanceKm,
                      monthly_distance_km: monthlyDistanceKm,
                    },
                  }
                );
                if (res && typeof res.cost_per_100km_eur === "number") {
                  setTripEnergyResult(res);
                }
              } catch {
                setTripEnergyResult(null);
              } finally {
                setLoadingTripEnergy(false);
              }
            }}
          >
            {tripEnergyResult
              ? "Ocultar gasto por viaje o al mes"
              : "Calcular gasto real por viaje o al mes"}
          </button>
        </div>

        {tripEnergyResult && (
          <div
            data-testid="vm-trip-energy-panel"
            className="vm-surface-enter"
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-emerald)",
              display: "grid",
              gap: "12px",
              minWidth: 0,
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: "0.95rem" }}>
                Gasto energético orientativo por trayecto y al mes
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                Calculado en servidor según su motorización y tarifa media actual ({tripEnergyResult.unit_price_label_es}).
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 145px), 1fr))",
                gap: "10px",
                alignItems: "end",
              }}
            >
              <div>
                <label
                  htmlFor="trip-dist-km"
                  style={{ display: "block", fontSize: "0.76rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Trayecto solo ida (km)
                </label>
                <input
                  id="trip-dist-km"
                  type="number"
                  min={10}
                  max={5000}
                  step={25}
                  className="vm-input"
                  value={tripDistanceKm}
                  onChange={(e) => setTripDistanceKm(Number(e.target.value) || 300)}
                />
              </div>

              <div>
                <label
                  htmlFor="trip-monthly-km"
                  style={{ display: "block", fontSize: "0.76rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Recorrido mensual (km)
                </label>
                <input
                  id="trip-monthly-km"
                  type="number"
                  min={50}
                  max={15000}
                  step={100}
                  className="vm-input"
                  value={monthlyDistanceKm}
                  onChange={(e) => setMonthlyDistanceKm(Number(e.target.value) || 1200)}
                />
              </div>

              <div>
                <button
                  type="button"
                  disabled={loadingTripEnergy}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  style={{ width: "100%" }}
                  onClick={async () => {
                    setLoadingTripEnergy(true);
                    try {
                      const res = await apiRequest<TripEnergyEstimateResult>(
                        `/api/v1/catalog/listings/${slug}/trip-energy-estimate/`,
                        {
                          method: "POST",
                          body: {
                            trip_distance_km: tripDistanceKm,
                            monthly_distance_km: monthlyDistanceKm,
                          },
                        }
                      );
                      if (res && typeof res.cost_per_100km_eur === "number") {
                        setTripEnergyResult(res);
                      }
                    } catch {
                      // silencioso
                    } finally {
                      setLoadingTripEnergy(false);
                    }
                  }}
                >
                  {loadingTripEnergy ? "Calculando..." : "Recalcular viaje"}
                </button>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 132px), 1fr))",
                gap: "10px",
              }}
            >
              <div
                style={{
                  padding: "10px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Consumo medio</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "0.96rem", marginTop: "2px" }}>
                  {tripEnergyResult.consumption_label_es}
                </div>
              </div>

              <div
                style={{
                  padding: "10px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Coste cada 100 km</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "0.96rem", marginTop: "2px" }}>
                  {formatPrice(tripEnergyResult.cost_per_100km_eur)}
                </div>
              </div>

              <div
                style={{
                  padding: "10px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Ida y vuelta</div>
                <div
                  className="vm-mono"
                  style={{ fontWeight: 700, fontSize: "0.96rem", color: "var(--vm-accent-ink)", marginTop: "2px" }}
                >
                  {formatPrice(tripEnergyResult.trip_round_trip_eur)}
                </div>
              </div>

              <div
                style={{
                  padding: "10px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Gasto mensual est.</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "0.96rem", marginTop: "2px" }}>
                  {formatPrice(tripEnergyResult.monthly_energy_eur)}
                </div>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
              {tripEnergyResult.summary_es}
            </p>
          </div>
        )}

        {regionalMatrix && (
          <div
            data-testid="vm-regional-matrix-panel"
            className="vm-surface-enter"
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-emerald)",
              display: "grid",
              gap: "10px",
              minWidth: 0,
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
              <div>
                <h3 style={{ margin: 0, fontSize: "0.95rem" }}>
                  Comparativa oficial de transferencia por Comunidad Autónoma
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                  Calculada al 100 % en servidor según tu modalidad fiscal actual. Pulsa cualquier comunidad para aplicarla al instante.
                </p>
              </div>
              {regionalMatrix.max_regional_saving_eur > 0 && (
                <span className="vm-badge vm-badge-accent">
                  Diferencia máxima: {formatPrice(regionalMatrix.max_regional_saving_eur)}
                </span>
              )}
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Tabla comparativa autonómica de impuestos"
              style={{ overflowX: "auto", maxWidth: "100%" }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.8125rem",
                  minWidth: "460px",
                }}
              >
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--vm-border-subtle)", textAlign: "left" }}>
                    <th style={{ padding: "8px 6px", color: "var(--vm-text-secondary)", fontWeight: 600 }}>Comunidad</th>
                    <th style={{ padding: "8px 6px", color: "var(--vm-text-secondary)", fontWeight: 600 }}>Tipo ITP</th>
                    <th style={{ padding: "8px 6px", color: "var(--vm-text-secondary)", fontWeight: 600 }}>Impuesto</th>
                    <th style={{ padding: "8px 6px", color: "var(--vm-text-secondary)", fontWeight: 600 }}>Llave en mano</th>
                    <th style={{ padding: "8px 6px", color: "var(--vm-text-secondary)", fontWeight: 600 }}>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {regionalMatrix.regions.map((row) => {
                    const isCurrent = row.region === selectedRegion;
                    return (
                      <tr
                        key={row.region}
                        style={{
                          borderBottom: "1px solid var(--vm-border-subtle)",
                          backgroundColor: isCurrent ? "rgba(16, 61, 43, 0.34)" : "transparent",
                        }}
                      >
                        <td style={{ padding: "8px 6px", fontWeight: isCurrent ? 700 : 500 }}>
                          <span>{row.region}</span>
                          {row.is_lowest_tax && regionalMatrix.max_regional_saving_eur > 0 && (
                            <span
                              className="vm-badge vm-badge-accent"
                              style={{ marginLeft: "6px", fontSize: "0.75rem", padding: "1px 6px" }}
                            >
                              Menor carga
                            </span>
                          )}
                        </td>
                        <td className="vm-mono" style={{ padding: "8px 6px" }}>
                          {row.itp_rate_pct} %
                        </td>
                        <td className="vm-mono" style={{ padding: "8px 6px" }}>
                          {formatPrice(row.itp_tax_eur)}
                        </td>
                        <td
                          className="vm-mono"
                          style={{
                            padding: "8px 6px",
                            fontWeight: 700,
                            color: row.is_lowest_tax ? "var(--vm-accent-ink)" : "var(--vm-text-primary)",
                          }}
                        >
                          {formatPrice(row.total_acquisition_eur)}
                        </td>
                        <td style={{ padding: "8px 6px" }}>
                          <button
                            type="button"
                            aria-label={isCurrent ? `Seleccionada: ${row.region}` : `Aplicar ${row.region}`}
                            disabled={isCurrent}
                            onClick={() => setSelectedRegion(row.region)}
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{ minHeight: "30px", padding: "4px 10px", fontSize: "0.78rem" }}
                          >
                            {isCurrent ? "Seleccionada" : "Aplicar"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {ownershipCost && (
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
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <div>
                <strong style={{ fontSize: "0.9rem" }}>
                  Coste anual estimado: {formatPrice(ownershipCost.total_annual_eur)} ({formatPrice(ownershipCost.total_monthly_eur)}/mes)
                </strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <label htmlFor="tco-annual-km" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                  Uso anual:
                </label>
                <select
                  id="tco-annual-km"
                  className="vm-select"
                  value={annualKm}
                  onChange={async (e) => {
                    const nextKm = Number(e.target.value);
                    setAnnualKm(nextKm);
                    try {
                      const res = await apiRequest<OwnershipCostResult>(
                        `/api/v1/catalog/listings/${slug}/ownership-cost/`,
                        { method: "POST", body: { annual_km: nextKm } }
                      );
                      setOwnershipCost(res);
                    } catch {
                      // silencioso
                    }
                  }}
                  style={{ minHeight: "34px", width: "auto" }}
                >
                  <option value={10000}>10.000 km/año</option>
                  <option value={15000}>15.000 km/año</option>
                  <option value={25000}>25.000 km/año</option>
                </select>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "8px" }}>
              {(ownershipCost.breakdown ?? []).map((row, idx) => (
                <div key={idx} style={{ fontSize: "0.82rem" }}>
                  <div style={{ fontWeight: 600 }}>
                    {row.concept}: <span className="vm-mono">{formatPrice(row.annual_eur)}</span>
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>{row.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {zbeResult && (
          <div
            style={{
              padding: "14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              display: "grid",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <strong style={{ fontSize: "0.9rem", color: "var(--vm-brand-accent)" }}>
                {zbeResult.verdict_title_es}
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <label htmlFor="zbe-city-sel" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                  Ciudad:
                </label>
                <select
                  id="zbe-city-sel"
                  className="vm-select"
                  value={zbeCity}
                  onChange={async (e) => {
                    const nextCity = e.target.value;
                    setZbeCity(nextCity);
                    try {
                      const res = await apiRequest<ZbeMobilityResult>(
                        `/api/v1/catalog/listings/${slug}/zbe-mobility-check/`,
                        { method: "POST", body: { city: nextCity, parks_on_street: true } }
                      );
                      setZbeResult(res);
                    } catch {
                      // silencioso
                    }
                  }}
                  style={{ minHeight: "34px", width: "auto" }}
                >
                  {["Madrid", "Barcelona", "Valencia", "Sevilla", "Málaga", "Bilbao", "Zaragoza", "Cáceres"].map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-primary)" }}>
              {zbeResult.explanation_es}
            </p>
            {zbeResult.estimated_annual_urban_saving_eur > 0 && (
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                Ahorro urbano estimado en zona regulada e IVTM:{" "}
                <strong className="vm-mono">{formatPrice(zbeResult.estimated_annual_urban_saving_eur)}/año</strong>
              </div>
            )}
          </div>
        )}

        {residualResult && (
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
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                <span className="vm-badge vm-badge-accent" style={{ fontWeight: 700 }}>
                  {residualResult.retention_tier_label_es}
                </span>
                <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                  Depreciación neta estimada:{" "}
                  <strong className="vm-mono" style={{ color: "var(--vm-text-primary)" }}>
                    {formatPrice(residualResult.monthly_net_depreciation_eur)}/mes
                  </strong>
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <label htmlFor="res-km-sel" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                  Uso:
                </label>
                <select
                  id="res-km-sel"
                  className="vm-select"
                  value={residualResult.annual_km}
                  onChange={async (e) => {
                    const nextKm = Number(e.target.value);
                    setAnnualKm(nextKm);
                    try {
                      const res = await apiRequest<ResidualValueResult>(
                        `/api/v1/catalog/listings/${slug}/residual-value/`,
                        { method: "POST", body: { annual_km: nextKm, horizon_years: 5 } }
                      );
                      if (res && typeof res.value_5y_eur === "number") {
                        setResidualResult(res);
                      }
                    } catch {
                      // silencioso
                    }
                  }}
                  style={{ minHeight: "34px", width: "auto" }}
                >
                  <option value={10000}>10.000 km/año</option>
                  <option value={15000}>15.000 km/año</option>
                  <option value={25000}>25.000 km/año</option>
                  <option value={35000}>35.000 km/año</option>
                </select>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
                gap: "10px",
              }}
            >
              <div style={{ padding: "10px", borderRadius: "var(--vm-radius-sm)", backgroundColor: "var(--vm-bg-surface)", border: "1px solid var(--vm-border-subtle)" }}>
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Valor estimado en 1 año</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem", marginTop: "2px" }}>
                  {formatPrice(residualResult.value_1y_eur)}
                </div>
              </div>
              <div style={{ padding: "10px", borderRadius: "var(--vm-radius-sm)", backgroundColor: "var(--vm-bg-surface)", border: "1px solid var(--vm-border-subtle)" }}>
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
                  En 3 años ({residualResult.retention_3y_pct}%)
                </div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem", marginTop: "2px" }}>
                  {formatPrice(residualResult.value_3y_eur)}
                </div>
              </div>
              <div style={{ padding: "10px", borderRadius: "var(--vm-radius-sm)", backgroundColor: "var(--vm-bg-surface)", border: "1px solid var(--vm-border-subtle)" }}>
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
                  En 5 años ({residualResult.retention_5y_pct}%)
                </div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem", color: "var(--vm-accent-ink)", marginTop: "2px" }}>
                  {formatPrice(residualResult.value_5y_eur)}
                </div>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
              {residualResult.plain_summary_es}
            </p>
          </div>
        )}

        {deliveryResult && (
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
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <strong style={{ fontSize: "0.9rem" }}>
                Estimación orientativa de recogida o transporte hasta tu ciudad
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <label htmlFor="deliv-city-sel" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                  Destino:
                </label>
                <select
                  id="deliv-city-sel"
                  className="vm-select"
                  value={deliveryResult.destination_city || deliveryCity}
                  onChange={async (e) => {
                    const nextCity = e.target.value;
                    setDeliveryCity(nextCity);
                    try {
                      const res = await apiRequest<DeliveryEstimateResult>(
                        `/api/v1/catalog/listings/${slug}/delivery-estimate/`,
                        { method: "POST", body: { destination_city: nextCity } }
                      );
                      if (res && typeof res.open_carrier_eur === "number") {
                        setDeliveryResult(res);
                      }
                    } catch {
                      // silencioso
                    }
                  }}
                  style={{ minHeight: "34px", width: "auto" }}
                >
                  {(deliveryResult.supported_cities?.length
                    ? deliveryResult.supported_cities
                    : ["Madrid", "Cáceres", "Barcelona", "Valencia", "Sevilla", "Málaga", "Bilbao", "Zaragoza", "Palma"]
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
                gap: "10px",
              }}
            >
              <div style={{ padding: "10px", borderRadius: "var(--vm-radius-sm)", backgroundColor: "var(--vm-bg-surface)", border: "1px solid var(--vm-border-subtle)" }}>
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Recogida personal</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem", color: "var(--vm-accent-ink)", marginTop: "2px" }}>
                  {formatPrice(deliveryResult.personal_pickup_eur)}
                </div>
              </div>
              <div style={{ padding: "10px", borderRadius: "var(--vm-radius-sm)", backgroundColor: "var(--vm-bg-surface)", border: "1px solid var(--vm-border-subtle)" }}>
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Portavehículos abierto</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem", marginTop: "2px" }}>
                  {formatPrice(deliveryResult.open_carrier_eur)}
                </div>
              </div>
              <div style={{ padding: "10px", borderRadius: "var(--vm-radius-sm)", backgroundColor: "var(--vm-bg-surface)", border: "1px solid var(--vm-border-subtle)" }}>
                <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Transporte cubierto</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem", marginTop: "2px" }}>
                  {formatPrice(deliveryResult.enclosed_carrier_eur)}
                </div>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
              {deliveryResult.summary_es}
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
