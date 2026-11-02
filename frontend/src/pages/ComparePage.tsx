import React, { useEffect } from "react";
import { CompareComparisonSurface } from "../components/CompareModal";
import { usePlatform } from "../context/PlatformContext";

export const ComparePage: React.FC = () => {
  const { config, uiLabel } = usePlatform();
  const pageTitle = uiLabel("comparator_title", "Comparador de vehículos");

  useEffect(() => {
    document.title = `${pageTitle || "Comparador"} — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [pageTitle, config.sections.visual_identity.brand_name]);

  return (
    <section className="vm-container vm-page-shell">
      <div className="vm-card vm-surface-enter" style={{ padding: "clamp(16px, 3vw, 24px)" }}>
        <CompareComparisonSurface embeddedInPage />
      </div>
    </section>
  );
};
