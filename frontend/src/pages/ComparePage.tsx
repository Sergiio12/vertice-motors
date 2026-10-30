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
    <section className="vm-container" style={{ padding: "var(--vm-space-8) 0 var(--vm-space-12)" }}>
      <div className="vm-card" style={{ padding: "24px" }}>
        <CompareComparisonSurface embeddedInPage />
      </div>
    </section>
  );
};
