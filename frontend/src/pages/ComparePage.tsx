import React from "react";
import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { useCompare } from "../context/CompareContext";
import { usePlatform } from "../context/PlatformContext";

export const ComparePage: React.FC = () => {
  const { compared, toggleCompare, clearCompare } = useCompare();
  const { formatPrice, formatMileage, config } = usePlatform();
  const powerUnit = config.sections.regional.power_unit || "CV";

  if (compared.length === 0) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ textAlign: "center", paddingBlock: "var(--vm-space-7)" }}>
          <h1 style={{ fontSize: "1.75rem" }}>Comparador técnico de vehículos</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
            Seleccione hasta tres coches o motocicletas desde el catálogo para contrastar precio, potencia, kilometraje y equipamiento en paralelo.
          </p>
          <Link to="/catalogo" className="vm-btn vm-btn-primary">
            Explorar inventario
          </Link>
        </div>
      </div>
    );
  }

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
          <h1>Comparativa técnica ({compared.length}/3)</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            Contraste directo de especificaciones verificadas.
          </p>
        </div>
        <button type="button" onClick={clearCompare} className="vm-btn vm-btn-ghost vm-btn-sm">
          <Trash2 size={15} aria-hidden="true" />
          <span>Vaciar comparador</span>
        </button>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            backgroundColor: "var(--vm-bg-surface)",
            border: "1px solid var(--vm-border-subtle)",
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
                  minWidth: "160px",
                }}
              >
                Atributo
              </th>
              {compared.map((v) => (
                <th
                  key={v.public_id}
                  scope="col"
                  style={{
                    textAlign: "left",
                    padding: "16px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                    minWidth: "240px",
                  }}
                >
                  <img
                    src={v.primary_image}
                    alt={v.title}
                    style={{
                      width: "100%",
                      height: "140px",
                      objectFit: "cover",
                      borderRadius: "var(--vm-radius-md)",
                      marginBottom: "10px",
                    }}
                  />
                  <div style={{ fontSize: "1rem", marginBottom: "8px" }}>
                    <Link to={`/vehiculo/${v.slug}`}>{v.title}</Link>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCompare(v)}
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                  >
                    Quitar
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              { label: "Precio", render: (v: (typeof compared)[number]) => formatPrice(v.price_eur) },
              { label: "Categoría", render: (v: (typeof compared)[number]) => v.category_name },
              { label: "Año", render: (v: (typeof compared)[number]) => String(v.year) },
              { label: "Kilometraje", render: (v: (typeof compared)[number]) => formatMileage(v.mileage_km) },
              { label: "Potencia", render: (v: (typeof compared)[number]) => `${v.power_cv} ${powerUnit}` },
              { label: "Combustible", render: (v: (typeof compared)[number]) => v.fuel_type },
              { label: "Transmisión", render: (v: (typeof compared)[number]) => v.transmission },
              { label: "Ubicación", render: (v: (typeof compared)[number]) => `${v.city} (${v.province})` },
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
                {compared.map((v) => (
                  <td
                    key={v.public_id}
                    className="vm-mono"
                    style={{
                      padding: "14px 16px",
                      borderBottom: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    {row.render(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
