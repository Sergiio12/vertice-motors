import React from "react";
import { useLocation } from "react-router-dom";
import { Scale, X } from "lucide-react";
import { useCompare } from "../context/CompareContext";
import { usePlatform } from "../context/PlatformContext";

export const CompareDock: React.FC = () => {
  const { compared, isModalOpen, openCompareModal, removeFromCompare, clearCompare } = useCompare();
  const { isFeatureEnabled } = usePlatform();
  const location = useLocation();

  const isShowroomRoute =
    location.pathname === "/" ||
    location.pathname.startsWith("/catalogo") ||
    location.pathname.startsWith("/vehiculo/");

  if (
    !isShowroomRoute ||
    !isFeatureEnabled("vehicle_comparison") ||
    compared.length === 0 ||
    isModalOpen
  ) {
    return null;
  }

  const isVehicleDetailRoute = location.pathname.startsWith("/vehiculo/");

  return (
    <aside
      aria-label="Selección activa del comparador"
      className={`vm-compare-dock${isVehicleDetailRoute ? " vm-compare-dock--above-cta" : ""}`}
      style={{
        position: "fixed",
        bottom: "max(14px, env(safe-area-inset-bottom))",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 62,
        width: "min(94vw, 760px)",
        backgroundColor: "var(--vm-bg-surface)",
        border: "1px solid var(--vm-border-emerald)",
        borderRadius: "var(--vm-radius-lg)",
        boxShadow: "var(--vm-shadow-elevated)",
        padding: "8px 12px",
        display: "grid",
        gap: "6px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "nowrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontWeight: 700,
            fontSize: "0.78rem",
            color: "var(--vm-text-primary)",
            whiteSpace: "nowrap",
          }}
        >
          <Scale
            size={14}
            aria-hidden="true"
            style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }}
          />
          Comparador ({compared.length}/3)
        </span>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          <button
            type="button"
            className="vm-btn vm-btn-ghost"
            onClick={clearCompare}
            style={{ minHeight: "34px", padding: "4px 7px", fontSize: "0.75rem" }}
          >
            Vaciar
          </button>
          <button
            type="button"
            className="vm-btn vm-btn-primary"
            onPointerEnter={() => void import("./CompareModal")}
            onFocus={() => void import("./CompareModal")}
            onClick={openCompareModal}
            style={{
              minHeight: "34px",
              padding: "4px 10px",
              fontSize: "0.76rem",
              whiteSpace: "nowrap",
            }}
          >
            Abrir comparador
          </button>
        </div>
      </div>

      <div className="vm-pill-rail" style={{ gap: "6px" }}>
        {compared.map((item) => (
          <span
            key={item.public_id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              flexShrink: 0,
              whiteSpace: "nowrap",
              padding: "3px 8px 3px 10px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              fontSize: "0.78rem",
              color: "var(--vm-text-primary)",
            }}
          >
            <span>
              {item.brand_name} {item.model_name}
            </span>
            <button
              type="button"
              onClick={() => removeFromCompare(item.public_id)}
              aria-label={`Quitar ${item.title} del comparador`}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--vm-text-secondary)",
                cursor: "pointer",
                padding: "4px",
                minWidth: "28px",
                minHeight: "28px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>
    </aside>
  );
};
