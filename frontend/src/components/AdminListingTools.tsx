import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, PauseCircle, Pencil, PlayCircle, Star, Trash2, X } from "lucide-react";
import { ApiRequestError, apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useToast } from "../context/ToastContext";
import type { VehicleListing } from "../types/domain";

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  pending_moderation: "Pendiente de revisión",
  published: "Publicado",
  paused: "Pausado",
  sold: "Vendido",
  rejected: "Rechazado",
  withdrawn: "Retirado",
};

interface AdminListingToolsProps {
  vehicle: VehicleListing;
  onVehicleChange: (vehicle: VehicleListing) => void;
  onDeleted: () => void;
}

interface EditFormState {
  title: string;
  price_eur: string;
  year: string;
  mileage_km: string;
  power_cv: string;
  fuel_type: string;
  transmission: string;
  province: string;
  city: string;
  description: string;
}

function formFromVehicle(vehicle: VehicleListing): EditFormState {
  return {
    title: vehicle.title,
    price_eur: String(vehicle.price_eur),
    year: String(vehicle.year),
    mileage_km: String(vehicle.mileage_km),
    power_cv: String(vehicle.power_cv),
    fuel_type: vehicle.fuel_type,
    transmission: vehicle.transmission,
    province: vehicle.province,
    city: vehicle.city,
    description: vehicle.description ?? "",
  };
}

