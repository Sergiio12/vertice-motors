import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Award, Trash2 } from "lucide-react";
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

export const ComparePage: React.FC = () => {
  const { compared, toggleCompare, clearCompare } = useCompare();
  const { formatPrice, formatMileage, config } = usePlatform();
  const powerUnit = config.sections.regional.power_unit || "CV";
  const [matrix, setMatrix] = useState<ServerComparisonResponse | null>(null);

  useEffect(() => {
    if (compared.length === 0) {
      setMatrix(null);
      return;
    }
    let active = true;
    void apiRequest<ServerComparisonResponse>("/api/v1/catalog/compare/", {
      method: "POST",
      body: { public_ids: compared.map((c) => c.public_id) },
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
  }, [compared]);

  if (compared.length === 0) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ textAlign: "center", paddingBlock: "var(--vm-space-7)" }}>
          <h1 style={{ fontSize: "1.75rem" }}>Comparador visual de vehículos</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
            Pulsa el botón «Comparar» en hasta tres coches o motos del catálogo para ver de un vistazo cuál tiene mejor precio, menos kilómetros o más potencia.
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
            Nuestro sistema destaca automáticamente el mejor dato de cada fila para ayudarte a decidir sin complicaciones.
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          {vehicles.length < 3 && (
            <Link to="/catalogo" className="vm-btn vm-btn-secondary vm-btn-sm">
              + Añadir otro vehículo ({3 - vehicles.length} libre{3 - vehicles.length === 1 ? "" : "s"})
            </Link>
          )}
          <button type="button" onClick={clearCompare} className="vm-btn vm-btn-ghost vm-btn-sm">
            <Trash2 size={15} aria-hidden="true" />
            <span>Quitar todos</span>
          </button>
        </div>
      </div>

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
                  minWidth: "170px",
                }}
              >
                Característica
              </th>
              {vehicles.map((v) => (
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
                  {v.primary_image ? (
                    <img
                      src={v.primary_image}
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
              ))}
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
                label: "Cuota mensual orientativa",
                winnerId: highlights?.lowest_monthly_public_id ?? null,
                winnerLabel: "Cuota más baja",
                render: (v: (typeof vehicles)[number]) =>
                  v.monthly_from_eur ? `Desde ${formatPrice(v.monthly_from_eur)}/mes` : "—",
              },
              {
                label: "Gasto anual de uso (15.000 km)",
                winnerId: highlights?.lowest_tco_public_id ?? null,
                winnerLabel: "Menor gasto anual",
                render: (v: (typeof vehicles)[number]) =>
                  highlights?.annual_tco_eur?.[v.public_id]
                    ? `${formatPrice(highlights.annual_tco_eur[v.public_id])}/año`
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
                label: "Cambio de marchas",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => TRANSMISSION_HUMAN[v.transmission] ?? v.transmission,
              },
              {
                label: "Dónde se encuentra",
                winnerId: null,
                winnerLabel: "",
                render: (v: (typeof vehicles)[number]) => `${v.city} (${v.province})`,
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
                        backgroundColor: isWinner ? "rgba(184, 242, 58, 0.06)" : "transparent",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: isWinner ? 700 : 500 }}>{row.render(v)}</span>
                        {isWinner && (
                          <span className="vm-badge vm-badge-accent" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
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
