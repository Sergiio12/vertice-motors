import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import type { DynamicAttributeDef, VehicleListing } from "../../types/domain";

interface VehicleFormState {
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
  color: string;
  province: string;
  city: string;
  description: string;
  status: string;
  dynamic_attributes: Record<string, string>;
}

function numberValue(value: number): string {
  return Number.isFinite(value) ? String(value) : "";
}

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  pending_moderation: "En revisión",
  published: "Publicado",
  paused: "Pausado",
  sold: "Vendido",
  rejected: "Rechazado",
  withdrawn: "Retirado",
};

export const AdminVehiclesTab: React.FC = () => {
  const { metadata } = usePlatform();
  const [items, setItems] = useState<VehicleListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState<VehicleFormState>({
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
    color: "",
    province: "",
    city: "",
    description: "",
    status: "published",
    dynamic_attributes: {},
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<{ results?: VehicleListing[] }>("/api/v1/seller/listings/?scope=all", {
        bypassCache: true,
      });
      setItems(Array.isArray(data.results) ? data.results : []);
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : "No se pudieron cargar los vehículos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId("");
    setFile(null);
    setForm({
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
      color: "",
      province: "",
      city: "",
      description: "",
      status: "published",
      dynamic_attributes: {},
    });
  };

  const openCreate = () => {
    resetForm();
    setFormOpen(true);
    setError("");
  };

  const openEdit = async (publicId: string) => {
    setError("");
    try {
      const data = await apiRequest<VehicleListing>("/api/v1/seller/listings/" + publicId + "/", {
        bypassCache: true,
      });
      setEditingId(publicId);
      setFile(null);
      setForm({
        category_name: data.category_name,
        brand_name: data.brand_name,
        model_name: data.model_name,
        title: data.title,
        year: numberValue(data.year),
        price_eur: numberValue(data.price_eur),
        mileage_km: numberValue(data.mileage_km),
        power_cv: numberValue(data.power_cv),
        fuel_type: data.fuel_type,
        transmission: data.transmission,
        color: data.color ?? "",
        province: data.province,
        city: data.city,
        description: data.description ?? "",
        status: data.status === "published" ? "published" : "draft",
        dynamic_attributes: Object.fromEntries(
          Object.entries(data.dynamic_attributes ?? {}).map(([key, value]) => [key, String(value)])
        ),
      });
      setFormOpen(true);
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : "No se pudo abrir el vehículo.");
    }
  };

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
        ? metadata.dynamicAttributes.filter((attr) => attr.category_slug === selectedCategory.slug)
        : [],
    [metadata.dynamicAttributes, selectedCategory]
  );

  const buildDynamicAttributes = (): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    attributes.forEach((attr) => {
      const raw = form.dynamic_attributes[attr.key];
      if (raw === undefined || raw === "") return;
      if (attr.field_type === "number") result[attr.key] = Number(raw);
      else if (attr.field_type === "boolean") result[attr.key] = raw === "true";
      else result[attr.key] = raw;
    });
    return result;
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        category_name: form.category_name.trim(),
        brand_name: form.brand_name.trim(),
        model_name: form.model_name.trim(),
        title: form.title.trim(),
        year: Number(form.year),
        price_eur: Number(form.price_eur),
        mileage_km: Number(form.mileage_km),
        power_cv: Number(form.power_cv),
        fuel_type: form.fuel_type,
        transmission: form.transmission,
        color: form.color.trim(),
        province: form.province.trim(),
        city: form.city.trim(),
        description: form.description.trim(),
        status: form.status,
        dynamic_attributes: buildDynamicAttributes(),
      };

      const saved = editingId
        ? await apiRequest<VehicleListing>("/api/v1/seller/listings/" + editingId + "/", {
            method: "PATCH",
            body: payload,
          })
        : await apiRequest<VehicleListing>("/api/v1/seller/listings/", {
            method: "POST",
            body: payload,
          });

      if (file) {
        const body = new FormData();
        body.append("image", file);
        body.append("alt_text", saved.title);
        const image = await apiRequest<{ image_url: string }>(
          "/api/v1/seller/listings/" + saved.public_id + "/images/",
          { method: "POST", body, isFormData: true }
        );
        await apiRequest("/api/v1/seller/listings/" + saved.public_id + "/", {
          method: "PATCH",
          body: { cover_image_url: image.image_url },
        });
      }

      setFormOpen(false);
      resetForm();
      await load();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : "No se pudo guardar el vehículo.");
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (item: VehicleListing) => {
    setError("");
    try {
      await apiRequest("/api/v1/seller/listings/" + item.public_id + "/", {
        method: "PATCH",
        body: { status: item.status === "published" ? "draft" : "published" },
      });
      await load();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : "No se pudo cambiar el estado.");
    }
  };

  const remove = async (item: VehicleListing) => {
    setDeletingId("");
    setError("");
    try {
      await apiRequest("/api/v1/seller/listings/" + item.public_id + "/", { method: "DELETE" });
      await load();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : "No se pudo eliminar el vehículo.");
    }
  };

  return (
    <section className="vm-simple-inquiries" aria-labelledby="admin-vehicles-title">
      <div className="vm-simple-admin-section-head">
        <div>
          <h2 id="admin-vehicles-title" className="vm-simple-section-title">
            Vehículos
          </h2>
          <p className="vm-simple-section-subtitle">{items.length} vehículos registrados</p>
        </div>
        <div className="vm-simple-admin-filter-pills">
          <button type="button" className="vm-btn vm-btn-primary vm-btn-sm" onClick={openCreate}>
            <Plus size={15} aria-hidden="true" />
            <span>Nuevo vehículo</span>
          </button>
          <button type="button" className="vm-btn vm-btn-secondary vm-btn-sm" onClick={() => void load()}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="vm-alert vm-alert-error">
          {error}
        </div>
      )}

      {formOpen && (
        <form className="vm-simple-filter-panel" onSubmit={save}>
          <div style={{ gridColumn: "1 / -1" }}>
            <strong>{editingId ? "Editar vehículo" : "Nuevo vehículo"}</strong>
          </div>

          <div>
            <label htmlFor="admin-vehicle-category">Categoría</label>
            <input
              id="admin-vehicle-category"
              className="vm-input"
              placeholder="Ej. Coches, Motos, Furgonetas..."
              required
              value={form.category_name}
              onChange={(event) => setForm({ ...form, category_name: event.target.value, dynamic_attributes: {} })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-brand">Marca</label>
            <input
              id="admin-vehicle-brand"
              className="vm-input"
              placeholder="Ej. Porsche, BMW, Yamaha..."
              required
              value={form.brand_name}
              onChange={(event) => setForm({ ...form, brand_name: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-model">Modelo</label>
            <input
              id="admin-vehicle-model"
              className="vm-input"
              required
              value={form.model_name}
              onChange={(event) => setForm({ ...form, model_name: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-title">Título (opcional)</label>
            <input
              id="admin-vehicle-title"
              className="vm-input"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-year">Año</label>
            <input
              id="admin-vehicle-year"
              className="vm-input"
              type="number"
              min="1950"
              max="2028"
              required
              value={form.year}
              onChange={(event) => setForm({ ...form, year: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-price">Precio (€)</label>
            <input
              id="admin-vehicle-price"
              className="vm-input"
              type="number"
              min="250"
              required
              value={form.price_eur}
              onChange={(event) => setForm({ ...form, price_eur: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-km">Kilómetros</label>
            <input
              id="admin-vehicle-km"
              className="vm-input"
              type="number"
              min="0"
              required
              value={form.mileage_km}
              onChange={(event) => setForm({ ...form, mileage_km: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-power">Potencia (CV)</label>
            <input
              id="admin-vehicle-power"
              className="vm-input"
              type="number"
              min="5"
              required
              value={form.power_cv}
              onChange={(event) => setForm({ ...form, power_cv: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-fuel">Combustible</label>
            <input
              id="admin-vehicle-fuel"
              className="vm-input"
              placeholder="Ej. Gasolina, Diésel, Híbrido..."
              required
              value={form.fuel_type}
              onChange={(event) => setForm({ ...form, fuel_type: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-transmission">Transmisión</label>
            <input
              id="admin-vehicle-transmission"
              className="vm-input"
              placeholder="Ej. Automático, Manual..."
              required
              value={form.transmission}
              onChange={(event) => setForm({ ...form, transmission: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-color">Color</label>
            <input
              id="admin-vehicle-color"
              className="vm-input"
              value={form.color}
              onChange={(event) => setForm({ ...form, color: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-province">Provincia</label>
            <input
              id="admin-vehicle-province"
              className="vm-input"
              required
              value={form.province}
              onChange={(event) => setForm({ ...form, province: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-city">Localidad</label>
            <input
              id="admin-vehicle-city"
              className="vm-input"
              required
              value={form.city}
              onChange={(event) => setForm({ ...form, city: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="admin-vehicle-status">Estado</label>
            <label
              htmlFor="admin-vehicle-status"
              style={{ display: "flex", alignItems: "center", gap: "8px", minHeight: "42px" }}
            >
              <input
                id="admin-vehicle-status"
                type="checkbox"
                checked={form.status === "published"}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.checked ? "published" : "draft" })
                }
              />
              <span>{form.status === "published" ? "Publicado" : "Borrador"}</span>
            </label>
          </div>

          {attributes.map((attr: DynamicAttributeDef) => (
            <div key={attr.key}>
              <label htmlFor={"admin-attr-" + attr.key}>{attr.label}{attr.is_required ? " *" : ""}</label>
              {attr.field_type === "boolean" ? (
                <label
                  htmlFor={"admin-attr-" + attr.key}
                  style={{ display: "flex", alignItems: "center", gap: "8px", minHeight: "42px" }}
                >
                  <input
                    id={"admin-attr-" + attr.key}
                    type="checkbox"
                    checked={form.dynamic_attributes[attr.key] === "true"}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        dynamic_attributes: {
                          ...form.dynamic_attributes,
                          [attr.key]: event.target.checked ? "true" : "false",
                        },
                      })
                    }
                  />
                  <span>Sí</span>
                </label>
              ) : (
                <input
                  id={"admin-attr-" + attr.key}
                  className="vm-input"
                  type={attr.field_type === "number" ? "number" : "text"}
                  required={attr.is_required}
                  min={attr.min_value ?? undefined}
                  max={attr.max_value ?? undefined}
                  placeholder={
                    attr.field_type === "select" && attr.options.length > 0
                      ? "Sugerencias: " + attr.options.slice(0, 3).join(", ")
                      : undefined
                  }
                  value={form.dynamic_attributes[attr.key] ?? ""}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      dynamic_attributes: { ...form.dynamic_attributes, [attr.key]: event.target.value },
                    })
                  }
                />
              )}
            </div>
          ))}

          <div style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="admin-vehicle-description">Descripción</label>
            <textarea
              id="admin-vehicle-description"
              className="vm-input"
              rows={4}
              required
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>

          <div style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="admin-vehicle-photo">Foto principal</label>
            <input
              id="admin-vehicle-photo"
              className="vm-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </div>

          <div className="vm-simple-filter-actions" style={{ gridColumn: "1 / -1" }}>
            <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm" disabled={saving}>
              {saving ? "Guardando..." : "Guardar vehículo"}
            </button>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="vm-skeleton" style={{ height: "180px", borderRadius: "var(--vm-radius-lg)" }} />
      ) : items.length === 0 ? (
        <div className="vm-simple-empty">Todavía no hay vehículos. Crea el primero.</div>
      ) : (
        <div className="vm-simple-inquiry-list">
          {items.map((item) => (
            <article key={item.public_id} className="vm-simple-inquiry">
              <div className="vm-simple-inquiry-head">
                <div>
                  <strong>{item.title}</strong>
                  <p className="vm-simple-card-meta">
                    {item.category_name} · {item.year} · {item.price_eur.toLocaleString("es-ES")} € ·{" "}
                    {STATUS_LABELS[item.status] ?? item.status}
                  </p>
                </div>
                <span className={"vm-badge " + (item.status === "published" ? "vm-badge-accent" : "")}>
                  {STATUS_LABELS[item.status] ?? item.status}
                </span>
              </div>

              <div className="vm-simple-inquiry-actions">
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void openEdit(item.public_id)}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  onClick={() => void togglePublished(item)}
                >
                  {item.status === "published" ? "Ocultar" : "Publicar"}
                </button>
                <Link to={"/vehiculo/" + item.slug} className="vm-btn vm-btn-ghost vm-btn-sm">
                  Ver ficha
                </Link>
                {deletingId === item.public_id ? (
                  <>
                    <span className="vm-simple-card-meta">¿Eliminar?</span>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => void remove(item)}
                    >
                      Sí, eliminar
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={() => setDeletingId("")}
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={() => setDeletingId(item.public_id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Eliminar</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