export const AdminListingTools: React.FC<AdminListingToolsProps> = ({
  vehicle,
  onVehicleChange,
  onDeleted,
}) => {
  const { config } = usePlatform();
  const { notify } = useToast();
  const [busy, setBusy] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState("");
  const [form, setForm] = useState<EditFormState>(() => formFromVehicle(vehicle));
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const fuels = config.sections.catalog_schema.allowed_fuel_types ?? [];
  const transmissions = config.sections.catalog_schema.allowed_transmissions ?? [];

  useEffect(() => {
    if (!editOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]'
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      previousFocus?.focus();
    };
  }, [editOpen]);

  const errorMessage = (caught: unknown, fallback: string) =>
    caught instanceof ApiRequestError ? caught.message : fallback;

  const transition = async (
    action: "approve" | "pause" | "mark_sold",
    successMessage: string
  ) => {
    setBusy(action);
    try {
      const updated = await apiRequest<VehicleListing>(
        "/api/v1/seller/listings/" + vehicle.public_id + "/transition/",
        { method: "POST", body: { action } }
      );
      onVehicleChange(updated);
      notify(successMessage, "success");
    } catch (caught) {
      notify(errorMessage(caught, "No se pudo actualizar el estado del vehículo."), "error");
    } finally {
      setBusy("");
    }
  };

  const toggleFeatured = async () => {
    setBusy("feature");
    try {
      const updated = await apiRequest<{ is_featured: boolean }>(
        "/api/v1/admin/moderation/listings/" + vehicle.public_id + "/feature/",
        { method: "PATCH", body: { is_featured: !vehicle.is_featured } }
      );
      onVehicleChange({ ...vehicle, is_featured: Boolean(updated.is_featured) });
      notify(
        updated.is_featured
          ? "Vehículo destacado en el catálogo."
          : "Vehículo retirado de los destacados.",
        "success"
      );
    } catch (caught) {
      notify(errorMessage(caught, "No se pudo cambiar el estado destacado."), "error");
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    setBusy("delete");
    try {
      await apiRequest("/api/v1/seller/listings/" + vehicle.public_id + "/", { method: "DELETE" });
      notify("Vehículo eliminado del catálogo.", "success");
      onDeleted();
    } catch (caught) {
      notify(errorMessage(caught, "No se pudo eliminar el vehículo."), "error");
    } finally {
      setBusy("");
    }
  };

  const openEdit = () => {
    setForm(formFromVehicle(vehicle));
    setEditError("");
    setEditOpen(true);
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    setEditError("");
    setBusy("edit");
    try {
      const updated = await apiRequest<VehicleListing>(
        "/api/v1/seller/listings/" + vehicle.public_id + "/",
        {
          method: "PATCH",
          body: {
            title: form.title.trim(),
            price_eur: Number(form.price_eur),
            year: Number(form.year),
            mileage_km: Number(form.mileage_km),
            power_cv: Number(form.power_cv),
            fuel_type: form.fuel_type.trim(),
            transmission: form.transmission.trim(),
            province: form.province.trim(),
            city: form.city.trim(),
            description: form.description.trim(),
          },
        }
      );
      onVehicleChange(updated);
      setEditOpen(false);
      notify("Ficha del vehículo actualizada.", "success");
    } catch (caught) {
      setEditError(errorMessage(caught, "No se pudo guardar la ficha del vehículo."));
    } finally {
      setBusy("");
    }
  };

  const statusLabel = STATUS_LABELS[vehicle.status] ?? vehicle.status;
  const statusClass =
    vehicle.status === "published"
      ? "vm-badge vm-badge-accent"
      : vehicle.status === "sold"
        ? "vm-badge vm-badge-sold"
        : "vm-badge";
  const canPublish = vehicle.status !== "published";
  const canPause = vehicle.status === "published";
  const canMarkSold = vehicle.status === "published" || vehicle.status === "paused";
  const disabled = Boolean(busy);

  return (
    <>
      <section
        id="admin-gestion"
        className="vm-simple-admin-tools"
        aria-label="Herramientas de administración del vehículo"
      >
        <div className="vm-simple-admin-tools-head">
          <div>
            <span className="vm-simple-card-kicker">Administración</span>
            <h2 className="vm-simple-section-title">Gestión del vehículo</h2>
            <p className="vm-simple-section-subtitle">
              Estado: <span className={statusClass}>{statusLabel}</span>
              {vehicle.is_featured ? " · Destacado en portada" : ""}
            </p>
          </div>
          <Link to="/panel-admin?tab=inquiries" className="vm-btn vm-btn-secondary vm-btn-sm">
            Ver consultas
          </Link>
        </div>

        <div className="vm-simple-admin-tools-actions">
          {canPublish && (
            <button
              type="button"
              className="vm-btn vm-btn-primary vm-btn-sm"
              disabled={disabled}
              onClick={() =>
                void transition("approve", "Vehículo publicado directamente en el catálogo.")
              }
            >
              <PlayCircle size={15} aria-hidden="true" />
              <span>Publicar ahora</span>
            </button>
          )}
          {canPause && (
            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              disabled={disabled}
              onClick={() => void transition("pause", "Vehículo pausado y retirado del catálogo.")}
            >
              <PauseCircle size={15} aria-hidden="true" />
              <span>Pausar</span>
            </button>
          )}
          {canMarkSold && (
            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              disabled={disabled}
              onClick={() => void transition("mark_sold", "Vehículo marcado como vendido.")}
            >
              <BadgeCheck size={15} aria-hidden="true" />
              <span>Marcar vendido</span>
            </button>
          )}
          <button
            type="button"
            className={"vm-btn vm-btn-ghost vm-btn-sm" + (vehicle.is_featured ? " vm-admin-tools-featured" : "")}
            disabled={disabled}
            onClick={() => void toggleFeatured()}
          >
            <Star size={15} aria-hidden="true" fill={vehicle.is_featured ? "currentColor" : "none"} />
            <span>{vehicle.is_featured ? "Quitar destacado" : "Destacar"}</span>
          </button>
          <button
            type="button"
            className="vm-btn vm-btn-ghost vm-btn-sm"
            disabled={disabled}
            onClick={openEdit}
          >
            <Pencil size={15} aria-hidden="true" />
            <span>Editar ficha</span>
          </button>
          {confirmDelete ? (
            <>
              <button
                type="button"
                className="vm-btn vm-btn-danger vm-btn-sm"
                disabled={disabled}
                onClick={() => void remove()}
              >
                Confirmar eliminación
              </button>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                disabled={disabled}
                onClick={() => setConfirmDelete(false)}
              >
                Cancelar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm vm-inquiry-delete"
              disabled={disabled}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>Eliminar</span>
            </button>
          )}
        </div>

        <p className="vm-simple-admin-tools-note">
          Los cambios se aplican directamente. No se requiere aprobación.
        </p>
      </section>

      {editOpen && (
        <div
          className="vm-admin-drawer-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setEditOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-edit-title"
            className="vm-admin-drawer vm-drawer-slide-in"
          >
            <div className="vm-simple-admin-tools-head">
              <div>
                <h2 id="admin-edit-title" className="vm-simple-section-title">
                  Editar vehículo
                </h2>
                <p className="vm-simple-section-subtitle">
                  Los cambios se publican directamente en el catálogo.
                </p>
              </div>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                aria-label="Cerrar edición"
                onClick={() => setEditOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form className="vm-admin-edit-form" onSubmit={saveEdit}>
              <div className="vm-field vm-admin-edit-wide">
                <label className="vm-label" htmlFor="admin-edit-title-input">
                  Título
                </label>
                <input
                  id="admin-edit-title-input"
                  className="vm-input"
                  required
                  maxLength={160}
                  autoFocus
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                />
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-price">
                  Precio (€)
                </label>
                <input
                  id="admin-edit-price"
                  className="vm-input"
                  type="number"
                  min="250"
                  required
                  value={form.price_eur}
                  onChange={(event) => setForm({ ...form, price_eur: event.target.value })}
                />
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-year">
                  Año
                </label>
                <input
                  id="admin-edit-year"
                  className="vm-input"
                  type="number"
                  min="1950"
                  max="2028"
                  required
                  value={form.year}
                  onChange={(event) => setForm({ ...form, year: event.target.value })}
                />
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-km">
                  Kilómetros
                </label>
                <input
                  id="admin-edit-km"
                  className="vm-input"
                  type="number"
                  min="0"
                  required
                  value={form.mileage_km}
                  onChange={(event) => setForm({ ...form, mileage_km: event.target.value })}
                />
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-power">
                  Potencia (CV)
                </label>
                <input
                  id="admin-edit-power"
                  className="vm-input"
                  type="number"
                  min="5"
                  required
                  value={form.power_cv}
                  onChange={(event) => setForm({ ...form, power_cv: event.target.value })}
                />
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-fuel">
                  Combustible
                </label>
                <select
                  id="admin-edit-fuel"
                  className="vm-select"
                  required
                  value={form.fuel_type}
                  onChange={(event) => setForm({ ...form, fuel_type: event.target.value })}
                >
                  {!fuels.some((fuel) => fuel.value === form.fuel_type) && (
                    <option value={form.fuel_type}>{form.fuel_type}</option>
                  )}
                  {fuels.map((fuel) => (
                    <option key={fuel.value} value={fuel.value}>
                      {fuel.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-transmission">
                  Transmisión
                </label>
                <select
                  id="admin-edit-transmission"
                  className="vm-select"
                  required
                  value={form.transmission}
                  onChange={(event) => setForm({ ...form, transmission: event.target.value })}
                >
                  {!transmissions.some((item) => item.value === form.transmission) && (
                    <option value={form.transmission}>{form.transmission}</option>
                  )}
                  {transmissions.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-province">
                  Provincia
                </label>
                <input
                  id="admin-edit-province"
                  className="vm-input"
                  required
                  value={form.province}
                  onChange={(event) => setForm({ ...form, province: event.target.value })}
                />
              </div>
              <div className="vm-field">
                <label className="vm-label" htmlFor="admin-edit-city">
                  Ciudad
                </label>
                <input
                  id="admin-edit-city"
                  className="vm-input"
                  required
                  value={form.city}
                  onChange={(event) => setForm({ ...form, city: event.target.value })}
                />
              </div>
              <div className="vm-field vm-admin-edit-wide">
                <label className="vm-label" htmlFor="admin-edit-description">
                  Descripción
                </label>
                <textarea
                  id="admin-edit-description"
                  className="vm-input"
                  rows={6}
                  required
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                />
              </div>

              {editError && (
                <div role="alert" className="vm-alert vm-alert-error vm-admin-edit-wide">
                  {editError}
                </div>
              )}

              <div className="vm-admin-edit-actions">
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost"
                  disabled={busy === "edit"}
                  onClick={() => setEditOpen(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="vm-btn vm-btn-primary" disabled={busy === "edit"}>
                  {busy === "edit" ? "Guardando…" : "Guardar cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
