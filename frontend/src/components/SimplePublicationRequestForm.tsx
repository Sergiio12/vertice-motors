import React, { useMemo, useState } from "react";
import { Send } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useToast } from "../context/ToastContext";
import type { DynamicAttributeDef } from "../types/domain";

interface PublicationFormState {
  category_name: string;
  brand_name: string;
  model_name: string;
  title: string;
  year: string;
  price_eur: string;
  mileage_km: string;
  power_cv: string;
  fuel_type: string;
  transmission: string;
  province: string;
  city: string;
  description: string;
  dynamic_attributes: Record<string, string>;
}

const EMPTY_FORM: PublicationFormState = {
  category_name: "Coches",
  brand_name: "",
  model_name: "",
  title: "",
  year: "",
  price_eur: "",
  mileage_km: "",
  power_cv: "",
  fuel_type: "",
  transmission: "",
  province: "",
  city: "",
  description: "",
  dynamic_attributes: {},
};

function attributeInputValue(attribute: DynamicAttributeDef): string {
  return attribute.field_type === "boolean" ? "false" : "";
}

export const SimplePublicationRequestForm: React.FC<{ isAdmin?: boolean }> = ({ isAdmin = false }) => {
  const { config, metadata } = usePlatform();
  const { notify } = useToast();
  const [form, setForm] = useState<PublicationFormState>(EMPTY_FORM);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastSent, setLastSent] = useState("");

  const selectedCategory = useMemo(
    () =>
      metadata.categories.find(
        (category) => category.name.trim().toLowerCase() === form.category_name.trim().toLowerCase()
      ),
    [metadata.categories, form.category_name]
  );

  const attributes = useMemo(
    () =>
      selectedCategory
        ? metadata.dynamicAttributes.filter((attribute) => attribute.category_slug === selectedCategory.slug)
        : [],
    [metadata.dynamicAttributes, selectedCategory]
  );

  const fuels = config.sections.catalog_schema.allowed_fuel_types ?? [];
  const transmissions = config.sections.catalog_schema.allowed_transmissions ?? [];

  const update = (patch: Partial<PublicationFormState>) => setForm((previous) => ({ ...previous, ...patch }));

  const buildDynamicAttributes = (): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    attributes.forEach((attribute) => {
      const raw = form.dynamic_attributes[attribute.key];
      if (raw === undefined || raw === "") return;
      if (attribute.field_type === "number") result[attribute.key] = Number(raw);
      else if (attribute.field_type === "boolean") result[attribute.key] = raw === "true";
      else result[attribute.key] = raw;
    });
    return result;
  };

  const resetForm = () => {
    setForm({ ...EMPTY_FORM, category_name: form.category_name });
    setFile(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLastSent("");
    const title = (form.title.trim() || (form.brand_name + " " + form.model_name).trim()).slice(0, 160);
    setSubmitting(true);
    try {
      const created = await apiRequest<{ public_id: string; title: string }>("/api/v1/seller/listings/", {
        method: "POST",
        body: {
          ...(isAdmin ? { status: "published" } : {}),
          category_name: form.category_name.trim(),
          brand_name: form.brand_name.trim(),
          model_name: form.model_name.trim(),
          title,
          year: Number(form.year),
          price_eur: Number(form.price_eur),
          mileage_km: Number(form.mileage_km),
          power_cv: Number(form.power_cv),
          fuel_type: form.fuel_type.trim(),
          transmission: form.transmission.trim(),
          province: form.province.trim(),
          city: form.city.trim(),
          description: form.description.trim(),
          dynamic_attributes: buildDynamicAttributes(),
        },
      });

      if (file) {
        try {
          const body = new FormData();
          body.append("image", file);
          body.append("alt_text", created.title);
          const image = await apiRequest<{ image_url: string }>(
            "/api/v1/seller/listings/" + created.public_id + "/images/",
            { method: "POST", body, isFormData: true }
          );
          await apiRequest("/api/v1/seller/listings/" + created.public_id + "/", {
            method: "PATCH",
            body: { cover_image_url: image.image_url },
          });
        } catch {
          notify(
            isAdmin
              ? "El vehículo se publicó, pero la fotografía no se pudo adjuntar."
              : "La solicitud se envió, pero la fotografía no se pudo adjuntar.",
            "info"
          );
        }
      }

      notify(
        isAdmin
          ? "Vehículo publicado directamente en el catálogo."
          : "Solicitud enviada. El administrador revisará la publicación antes de publicarla.",
        "success"
      );
      setLastSent(
        isAdmin
          ? "Vehículo «" + created.title + "» publicado en el catálogo."
          : "Solicitud enviada para «" +
              created.title +
              "». El administrador la revisará y la publicará si todo está correcto."
      );
      resetForm();
    } catch (caught) {
      const message =
        caught instanceof ApiRequestError
          ? caught.message
          : "No se pudo enviar la solicitud de publicación.";
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="vm-simple-account-panel" aria-label="Solicitar publicación de un vehículo">
      <div className="vm-simple-admin-section-head">
        <div>
          <h2 className="vm-simple-section-title">Publicar un vehículo</h2>
          <p className="vm-simple-section-subtitle">
            {isAdmin
              ? "La ficha se publicará directamente en el catálogo, sin revisión ni aprobación posterior."
              : "Envía los datos y el administrador revisará la solicitud antes de publicarla. Puedes enviar solicitudes para tantos vehículos como quieras, pero solo una por vehículo."}
          </p>
        </div>
      </div>

      {lastSent && (
        <div className="vm-alert vm-alert-success" role="status">
          {lastSent}
        </div>
      )}

      <form className="vm-simple-filter-panel" onSubmit={submit}>
        <div style={{ gridColumn: "1 / -1" }}>
          <strong>Datos del vehículo</strong>
        </div>

        <div>
          <label htmlFor="pub-category">Categoría</label>
          <input
            id="pub-category"
            className="vm-input"
            list="pub-category-options"
            required
            value={form.category_name}
            onChange={(event) =>
              update({ category_name: event.target.value, dynamic_attributes: {} })
            }
          />
          <datalist id="pub-category-options">
            {metadata.categories.map((category) => (
              <option key={category.slug} value={category.name} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="pub-brand">Marca</label>
          <input
            id="pub-brand"
            className="vm-input"
            list="pub-brand-options"
            required
            value={form.brand_name}
            onChange={(event) => update({ brand_name: event.target.value })}
          />
          <datalist id="pub-brand-options">
            {metadata.brands.map((brand) => (
              <option key={brand.slug} value={brand.name} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="pub-model">Modelo</label>
          <input
            id="pub-model"
            className="vm-input"
            required
            value={form.model_name}
            onChange={(event) => update({ model_name: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-title">Título (opcional)</label>
          <input
            id="pub-title"
            className="vm-input"
            placeholder="Marca + modelo"
            value={form.title}
            onChange={(event) => update({ title: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-year">Año</label>
          <input
            id="pub-year"
            className="vm-input"
            type="number"
            min="1950"
            max="2028"
            required
            value={form.year}
            onChange={(event) => update({ year: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-price">Precio (€)</label>
          <input
            id="pub-price"
            className="vm-input"
            type="number"
            min="250"
            required
            value={form.price_eur}
            onChange={(event) => update({ price_eur: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-km">Kilómetros</label>
          <input
            id="pub-km"
            className="vm-input"
            type="number"
            min="0"
            required
            value={form.mileage_km}
            onChange={(event) => update({ mileage_km: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-power">Potencia (CV)</label>
          <input
            id="pub-power"
            className="vm-input"
            type="number"
            min="5"
            required
            value={form.power_cv}
            onChange={(event) => update({ power_cv: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-fuel">Combustible</label>
          <input
            id="pub-fuel"
            className="vm-input"
            list="pub-fuel-options"
            required
            value={form.fuel_type}
            onChange={(event) => update({ fuel_type: event.target.value })}
          />
          <datalist id="pub-fuel-options">
            {fuels.map((fuel) => (
              <option key={fuel.value} value={fuel.value} label={fuel.label} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="pub-transmission">Transmisión</label>
          <input
            id="pub-transmission"
            className="vm-input"
            list="pub-transmission-options"
            required
            value={form.transmission}
            onChange={(event) => update({ transmission: event.target.value })}
          />
          <datalist id="pub-transmission-options">
            {transmissions.map((transmission) => (
              <option key={transmission.value} value={transmission.value} label={transmission.label} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="pub-province">Provincia</label>
          <input
            id="pub-province"
            className="vm-input"
            required
            value={form.province}
            onChange={(event) => update({ province: event.target.value })}
          />
        </div>

        <div>
          <label htmlFor="pub-city">Ciudad</label>
          <input
            id="pub-city"
            className="vm-input"
            required
            value={form.city}
            onChange={(event) => update({ city: event.target.value })}
          />
        </div>

        <div style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="pub-description">Descripción</label>
          <textarea
            id="pub-description"
            className="vm-input"
            rows={4}
            required
            value={form.description}
            onChange={(event) => update({ description: event.target.value })}
            placeholder="Estado, historial de mantenimiento, equipamiento y cualquier detalle relevante."
          />
        </div>

        <div style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="pub-photo">Fotografía principal (opcional)</label>
          <input
            id="pub-photo"
            className="vm-input"
            type="file"
            accept="image/*"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>

        {attributes.length > 0 && (
          <div style={{ gridColumn: "1 / -1" }}>
            <strong>Datos técnicos</strong>
          </div>
        )}

        {attributes.map((attribute) => (
          <div key={attribute.key}>
            <label htmlFor={"pub-attr-" + attribute.key}>
              {attribute.label}
              {attribute.unit ? " (" + attribute.unit + ")" : ""}
            </label>
            {attribute.field_type === "boolean" ? (
              <select
                id={"pub-attr-" + attribute.key}
                className="vm-select"
                required={attribute.is_required}
                value={form.dynamic_attributes[attribute.key] ?? attributeInputValue(attribute)}
                onChange={(event) =>
                  update({
                    dynamic_attributes: {
                      ...form.dynamic_attributes,
                      [attribute.key]: event.target.value,
                    },
                  })
                }
              >
                <option value="">Selecciona…</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            ) : (
              <input
                id={"pub-attr-" + attribute.key}
                className="vm-input"
                type={attribute.field_type === "number" ? "number" : "text"}
                list={attribute.field_type === "select" ? "pub-attr-options-" + attribute.key : undefined}
                required={attribute.is_required}
                value={form.dynamic_attributes[attribute.key] ?? attributeInputValue(attribute)}
                onChange={(event) =>
                  update({
                    dynamic_attributes: {
                      ...form.dynamic_attributes,
                      [attribute.key]: event.target.value,
                    },
                  })
                }
              />
            )}
            {attribute.field_type === "select" && (
              <datalist id={"pub-attr-options-" + attribute.key}>
                {attribute.options.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            )}
          </div>
        ))}

        <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}>
          <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
            <Send size={16} aria-hidden="true" />
            <span>
              {isAdmin
                ? submitting
                  ? "Publicando…"
                  : "Publicar vehículo"
                : submitting
                  ? "Enviando…"
                  : "Enviar solicitud al administrador"}
            </span>
          </button>
        </div>
      </form>
    </section>
  );
};
