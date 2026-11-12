import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiRequestError, apiRequest } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import { VehicleListing } from "../../types/domain";

export interface PublishStudioPrefill {
  categorySlug: "coches" | "motos";
  brandSlug?: string;
  modelName?: string;
  title?: string;
  year?: string;
  mileageKm?: string;
  powerCv?: string;
  fuelType?: string;
  transmission?: string;
  province?: string;
  city?: string;
  priceEur?: string;
}

interface AccountPublishStudioTabProps {
  isAdmin: boolean;
  userCity?: string;
  prefill: PublishStudioPrefill | null;
  onConsumePrefill: () => void;
  onListingCreated: () => Promise<void>;
}

export const AccountPublishStudioTab: React.FC<AccountPublishStudioTabProps> = ({
  isAdmin,
  userCity,
  prefill,
  onConsumePrefill,
  onListingCreated,
}) => {
  const [searchParams] = useSearchParams();
  const { config, metadata, formatPrice } = usePlatform();

  const [valuationResult, setValuationResult] = useState<{
    min_recommended_eur: number;
    ideal_recommended_eur: number;
    max_recommended_eur: number;
    suggested_title?: string;
    explanation_es: string;
  } | null>(null);
  const [valuationLoading, setValuationLoading] = useState(false);

  // Simulador 100 % en servidor de importe limpio para el vendedor
  const [netProceedsOpen, setNetProceedsOpen] = useState(false);
  const [outstandingLoanEur, setOutstandingLoanEur] = useState("0");
  const [preSalePrepEur, setPreSalePrepEur] = useState("0");
  const [netProceedsLoading, setNetProceedsLoading] = useState(false);
  const [netProceedsResult, setNetProceedsResult] = useState<{
    asking_price_eur: number;
    outstanding_loan_eur: number;
    pre_sale_prep_eur: number;
    net_in_pocket_eur: number;
    buyer_monthly_from_eur: number;
    buyer_turnkey_eur: number;
    has_loan_payoff: boolean;
    summary_es: string;
  } | null>(null);

  // Formulario limpio de solicitud de publicación de coche o motocicleta
  const [categorySlug, setCategorySlug] = useState<"coches" | "motos">(() =>
    prefill?.categorySlug ?? (searchParams.get("category") === "motos" ? "motos" : "coches")
  );
  const [brandSlug, setBrandSlug] = useState(
    () => prefill?.brandSlug || searchParams.get("brand") || "porsche"
  );
  const [modelName, setModelName] = useState(
    () => prefill?.modelName ?? (searchParams.get("model") || "")
  );
  const [title, setTitle] = useState(() => prefill?.title ?? (searchParams.get("title") || ""));
  const [year, setYear] = useState(() => prefill?.year || searchParams.get("year") || "2024");
  const [mileageKm, setMileageKm] = useState(
    () => prefill?.mileageKm ?? (searchParams.get("km") || "12000")
  );
  const [powerCv, setPowerCv] = useState(
    () => prefill?.powerCv || searchParams.get("cv") || "300"
  );
  const [fuelType, setFuelType] = useState(
    () => prefill?.fuelType || searchParams.get("fuel") || "gasolina"
  );
  const [transmission, setTransmission] = useState(() => prefill?.transmission || "automatico");
  const [priceEur, setPriceEur] = useState(
    () => prefill?.priceEur || searchParams.get("price") || "48900"
  );
  const [province, setProvince] = useState(() => prefill?.province || "Madrid");
  const [city, setCity] = useState(() => prefill?.city || userCity || "Madrid");
  const [color, setColor] = useState("Negro Metalizado");
  const [description, setDescription] = useState("");
  const [adminInitialStatus, setAdminInitialStatus] = useState<"published" | "draft">("published");
  const [dynAttrs, setDynAttrs] = useState<Record<string, string>>({
    carroceria: "Coupé",
    etiqueta_dgt: "C",
    tipo_moto: "Superbike / Sport",
    cilindrada_cc: "998",
    carnet_requerido: "A",
  });
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [submitFeedback, setSubmitFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    setCategorySlug(prefill.categorySlug);
    if (prefill.brandSlug) setBrandSlug(prefill.brandSlug);
    if (prefill.modelName !== undefined) setModelName(prefill.modelName);
    if (prefill.title !== undefined) setTitle(prefill.title);
    if (prefill.year) setYear(prefill.year);
    if (prefill.mileageKm !== undefined) setMileageKm(prefill.mileageKm);
    if (prefill.powerCv) setPowerCv(prefill.powerCv);
    if (prefill.fuelType) setFuelType(prefill.fuelType);
    if (prefill.transmission) setTransmission(prefill.transmission);
    if (prefill.province) setProvince(prefill.province);
    if (prefill.city) setCity(prefill.city);
    if (prefill.priceEur) setPriceEur(prefill.priceEur);
    setSubmitFeedback(null);
    onConsumePrefill();
  }, [prefill, onConsumePrefill]);

  useEffect(() => {
    const firstFile = photoFiles[0];
    if (!firstFile || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      setPhotoPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(firstFile);
    setPhotoPreviewUrl(objUrl);
    return () => {
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objUrl);
      }
    };
  }, [photoFiles]);

  const fallbackBrands =
    categorySlug === "motos"
      ? [
          { slug: "ducati", name: "Ducati", category_slugs: ["motos"] },
          { slug: "bmw", name: "BMW", category_slugs: ["coches", "motos"] },
          { slug: "triumph", name: "Triumph", category_slugs: ["motos"] },
        ]
      : [
          { slug: "porsche", name: "Porsche", category_slugs: ["coches"] },
          { slug: "bmw", name: "BMW", category_slugs: ["coches", "motos"] },
          { slug: "mercedes-benz", name: "Mercedes-Benz", category_slugs: ["coches"] },
        ];

  const categoryBrands =
    metadata.brands.length > 0
      ? metadata.brands.filter(
          (b) => !b.category_slugs?.length || b.category_slugs.includes(categorySlug)
        )
      : fallbackBrands;

  const suggestedModels = (metadata.models ?? []).filter(
    (m) => m.category_slug === categorySlug && (!brandSlug || m.brand_slug === brandSlug)
  );

  const categoryDynamicDefinitions = (metadata.dynamicAttributes ?? []).filter(
    (d) => d.category_slug === categorySlug
  );

  const handleCategoryChange = (nextCategory: "coches" | "motos") => {
    setCategorySlug(nextCategory);
    const matchingBrands =
      metadata.brands.length > 0
        ? metadata.brands.filter(
            (b) => !b.category_slugs?.length || b.category_slugs.includes(nextCategory)
          )
        : nextCategory === "motos"
        ? [{ slug: "ducati", name: "Ducati" }]
        : [{ slug: "porsche", name: "Porsche" }];
    if (matchingBrands.length > 0 && !matchingBrands.some((b) => b.slug === brandSlug)) {
      setBrandSlug(matchingBrands[0].slug);
    }
    if (nextCategory === "motos" && transmission === "automatico") {
      setTransmission("manual");
    }
  };

  const handlePublishRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitFeedback(null);

    const dynamicPayload: Record<string, string | number> = {};
    if (categorySlug === "coches") {
      dynamicPayload.carroceria = dynAttrs.carroceria || "Coupé";
      dynamicPayload.etiqueta_dgt = dynAttrs.etiqueta_dgt || "C";
    } else {
      dynamicPayload.tipo_moto = dynAttrs.tipo_moto || "Superbike / Sport";
      dynamicPayload.cilindrada_cc = Number(dynAttrs.cilindrada_cc || 998);
      dynamicPayload.carnet_requerido = dynAttrs.carnet_requerido || "A";
    }
    for (const def of categoryDynamicDefinitions) {
      if (dynAttrs[def.key] !== undefined && dynAttrs[def.key] !== "") {
        dynamicPayload[def.key] =
          def.field_type === "number" ? Number(dynAttrs[def.key]) : dynAttrs[def.key];
      }
    }

    try {
      const created = await apiRequest<VehicleListing>("/api/v1/seller/listings/", {
        method: "POST",
        body: {
          category_slug: categorySlug,
          brand_slug: brandSlug,
          model_name: modelName.trim(),
          title: title.trim(),
          year: Number(year),
          mileage_km: Number(mileageKm),
          power_cv: Number(powerCv),
          fuel_type: fuelType,
          transmission,
          price_eur: Number(priceEur),
          province: province.trim(),
          city: city.trim(),
          color: color.trim() || "Negro",
          description: description.trim(),
          dynamic_attributes: dynamicPayload,
          ...(isAdmin ? { status: adminInitialStatus } : {}),
        },
      });

      if (photoFiles.length > 0 && created?.public_id) {
        for (let i = 0; i < photoFiles.length; i += 1) {
          const fd = new FormData();
          fd.append("image", photoFiles[i]);
          if (i === 0) fd.append("is_primary", "true");
          await apiRequest(`/api/v1/seller/listings/${created.public_id}/images/`, {
            method: "POST",
            body: fd,
            isFormData: true,
          }).catch(() => null);
        }
      }

      setModelName("");
      setTitle("");
      setDescription("");
      setPhotoFiles([]);
      setSubmitFeedback({
        ok: true,
        text: isAdmin
          ? `Vehículo guardado (${created.status === "draft" ? "en borrador" : "publicado"}).`
          : "Solicitud enviada correctamente. El administrador la revisará y aprobará antes de su publicación.",
      });
      await onListingCreated();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo registrar la solicitud. Revisa los campos obligatorios.";
      setSubmitFeedback({ ok: false, text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEstimateValuation = async () => {
    setValuationLoading(true);
    try {
      const res = await apiRequest<{
        min_recommended_eur: number;
        ideal_recommended_eur: number;
        max_recommended_eur: number;
        suggested_title?: string;
        explanation_es: string;
      }>("/api/v1/catalog/valuation-estimate/", {
        method: "POST",
        body: {
          category_slug: categorySlug,
          brand_slug: brandSlug,
          model_name: modelName.trim() || "Modelo",
          year: Number(year) || 2023,
          mileage_km: Number(mileageKm) || 15000,
          power_cv: Number(powerCv) || 150,
          fuel_type: fuelType,
          transmission,
        },
      });
      setValuationResult(res);
    } catch {
      setValuationResult(null);
    } finally {
      setValuationLoading(false);
    }
  };

        const minDescChars = config.sections.forms_workflows.listing_min_description_chars ?? 40;
        const selectedBrandLabel =
          categoryBrands.find((b) => b.slug === brandSlug)?.name || brandSlug.toUpperCase();
        const liveTitle =
          title.trim() ||
          `${selectedBrandLabel} ${modelName.trim() || "Modelo por indicar"}`.trim();
        const numericPrice = Number(priceEur);
        const numericYear = Number(year);
        const numericKm = Number(mileageKm);
        const numericCv = Number(powerCv);
        const readinessSteps = [
          { ok: Boolean(brandSlug), label: "Marca seleccionada" },
          { ok: modelName.trim().length >= 2, label: "Modelo especificado" },
          { ok: Number.isFinite(numericPrice) && numericPrice >= 500, label: "Precio definido" },
          { ok: Number.isFinite(numericYear) && numericYear >= 1980, label: "Año válido" },
          { ok: mileageKm.trim() !== "" && numericKm >= 0, label: "Kilometraje indicado" },
          { ok: Number.isFinite(numericCv) && numericCv >= 5, label: "Potencia (CV)" },
          { ok: province.trim().length >= 2 && city.trim().length >= 2, label: "Ubicación completa" },
          { ok: description.trim().length >= minDescChars, label: `Descripción (${minDescChars}+ car.)` },
        ];
        const completedCount = readinessSteps.filter((s) => s.ok).length;
        const readinessPct = Math.round((completedCount / readinessSteps.length) * 100);

        return (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
              gap: "24px",
              alignItems: "start",
            }}
          >
            <section className="vm-card" style={{ padding: "24px" }}>
              <h2 style={{ margin: "0 0 6px", fontSize: "1.28rem" }}>
                {isAdmin ? "Registrar vehículo en el catálogo" : "Solicitar publicación de vehículo"}
              </h2>
              <p style={{ margin: "0 0 18px", color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                {isAdmin
                  ? "Como administrador puedes publicar directamente o guardar en borrador interno."
                  : "Completa los datos de tu coche o motocicleta. Un administrador revisará y aprobará la solicitud antes de que sea visible en el catálogo."}
              </p>

              <form onSubmit={handlePublishRequest} style={{ display: "grid", gap: "14px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
              <div>
                <label htmlFor="pub-cat" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Tipo de vehículo
                </label>
                <select
                  id="pub-cat"
                  className="vm-select"
                  value={categorySlug}
                  onChange={(e) => handleCategoryChange(e.target.value as "coches" | "motos")}
                >
                  <option value="coches">Coche</option>
                  <option value="motos">Motocicleta</option>
                </select>
              </div>

              <div>
                <label htmlFor="pub-brand" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Marca
                </label>
                <select
                  id="pub-brand"
                  className="vm-select"
                  value={brandSlug}
                  onChange={(e) => setBrandSlug(e.target.value)}
                >
                  {categoryBrands.map((b) => (
                    <option key={b.slug} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pub-model" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Modelo
                </label>
                <input
                  id="pub-model"
                  list={suggestedModels.length > 0 ? "vm-pub-models" : undefined}
                  required
                  className="vm-input"
                  placeholder={categorySlug === "coches" ? "Ej. 911 Carrera" : "Ej. Panigale V4"}
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                />
                {suggestedModels.length > 0 && (
                  <datalist id="vm-pub-models">
                    {suggestedModels.map((m) => (
                      <option key={m.slug || m.name} value={m.name} />
                    ))}
                  </datalist>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="pub-title" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Título del anuncio (opcional)
              </label>
              <input
                id="pub-title"
                className="vm-input"
                placeholder="Se generará automáticamente si lo dejas vacío"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="vm-mobile-pair-grid">
              <div>
                <label htmlFor="pub-price" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Precio (€)
                </label>
                <input
                  id="pub-price"
                  type="number"
                  min="500"
                  required
                  className="vm-input"
                  value={priceEur}
                  onChange={(e) => setPriceEur(e.target.value)}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    disabled={valuationLoading}
                    onClick={() => void handleEstimateValuation()}
                    style={{
                      minHeight: "32px",
                      padding: "4px 2px",
                      justifyContent: "flex-start",
                      textAlign: "left",
                      fontSize: "0.76rem",
                      color: "var(--vm-brand-accent)",
                    }}
                  >
                    {valuationLoading ? "Calculando..." : "Calcular horquilla orientativa"}
                  </button>

                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    aria-expanded={netProceedsOpen}
                    onClick={() => setNetProceedsOpen((prev) => !prev)}
                    style={{
                      minHeight: "32px",
                      padding: "4px 2px",
                      justifyContent: "flex-start",
                      textAlign: "left",
                      fontSize: "0.76rem",
                      color: "var(--vm-text-secondary)",
                    }}
                  >
                    {netProceedsOpen ? "Ocultar importe limpio" : "Calcular cuánto recibiré limpio"}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="pub-year" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Año
                </label>
                <input
                  id="pub-year"
                  type="number"
                  min="1980"
                  max="2027"
                  required
                  className="vm-input"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pub-km" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Kilometraje (km)
                </label>
                <input
                  id="pub-km"
                  type="number"
                  min="0"
                  required
                  className="vm-input"
                  value={mileageKm}
                  onChange={(e) => setMileageKm(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pub-cv" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Potencia (CV)
                </label>
                <input
                  id="pub-cv"
                  type="number"
                  min="5"
                  required
                  className="vm-input"
                  value={powerCv}
                  onChange={(e) => setPowerCv(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="pub-color" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Color exterior
              </label>
              <input
                id="pub-color"
                required
                className="vm-input"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>

            {netProceedsOpen && (
              <div
                className="vm-surface-enter"
                style={{
                  padding: "14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-emerald)",
                  display: "grid",
                  gap: "12px",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--vm-text-primary)" }}>
                    Simulador de importe limpio y atractivo comercial (100 % servidor)
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                    Indica si tienes financiación pendiente o gastos previos opcionales para conocer cuánto percibirás neto.
                  </div>
                </div>

                <div className="vm-mobile-pair-grid">
                  <div>
                    <label
                      htmlFor="pub-loan-payoff"
                      style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                    >
                      Préstamo o reserva pendiente (€)
                    </label>
                    <input
                      id="pub-loan-payoff"
                      type="number"
                      min="0"
                      className="vm-input"
                      value={outstandingLoanEur}
                      onChange={(e) => setOutstandingLoanEur(e.target.value)}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pub-prep-cost"
                      style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                    >
                      Puesta a punto o ITV opcional (€)
                    </label>
                    <input
                      id="pub-prep-cost"
                      type="number"
                      min="0"
                      className="vm-input"
                      value={preSalePrepEur}
                      onChange={(e) => setPreSalePrepEur(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    disabled={netProceedsLoading}
                    onClick={async () => {
                      setNetProceedsLoading(true);
                      try {
                        const res = await apiRequest<NonNullable<typeof netProceedsResult>>(
                          "/api/v1/catalog/seller-net-proceeds/",
                          {
                            method: "POST",
                            body: {
                              asking_price_eur: Number(priceEur) || 0,
                              outstanding_loan_eur: Number(outstandingLoanEur) || 0,
                              pre_sale_prep_eur: Number(preSalePrepEur) || 0,
                              region: province || "Madrid",
                            },
                          }
                        );
                        if (res && typeof res.net_in_pocket_eur === "number") {
                          setNetProceedsResult(res);
                        }
                      } catch {
                        setNetProceedsResult(null);
                      } finally {
                        setNetProceedsLoading(false);
                      }
                    }}
                  >
                    {netProceedsLoading ? "Calculando..." : "Ver importe limpio en cuenta"}
                  </button>
                </div>

                {netProceedsResult && (
                  <div
                    data-testid="vm-seller-net-proceeds-panel"
                    className="vm-surface-enter"
                    style={{
                      padding: "12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "8px",
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Importe limpio estimado
                        </div>
                        <div
                          className="vm-mono"
                          style={{
                            fontWeight: 700,
                            fontSize: "1.12rem",
                            color:
                              netProceedsResult.net_in_pocket_eur >= 0
                                ? "var(--vm-accent-ink)"
                                : "var(--vm-status-danger)",
                          }}
                        >
                          {formatPrice(netProceedsResult.net_in_pocket_eur)}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Cuota visible comprador
                        </div>
                        <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem" }}>
                          {formatPrice(netProceedsResult.buyer_monthly_from_eur)}/mes
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Llave en mano comprador
                        </div>
                        <div className="vm-mono" style={{ fontWeight: 600, fontSize: "0.95rem" }}>
                          {formatPrice(netProceedsResult.buyer_turnkey_eur)}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                      {netProceedsResult.summary_es}
                    </div>
                  </div>
                )}
              </div>
            )}

            {valuationResult && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div style={{ display: "grid", gap: "3px" }}>
                  <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "var(--vm-brand-accent)" }}>
                    Horquilla orientativa: {formatPrice(valuationResult.min_recommended_eur)} –{" "}
                    {formatPrice(valuationResult.max_recommended_eur)} · Recomendado:{" "}
                    {formatPrice(valuationResult.ideal_recommended_eur)}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                    {valuationResult.explanation_es}
                  </div>
                </div>
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary"
                  onClick={() => {
                    setPriceEur(String(valuationResult.ideal_recommended_eur));
                    if (!title.trim() && valuationResult.suggested_title) {
                      setTitle(valuationResult.suggested_title);
                    }
                  }}
                >
                  Aplicar precio recomendado
                </button>
              </div>
            )}

            <div className="vm-mobile-pair-grid">
              <div>
                <label htmlFor="pub-fuel" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Combustible
                </label>
                <select
                  id="pub-fuel"
                  className="vm-select"
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value)}
                >
                  {(config.sections.catalog_schema.allowed_fuel_types ?? []).map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pub-trans" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Transmisión
                </label>
                <select
                  id="pub-trans"
                  className="vm-select"
                  value={transmission}
                  onChange={(e) => setTransmission(e.target.value)}
                >
                  {(config.sections.catalog_schema.allowed_transmissions ?? []).map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pub-prov" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Provincia
                </label>
                <input
                  id="pub-prov"
                  required
                  className="vm-input"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pub-city" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Localidad
                </label>
                <input
                  id="pub-city"
                  required
                  className="vm-input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            {/* Atributos específicos de coche o moto */}
            {categorySlug === "coches" ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                <div>
                  <label htmlFor="pub-body" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Carrocería
                  </label>
                  <select
                    id="pub-body"
                    className="vm-select"
                    value={dynAttrs.carroceria}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, carroceria: e.target.value }))}
                  >
                    {["Berlina", "SUV", "Coupé", "Compacto", "Familiar", "Cabrio"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pub-dgt" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Distintivo DGT
                  </label>
                  <select
                    id="pub-dgt"
                    className="vm-select"
                    value={dynAttrs.etiqueta_dgt}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, etiqueta_dgt: e.target.value }))}
                  >
                    {["0 Emisiones", "ECO", "C", "B"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                <div>
                  <label htmlFor="pub-moto-type" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Segmento de motocicleta
                  </label>
                  <select
                    id="pub-moto-type"
                    className="vm-select"
                    value={dynAttrs.tipo_moto}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, tipo_moto: e.target.value }))}
                  >
                    {["Superbike / Sport", "Naked", "Trail / Adventure", "Touring", "Scooter GT"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pub-cc" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Cilindrada (cc)
                  </label>
                  <input
                    id="pub-cc"
                    type="number"
                    min="49"
                    className="vm-input"
                    value={dynAttrs.cilindrada_cc}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, cilindrada_cc: e.target.value }))}
                  />
                </div>

                <div>
                  <label htmlFor="pub-license" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Carnet requerido
                  </label>
                  <select
                    id="pub-license"
                    className="vm-select"
                    value={dynAttrs.carnet_requerido}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, carnet_requerido: e.target.value }))}
                  >
                    {["A", "A2", "A1 / B"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="pub-desc" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Descripción detallada (historial de mantenimiento, equipamiento y estado)
              </label>
              <textarea
                id="pub-desc"
                required
                minLength={config.sections.forms_workflows.listing_min_description_chars ?? 40}
                rows={4}
                className="vm-textarea"
                placeholder="Describe el estado mecánico, revisiones realizadas, extras incluidos..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
              <div>
                <label htmlFor="pub-photo" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Fotografías del vehículo (opcional, puedes elegir varias)
                </label>
                <input
                  id="pub-photo"
                  type="file"
                  multiple
                  accept="image/*"
                  className="vm-input"
                  onChange={(e) => setPhotoFiles(Array.from(e.target.files ?? []))}
                />
              </div>

              {isAdmin && (
                <div>
                  <label htmlFor="pub-admin-status" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Estado inicial (solo Administrador)
                  </label>
                  <select
                    id="pub-admin-status"
                    className="vm-select"
                    value={adminInitialStatus}
                    onChange={(e) => setAdminInitialStatus(e.target.value as "published" | "draft")}
                  >
                    <option value="published">Publicar inmediatamente</option>
                    <option value="draft">Guardar en borrador</option>
                  </select>
                </div>
              )}
            </div>

            {submitFeedback && (
              <div
                role="status"
                style={{
                  fontSize: "0.88rem",
                  color: submitFeedback.ok ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
                }}
              >
                {submitFeedback.text}
              </div>
            )}

              <div>
                <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
                  {submitting
                    ? "Enviando..."
                    : isAdmin
                    ? "Guardar vehículo"
                    : "Enviar solicitud al administrador"}
                </button>
              </div>
            </form>
          </section>

          <aside
            data-testid="vm-publish-live-preview"
            aria-label="Vista previa en vivo de la tarjeta del anuncio"
            className="vm-card vm-surface-enter"
            style={{
              padding: "20px",
              position: "sticky",
              top: "128px",
              display: "grid",
              gap: "14px",
              borderColor: "var(--vm-border-emerald)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <div>
                <span
                  className="vm-mono"
                  style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--vm-brand-accent)" }}
                >
                  Vista previa en vivo
                </span>
                <h3 style={{ margin: "2px 0 0", fontSize: "1.02rem" }}>Así lucirá en el escaparate</h3>
              </div>
              <span className="vm-badge vm-mono">{readinessPct} % listo</span>
            </div>

            <div
              data-testid="vm-publish-readiness-bar"
              role="progressbar"
              aria-label="Grado de completitud del anuncio"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={readinessPct}
              className="vm-readiness-track"
            >
              <div
                className="vm-readiness-fill"
                style={{ transform: `scaleX(${readinessPct / 100})` }}
              />
            </div>

            <div
              className="vm-card"
              style={{
                overflow: "hidden",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div
                style={{
                  position: "relative",
                  aspectRatio: "16 / 10",
                  background: photoPreviewUrl
                    ? "#050907"
                    : "radial-gradient(circle at 30% 25%, rgba(16, 185, 129, 0.22), rgba(7, 13, 10, 0.96) 72%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                {photoPreviewUrl ? (
                  <img
                    src={photoPreviewUrl}
                    alt={`Vista previa de ${liveTitle}`}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div style={{ textAlign: "center", padding: "16px", color: "var(--vm-text-secondary)", fontSize: "0.82rem" }}>
                    {photoFiles.length > 0
                      ? `${photoFiles.length} fotografía(s) lista(s)`
                      : "Añade fotografías reales para multiplicar el interés"}
                  </div>
                )}
                <span
                  className="vm-badge"
                  style={{
                    position: "absolute",
                    top: "10px",
                    left: "10px",
                    backgroundColor: "rgba(6, 11, 8, 0.86)",
                  }}
                >
                  {categorySlug === "motos" ? "Motocicleta" : "Coche"} · {year || "—"}
                </span>
              </div>

              <div style={{ padding: "14px 16px", display: "grid", gap: "8px" }}>
                <div style={{ fontWeight: 700, fontSize: "1.02rem", lineHeight: 1.3 }}>
                  {liveTitle}
                </div>
                <div
                  className="vm-mono"
                  style={{ fontSize: "1.22rem", fontWeight: 800, color: "var(--vm-brand-accent)" }}
                >
                  {Number.isFinite(numericPrice) && numericPrice > 0
                    ? formatPrice(numericPrice)
                    : "Precio pendiente"}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "6px",
                    fontSize: "0.78rem",
                    color: "var(--vm-text-secondary)",
                  }}
                >
                  <span className="vm-badge">
                    {mileageKm.trim() !== "" && Number.isFinite(numericKm)
                      ? `${numericKm.toLocaleString("es-ES")} km`
                      : "— km"}
                  </span>
                  <span className="vm-badge">
                    {Number.isFinite(numericCv) && numericCv > 0 ? `${numericCv} CV` : "— CV"}
                  </span>
                  <span className="vm-badge">
                    {city.trim() || province.trim()
                      ? `${city.trim() || province.trim()}`
                      : "Ubicación pendiente"}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "6px", fontSize: "0.78rem" }}>
              {readinessSteps.map((step) => (
                <div
                  key={step.label}
                  style={{
                    color: step.ok ? "var(--vm-brand-accent)" : "var(--vm-text-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                  }}
                >
                  <span aria-hidden="true">{step.ok ? "✓" : "○"}</span>
                  <span>{step.label}</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
        );
};

export default AccountPublishStudioTab;
