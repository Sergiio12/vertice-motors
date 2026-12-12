import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Mail, Phone, RefreshCw, RotateCcw, Trash2, XCircle } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { ExpandableText } from "../../components/ExpandableText";
import { Pagination } from "../../components/Pagination";
import { usePlatform } from "../../context/PlatformContext";
import { useToast } from "../../context/ToastContext";
import type { VehicleListing } from "../../types/domain";

interface AdminInquiryItem {
  id: number;
  listing_title: string;
  listing_slug: string;
  listing_public_id: string;
  listing_status: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  topic: string;
  message: string;
  reply_message: string;
  status: string;
  status_label: string;
  admin_status_label: string;
  created_at: string;
  deleted_at?: string | null;
  is_deleted?: boolean;
}

interface CommunicationsPayload {
  summary?: {
    total_count?: number;
    new_count?: number;
    pending_count?: number;
    answered_count?: number;
  };
  inquiries?: AdminInquiryItem[];
  inquiry_page?: number;
  inquiry_pages?: number;
  inquiry_count?: number;
  inquiry_next?: boolean;
  inquiry_previous?: boolean;
}

interface PublicationPayload {
  results?: VehicleListing[];
  counts?: Record<string, number>;
  page?: number;
  pages?: number;
  count?: number;
  next?: boolean;
  previous?: boolean;
}

type InquiryFilter = "pending" | "new" | "answered" | "all";
type PublicationFilter = "pending_moderation" | "published" | "rejected" | "all";
type InboxView = "inquiries" | "publications" | "all";

interface PageInfo {
  page: number;
  pages: number;
  count: number;
  next: boolean;
  previous: boolean;
}

const PUBLICATION_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  pending_moderation: "Pendiente de revisión",
  published: "Publicada",
  paused: "Pausada",
  sold: "Vendida",
  rejected: "Rechazada",
  withdrawn: "Retirada",
};

