import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Award, SlidersHorizontal, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useCompare } from "../context/CompareContext";
import { usePlatform } from "../context/PlatformContext";
import type { ServerComparisonResponse } from "../types/domain";

const FUEL_HUMAN: Record<string, string> = {
  gasolina: "Gasolina",
  diesel: "Diésel",
  hibrido: "Híbrido",
  electrico: "100 % Eléctrico",
};

const TRANSMISSION_HUMAN: Record<string, string> = {
  automatico: "Automático",
  manual: "Manual",
};

const DEFAULT_REGIONS = [
  "Madrid",
  "Cataluña",
  "Andalucía",
  "Comunidad Valenciana",
  "Galicia",
  "País Vasco",
  "Extremadura",
  "Castilla y León",
  "Canarias",
  "Otras comunidades",
];

export const ComparePage: React.FC = () => {
  const { compared, toggleCompare, clearCompare } = useCompare();
  const { formatPrice, formatMileage, config } = usePlatform();
  const powerUnit = config.sections.regional.power_unit || "CV";
  const configuredRegions = Object.keys(
    config.sections.regional.transfer_tax_rates_by_region || {}
  );
  const availableRegions = configuredRegions.length > 0 ? configuredRegions : DEFAULT_REGIONS;

  const [region, setRegion] = useState<string>("Madrid");
  const [annualKm, setAnnualKm] = useState<number>(15000);
  const [horizonYears, setHorizonYears] = useState<number>(5);
  const [matrix, setMatrix] = useState<ServerComparisonResponse | null>(null);

  useEffect(() => {
    if (compared.length === 0) {
      setMatrix(null);
      return;
    }
    let active = true;
    void apiRequest<ServerComparisonResponse>("/api/v1/catalog/compare/", {
      method: "POST",
      body: {
        public_ids: compared.map((c) => c.public_id),
        region,
        annual_km: annualKm,
        horizon_years: horizonYears,
      },
    })
      .then((res) => {
        if (active && res?.highlights) {
          setMatrix(res);
        }
      })
      .catch(() => {
        if (active) setMatrix(null);
      });
    return () => {
      active = false;
    };
  }, [compared, region, annualKm, horizonYears]);

  if (compared.length === 0) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ textAlign: "center", paddingBlock: "var(--vm-space-7)" }}>
          <h1 style={{ fontSize: "1.75rem" }}>Comparador visual de vehículos</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
            Pulsa el botón «Comparar» en hasta tres coches o motos del catálogo para ver de un vistazo cuál tiene mejor precio llave en mano, menor gasto anual o más potencia.
          </p>
          <Link to="/catalogo" className="vm-btn vm-btn-primary">
            Ver vehículos disponibles
          </Link>
        </div>
      </div>
    );
  }

  const vehicles = matrix?.vehicles?.length ? matrix.vehicles : compared;
  const highlights = matrix?.highlights;
  const remainingSlots = matrix?.remaining_slots;
  const activeRegion = matrix?.profile?.region || region;
  const activeAnnualKm = matrix?.profile?.annual_km || annualKm;
  const activeHorizonYears = matrix?.profile?.horizon_years || horizonYears;

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "16px",
          marginBottom: "var(--vm-space-5)",
        }}
      >
        <div>
          <h1>Comparativa lado a lado ({vehicles.length}/3)</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            Nuestro servidor calcula el precio real llave en mano y el gasto total según tu comunidad y tus kilómetros anuales.
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          {vehicles.length < 3 && (
            <Link to="/catalogo" className="vm-btn vm-btn-secondary vm-btn-sm">
              {typeof remainingSlots === "number"
                ? `+ Añadir otro vehículo (${remainingSlots} libre${remainingSlots === 1 ? "" : "s"})`
                : "+ Añadir otro vehículo"}
            </Link>
          )}
          <button type="button" onClick={clearCompare} className="vm-btn vm-btn-ghost vm-btn-sm">
            <Trash2 size={15} aria-hidden="true" />
            <span>Quitar todos</span>
          </button>
        </div>
      </div>

      <section
        className="vm-panel"
        aria-label="Personalizar perfil de compra y uso"
        style={{
          marginBottom: "var(--vm-space-4)",
          display: "grid",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, fontSize: "0.925rem" }}>
          <SlidersHorizontal size={16} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
          <span>Ajusta la comparativa a tu caso real (cálculo 100 % en servidor)</span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "12px",
          }}
        >
          <div className="vm-field">
            <label htmlFor="cmp-region" className="vm-label">
              Comunidad Autónoma (impuestos)
            </label>
            <select
              id="cmp-region"
              className="vm-select"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            >
              {availableRegions.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <div className="vm-field">
            <label htmlFor="cmp-annual-km" className="vm-label">
              Kilómetros al año
            </label>
            <select
              id="cmp-annual-km"
              className="vm-select"
              value={annualKm}
              onChange={(e) => setAnnualKm(Number(e.target.value))}
            >
              <option value={8000}>8.000 km al año (uso urbano ocasional)</option>
              <option value={15000}>15.000 km al año (uso medio habitual)</option>
              <option value={25000}>25.000 km al año (viajes frecuentes)</option>
              <option value={35000}>35.000 km al año (uso intensivo)</option>
            </select>
          </div>

          <div className="vm-field">
            <label htmlFor="cmp-horizon" className="vm-label">
              Años que planeas tenerlo
            </label>
            <select
              id="cmp-horizon"
              className="vm-select"
              value={horizonYears}
              onChange={(e) => setHorizonYears(Number(e.target.value))}
            >
              <option value={3}>3 años</option>
              <option value={5}>5 años</option>
              <option value={7}>7 años</option>
            </select>
          </div>
        </div>
      </section>

      {highlights?.verdict_es && (
        <div
          className="vm-panel"
          style={{
            marginBottom: "var(--vm-space-5)",
            border: "1px solid var(--vm-border-strong)",
            backgroundColor: "var(--vm-bg-elevated)",
            display: "grid",
            gap: "6px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "0.95rem" }}>
            <Award size={17} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
            <span>Resumen objetivo para ayudarte a decidir</span>
          </div>
          <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.925rem", maxWidth: "none" }}>
            {highlights.verdict_es}
          </p>
        </div>
      )}

      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            backgroundColor: "var(--vm-bg-surface)",
            border: "1px solid var(--vm-border-subtle)",
            borderRadius: "var(--vm-radius-lg)",
            overflow: "hidden",
          }}
        >
          <thead>
            <tr>
              <th
                scope="col"
                style={{
                  textAlign: "left",
                  padding: "16px",
                  borderBottom: "1px solid var(--vm-border-subtle)",
                  minWidth: "185px",
                }}
              >
                Característica
              </th>
              {vehicles.map((v) => {
                const imgSrc = v.primary_image || v.cover_image_url;
                return (
                  <th
                    key={v.public_id}
                    scope="col"
                    style={{
                      textAlign: "left",
                      padding: "16px",
                      borderBottom: "1px solid var(--vm-border-subtle)",
                      minWidth: "250px",
                    }}
                  >
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={v.title}
                        style={{
                          width: "100%",
                          height: "150px",
                          objectFit: "cover",
                          borderRadius: "var(--vm-radius-md)",
                          marginBottom: "10px",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "150px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "var(--vm-bg-elevated)",
                          color: "var(--vm-text-secondary)",
                          fontSize: "0.875rem",
                          borderRadius: "var(--vm-radius-md)",
                          marginBottom: "10px",
                        }}
                      >
                        {v.brand_name} {v.model_name}
                      </div>
                    )}
                    <div style={{ fontSize: "1.05rem", marginBottom: "10px" }}>
                      <Link to={`/vehiculo/${v.slug}`}>{v.title}</Link>
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <Link to={`/vehiculo/${v.slug}`} className="vm-btn vm-btn-primary vm-btn-sm">
                        Ver ficha
                      </Link>
                      <button
                        type="button"
                        onClick={() => toggleCompare(v)}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                      >
                        Quitar
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {[
              {
                label: "Precio al contado",
                winnerId: highlights?.best_price_public_id,
                winnerLabel: "Mejor precio",
                render: (v: (typeof vehicles)[number]) => formatPrice(v.price_eur),
              },
              {
                label: `Precio llave en mano (${activeRegion})`,
                winnerId: highlights?.best_turnkey_public_id ?? null,
                winnerLabel: "Mejor llave en mano",
                render: (v: (typeof vehicles)[number]) =>
                  highlights?.turnkey_price_eur?.[v.public_id]
                    ? formatPrice(highlights.turnkey_price_eur[v.public_id])
                    : "—",
              },
              {
                label: "Cuota mensual orientativa",
                winnerId: highlights?.lowest_monthly_public_id ?? null,
                winnerLabel: "Cuota más baja",
                render: (v: (typeof vehicles)[number]) => {
                  const monthly = v.monthly_from_eur ?? (v as { estimated_monthly_eur?: number }).estimated_monthly_eur;
                  return monthly ? `Desde ${formatPrice(monthly)}/mes` : "—";
                },
              },
              {
                label: `Gasto anual de uso (${formatMileage(activeAnnualKm)})`,
                winnerId: highlights?.lowest_tco_public_id ?? null,
                winnerLabel: "Menor gasto anual",
                render: (v: (typeof vehicles)[number]) =>
                  highlights?.annual_tco_eur?.[v.public_id]
                    ? `${formatPrice(highlights.annual_tco_eur[v.public_id])}/año`
                    : "—",
              },
              {
                label: `Desembolso total estimado (${activeHorizonYears} años)`,
                winnerId: highlights?.best_horizon_outlay_public_id ?? null,
                winnerLabel: "Menor coste total",
                render: (v: (typeof vehicles)[number]) =>
                  highlights?.horizon_total_outlay_eur?.[v.public_id]
                    ? formatPrice(highlights.horizon_total_outlay_eur[v.public_id])
                    : "—",
              },
              {
                label: "Valoración frente a mercado",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => v.price_indicator?.label ?? "—",
              },
              {
                label: "Etiqueta ambiental DGT",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => v.environmental_badge?.label ?? "Consultar",
              },
              {
                label: "Tipo de vehículo",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => v.category_name,
              },
              {
                label: "Año de matriculación",
                winnerId: highlights?.newest_year_public_id,
                winnerLabel: "Más reciente",
                render: (v: (typeof vehicles)[number]) => String(v.year),
              },
              {
                label: "Kilómetros recorridos",
                winnerId: highlights?.lowest_mileage_public_id,
                winnerLabel: "Menos kilómetros",
                render: (v: (typeof vehicles)[number]) => formatMileage(v.mileage_km),
              },
              {
                label: "Potencia del motor",
                winnerId: highlights?.highest_power_public_id,
                winnerLabel: "Mayor potencia",
                render: (v: (typeof vehicles)[number]) => `${v.power_cv} ${powerUnit}`,
              },
              {
                label: "Relación precio / potencia",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) =>
                  highlights?.price_per_cv_eur?.[v.public_id]
                    ? `${formatPrice(highlights.price_per_cv_eur[v.public_id])} por ${powerUnit}`
                    : "—",
              },
              {
                label: "Combustible / Energía",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => FUEL_HUMAN[v.fuel_type] ?? v.fuel_type,
              },
              {
                label: "Consumo homologado (WLTP)",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => v.consumption_label_es || "Consultar ficha",
              },
              {
                label: "Cambio de marchas",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => TRANSMISSION_HUMAN[v.transmission] ?? v.transmission,
              },
              {
                label: "Equipamiento diferencial",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => {
                  const diff = highlights?.differential_equipment?.[v.public_id];
                  const fallbackEq = v.equipment_list ?? v.commercial_tags ?? [];
                  const shown = diff && diff.length > 0 ? diff : fallbackEq;
                  return shown.length > 0 ? shown.slice(0, 4).join(" · ") : "Equipamiento de serie";
                },
              },
              {
                label: "Dónde se encuentra",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) =>
                  v.city && v.province && v.city.trim().toLowerCase() === v.province.trim().toLowerCase()
                    ? v.city
                    : `${v.city} (${v.province})`,
              },
            ].map((row) => (
              <tr key={row.label}>
                <th
                  scope="row"
                  style={{
                    textAlign: "left",
                    padding: "14px 16px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                    color: "var(--vm-text-secondary)",
                    fontWeight: 600,
                  }}
                >
                  {row.label}
                </th>
                {vehicles.map((v) => {
                  const isWinner = Boolean(row.winnerId && vehicles.length > 1 && row.winnerId === v.public_id);
                  return (
                    <td
                      key={v.public_id}
                      className="vm-mono"
                      style={{
                        padding: "14px 16px",
                        borderBottom: "1px solid var(--vm-border-subtle)",
                        backgroundColor: isWinner ? "rgba(53, 200, 121, 0.11)" : "transparent",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: isWinner ? 700 : 500 }}>{row.render(v)}</span>
                        {isWinner && (
                          <span
                            className="vm-badge vm-badge-accent"
                            style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            <Award size={12} aria-hidden="true" />
                            {row.winnerLabel}
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
