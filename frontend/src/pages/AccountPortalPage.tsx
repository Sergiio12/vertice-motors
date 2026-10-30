import React, { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Download, Heart, PlusCircle, Shield, UserCheck } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import { VehicleCard } from "../components/VehicleCard";
import type { VehicleListing } from "../types/domain";

type PortalTab = "requests" | "publish" | "favorites" | "profile";

interface SessionItem {
  session_token: string;
  user_agent: string;
  device_summary_es?: string;
  created_at: string;
  last_seen_at: string;
  is_current: boolean;
}

const STATUS_BADGES: Record<string, { label: string; color: string }> = {
  published: { label: "Publicado", color: "var(--vm-brand-accent)" },
  pending_moderation: { label: "Pendiente de aprobación", color: "#E5B24A" },
  rejected: { label: "Rechazado por administración", color: "var(--vm-status-danger)" },
  sold: { label: "Vendido", color: "var(--vm-text-secondary)" },
  draft: { label: "Borrador (solo admin)", color: "var(--vm-text-secondary)" },
  archived: { label: "Archivado", color: "var(--vm-text-secondary)" },
};

export const AccountPortalPage: React.FC = () => {
  const { user, loading, refreshSession } = useAuth();
  const { config, metadata, formatPrice, formatMileage, isFeatureEnabled } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    document.title = `Mi cuenta — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [config.sections.visual_identity.brand_name]);

  const rawTab = searchParams.get("tab") ?? "requests";
  const activeTab: PortalTab =
    rawTab === "publish" || rawTab === "publicar"
      ? "publish"
      : rawTab === "favorites" || rawTab === "guardados"
      ? "favorites"
      : rawTab === "profile" || rawTab === "security"
      ? "profile"
      : "requests";

  const isAdmin = Boolean(user && user.role_slug === "admin");

  const [myListings, setMyListings] = useState<VehicleListing[]>([]);
  const [favorites, setFavorites] = useState<VehicleListing[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loadingTab, setLoadingTab] = useState(false);

  // Formulario limpio de solicitud de publicación de coche o motocicleta
  const [categorySlug, setCategorySlug] = useState<"coches" | "motos">("coches");
  const [brandSlug, setBrandSlug] = useState("porsche");
  const [modelName, setModelName] = useState("");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("2024");
  const [mileageKm, setMileageKm] = useState("12000");
  const [powerCv, setPowerCv] = useState("300");
  const [fuelType, setFuelType] = useState("gasolina");
  const [transmission, setTransmission] = useState("automatico");
  const [priceEur, setPriceEur] = useState("48900");
  const [province, setProvince] = useState("Madrid");
  const [city, setCity] = useState(user?.city || "Madrid");
  const [color] = useState("Negro");
  const [description, setDescription] = useState("");
  const [adminInitialStatus, setAdminInitialStatus] = useState<"published" | "draft">("published");
  const [dynAttrs, setDynAttrs] = useState<Record<string, string>>({
    carroceria: "Coupé",
    etiqueta_dgt: "C",
    tipo_moto: "Superbike / Sport",
    cilindrada_cc: "998",
    carnet_requerido: "A",
  });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submitFeedback, setSubmitFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Edición de perfil básico
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [userCity, setUserCity] = useState(user?.city ?? "");
  const [profileMsg, setProfileMsg] = useState("");

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setPhone(user.phone || "");
      setUserCity(user.city || "");
    }
  }, [user]);

  const loadRequests = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await apiRequest<{ results: VehicleListing[] }>("/api/v1/seller/listings/", {
        bypassCache: true,
      });
      const list = Array.isArray(res?.results) ? res.results : [];
      // El usuario estándar jamás visualiza borradores
      setMyListings(isAdmin ? list : list.filter((item) => item.status !== "draft"));
    } catch {
      setMyListings([]);
    } finally {
      setLoadingTab(false);
    }
  }, [isAdmin]);

  const loadFavorites = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await apiRequest<{ results: VehicleListing[] }>("/api/v1/favorites/", {
        bypassCache: true,
      });
      setFavorites(Array.isArray(res?.results) ? res.results : []);
    } catch {
      setFavorites([]);
    } finally {
      setLoadingTab(false);
    }
  }, []);

  const loadSecurity = useCallback(async () => {
    try {
      const res = await apiRequest<{ results: SessionItem[] }>("/api/v1/auth/sessions/", {
        bypassCache: true,
      });
      setSessions(Array.isArray(res?.results) ? res.results : []);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (activeTab === "requests") void loadRequests();
    if (activeTab === "favorites") void loadFavorites();
    if (activeTab === "profile") void loadSecurity();
  }, [user, activeTab, loadRequests, loadFavorites, loadSecurity]);

  if (loading) {
    return (
      <div className="vm-container" style={{ padding: "48px 0" }}>
        <div className="vm-skeleton" style={{ height: "240px" }} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/acceso" replace />;
  }

  const setTab = (tab: PortalTab) => {
    setSearchParams({ tab });
  };

  const categoryDynamicDefinitions = (metadata.dynamicAttributes ?? []).filter(
    (d) => d.category_slug === categorySlug
  );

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
          color: color.trim(),
          description: description.trim(),
          dynamic_attributes: dynamicPayload,
          ...(isAdmin ? { status: adminInitialStatus } : {}),
        },
      });

      if (photoFile && created?.public_id) {
        const fd = new FormData();
        fd.append("image", photoFile);
        fd.append("is_primary", "true");
        await apiRequest(`/api/v1/seller/listings/${created.public_id}/images/`, {
          method: "POST",
          body: fd,
          isFormData: true,
        }).catch(() => null);
      }

      setModelName("");
      setTitle("");
      setDescription("");
      setPhotoFile(null);
      setSubmitFeedback({
        ok: true,
        text: isAdmin
          ? `Vehículo guardado (${created.status === "draft" ? "en borrador" : "publicado"}).`
          : "Solicitud enviada correctamente. El administrador la revisará y aprobará antes de su publicación.",
      });
      await loadRequests();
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg("");
    try {
      await apiRequest("/api/v1/auth/profile/", {
        method: "PATCH",
        body: { full_name: fullName.trim(), phone: phone.trim(), city: userCity.trim() },
      });
      await refreshSession();
      setProfileMsg("Datos actualizados correctamente.");
    } catch (err) {
      setProfileMsg(err instanceof ApiRequestError ? err.message : "No se pudo actualizar el perfil.");
    }
  };

  const handleDownloadGdpr = async () => {
    try {
      const payload = await apiRequest<Record<string, unknown>>("/api/v1/auth/gdpr/export/", {
        bypassCache: true,
      });
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vertice-motors-datos-${user.public_id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setProfileMsg("No se pudo descargar el archivo de portabilidad.");
    }
  };

  const handleExportCsv = async () => {
    try {
      const payload = await apiRequest<{ filename?: string; csv_content?: string }>(
        "/api/v1/seller/listings/export-csv/?enc_csv=1"
      );
      if (payload?.csv_content) {
        const blob = new Blob([payload.csv_content], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = payload.filename || "mis_solicitudes.csv";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // Silencioso
    }
  };

  const handleToggleFavorite = async (publicId: string) => {
    try {
      await apiRequest("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: publicId },
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  return (
    <div className="vm-container" style={{ padding: "var(--vm-space-8) 0 var(--vm-space-12)" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "14px",
          marginBottom: "22px",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.55rem, 2.8vw, 2.1rem)" }}>
            Hola, {user.full_name || user.email}
          </h1>
          <p style={{ margin: "4px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
            Rol asignado: <strong>{isAdmin ? "Administrador" : "Usuario"}</strong>
          </p>
        </div>

        {isAdmin && (
          <Link to="/panel-admin" className="vm-btn vm-btn-secondary">
            <Shield size={16} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
            <span>Ir al panel de administración</span>
          </Link>
        )}
      </div>

      {/* Navegación limpia de cuenta */}
      <div
        role="tablist"
        aria-label="Secciones de mi cuenta"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "24px",
          borderBottom: "1px solid var(--vm-border-subtle)",
          paddingBottom: "12px",
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "requests"}
          className={`vm-btn ${activeTab === "requests" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onClick={() => setTab("requests")}
        >
          <span>{isAdmin ? "Mis anuncios" : "Mis solicitudes"}</span>
        </button>

        {isFeatureEnabled("user_listing_publication") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "publish"}
            className={`vm-btn ${activeTab === "publish" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("publish")}
          >
            <PlusCircle size={16} aria-hidden="true" />
            <span>{isAdmin ? "Publicar vehículo" : "Solicitar publicación"}</span>
          </button>
        )}

        {isFeatureEnabled("favorites") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "favorites"}
            className={`vm-btn ${activeTab === "favorites" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("favorites")}
          >
            <Heart size={16} aria-hidden="true" />
            <span>Guardados</span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "profile"}
          className={`vm-btn ${activeTab === "profile" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onClick={() => setTab("profile")}
        >
          <UserCheck size={16} aria-hidden="true" />
          <span>Perfil y seguridad</span>
        </button>
      </div>

      {/* Pestaña 1: Solicitudes enviadas */}
      {activeTab === "requests" && (
        <section style={{ display: "grid", gap: "14px" }}>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="vm-btn vm-btn-ghost" onClick={handleExportCsv}>
              <Download size={15} aria-hidden="true" />
              <span>Exportar CSV</span>
            </button>
          </div>
          {loadingTab ? (
            <div className="vm-skeleton" style={{ height: "160px" }} />
          ) : myListings.length === 0 ? (
            <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
              <p style={{ margin: "0 auto 14px", color: "var(--vm-text-secondary)" }}>
                Aún no has enviado ninguna solicitud de publicación de coche o motocicleta.
              </p>
              <button type="button" className="vm-btn vm-btn-primary" onClick={() => setTab("publish")}>
                Solicitar publicación
              </button>
            </div>
          ) : (
            myListings.map((item) => {
              const badge = STATUS_BADGES[item.status] ?? {
                label: item.status,
                color: "var(--vm-text-secondary)",
              };
              return (
                <article
                  key={item.public_id}
                  className="vm-card"
                  style={{
                    padding: "18px 20px",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "14px",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <h2 style={{ margin: 0, fontSize: "1.08rem" }}>{item.title}</h2>
                      <span
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          color: badge.color,
                          padding: "3px 10px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                        }}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="vm-mono" style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                      {formatPrice(item.price_eur)} · {item.year} · {formatMileage(item.mileage_km)} · {item.city}
                    </div>
                    {item.moderation_notes && (
                      <p style={{ margin: "6px 0 0", fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                        Nota de revisión: {item.moderation_notes}
                      </p>
                    )}
                  </div>

                  {item.status === "published" && (
                    <Link to={`/vehiculo/${item.slug}`} className="vm-btn vm-btn-secondary">
                      Ver anuncio público
                    </Link>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Pestaña 2: Solicitar publicación de coche o motocicleta */}
      {activeTab === "publish" && (
        <section className="vm-card" style={{ padding: "24px", maxWidth: "780px" }}>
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
                  onChange={(e) => setCategorySlug(e.target.value as "coches" | "motos")}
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
                  {(metadata.brands.length > 0
                    ? metadata.brands
                    : [
                        { slug: "porsche", name: "Porsche" },
                        { slug: "bmw", name: "BMW" },
                        { slug: "ducati", name: "Ducati" },
                      ]
                  ).map((b) => (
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
                  required
                  className="vm-input"
                  placeholder={categorySlug === "coches" ? "Ej. 911 Carrera" : "Ej. Panigale V4"}
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                />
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

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px" }}>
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

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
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
                  Fotografía principal (opcional)
                </label>
                <input
                  id="pub-photo"
                  type="file"
                  accept="image/*"
                  className="vm-input"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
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
      )}

      {/* Pestaña 3: Vehículos guardados */}
      {activeTab === "favorites" && (
        <section>
          {loadingTab ? (
            <div className="vm-skeleton" style={{ height: "200px" }} />
          ) : favorites.length === 0 ? (
            <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
              <p style={{ margin: "0 auto 14px", color: "var(--vm-text-secondary)" }}>
                Aún no tienes vehículos guardados.
              </p>
              <Link to="/catalogo" className="vm-btn vm-btn-secondary">
                Explorar catálogo
              </Link>
            </div>
          ) : (
            <div className="vm-catalog-grid">
              {favorites.map((veh) => (
                <VehicleCard
                  key={veh.public_id}
                  vehicle={veh}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Pestaña 4: Perfil, sesiones y portabilidad RGPD */}
      {activeTab === "profile" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
            gap: "20px",
          }}
        >
          <section className="vm-card" style={{ padding: "24px" }}>
            <h2 style={{ margin: "0 0 14px", fontSize: "1.18rem" }}>Datos personales</h2>
            <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: "12px" }}>
              <div>
                <label htmlFor="prf-name" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Nombre completo
                </label>
                <input
                  id="prf-name"
                  className="vm-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="prf-phone" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Teléfono
                </label>
                <input
                  id="prf-phone"
                  className="vm-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="prf-city" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Ciudad
                </label>
                <input
                  id="prf-city"
                  className="vm-input"
                  value={userCity}
                  onChange={(e) => setUserCity(e.target.value)}
                />
              </div>

              {profileMsg && (
                <div role="status" style={{ fontSize: "0.85rem", color: "var(--vm-brand-accent)" }}>
                  {profileMsg}
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button type="submit" className="vm-btn vm-btn-primary">
                  Guardar perfil
                </button>
                <button type="button" className="vm-btn vm-btn-secondary" onClick={handleDownloadGdpr}>
                  <Download size={15} aria-hidden="true" />
                  <span>Descargar mis datos (RGPD)</span>
                </button>
              </div>
            </form>
          </section>

          <section className="vm-card" style={{ padding: "24px" }}>
            <h2 style={{ margin: "0 0 14px", fontSize: "1.18rem" }}>Sesiones activas</h2>
            <div style={{ display: "grid", gap: "10px" }}>
              {sessions.length === 0 ? (
                <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.88rem" }}>
                  Sesión actual protegida mediante cookies HttpOnly.
                </p>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.session_token}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      {s.device_summary_es || s.user_agent || "Navegador web"}
                      {s.is_current ? " (sesión actual)" : ""}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