function initialsOf(value: string): string {
  return (
    value
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

function formatDate(value: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
  } catch {
    return value;
  }
}

export const AdminInquiriesTab: React.FC<{ onCountChange?: (count: number) => void }> = ({ onCountChange }) => {
  const { formatPrice, formatMileage } = usePlatform();
  const { notify } = useToast();
  const [items, setItems] = useState<AdminInquiryItem[]>([]);
  const [summary, setSummary] = useState<CommunicationsPayload["summary"]>({});
  const [publications, setPublications] = useState<VehicleListing[]>([]);
  const [publicationCounts, setPublicationCounts] = useState<Record<string, number>>({});
  const [view, setView] = useState<InboxView>("inquiries");
  const [inquiryScope, setInquiryScope] = useState<"active" | "deleted">("active");
  const [filter, setFilter] = useState<InquiryFilter>("pending");
  const [publicationFilter, setPublicationFilter] = useState<PublicationFilter>("pending_moderation");
  const [inquiryPage, setInquiryPage] = useState(1);
  const [inquiryPageInfo, setInquiryPageInfo] = useState<PageInfo | null>(null);
  const [publicationPage, setPublicationPage] = useState(1);
  const [publicationPageInfo, setPublicationPageInfo] = useState<PageInfo | null>(null);
  const [search, setSearch] = useState("");
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [publicationsLoading, setPublicationsLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyPublicationId, setBusyPublicationId] = useState("");

  const loadInquiries = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<CommunicationsPayload>(
        "/api/v1/admin/operations/communications/?limit=50&include_summary=1&page=" +
          inquiryPage +
          "&inquiry_scope=" +
          inquiryScope,
        { bypassCache: true }
      );
      setItems(Array.isArray(data.inquiries) ? data.inquiries : []);
      setSummary(data.summary ?? {});
      setInquiryPageInfo({
        page: Number(data.inquiry_page ?? inquiryPage),
        pages: Number(data.inquiry_pages ?? 1),
        count: Number(data.inquiry_count ?? 0),
        next: Boolean(data.inquiry_next),
        previous: Boolean(data.inquiry_previous),
      });
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : "No se pudieron cargar las consultas.");
    } finally {
      setLoading(false);
    }
  }, [inquiryPage, inquiryScope]);

  const loadPublications = useCallback(async () => {
    setPublicationsLoading(true);
    setError("");
    try {
      const statusQuery =
        publicationFilter === "all" ? "" : "&status=" + encodeURIComponent(publicationFilter);
      const data = await apiRequest<PublicationPayload>(
        "/api/v1/admin/moderation/listings/?page=" + publicationPage + statusQuery,
        { bypassCache: true }
      );
      setPublications(Array.isArray(data.results) ? data.results : []);
      setPublicationCounts(data.counts ?? {});
      setPublicationPageInfo({
        page: Number(data.page ?? publicationPage),
        pages: Number(data.pages ?? 1),
        count: Number(data.count ?? 0),
        next: Boolean(data.next),
        previous: Boolean(data.previous),
      });
    } catch (caught) {
      setError(
        caught instanceof ApiRequestError
          ? caught.message
          : "No se pudieron cargar las solicitudes de publicación."
      );
    } finally {
      setPublicationsLoading(false);
    }
  }, [publicationFilter, publicationPage]);

  const loadAll = useCallback(async () => {
    await Promise.all([loadInquiries(), loadPublications()]);
  }, [loadInquiries, loadPublications]);

  useEffect(() => {
    void loadInquiries();
  }, [loadInquiries]);

  useEffect(() => {
    void loadPublications();
  }, [loadPublications]);

  useEffect(() => {
    const pendingPublications = Number(publicationCounts.pending_moderation ?? 0);
    const activeNewInquiries = inquiryScope === "active" ? Number(summary?.new_count ?? 0) : 0;
    onCountChange?.(activeNewInquiries + pendingPublications);
  }, [summary, publicationCounts, inquiryScope, onCountChange]);

  const updateStatus = async (id: number, status: "read" | "answered" | "archived") => {
    setBusyId(id);
    setError("");
    const wasNew = items.some((item) => item.id === id && item.status === "new");
    try {
      const updated = await apiRequest<{ status: string; status_label: string }>(
        "/api/v1/admin/operations/inquiries/" + id + "/",
        { method: "PATCH", body: { status } }
      );
      setItems((previous) =>
        previous.map((item) =>
          item.id === id
            ? {
                ...item,
                status: updated.status,
                status_label: updated.status_label,
                admin_status_label:
                  status === "answered" ? "Respondida" : status === "archived" ? "Archivada" : "Leída",
              }
            : item
        )
      );
      setSummary((previous) => ({
        ...previous,
        new_count: wasNew ? Math.max(0, Number(previous?.new_count ?? 0) - 1) : previous?.new_count,
        pending_count:
          status === "read" || status === "answered" || status === "archived"
            ? Math.max(0, Number(previous?.pending_count ?? 0) - 1)
            : previous?.pending_count,
        answered_count:
          status === "answered" ? Number(previous?.answered_count ?? 0) + 1 : previous?.answered_count,
      }));
      notify(
        status === "answered"
          ? "Consulta marcada como atendida."
          : status === "archived"
            ? "Consulta archivada."
            : "Consulta marcada como leída.",
        "success"
      );
    } catch (caught) {
      const message =
        caught instanceof ApiRequestError ? caught.message : "No se pudo actualizar la consulta.";
      setError(message);
      notify(message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const deleteInquiry = async (id: number) => {
    setBusyId(id);
    setError("");
    try {
      await apiRequest("/api/v1/admin/operations/inquiries/" + id + "/delete/", {
        method: "POST",
        body: {},
      });
      setConfirmDeleteId(null);
      notify("Consulta enviada a la papelera. Puedes restaurarla desde la pestaña Papelera.", "success");
      await loadInquiries();
    } catch (caught) {
      const message =
        caught instanceof ApiRequestError ? caught.message : "No se pudo eliminar la consulta.";
      setError(message);
      notify(message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const restoreInquiry = async (id: number) => {
    setBusyId(id);
    setError("");
    try {
      await apiRequest("/api/v1/admin/operations/inquiries/" + id + "/restore/", {
        method: "POST",
        body: {},
      });
      notify("Consulta restaurada correctamente.", "success");
      await loadInquiries();
    } catch (caught) {
      const message =
        caught instanceof ApiRequestError ? caught.message : "No se pudo restaurar la consulta.";
      setError(message);
      notify(message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const decidePublication = async (item: VehicleListing, action: "approve" | "reject") => {
    setBusyPublicationId(item.public_id);
    setError("");
    try {
      await apiRequest("/api/v1/admin/moderation/listings/" + item.public_id + "/decision/", {
        method: "POST",
        body: {
          action,
          notes: action === "reject" ? (rejectNotes[item.public_id] ?? "").trim() : "",
        },
      });
      notify(
        action === "approve"
          ? "Solicitud aprobada y publicada en el catálogo."
          : "Solicitud rechazada. El usuario podrá corregirla y volver a enviarla.",
        "success"
      );
      setRejectNotes((previous) => {
        const next = { ...previous };
        delete next[item.public_id];
        return next;
      });
      await loadPublications();
    } catch (caught) {
      const message =
        caught instanceof ApiRequestError ? caught.message : "No se pudo resolver la solicitud.";
      setError(message);
      notify(message, "error");
    } finally {
      setBusyPublicationId("");
    }
  };

  const visibleInquiries = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "new" && item.status !== "new") return false;
      if (filter === "pending" && !["new", "read"].includes(item.status)) return false;
      if (filter === "answered" && !["answered", "archived"].includes(item.status)) return false;
      if (!term) return true;
      return [item.sender_name, item.sender_email, item.sender_phone, item.listing_title, item.message]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [items, filter, search]);

  const visiblePublications = useMemo(() => {
    const term = search.trim().toLowerCase();
    return publications.filter((item) => {
      if (!term) return true;
      return [
        item.title,
        item.brand_name,
        item.model_name,
        item.city,
        item.seller?.display_name ?? "",
        item.description ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [publications, publicationFilter, search]);

  const pendingPublications = Number(publicationCounts.pending_moderation ?? 0);
  const pendingInquiries = Number(summary?.pending_count ?? 0);
  const showInquiries = view !== "publications";
  const showPublications = view !== "inquiries";

  return (
    <section className="vm-simple-inquiries" aria-labelledby="admin-inquiries-title">
      <div className="vm-simple-admin-section-head">
        <div>
          <h2 id="admin-inquiries-title" className="vm-simple-section-title">
            Consultas y solicitudes
          </h2>
          <p className="vm-simple-section-subtitle">
            {inquiryScope === "deleted"
              ? "Consultas eliminadas: puedes restaurarlas cuando quieras."
              : `${Number(summary?.new_count ?? 0)} nuevas · ${pendingInquiries} consultas pendientes · ${pendingPublications} solicitudes de publicación`}
          </p>
        </div>
        <button type="button" className="vm-btn vm-btn-secondary vm-btn-sm" onClick={() => void loadAll()}>
          <RefreshCw size={15} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      <div className="vm-simple-admin-filters">
        <input
          className="vm-input"
          type="search"
          placeholder="Buscar por nombre, email, vehículo o marca"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Buscar en la bandeja"
        />
        <div className="vm-simple-admin-filter-pills" role="group" aria-label="Tipo de bandeja">
          {(
            [
              ["inquiries", "Consultas", pendingInquiries],
              ["publications", "Solicitudes de publicación", pendingPublications],
              ["all", "Todo", pendingInquiries + pendingPublications],
            ] as const
          ).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              className={"vm-btn vm-btn-sm " + (view === value ? "vm-btn-primary" : "vm-btn-ghost")}
              aria-pressed={view === value}
              onClick={() => setView(value)}
            >
              {label}
              {count > 0 && <span className="vm-admin-nav-count">{count}</span>}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="vm-alert vm-alert-error">
          {error}
        </div>
      )}

      {showInquiries && (
        <div className="vm-simple-inbox-block">
          {view === "all" && <h3 className="vm-simple-section-title">Consultas de vehículos</h3>}
          <div className="vm-simple-admin-filter-pills" role="group" aria-label="Bandeja de consultas">
            <button
              type="button"
              className={"vm-btn vm-btn-sm " + (inquiryScope === "active" ? "vm-btn-primary" : "vm-btn-ghost")}
              aria-pressed={inquiryScope === "active"}
              onClick={() => {
                setInquiryScope("active");
                setFilter("pending");
                setInquiryPage(1);
              }}
            >
              Bandeja
            </button>
            <button
              type="button"
              className={"vm-btn vm-btn-sm " + (inquiryScope === "deleted" ? "vm-btn-primary" : "vm-btn-ghost")}
              aria-pressed={inquiryScope === "deleted"}
              onClick={() => {
                setInquiryScope("deleted");
                setFilter("all");
                setInquiryPage(1);
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Papelera</span>
            </button>
          </div>
          <div className="vm-simple-admin-filter-pills" role="group" aria-label="Filtrar consultas">
            {[
              { value: "pending", label: "Pendientes" },
              { value: "new", label: "Nuevas" },
              { value: "answered", label: "Atendidas" },
              { value: "all", label: "Todas" },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                className={"vm-btn vm-btn-sm " + (filter === option.value ? "vm-btn-primary" : "vm-btn-ghost")}
                aria-pressed={filter === option.value}
                onClick={() => {
                  setFilter(option.value as InquiryFilter);
                  setInquiryPage(1);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>

          {inquiryPageInfo && (
            <Pagination
              page={inquiryPageInfo.page}
              pages={inquiryPageInfo.pages}
              count={inquiryPageInfo.count}
              noun="consultas"
              onChange={setInquiryPage}
            />
          )}

          {loading ? (
            <div className="vm-skeleton" style={{ height: "180px", borderRadius: "var(--vm-radius-lg)" }} />
          ) : visibleInquiries.length === 0 ? (
            <div className="vm-simple-empty">No hay consultas en este filtro.</div>
          ) : (
            <div className="vm-simple-inquiry-list">
              {visibleInquiries.map((item) => (
                <article
                  key={item.id}
                  className={"vm-simple-inquiry vm-inquiry-card" + (item.is_deleted ? " is-deleted" : "")}
                >
                  <div className="vm-inquiry-card-head">
                    <div className="vm-inquiry-person">
                      <span className="vm-inquiry-avatar" aria-hidden="true">
                        {initialsOf(item.sender_name)}
                      </span>
                      <div className="vm-inquiry-person-copy">
                        <strong>{item.sender_name || "Sin nombre"}</strong>
                        <p className="vm-simple-card-meta">
                          {item.topic || "Consulta"} · {item.listing_title}
                        </p>
                        <p className="vm-simple-card-meta">{formatDate(item.created_at)}</p>
                      </div>
                    </div>
                    <span className={"vm-badge " + (item.status === "new" ? "vm-badge-accent" : "")}>
                      {item.is_deleted ? "En papelera" : item.admin_status_label}
                    </span>
                  </div>

                  <ExpandableText text={item.message} maxChars={300} className="vm-inquiry-message" />

                  <div className="vm-inquiry-contact">
                    <a
                      href={
                        "mailto:" +
                        item.sender_email +
                        "?subject=" +
                        encodeURIComponent("Consulta: " + item.listing_title)
                      }
                    >
                      <Mail size={14} aria-hidden="true" />
                      <span>{item.sender_email}</span>
                    </a>
                    {item.sender_phone && (
                      <a href={"tel:" + item.sender_phone.replace(/\s+/g, "")}>
                        <Phone size={14} aria-hidden="true" />
                        <span>{item.sender_phone}</span>
                      </a>
                    )}
                    <Link to={"/vehiculo/" + item.listing_slug}>Ver vehículo</Link>
                  </div>

                  <div className="vm-inquiry-actions">
                    {item.is_deleted ? (
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => void restoreInquiry(item.id)}
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        <span>Restaurar</span>
                      </button>
                    ) : (
                      <>
                        {item.status === "new" && (
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, "read")}
                          >
                            Marcar leída
                          </button>
                        )}
                        {item.status !== "answered" && (
                          <button
                            type="button"
                            className="vm-btn vm-btn-primary vm-btn-sm"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, "answered")}
                          >
                            Marcar atendida
                          </button>
                        )}
                        {item.status !== "archived" && (
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, "archived")}
                          >
                            Archivar
                          </button>
                        )}
                        {confirmDeleteId === item.id ? (
                          <>
                            <button
                              type="button"
                              className="vm-btn vm-btn-danger vm-btn-sm"
                              disabled={busyId === item.id}
                              onClick={() => void deleteInquiry(item.id)}
                            >
                              Confirmar eliminación
                            </button>
                            <button
                              type="button"
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm vm-inquiry-delete"
                            disabled={busyId === item.id}
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            <span>Eliminar</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {showPublications && (
        <div className="vm-simple-inbox-block">
          {view === "all" && <h3 className="vm-simple-section-title">Solicitudes de publicación</h3>}
          <div className="vm-simple-admin-filter-pills" role="group" aria-label="Filtrar solicitudes">
            {(
              [
                ["pending_moderation", "Pendientes"],
                ["published", "Publicadas"],
                ["rejected", "Rechazadas"],
                ["all", "Todas"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={
                  "vm-btn vm-btn-sm " +
                  (publicationFilter === value ? "vm-btn-primary" : "vm-btn-ghost")
                }
                aria-pressed={publicationFilter === value}
                onClick={() => {
                  setPublicationFilter(value);
                  setPublicationPage(1);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {publicationPageInfo && (
            <Pagination
              page={publicationPageInfo.page}
              pages={publicationPageInfo.pages}
              count={publicationPageInfo.count}
              noun="solicitudes"
              onChange={setPublicationPage}
            />
          )}

          {publicationsLoading ? (
            <div className="vm-skeleton" style={{ height: "180px", borderRadius: "var(--vm-radius-lg)" }} />
          ) : visiblePublications.length === 0 ? (
            <div className="vm-simple-empty">No hay solicitudes de publicación en este filtro.</div>
          ) : (
            <div className="vm-simple-inquiry-list">
              {visiblePublications.map((item) => (
                <article key={item.public_id} className="vm-publication-card">
                  <div className="vm-publication-media">
                    {item.primary_image ? (
                      <img src={item.primary_image} alt="" loading="lazy" />
                    ) : (
                      <span className="vm-publication-placeholder" aria-hidden="true">
                        {initialsOf(item.title)}
                      </span>
                    )}
                  </div>
                  <div className="vm-publication-body">
                    <div className="vm-publication-head">
                      <div className="vm-publication-title">
                        <strong>{item.title}</strong>
                        <p className="vm-simple-card-meta">
                          {item.brand_name} {item.model_name} · {item.year} ·{" "}
                          {formatMileage(item.mileage_km)} · {formatPrice(item.price_eur)}
                        </p>
                      </div>
                      <span
                        className={
                          "vm-badge " + (item.status === "pending_moderation" ? "vm-badge-accent" : "")
                        }
                      >
                        {item.status_label || PUBLICATION_STATUS_LABELS[item.status] || item.status}
                      </span>
                    </div>

                    <div className="vm-publication-owner">
                      <span className="vm-inquiry-avatar" aria-hidden="true">
                        {initialsOf(item.seller?.display_name ?? "Usuario")}
                      </span>
                      <span>
                        {item.seller?.display_name ?? "Usuario"} · {item.city} ({item.province})
                      </span>
                    </div>

                    <ExpandableText
                      text={item.description}
                      maxChars={320}
                      className="vm-publication-description"
                    />

                    {item.status === "pending_moderation" && (
                      <div className="vm-publication-actions">
                        <div>
                          <label htmlFor={"reject-note-" + item.public_id} className="sr-only">
                            Motivo del rechazo para {item.title}
                          </label>
                          <input
                            id={"reject-note-" + item.public_id}
                            className="vm-input"
                            placeholder="Motivo del rechazo (opcional)"
                            value={rejectNotes[item.public_id] ?? ""}
                            onChange={(event) =>
                              setRejectNotes((previous) => ({
                                ...previous,
                                [item.public_id]: event.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="vm-inquiry-actions">
                          <button
                            type="button"
                            className="vm-btn vm-btn-primary vm-btn-sm"
                            disabled={busyPublicationId === item.public_id}
                            onClick={() => void decidePublication(item, "approve")}
                          >
                            <CheckCircle2 size={15} aria-hidden="true" />
                            <span>Publicar</span>
                          </button>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            disabled={busyPublicationId === item.public_id}
                            onClick={() => void decidePublication(item, "reject")}
                          >
                            <XCircle size={15} aria-hidden="true" />
                            <span>Rechazar</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
