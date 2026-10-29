import React, { useCallback, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { LogOut, Plus, Upload } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import type { VehicleListing } from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

interface InquiryItem {
  id: number;
  listing_title: string;
  listing_slug: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  topic: string;
  message: string;
  status: string;
  created_at: string;
}

interface SessionItem {
  session_token: string;
  user_agent: string;
  mfa_verified: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  is_current: boolean;
}

export const AccountPortalPage: React.FC = () => {
  const { user, loading, logout, refreshSession, hasPerm } = useAuth();
  const { config, metadata, formatPrice } = usePlatform();
  const navigate = useNavigate();

  const canSell = hasPerm("marketplace.create_listings");
  const [activeTab, setActiveTab] = useState<"listings" | "inquiries" | "favorites" | "security">(
    canSell ? "listings" : "favorites"
  );

  const [myListings, setMyListings] = useState<VehicleListing[]>([]);
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [favorites, setFavorites] = useState<VehicleListing[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Creación de nuevo anuncio
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [catSlug, setCatSlug] = useState("coches");
  const [brandSlug, setBrandSlug] = useState("porsche");
  const [modelName, setModelName] = useState("");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState(2024);
  const [priceEur, setPriceEur] = useState(35000);
  const [mileageKm, setMileageKm] = useState(12000);
  const [powerCv, setPowerCv] = useState(190);
  const [fuelType, setFuelType] = useState("gasolina");
  const [transmission, setTransmission] = useState("automatico");
  const [color, setColor] = useState("");
  const [province, setProvince] = useState("Madrid");
  const [city, setCity] = useState("Madrid");
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [dynValues, setDynValues] = useState<Record<string, string | number | boolean>>({});

  // Perfil & borrado
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [userCity, setUserCity] = useState(user?.city ?? "");
  const [deletePassword, setDeletePassword] = useState("");

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setPhone(user.phone);
      setUserCity(user.city);
      setActiveTab(user.permissions.includes("marketplace.create_listings") ? "listings" : "favorites");
    }
  }, [user]);

  const loadAllPortalData = useCallback(async () => {
    if (!user) return;
    try {
      const [favRes, sessRes] = await Promise.all([
        apiRequest<{ results: VehicleListing[] }>("/api/v1/favorites/"),
        apiRequest<{ sessions: SessionItem[] }>("/api/v1/auth/sessions/"),
      ]);
      setFavorites(favRes.results);
      setSessions(sessRes.sessions);

      if (user.permissions.includes("marketplace.create_listings")) {
        const [listRes, inqRes] = await Promise.all([
          apiRequest<{ results: VehicleListing[] }>("/api/v1/seller/listings/"),
          apiRequest<{ results: InquiryItem[] }>("/api/v1/seller/inquiries/"),
        ]);
        setMyListings(listRes.results);
        setInquiries(inqRes.results);
      }
    } catch {
      // Silenciado ante expiración
    }
  }, [user]);

  useEffect(() => {
    void loadAllPortalData();
  }, [loadAllPortalData]);

  if (loading) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel">Cargando área privada...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/acceso" replace />;
  }

  const categoryDynamicAttrs = metadata.dynamicAttributes.filter((a) => a.category_slug === catSlug);
  const availableBrands = metadata.brands.filter((b) => b.category_slugs.includes(catSlug));

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/seller/listings/", {
        method: "POST",
        body: {
          category_slug: catSlug,
          brand_slug: brandSlug,
          model_name: modelName,
          title,
          year,
          price_eur: priceEur,
          mileage_km: mileageKm,
          power_cv: powerCv,
          fuel_type: fuelType,
          transmission,
          color,
          province,
          city,
          description,
          commercial_tags: selectedTags,
          dynamic_attributes: dynValues,
        },
      });
      setShowCreateForm(false);
      setTitle("");
      setModelName("");
      setDescription("");
      setFeedback({
        ok: true,
        text: "Anuncio guardado en borrador. Puede subir fotografías y enviarlo a revisión para su publicación.",
      });
      await loadAllPortalData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Error al guardar el anuncio.",
      });
    }
  };

  const handleTransition = async (publicId: string, action: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/transition/`, {
        method: "POST",
        body: { action },
      });
      setFeedback({ ok: true, text: "Estado del anuncio actualizado correctamente." });
      await loadAllPortalData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible cambiar el estado.",
      });
    }
  };

  const handleUploadImage = async (publicId: string, file: File) => {
    setFeedback(null);
    const fd = new FormData();
    fd.append("image", file);
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/images/`, {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      setFeedback({ ok: true, text: "Fotografía verificada y añadida al anuncio." });
      await loadAllPortalData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Imagen rechazada por seguridad o tamaño.",
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/auth/profile/", {
        method: "PATCH",
        body: { full_name: fullName, phone, city: userCity },
      });
      await refreshSession();
      setFeedback({ ok: true, text: "Datos de perfil actualizados." });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Error al guardar." });
    }
  };

  const handleRevokeSession = async (token: string) => {
    const res = await apiRequest<{ loggedOutCurrent: boolean }>(
      `/api/v1/auth/sessions/${token}/revoke/`,
      { method: "POST", body: {} }
    );
    if (res.loggedOutCurrent) {
      await refreshSession();
      navigate("/");
    } else {
      await loadAllPortalData();
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/auth/account/delete/", {
        method: "POST",
        body: { password: deletePassword },
      });
      await refreshSession();
      navigate("/");
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo eliminar la cuenta.",
      });
    }
  };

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
          <h1 style={{ marginBottom: "4px" }}>Hola, {user.full_name}</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            Rol activo: <strong>{user.role_name}</strong> · {user.email}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void logout().then(() => navigate("/"))}
          className="vm-btn vm-btn-ghost vm-btn-sm"
        >
          <LogOut size={16} aria-hidden="true" />
          <span>Cerrar sesión</span>
        </button>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`vm-alert ${feedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
          style={{ marginBottom: "var(--vm-space-5)" }}
        >
          {feedback.text}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "var(--vm-space-5)" }}>
        {canSell && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "listings" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setActiveTab("listings")}
          >
            Mis anuncios ({myListings.length})
          </button>
        )}
        {canSell && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "inquiries" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setActiveTab("inquiries")}
          >
            Consultas recibidas ({inquiries.length})
          </button>
        )}
        <button
          type="button"
          className={`vm-btn vm-btn-sm ${activeTab === "favorites" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onClick={() => setActiveTab("favorites")}
        >
          Favoritos ({favorites.length})
        </button>
        <button
          type="button"
          className={`vm-btn vm-btn-sm ${activeTab === "security" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onClick={() => setActiveTab("security")}
        >
          Perfil y sesiones
        </button>
      </div>

      {activeTab === "listings" && canSell && (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
            <h2 style={{ margin: 0 }}>Gestión de mis vehículos</h2>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="vm-btn vm-btn-primary vm-btn-sm"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{showCreateForm ? "Cerrar formulario" : "Nuevo anuncio"}</span>
            </button>
          </div>

          {showCreateForm && (
            <form onSubmit={handleCreateListing} className="vm-panel" style={{ marginBottom: "24px", display: "grid", gap: "16px" }}>
              <h3 style={{ margin: 0 }}>Alta guiada de vehículo</h3>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "14px" }}>
                <div className="vm-field">
                  <label htmlFor="nl-cat" className="vm-label">Categoría</label>
                  <select
                    id="nl-cat"
                    className="vm-select"
                    value={catSlug}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setCatSlug(nextCat);
                      const firstBrand = metadata.brands.find((b) => b.category_slugs.includes(nextCat));
                      if (firstBrand) setBrandSlug(firstBrand.slug);
                      setDynValues({});
                    }}
                  >
                    {metadata.categories.map((c) => (
                      <option key={c.slug} value={c.slug}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-brand" className="vm-label">Marca</label>
                  <select
                    id="nl-brand"
                    className="vm-select"
                    value={brandSlug}
                    onChange={(e) => setBrandSlug(e.target.value)}
                  >
                    {availableBrands.map((b) => (
                      <option key={b.slug} value={b.slug}>{b.name}</option>
                    ))}
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-model" className="vm-label">Modelo</label>
                  <input
                    id="nl-model"
                    type="text"
                    required
                    className="vm-input"
                    placeholder="Ej. 911 Carrera / Panigale V4"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-year" className="vm-label">Año</label>
                  <input
                    id="nl-year"
                    type="number"
                    required
                    min={1950}
                    max={2027}
                    className="vm-input vm-mono"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-price" className="vm-label">Precio (€)</label>
                  <input
                    id="nl-price"
                    type="number"
                    required
                    min={250}
                    className="vm-input vm-mono"
                    value={priceEur}
                    onChange={(e) => setPriceEur(Number(e.target.value))}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-km" className="vm-label">Kilometraje (km)</label>
                  <input
                    id="nl-km"
                    type="number"
                    required
                    min={0}
                    className="vm-input vm-mono"
                    value={mileageKm}
                    onChange={(e) => setMileageKm(Number(e.target.value))}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-cv" className="vm-label">Potencia (CV)</label>
                  <input
                    id="nl-cv"
                    type="number"
                    required
                    min={5}
                    className="vm-input vm-mono"
                    value={powerCv}
                    onChange={(e) => setPowerCv(Number(e.target.value))}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-fuel" className="vm-label">Combustible</label>
                  <select
                    id="nl-fuel"
                    className="vm-select"
                    value={fuelType}
                    onChange={(e) => setFuelType(e.target.value)}
                  >
                    {config.sections.catalog_schema.allowed_fuel_types.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-trans" className="vm-label">Transmisión</label>
                  <select
                    id="nl-trans"
                    className="vm-select"
                    value={transmission}
                    onChange={(e) => setTransmission(e.target.value)}
                  >
                    {config.sections.catalog_schema.allowed_transmissions.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-color" className="vm-label">Color exterior</label>
                  <input
                    id="nl-color"
                    type="text"
                    className="vm-input"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-prov" className="vm-label">Provincia</label>
                  <input
                    id="nl-prov"
                    type="text"
                    required
                    className="vm-input"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-city" className="vm-label">Ciudad</label>
                  <input
                    id="nl-city"
                    type="text"
                    required
                    className="vm-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                {categoryDynamicAttrs.map((attr) => (
                  <div key={attr.id} className="vm-field">
                    <label htmlFor={`nl-dyn-${attr.key}`} className="vm-label">
                      {attr.label} {attr.unit ? `(${attr.unit})` : ""} {attr.is_required ? "*" : ""}
                    </label>
                    {attr.field_type === "select" ? (
                      <select
                        id={`nl-dyn-${attr.key}`}
                        required={attr.is_required}
                        className="vm-select"
                        value={String(dynValues[attr.key] ?? "")}
                        onChange={(e) => setDynValues({ ...dynValues, [attr.key]: e.target.value })}
                      >
                        <option value="">Seleccionar...</option>
                        {attr.options.map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`nl-dyn-${attr.key}`}
                        type={attr.field_type === "number" ? "number" : "text"}
                        required={attr.is_required}
                        className="vm-input"
                        value={String(dynValues[attr.key] ?? "")}
                        onChange={(e) =>
                          setDynValues({
                            ...dynValues,
                            [attr.key]: attr.field_type === "number" ? Number(e.target.value) : e.target.value,
                          })
                        }
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="vm-field">
                <label htmlFor="nl-title" className="vm-label">Titular comercial del anuncio</label>
                <input
                  id="nl-title"
                  type="text"
                  required
                  className="vm-input"
                  placeholder="Ej. Porsche 911 Carrera GTS PDK Nacional"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="nl-desc" className="vm-label">
                  Descripción detallada (mínimo {config.sections.forms_workflows.listing_min_description_chars} caracteres)
                </label>
                <textarea
                  id="nl-desc"
                  required
                  className="vm-textarea"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div>
                <span className="vm-label" style={{ display: "block", marginBottom: "8px" }}>
                  Etiquetas comerciales aplicables
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                  {config.sections.catalog_schema.commercial_tags.map((tag) => {
                    const checked = selectedTags.includes(tag);
                    return (
                      <label key={tag} style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.875rem" }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedTags(
                              e.target.checked
                                ? [...selectedTags, tag]
                                : selectedTags.filter((t) => t !== tag)
                            )
                          }
                        />
                        <span>{tag}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <button type="submit" className="vm-btn vm-btn-primary">
                  Guardar borrador de anuncio
                </button>
              </div>
            </form>
          )}

          {myListings.length === 0 ? (
            <div className="vm-panel">Aún no ha registrado ningún anuncio de vehículo.</div>
          ) : (
            <div style={{ display: "grid", gap: "14px" }}>
              {myListings.map((item) => (
                <div
                  key={item.public_id}
                  className="vm-panel"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px" }}>
                      <span className="vm-badge">{item.status}</span>
                      <span className="vm-mono" style={{ fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                        {formatPrice(item.price_eur)}
                      </span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: "1.1rem" }}>{item.title}</h3>
                    {item.moderation_notes && (
                      <p style={{ fontSize: "0.875rem", color: "var(--vm-status-warning)", marginTop: "6px", marginBottom: 0 }}>
                        Observación de moderación: {item.moderation_notes}
                      </p>
                    )}
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    <label className="vm-btn vm-btn-secondary vm-btn-sm" style={{ cursor: "pointer" }}>
                      <Upload size={15} aria-hidden="true" />
                      <span>Subir foto</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadImage(item.public_id, file);
                        }}
                      />
                    </label>

                    {["draft", "rejected", "paused"].includes(item.status) && (
                      <button
                        type="button"
                        onClick={() => void handleTransition(item.public_id, "submit")}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                      >
                        Enviar a publicación
                      </button>
                    )}
                    {item.status === "published" && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleTransition(item.public_id, "pause")}
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                        >
                          Pausar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTransition(item.public_id, "mark_sold")}
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                        >
                          Marcar vendido
                        </button>
                      </>
                    )}
                    {item.status !== "withdrawn" && item.status !== "sold" && (
                      <button
                        type="button"
                        onClick={() => void handleTransition(item.public_id, "withdraw")}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                      >
                        Retirar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "inquiries" && canSell && (
        <section>
          <h2 style={{ marginTop: 0 }}>Consultas recibidas sobre sus anuncios</h2>
          {inquiries.length === 0 ? (
            <div className="vm-panel">No hay solicitudes pendientes en su bandeja.</div>
          ) : (
            <div style={{ display: "grid", gap: "14px" }}>
              {inquiries.map((inq) => (
                <div key={inq.id} className="vm-panel">
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                    <strong>{inq.listing_title}</strong>
                    <span className="vm-badge">{inq.topic}</span>
                  </div>
                  <p style={{ marginBottom: "8px" }}>{inq.message}</p>
                  <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                    Remitente: {inq.sender_name} · {inq.sender_email}{" "}
                    {inq.sender_phone ? `· ${inq.sender_phone}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "favorites" && (
        <section>
          <h2 style={{ marginTop: 0 }}>Vehículos guardados en favoritos</h2>
          {favorites.length === 0 ? (
            <div className="vm-panel">Todavía no ha guardado vehículos en su lista de seguimiento.</div>
          ) : (
            <div className="vm-vehicle-grid">
              {favorites.map((v) => (
                <VehicleCard
                  key={v.public_id}
                  vehicle={v}
                  onToggleFavorite={async (pid) => {
                    await apiRequest("/api/v1/favorites/", {
                      method: "POST",
                      body: { listing_public_id: pid },
                    });
                    await loadAllPortalData();
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "security" && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)", maxWidth: "760px" }}>
          <form onSubmit={handleSaveProfile} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
            <h2 style={{ marginTop: 0 }}>Datos personales y de contacto</h2>
            <div className="vm-field">
              <label htmlFor="pf-name" className="vm-label">Nombre completo</label>
              <input
                id="pf-name"
                type="text"
                required
                className="vm-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div className="vm-field">
                <label htmlFor="pf-phone" className="vm-label">Teléfono</label>
                <input
                  id="pf-phone"
                  type="tel"
                  className="vm-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="vm-field">
                <label htmlFor="pf-city" className="vm-label">Ciudad</label>
                <input
                  id="pf-city"
                  type="text"
                  className="vm-input"
                  value={userCity}
                  onChange={(e) => setUserCity(e.target.value)}
                />
              </div>
            </div>
            <div>
              <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                Guardar cambios
              </button>
            </div>
          </form>

          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Sesiones activas</h2>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
              Revise y revoque cualquier sesión abierta en otros navegadores o dispositivos.
            </p>
            <div style={{ display: "grid", gap: "10px" }}>
              {sessions.map((s) => (
                <div
                  key={s.session_token}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                    paddingBottom: "10px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.9375rem", fontWeight: 600 }}>
                      {s.is_current ? "Sesión actual en este navegador" : "Sesión adicional"}
                    </div>
                    <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                      {s.user_agent || "Navegador web"} · MFA: {s.mfa_verified ? "Sí" : "Estándar"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeSession(s.session_token)}
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                  >
                    Revocar sesión
                  </button>
                </div>
              ))}
            </div>
          </section>

          <form onSubmit={handleDeleteAccount} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
            <h2 style={{ marginTop: 0, color: "var(--vm-status-danger)" }}>Eliminación de cuenta</h2>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", marginBottom: 0 }}>
              Esta acción retira sus anuncios activos, revoca todas las sesiones y anonimiza sus datos personales conforme al RGPD.
            </p>
            <div className="vm-field">
              <label htmlFor="del-pw" className="vm-label">Confirme su contraseña actual</label>
              <input
                id="del-pw"
                type="password"
                required
                className="vm-input"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </div>
            <div>
              <button type="submit" className="vm-btn vm-btn-danger vm-btn-sm">
                Eliminar y anonimizar mi cuenta
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
