import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Calendar, MessageSquare } from "lucide-react";
import { apiRequest } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import type {
  AppointmentsSummary,
  BuyerInquiriesSummary,
  SellerInquiriesSummary,
  VehicleListing,
} from "../../types/domain";

export interface AccountNotificationItem {
  public_id: string;
  category: string;
  title: string;
  body: string;
  action_url?: string;
  is_read: boolean;
  created_at: string;
}

interface InquiryItem {
  id: number;
  listing_title: string;
  listing_slug: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  topic: string;
  message: string;
  reply_message: string;
  replied_at: string | null;
  status: string;
  status_label?: string;
  created_at: string;
}

interface AppointmentItem {
  public_id: string;
  listing_title: string;
  listing_slug: string;
  appointment_kind: string;
  scheduled_for: string;
  requester_name: string;
  requester_email: string;
  requester_phone: string;
  notes: string;
  seller_response: string;
  status: string;
  created_at: string;
}

const APPOINTMENT_KIND_LABELS: Record<string, string> = {
  visita_presencial: "Visita presencial",
  prueba_dinamica: "Prueba dinámica",
  videollamada: "Videollamada",
};

const APPOINTMENT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: "Pendiente de confirmar", color: "#E5B24A" },
  confirmed: { label: "Confirmada", color: "var(--vm-brand-accent)" },
  cancelled: { label: "Cancelada", color: "var(--vm-text-secondary)" },
  completed: { label: "Realizada", color: "var(--vm-text-secondary)" },
};

