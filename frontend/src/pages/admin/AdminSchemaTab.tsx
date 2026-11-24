import React, { useState } from "react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";

const FIELD_TYPE_ES: Record<string, string> = {
  text: "Texto corto",
  number: "Valor numérico",
  select: "Lista de opciones",
  boolean: "Sí / No",
};

interface Props {
  onFeedback: (fb: { ok: boolean; text: string } | null) => void;
}

export const AdminSchemaTab: React.FC<Props> = ({ onFeedback }) => {
  const { metadata, refreshCatalogMetadata } = usePlatform();

  const [schemaFilter, setSchemaFilter] = useState<string>("");
  const [confirmAttrDeleteId, setConfirmAttrDeleteId] = useState<number | null>(null);
  const [confirmBrandDeleteId, setConfirmBrandDeleteId] = useState<number | null>(null);

  const [newAttrCat, setNewAttrCat] = useState("coches");
  const [newAttrLabel, setNewAttrLabel] = useState("");
  const [newAttrType, setNewAttrType] = useState<"text" | "number" | "select">("text");
  const [newAttrUnit, setNewAttrUnit] = useState("");
  const [newAttrOptions, setNewAttrOptions] = useState("");

  const [newBrandName, setNewBrandName] = useState("");
  const [newBrandCountry, setNewBrandCountry] = useState("");
  const [newBrandCategories, setNewBrandCategories] = useState<string[]>(["coches"]);

  const categoryNameBySlug = Object.fromEntries(
    (metadata?.categories ?? []).map((c) => [c.slug, c.name])
  );

  const handleCreateDynamicAttr = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);
    try {
      await apiRequest("/api/v1/admin/catalog/attributes/", {
        method: "POST",
        body: {
          category_slug: newAttrCat,
          label: newAttrLabel,
          field_type: newAttrType,
          unit: newAttrUnit,
          options:
            newAttrType === "select"
              ? newAttrOptions
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [],
          is_required: false,
          is_filterable: newAttrType === "select",
          display_order: 20,
          is_active: true,
        },
      });
      setNewAttrLabel("");
      setNewAttrUnit("");
      setNewAttrOptions("");
      await refreshCatalogMetadata();
      onFeedback({
        ok: true,
        text: "Nueva característica añadida y disponible de inmediato en las fichas de vehículos.",
      });
    } catch (err) {
      onFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo guardar la característica.",
      });
    }
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);
    try {
      await apiRequest("/api/v1/admin/catalog/brands/", {
        method: "POST",
        body: {
          name: newBrandName,
          country_origin: newBrandCountry,
          category_slugs: newBrandCategories.length > 0 ? newBrandCategories : ["coches"],
          is_active: true,
        },
      });
      setNewBrandName("");
      setNewBrandCountry("");
      await refreshCatalogMetadata();
      onFeedback({
        ok: true,
        text: "Nueva marca incorporada al catálogo de la tienda.",
      });
    } catch (err) {
      onFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo incorporar la marca.",
      });
    }
  };

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
      <section
        data-testid="vm-admin-schema-summary-strip"
        className="vm-panel"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "10px",
          padding: "14px 16px",
        }}
      >
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
            Categorías activas
          </div>
          <strong
            className="vm-mono"
            style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}
          >
            {(metadata?.categories ?? []).length}
          </strong>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
            Marcas con stock
          </div>
          <strong
            className="vm-mono"
            style={{
              fontSize: "1.1rem",
              color: "var(--vm-brand-accent)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {
              (metadata?.brands ?? []).filter(
                (b) => (b.published_listings_count ?? 0) > 0
              ).length
            }{" "}
            / {(metadata?.brands ?? []).length}
          </strong>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
            Unidades publicadas
          </div>
          <strong
            className="vm-mono"
            style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}
          >
            {(metadata?.brands ?? []).reduce(
              (acc, b) => acc + (b.published_listings_count ?? 0),
              0
            )}
          </strong>
        </div>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
            Atributos filtrables
          </div>
          <strong
            className="vm-mono"
            style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}
          >
            {(metadata?.dynamicAttributes ?? []).filter((d) => d.is_filterable).length}
          </strong>
        </div>
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "var(--vm-space-5)",
        }}
      >
        <form onSubmit={handleCreateDynamicAttr} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
          <div>
            <h2 style={{ marginTop: 0, marginBottom: "4px", fontSize: "1.25rem" }}>
              Añadir característica a las fichas de vehículos
            </h2>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
              Escriba únicamente el nombre comercial del dato; la plataforma lo incorpora automáticamente a los formularios y fichas.
            </p>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
            }}
          >
            <div className="vm-field">
              <label className="vm-label" htmlFor="da-cat">
                Tipo de vehículo
              </label>
              <select
                id="da-cat"
                className="vm-select"
                value={newAttrCat}
                onChange={(e) => setNewAttrCat(e.target.value)}
              >
                {metadata?.categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="vm-field">
              <label className="vm-label" htmlFor="da-label">
                Nombre de la característica
              </label>
              <input
                id="da-label"
                type="text"
                required
                className="vm-input"
                placeholder="Ej. Autonomía homologada"
                value={newAttrLabel}
                onChange={(e) => setNewAttrLabel(e.target.value)}
              />
            </div>
            <div className="vm-field">
              <label className="vm-label" htmlFor="da-type">
                Formato de respuesta
              </label>
              <select
                id="da-type"
                className="vm-select"
                value={newAttrType}
                onChange={(e) => setNewAttrType(e.target.value as "text" | "number" | "select")}
              >
                <option value="text">Texto corto</option>
                <option value="number">Valor numérico</option>
                <option value="select">Lista de opciones</option>
              </select>
            </div>
            <div className="vm-field">
              <label className="vm-label" htmlFor="da-unit">
                Unidad de medida (opcional)
              </label>
              <input
                id="da-unit"
                type="text"
                className="vm-input"
                placeholder="Ej. km, kWh, plazas"
                value={newAttrUnit}
                onChange={(e) => setNewAttrUnit(e.target.value)}
              />
            </div>
          </div>
          {newAttrType === "select" && (
            <div className="vm-field">
              <label className="vm-label" htmlFor="da-opts">
                Opciones disponibles (separadas por comas)
              </label>
              <input
                id="da-opts"
                type="text"
                className="vm-input"
                placeholder="Ej. Tracción total, Tracción trasera, Tracción delantera"
                value={newAttrOptions}
                onChange={(e) => setNewAttrOptions(e.target.value)}
              />
            </div>
          )}
          <div>
            <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
              Guardar característica
            </button>
          </div>
        </form>

        <form
          onSubmit={handleCreateBrand}
          className="vm-panel"
          style={{ display: "grid", gap: "14px", alignContent: "start" }}
        >
          <div>
            <h2 style={{ marginTop: 0, marginBottom: "4px", fontSize: "1.25rem" }}>
              Incorporar nueva marca oficial
            </h2>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
              Añada fabricantes de coches o motocicletas para que los vendedores puedan seleccionarlos al publicar.
            </p>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "12px",
            }}
          >
            <div className="vm-field">
              <label className="vm-label" htmlFor="nb-name">
                Nombre de la marca
              </label>
              <input
                id="nb-name"
                type="text"
                required
                className="vm-input"
                placeholder="Ej. Alpine, Aprilia..."
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
              />
            </div>
            <div className="vm-field">
              <label className="vm-label" htmlFor="nb-country">
                País de origen
              </label>
              <input
                id="nb-country"
                type="text"
                className="vm-input"
                placeholder="Ej. Francia, Italia..."
                value={newBrandCountry}
                onChange={(e) => setNewBrandCountry(e.target.value)}
              />
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <span className="vm-label" style={{ margin: 0 }}>
              Disponible en:
            </span>
            {metadata?.categories.map((cat) => {
              const checked = newBrandCategories.includes(cat.slug);
              return (
                <label
                  key={cat.slug}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setNewBrandCategories((prev) =>
                        e.target.checked
                          ? [...prev, cat.slug]
                          : prev.filter((item) => item !== cat.slug)
                      );
                    }}
                  />
                  <span>{cat.name}</span>
                </label>
              );
            })}
          </div>
          <div>
            <button type="submit" className="vm-btn vm-btn-secondary vm-btn-sm">
              Incorporar marca
            </button>
          </div>
        </form>
      </div>

      <div
        className="vm-panel"
        style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}
      >
        <div>
          <strong style={{ fontSize: "0.95rem" }}>Buscador rápido del catálogo</strong>
          <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
            Localice al instante marcas o características activas por nombre o país.
          </p>
        </div>
        <input
          type="search"
          aria-label="Filtrar marcas o características"
          placeholder="Filtrar marcas o características..."
          className="vm-input"
          style={{ maxWidth: "300px", minHeight: "38px" }}
          value={schemaFilter}
          onChange={(e) => setSchemaFilter(e.target.value)}
        />
      </div>

      <section className="vm-panel">
        <h3 style={{ marginTop: 0 }}>Características activas en las fichas</h3>
        <div style={{ display: "grid", gap: "8px" }}>
          {(metadata?.dynamicAttributes ?? [])
            .filter((attr) => {
              const q = schemaFilter.trim().toLowerCase();
              if (!q) return true;
              return (
                attr.label.toLowerCase().includes(q) ||
                (attr.category_name ?? "").toLowerCase().includes(q)
              );
            })
            .map((attr) => {
              const catTitle =
                attr.category_name ?? categoryNameBySlug[attr.category_slug] ?? "Vehículos";
              const typeTitle =
                attr.field_type_label ?? FIELD_TYPE_ES[attr.field_type] ?? "Texto corto";
              return (
                <div
                  key={attr.id}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    paddingBottom: "8px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                    fontSize: "0.9375rem",
                  }}
                >
                  <span>
                    <span className="vm-badge" style={{ marginRight: "8px" }}>
                      {catTitle}
                    </span>
                    <strong>{attr.label}</strong>
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <span style={{ color: "var(--vm-text-secondary)", fontSize: "0.85rem" }}>
                      {typeTitle} {attr.unit ? `(${attr.unit})` : ""} ·{" "}
                      {attr.is_required ? "Obligatorio al publicar" : "Opcional"}
                    </span>
                    {typeof attr.id === "number" && (
                      <>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ minHeight: "32px", padding: "3px 10px", fontSize: "0.78rem" }}
                          onClick={async () => {
                            try {
                              await apiRequest(`/api/v1/admin/catalog/attributes/${attr.id}/`, {
                                method: "PATCH",
                                body: { is_required: !attr.is_required },
                              });
                              await refreshCatalogMetadata();
                              onFeedback({
                                ok: true,
                                text: `Característica «${attr.label}» actualizada.`,
                              });
                            } catch (err) {
                              onFeedback({
                                ok: false,
                                text:
                                  err instanceof ApiRequestError
                                    ? err.message
                                    : "No se pudo actualizar la característica.",
                              });
                            }
                          }}
                        >
                          {attr.is_required ? "Hacer opcional" : "Hacer obligatorio"}
                        </button>

                        {confirmAttrDeleteId !== attr.id ? (
                          <button
                            type="button"
                            aria-label={`Retirar característica ${attr.label}`}
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            style={{
                              minHeight: "32px",
                              padding: "3px 10px",
                              fontSize: "0.78rem",
                              color: "var(--vm-status-danger)",
                            }}
                            onClick={() => setConfirmAttrDeleteId(attr.id)}
                          >
                            Retirar
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={`Confirmar retirada de ${attr.label}`}
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              style={{
                                minHeight: "32px",
                                padding: "3px 10px",
                                fontSize: "0.78rem",
                                borderColor: "var(--vm-status-danger)",
                                color: "var(--vm-status-danger)",
                              }}
                              onClick={async () => {
                                try {
                                  await apiRequest(`/api/v1/admin/catalog/attributes/${attr.id}/`, {
                                    method: "DELETE",
                                  });
                                  setConfirmAttrDeleteId(null);
                                  await refreshCatalogMetadata();
                                  onFeedback({
                                    ok: true,
                                    text: `Característica «${attr.label}» retirada de las fichas.`,
                                  });
                                } catch (err) {
                                  setConfirmAttrDeleteId(null);
                                  onFeedback({
                                    ok: false,
                                    text:
                                      err instanceof ApiRequestError
                                        ? err.message
                                        : "No se pudo retirar la característica.",
                                  });
                                }
                              }}
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ minHeight: "32px", padding: "3px 10px", fontSize: "0.78rem" }}
                              onClick={() => setConfirmAttrDeleteId(null)}
                            >
                              Cancelar
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      <section className="vm-panel">
        <h3 style={{ marginTop: 0 }}>Marcas oficiales registradas</h3>
        <div style={{ display: "grid", gap: "8px" }}>
          {(metadata?.brands ?? [])
            .filter((br) => {
              const q = schemaFilter.trim().toLowerCase();
              if (!q) return true;
              return (
                br.name.toLowerCase().includes(q) ||
                (br.country_origin ?? "").toLowerCase().includes(q)
              );
            })
            .map((br) => (
              <div
                key={br.slug}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  paddingBottom: "8px",
                  borderBottom: "1px solid var(--vm-border-subtle)",
                  fontSize: "0.9375rem",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                  <strong>{br.name}</strong>
                  {br.country_origin && (
                    <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                      ({br.country_origin})
                    </span>
                  )}
                  {(br.category_slugs ?? []).map((cs) => (
                    <span key={cs} className="vm-badge" style={{ fontSize: "0.75rem" }}>
                      {categoryNameBySlug[cs] ?? cs}
                    </span>
                  ))}
                  {typeof br.published_listings_count === "number" && (
                    <span
                      className={`vm-badge ${br.published_listings_count > 0 ? "vm-badge-accent" : ""}`}
                      style={{ fontSize: "0.75rem", fontVariantNumeric: "tabular-nums" }}
                    >
                      {br.published_listings_count}{" "}
                      {br.published_listings_count === 1 ? "publicado" : "publicados"}
                    </span>
                  )}
                </div>

                {typeof br.id === "number" && (
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    {confirmBrandDeleteId !== br.id ? (
                      <button
                        type="button"
                        aria-label={`Retirar marca ${br.name}`}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        style={{
                          minHeight: "32px",
                          padding: "3px 10px",
                          fontSize: "0.78rem",
                          color: "var(--vm-status-danger)",
                        }}
                        onClick={() => setConfirmBrandDeleteId(br.id)}
                      >
                        Retirar
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          aria-label={`Confirmar retirada de ${br.name}`}
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          style={{
                            minHeight: "32px",
                            padding: "3px 10px",
                            fontSize: "0.78rem",
                            borderColor: "var(--vm-status-danger)",
                            color: "var(--vm-status-danger)",
                          }}
                          onClick={async () => {
                            try {
                              await apiRequest(`/api/v1/admin/catalog/brands/${br.id}/`, {
                                method: "DELETE",
                              });
                              setConfirmBrandDeleteId(null);
                              await refreshCatalogMetadata();
                              onFeedback({
                                ok: true,
                                text: `Marca «${br.name}» retirada del catálogo.`,
                              });
                            } catch (err) {
                              setConfirmBrandDeleteId(null);
                              onFeedback({
                                ok: false,
                                text:
                                  err instanceof ApiRequestError
                                    ? err.message
                                    : "No se pudo retirar la marca porque tiene vehículos asociados.",
                              });
                            }
                          }}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ minHeight: "32px", padding: "3px 10px", fontSize: "0.78rem" }}
                          onClick={() => setConfirmBrandDeleteId(null)}
                        >
                          Cancelar
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
        </div>
      </section>
    </div>
  );
};