function formatDateTimeEs(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface AccountInquiriesAppointmentsTabProps {
  myListings: VehicleListing[];
  notifications: AccountNotificationItem[];
  unreadCount: number;
  loadNotifications: () => Promise<void>;
  onSyncNotifications?: (items: AccountNotificationItem[], unread: number) => void;
}

export const AccountInquiriesAppointmentsTab: React.FC<AccountInquiriesAppointmentsTabProps> = ({
  myListings,
  notifications,
  unreadCount,
  loadNotifications,
  onSyncNotifications,
}) => {
  const { isFeatureEnabled } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();

  const [sentInquiries, setSentInquiries] = useState<InquiryItem[]>([]);
  const [receivedInquiries, setReceivedInquiries] = useState<InquiryItem[]>([]);
  const [myAppointments, setMyAppointments] = useState<AppointmentItem[]>([]);
  const [receivedAppointments, setReceivedAppointments] = useState<AppointmentItem[]>([]);
  const [sellerInqSummary, setSellerInqSummary] = useState<SellerInquiriesSummary | null>(null);
  const [buyerInqSummary, setBuyerInqSummary] = useState<BuyerInquiriesSummary | null>(null);
  const [sellerApptSummary, setSellerApptSummary] = useState<AppointmentsSummary | null>(null);
  const [buyerApptSummary, setBuyerApptSummary] = useState<AppointmentsSummary | null>(null);
  const [inquiriesViewFilter, setInquiriesViewFilter] = useState<
    "all" | "pending" | "appointments" | "inquiries"
  >(() => {
    const f = searchParams.get("filter");
    return f === "pending" || f === "appointments" || f === "inquiries" ? f : "all";
  });
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [smartReplyLoadingKey, setSmartReplyLoadingKey] = useState<string | null>(null);
  const [bulkReplyLoading, setBulkReplyLoading] = useState(false);
  const [bulkConfirmingAppts, setBulkConfirmingAppts] = useState(false);
  const [loadingTab, setLoadingTab] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const urlInquiryFilter = searchParams.get("filter") ?? "";
  useEffect(() => {
    if (
      urlInquiryFilter === "pending" ||
      urlInquiryFilter === "appointments" ||
      urlInquiryFilter === "inquiries" ||
      urlInquiryFilter === "all"
    ) {
      setInquiriesViewFilter(urlInquiryFilter);
    }
  }, [urlInquiryFilter]);

  const loadInquiriesAndAppointments = useCallback(async () => {
    setLoadingTab(true);
    try {
      const unifiedResp = await apiRequest<{
        unified?: boolean;
        sent_inquiries?: { results?: InquiryItem[]; summary?: BuyerInquiriesSummary };
        my_appointments?: { results?: AppointmentItem[]; summary?: AppointmentsSummary };
        received_inquiries?: { results?: InquiryItem[]; summary?: SellerInquiriesSummary };
        received_appointments?: { results?: AppointmentItem[]; summary?: AppointmentsSummary };
        notifications?: { unread_count?: number; results?: AccountNotificationItem[] };
      }>("/api/v1/account/communications-overview/", { bypassCache: true }).catch(() => null);

      if (unifiedResp && unifiedResp.unified === true) {
        setSentInquiries(
          Array.isArray(unifiedResp.sent_inquiries?.results) ? unifiedResp.sent_inquiries.results : []
        );
        setBuyerInqSummary(unifiedResp.sent_inquiries?.summary ?? null);
        setMyAppointments(
          Array.isArray(unifiedResp.my_appointments?.results) ? unifiedResp.my_appointments.results : []
        );
        setBuyerApptSummary(unifiedResp.my_appointments?.summary ?? null);
        setReceivedInquiries(
          Array.isArray(unifiedResp.received_inquiries?.results)
            ? unifiedResp.received_inquiries.results
            : []
        );
        setSellerInqSummary(unifiedResp.received_inquiries?.summary ?? null);
        setReceivedAppointments(
          Array.isArray(unifiedResp.received_appointments?.results)
            ? unifiedResp.received_appointments.results
            : []
        );
        setSellerApptSummary(unifiedResp.received_appointments?.summary ?? null);
        if (unifiedResp.notifications && onSyncNotifications) {
          onSyncNotifications(
            Array.isArray(unifiedResp.notifications.results) ? unifiedResp.notifications.results : [],
            typeof unifiedResp.notifications.unread_count === "number"
              ? unifiedResp.notifications.unread_count
              : 0
          );
        }
        return;
      }

      const [sentInq, myAppt, recvInq, recvAppt] = await Promise.all([
        apiRequest<{ results?: InquiryItem[]; summary?: BuyerInquiriesSummary }>(
          "/api/v1/inquiries/mine/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        apiRequest<{ results?: AppointmentItem[]; summary?: AppointmentsSummary }>(
          "/api/v1/appointments/mine/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        apiRequest<{ results?: InquiryItem[]; summary?: SellerInquiriesSummary }>(
          "/api/v1/seller/inquiries/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        apiRequest<{ results?: AppointmentItem[]; summary?: AppointmentsSummary }>(
          "/api/v1/seller/appointments/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        loadNotifications(),
      ]);
      setSentInquiries(Array.isArray(sentInq?.results) ? sentInq.results : []);
      setBuyerInqSummary(sentInq?.summary ?? null);
      setMyAppointments(Array.isArray(myAppt?.results) ? myAppt.results : []);
      setBuyerApptSummary(myAppt?.summary ?? null);
      setReceivedInquiries(Array.isArray(recvInq?.results) ? recvInq.results : []);
      setSellerInqSummary(recvInq?.summary ?? null);
      setReceivedAppointments(Array.isArray(recvAppt?.results) ? recvAppt.results : []);
      setSellerApptSummary(recvAppt?.summary ?? null);
    } finally {
      setLoadingTab(false);
      setHasLoadedOnce(true);
    }
  }, [loadNotifications, onSyncNotifications]);

  useEffect(() => {
    void loadInquiriesAndAppointments();
  }, [loadInquiriesAndAppointments]);

  const handleComposeSmartReply = async (
    inquiryId: number,
    intent: "accept" | "counteroffer" | "schedule_visit" | "provide_details"
  ) => {
    const key = `${inquiryId}:${intent}`;
    setSmartReplyLoadingKey(key);
    try {
      const res = await apiRequest<{ reply_text_es: string }>(
        `/api/v1/seller/inquiries/${inquiryId}/smart-reply/`,
        {
          method: "POST",
          body: { intent },
        }
      );
      if (res?.reply_text_es) {
        setReplyDrafts((prev) => ({ ...prev, [inquiryId]: res.reply_text_es }));
      }
    } catch {
      // Silencioso si falla temporalmente la red
    } finally {
      setSmartReplyLoadingKey(null);
    }
  };

  const handleCancelMyAppointment = async (publicId: string) => {
    try {
      await apiRequest(`/api/v1/appointments/mine/${publicId}/cancel/`, { method: "POST" });
      await loadInquiriesAndAppointments();
    } catch {
      // Silencioso
    }
  };

  const handleReplyInquiry = async (inquiryId: number) => {
    const replyText = (replyDrafts[inquiryId] ?? "").trim();
    if (!replyText) return;
    try {
      await apiRequest(`/api/v1/seller/inquiries/${inquiryId}/`, {
        method: "PATCH",
        body: { reply_message: replyText },
      });
      setReplyDrafts((prev) => ({ ...prev, [inquiryId]: "" }));
      await loadInquiriesAndAppointments();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
    } catch {
      // Silencioso
    }
  };

  const handleBulkReplyInquiries = async () => {
    setBulkReplyLoading(true);
    try {
      await apiRequest("/api/v1/seller/inquiries/bulk-reply/", {
        method: "POST",
        body: { template: "availability" },
      });
      await loadInquiriesAndAppointments();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
    } catch {
      // Silencioso: la bandeja conserva su estado real
    } finally {
      setBulkReplyLoading(false);
    }
  };

  const handleUpdateSellerAppointment = async (
    publicId: string,
    nextStatus: "confirmed" | "cancelled"
  ) => {
    try {
      await apiRequest(`/api/v1/seller/appointments/${publicId}/`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      await loadInquiriesAndAppointments();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
    } catch {
      // Silencioso
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await apiRequest("/api/v1/notifications/read-all/", { method: "POST" });
      await loadNotifications();
    } catch {
      // Silencioso
    }
  };

  const handleMarkNotificationRead = async (publicId: string) => {
    try {
      await apiRequest(`/api/v1/notifications/${publicId}/read/`, { method: "POST" });
      await loadNotifications();
    } catch {
      // Silencioso
    }
  };

  const handleDownloadAppointmentIcs = async (publicId: string) => {
    try {
      const res = await apiRequest<{ filename?: string; ics_content?: string }>(
        `/api/v1/appointments/mine/${publicId}/calendar-ics/`
      );
      if (res?.ics_content) {
        const blob = new Blob([res.ics_content], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename || "cita-vertice.ics";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch {
      // Silencioso
    }
  };

  const inquiryListingSlug = (searchParams.get("listing") ?? "").trim();
  const byVehicle = <T extends { listing_slug?: string }>(arr: T[]) =>
    inquiryListingSlug ? arr.filter((row) => row.listing_slug === inquiryListingSlug) : arr;

  const scopedReceivedAppointments = byVehicle(receivedAppointments);
  const scopedReceivedInquiries = byVehicle(receivedInquiries);
  const scopedMyAppointments = byVehicle(myAppointments);
  const scopedSentInquiries = byVehicle(sentInquiries);

  const matchedListingTitle =
    scopedReceivedInquiries[0]?.listing_title ??
    scopedReceivedAppointments[0]?.listing_title ??
    scopedSentInquiries[0]?.listing_title ??
    scopedMyAppointments[0]?.listing_title ??
    myListings.find((l) => l.slug === inquiryListingSlug)?.title ??
    inquiryListingSlug;

  const showApptSections =
    inquiriesViewFilter === "all" ||
    inquiriesViewFilter === "pending" ||
    inquiriesViewFilter === "appointments";
  const showInquirySections =
    inquiriesViewFilter === "all" ||
    inquiriesViewFilter === "pending" ||
    inquiriesViewFilter === "inquiries";

  const filteredReceivedAppointments = showApptSections
    ? inquiriesViewFilter === "pending"
      ? scopedReceivedAppointments.filter((a) => a.status === "pending")
      : scopedReceivedAppointments
    : [];
  const filteredReceivedInquiries = showInquirySections
    ? inquiriesViewFilter === "pending"
      ? scopedReceivedInquiries.filter((i) => !i.reply_message)
      : scopedReceivedInquiries
    : [];
  const filteredMyAppointments = showApptSections
    ? inquiriesViewFilter === "pending"
      ? scopedMyAppointments.filter((a) => a.status === "pending")
      : scopedMyAppointments
    : [];
  const filteredSentInquiries = showInquirySections
    ? inquiriesViewFilter === "pending"
      ? scopedSentInquiries.filter((i) => !i.reply_message)
      : scopedSentInquiries
    : [];

  const hasExecutiveSummary = Boolean(
    sellerInqSummary ||
      buyerInqSummary ||
      sellerApptSummary ||
      buyerApptSummary ||
      receivedInquiries.length > 0 ||
      sentInquiries.length > 0 ||
      myAppointments.length > 0 ||
      receivedAppointments.length > 0
  );

  if (!hasLoadedOnce) {
    return (
      <div
        className="vm-skeleton"
        role="status"
        aria-live="polite"
        style={{ height: "220px", borderRadius: "var(--vm-radius-md)" }}
      />
    );
  }

  return (
    <div style={{ display: "grid", gap: "20px" }}>
      {inquiryListingSlug && (
        <div
          data-testid="seller-inquiry-vehicle-filter-banner"
          className="vm-card"
          style={{
            padding: "12px 16px",
            borderColor: "var(--vm-border-emerald)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <span style={{ fontSize: "0.88rem" }}>
            Mostrando gestiones del vehículo:{" "}
            <strong style={{ color: "var(--vm-brand-accent)" }}>{matchedListingTitle}</strong>
          </span>
          <button
            type="button"
            data-testid="btn-clear-inquiry-vehicle-filter"
            className="vm-btn vm-btn-secondary vm-btn-sm"
            onClick={() => {
              setInquiriesViewFilter("all");
              setSearchParams({ tab: "inquiries" });
            }}
          >
            Ver todos los vehículos
          </button>
        </div>
      )}
      {hasExecutiveSummary && (
        <section
          data-testid="vm-inquiries-executive-strip"
          className="vm-card vm-surface-enter"
          style={{
            padding: "18px 20px",
            borderColor: "var(--vm-border-emerald)",
            display: "grid",
            gap: "14px",
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <MessageSquare
                size={17}
                aria-hidden="true"
                style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }}
              />
              <h2 style={{ margin: 0, fontSize: "1.08rem" }}>
                Resumen de gestiones y agenda
              </h2>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
              {(sellerInqSummary?.pending_count ?? 0) > 0 && (
                <button
                  type="button"
                  data-testid="btn-bulk-reply-inquiries"
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={() => void handleBulkReplyInquiries()}
                  disabled={bulkReplyLoading}
                >
                  <MessageSquare size={14} aria-hidden="true" />
                  Responder a las {sellerInqSummary?.pending_count} pendientes
                </button>
              )}
              {sellerInqSummary?.status_label_es && (
                <span className="vm-badge vm-badge-accent" style={{ fontSize: "0.75rem" }}>
                  {sellerInqSummary.status_label_es}
                </span>
              )}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))",
              gap: "10px",
              minWidth: 0,
            }}
          >
            {sellerInqSummary && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              >
                <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}>
                  Tasa de respuesta
                </span>
                <strong className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-brand-accent)" }}>
                  {sellerInqSummary.response_rate_pct} %
                </strong>
                {typeof sellerInqSummary.avg_response_minutes === "number" && (
                  <span
                    className="vm-mono"
                    style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}
                  >
                    Media: {sellerInqSummary.avg_response_minutes} min
                  </span>
                )}
              </div>
            )}

            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--vm-radius-sm)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}>
                Citas activas
              </span>
              <strong className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-text-primary)" }}>
                {(buyerApptSummary?.confirmed_count ?? 0) + (sellerApptSummary?.confirmed_count ?? 0)} confirmadas
              </strong>
              <span
                className="vm-mono"
                style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}
              >
                {(buyerApptSummary?.pending_count ?? 0) + (sellerApptSummary?.pending_count ?? 0)} pendientes
              </span>
            </div>

            {buyerInqSummary && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              >
                <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}>
                  Seguimiento comprador
                </span>
                <strong className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-text-primary)" }}>
                  {buyerInqSummary.answered_count} respondidas
                </strong>
                <span
                  className="vm-mono"
                  style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}
                >
                  {buyerInqSummary.awaiting_reply_count} en espera
                </span>
              </div>
            )}
          </div>

          <div
            role="group"
            aria-label="Filtrar bandeja de consultas y citas"
            className="vm-pill-rail"
            style={{ minWidth: 0 }}
          >
            {(
              [
                { id: "all", label: "Todas las gestiones" },
                { id: "pending", label: "Pendientes de acción" },
                { id: "appointments", label: "Solo citas" },
                { id: "inquiries", label: "Solo consultas" },
              ] as const
            ).map((pill) => {
              const active = inquiriesViewFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setInquiriesViewFilter(pill.id)}
                  className={`vm-segment-pill${active ? " is-active" : ""}`}
                  style={{ fontSize: "0.78rem", padding: "5px 12px", flexShrink: 0 }}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </section>
      )}
      {isFeatureEnabled("notifications_center") && notifications.length > 0 && (
        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Avisos recientes</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                className="vm-btn vm-btn-secondary"
                style={{ minHeight: "36px", padding: "4px 12px", fontSize: "0.8rem" }}
                onClick={() => void handleMarkAllNotificationsRead()}
              >
                Marcar todos como leídos
              </button>
            )}
          </div>

          <div style={{ display: "grid", gap: "10px" }}>
            {notifications.map((notif) => (
              <div
                key={notif.public_id}
                style={{
                  padding: "12px 16px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: `1px solid ${notif.is_read ? "var(--vm-border-subtle)" : "var(--vm-border-emerald)"}`,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div>
                  <div style={{ fontWeight: notif.is_read ? 600 : 700, fontSize: "0.92rem" }}>
                    {notif.title}
                  </div>
                  <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                    {notif.body}
                  </div>
                </div>

                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  {notif.action_url && (
                    <Link
                      to={notif.action_url}
                      onClick={() => {
                        if (!notif.is_read) {
                          void handleMarkNotificationRead(notif.public_id);
                        }
                      }}
                      className="vm-btn vm-btn-secondary"
                      style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                    >
                      Abrir
                    </Link>
                  )}
                  {!notif.is_read && (
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost"
                      style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                      onClick={() => void handleMarkNotificationRead(notif.public_id)}
                    >
                      Marcar leído
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {(filteredReceivedInquiries.length > 0 || filteredReceivedAppointments.length > 0) && (
        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Consultas y citas recibidas en mis anuncios</h2>
            {(() => {
              const pendingVisibleAppts = filteredReceivedAppointments.filter((a) => a.status === "pending");
              if (pendingVisibleAppts.length === 0) return null;
              return (
                <button
                  type="button"
                  data-testid="btn-seller-bulk-confirm-appointments"
                  disabled={bulkConfirmingAppts}
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={async () => {
                    setBulkConfirmingAppts(true);
                    try {
                      await apiRequest("/api/v1/seller/appointments/bulk-confirm/", {
                        method: "POST",
                        body: { public_ids: pendingVisibleAppts.map((a) => a.public_id) },
                      });
                      await loadInquiriesAndAppointments();
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                      }
                    } catch {
                      // Silencioso
                    } finally {
                      setBulkConfirmingAppts(false);
                    }
                  }}
                >
                  <Calendar size={14} aria-hidden="true" />
                  <span>
                    {bulkConfirmingAppts
                      ? "Confirmando..."
                      : `Confirmar pendientes (${pendingVisibleAppts.length})`}
                  </span>
                </button>
              );
            })()}
          </div>

          {filteredReceivedAppointments.map((appt) => (
            <div
              key={appt.public_id}
              style={{
                padding: "14px 16px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>{appt.listing_title}</div>
                <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                  {appt.requester_name} ({appt.requester_email}) ·{" "}
                  {APPOINTMENT_KIND_LABELS[appt.appointment_kind] ?? appt.appointment_kind} ·{" "}
                  {formatDateTimeEs(appt.scheduled_for)}
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {appt.status !== "cancelled" && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary"
                    onClick={() => void handleDownloadAppointmentIcs(appt.public_id)}
                  >
                    <Calendar size={14} aria-hidden="true" />
                    <span>Añadir al calendario (.ics)</span>
                  </button>
                )}
                {appt.status === "pending" && (
                  <>
                    <button
                      type="button"
                      className="vm-btn vm-btn-primary"
                      onClick={() => void handleUpdateSellerAppointment(appt.public_id, "confirmed")}
                    >
                      Confirmar cita
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost"
                      onClick={() => void handleUpdateSellerAppointment(appt.public_id, "cancelled")}
                    >
                      Rechazar
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}

          {filteredReceivedInquiries.map((inq) => (
            <div
              key={inq.id}
              style={{
                padding: "14px 16px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
                display: "grid",
                gap: "8px",
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>
                  {inq.listing_title} · De: {inq.sender_name} ({inq.sender_email})
                </div>
                <div style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                  {inq.message}
                </div>
              </div>
              {inq.reply_message ? (
                <div style={{ fontSize: "0.84rem", color: "var(--vm-brand-accent)" }}>
                  Respondida: {inq.reply_message}
                </div>
              ) : (
                <div style={{ display: "grid", gap: "8px", minWidth: 0 }}>
                  <div
                    role="group"
                    aria-label={`Respuestas rápidas sugeridas para ${inq.sender_name}`}
                    className="vm-pill-rail"
                    style={{ gap: "6px" }}
                  >
                    {(
                      [
                        { intent: "schedule_visit", label: "Invitar a visita" },
                        { intent: "counteroffer", label: "Proponer contraoferta" },
                        { intent: "provide_details", label: "Confirmar estado" },
                        { intent: "accept", label: "Aceptar condiciones" },
                      ] as const
                    ).map((opt) => {
                      const busy = smartReplyLoadingKey === `${inq.id}:${opt.intent}`;
                      return (
                        <button
                          key={opt.intent}
                          type="button"
                          disabled={Boolean(smartReplyLoadingKey)}
                          onClick={() => void handleComposeSmartReply(inq.id, opt.intent)}
                          className="vm-segment-pill"
                          style={{ fontSize: "0.76rem", padding: "5px 10px" }}
                        >
                          {busy ? "Redactando..." : opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <input
                      className="vm-input"
                      aria-label={`Responder a ${inq.sender_name}`}
                      placeholder="Escribe tu respuesta..."
                      value={replyDrafts[inq.id] ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))
                      }
                      style={{ flex: 1, minWidth: "220px" }}
                    />
                    <button
                      type="button"
                      className="vm-btn vm-btn-primary"
                      onClick={() => void handleReplyInquiry(inq.id)}
                    >
                      Enviar respuesta
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {showApptSections && (
        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Mis citas programadas</h2>
          {loadingTab ? (
            <div className="vm-skeleton" style={{ height: "110px" }} />
          ) : filteredMyAppointments.length === 0 ? (
            <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
              No tienes citas programadas actualmente. Puedes reservar una desde la ficha de cualquier vehículo publicado.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "10px" }}>
              {filteredMyAppointments.map((appt) => {
                const st = APPOINTMENT_STATUS_LABELS[appt.status] ?? {
                  label: appt.status,
                  color: "var(--vm-text-secondary)",
                };
                return (
                  <div
                    key={appt.public_id}
                    style={{
                      padding: "14px 16px",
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
                    <div>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                        <Link
                          to={`/vehiculo/${appt.listing_slug}`}
                          style={{ fontWeight: 700, color: "var(--vm-text-primary)" }}
                        >
                          {appt.listing_title}
                        </Link>
                        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: st.color }}>
                          {st.label}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                        {APPOINTMENT_KIND_LABELS[appt.appointment_kind] ?? appt.appointment_kind} ·{" "}
                        {formatDateTimeEs(appt.scheduled_for)}
                      </div>
                      {appt.seller_response && (
                        <div style={{ fontSize: "0.84rem", color: "var(--vm-text-primary)", marginTop: "4px" }}>
                          Nota: {appt.seller_response}
                        </div>
                      )}
                    </div>

                    {appt.status !== "cancelled" && appt.status !== "completed" && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary"
                          onClick={() => void handleDownloadAppointmentIcs(appt.public_id)}
                        >
                          <Calendar size={14} aria-hidden="true" />
                          <span>Añadir al calendario (.ics)</span>
                        </button>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => void handleCancelMyAppointment(appt.public_id)}
                        >
                          Cancelar cita
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {showInquirySections && (
        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Consultas enviadas</h2>
          {loadingTab ? (
            <div className="vm-skeleton" style={{ height: "110px" }} />
          ) : filteredSentInquiries.length === 0 ? (
            <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
              Aún no has enviado consultas sobre vehículos del catálogo.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "10px" }}>
              {filteredSentInquiries.map((inq) => (
                <div
                  key={inq.id}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                    display: "grid",
                    gap: "6px",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <Link
                      to={`/vehiculo/${inq.listing_slug}`}
                      style={{ fontWeight: 700, color: "var(--vm-text-primary)" }}
                    >
                      {inq.listing_title}
                    </Link>
                    <span
                      style={{
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        color: inq.reply_message ? "var(--vm-brand-accent)" : "var(--vm-text-secondary)",
                      }}
                    >
                      {inq.status_label ?? (inq.reply_message ? "Respondida" : "Pendiente de respuesta")}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                    <strong>{inq.topic}:</strong> {inq.message}
                  </div>
                  {inq.reply_message && (
                    <div
                      style={{
                        marginTop: "4px",
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-sm)",
                        backgroundColor: "var(--vm-bg-surface)",
                        border: "1px solid var(--vm-border-subtle)",
                        fontSize: "0.86rem",
                        color: "var(--vm-text-primary)",
                      }}
                    >
                      <strong>Respuesta:</strong> {inq.reply_message}
                    </div>
                  )}
                  {inq.listing_slug && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                      <Link
                        to={`/vehiculo/${inq.listing_slug}?calc=appointment`}
                        data-testid="btn-book-from-inquiry"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.8rem" }}
                      >
                        <Calendar size={14} aria-hidden="true" />
                        <span>Solicitar visita</span>
                      </Link>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
