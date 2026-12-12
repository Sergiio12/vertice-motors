import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CarFront, MessageSquare, UserRound } from "lucide-react";
import { apiRequest } from "../../api/client";
import { ExpandableText } from "../../components/ExpandableText";
import { Pagination } from "../../components/Pagination";
import { SimplePublicationRequestForm } from "../../components/SimplePublicationRequestForm";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";

const AccountProfileSecurityTab = React.lazy(() =>
  import("../account/AccountProfileSecurityTab").then((m) => ({ default: m.AccountProfileSecurityTab }))
);

type AccountTab = "inquiries" | "publish" | "profile";

interface InquirySummary {
  total_count?: number;
  answered_count?: number;
  awaiting_reply_count?: number;
}

interface InquiryItem {
  id: number;
  listing_title: string;
  listing_slug: string;
  message: string;
  reply_message?: string;
  status: string;
  status_label?: string;
  created_at: string;
}

interface InquiryListResponse {
  summary?: InquirySummary;
  results?: InquiryItem[];
  page?: number;
  pages?: number;
  count?: number;
}

function formatDate(value: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
  } catch {
    return value;
  }
}

export const SimpleAccountPage: React.FC = () => {
  const { user, hasPerm } = useAuth();
  const { config } = usePlatform();
  const isStaff = Boolean(user && (user.role_slug === "admin" || hasPerm("moderation.review_listings")));
  const [tab, setTab] = useState<AccountTab>(isStaff ? "publish" : "inquiries");
  const [items, setItems] = useState<InquiryItem[]>([]);
  const [summary, setSummary] = useState<InquirySummary>({});
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ page: 1, pages: 1, count: 0 });
  const requestId = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Mi cuenta — " + (config.sections.visual_identity.brand_name || "VÉRTICE Motors");
  }, [config.sections.visual_identity.brand_name]);

  const loadInquiries = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<InquiryListResponse>(
        "/api/v1/inquiries/mine/?page=" + page + "&page_size=10",
        { bypassCache: true }
      );
      if (current !== requestId.current) return;
      const rows = Array.isArray(data.results) ? data.results : [];
      setItems(rows);
      setSummary(data.summary ?? {});
      setPageInfo({
        page: Number(data.page ?? page),
        pages: Number(data.pages ?? 1),
        count: Number(data.count ?? rows.length),
      });
    } catch {
      if (current === requestId.current) setError("No se pudieron cargar tus consultas.");
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    if (isStaff && tab === "inquiries") {
      setTab("publish");
      return;
    }
    if (tab === "inquiries") void loadInquiries();
  }, [tab, loadInquiries, isStaff]);

  if (!user) return null;

  const initials =
    user.full_name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "U";

  return (
    <div className="vm-container vm-simple-section">
      <div className="vm-simple-account-summary">
        <div className="vm-simple-account-avatar" aria-hidden="true">
          {initials}
        </div>
        <div>
          <h1 className="vm-simple-page-title">Mi cuenta</h1>
          <p className="vm-simple-section-subtitle">
            {user.full_name} · {user.email}
          </p>
        </div>
        <Link to="/catalogo" className="vm-btn vm-btn-secondary vm-btn-sm">
          Ver catálogo
        </Link>
      </div>

      <div className="vm-simple-account-tabs" role="tablist" aria-label="Secciones de mi cuenta">
        {!isStaff && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "inquiries"}
            className={"vm-btn vm-btn-sm " + (tab === "inquiries" ? "vm-btn-primary" : "vm-btn-ghost")}
            onClick={() => setTab("inquiries")}
          >
            <MessageSquare size={15} aria-hidden="true" />
            <span>Mis consultas</span>
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={tab === "publish"}
          className={"vm-btn vm-btn-sm " + (tab === "publish" ? "vm-btn-primary" : "vm-btn-ghost")}
          onClick={() => setTab("publish")}
        >
          <CarFront size={15} aria-hidden="true" />
          <span>Publicar vehículo</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "profile"}
          className={"vm-btn vm-btn-sm " + (tab === "profile" ? "vm-btn-primary" : "vm-btn-ghost")}
          onClick={() => setTab("profile")}
        >
          <UserRound size={15} aria-hidden="true" />
          <span>Perfil y seguridad</span>
        </button>
      </div>

      {tab === "inquiries" && (
        <section className="vm-simple-account-panel" aria-label="Mis consultas enviadas">
          <p className="vm-simple-section-subtitle">
            {Number(summary.awaiting_reply_count ?? 0)} pendientes de respuesta ·{" "}
            {Number(summary.answered_count ?? 0)} respondidas
          </p>

          {error && (
            <div role="alert" className="vm-alert vm-alert-error">
              {error}
            </div>
          )}

          {loading ? (
            <div className="vm-skeleton" style={{ height: "160px", borderRadius: "var(--vm-radius-lg)" }} />
          ) : items.length === 0 ? (
            <div className="vm-simple-empty">
              Todavía no has enviado ninguna consulta.
              <Link to="/catalogo" className="vm-btn vm-btn-primary vm-btn-sm">
                Ver vehículos
              </Link>
            </div>
          ) : (
            <div className="vm-simple-inquiry-list">
              {items.map((item) => (
                <article key={item.id} className="vm-simple-inquiry vm-inquiry-card vm-account-inquiry">
                  <div className="vm-inquiry-card-head">
                    <div className="vm-inquiry-person">
                      <span className="vm-inquiry-avatar vm-inquiry-avatar--vehicle" aria-hidden="true">
                        <CarFront size={20} />
                      </span>
                      <div className="vm-inquiry-person-copy">
                        <strong>
                          <Link to={"/vehiculo/" + item.listing_slug}>{item.listing_title}</Link>
                        </strong>
                        <p className="vm-simple-card-meta">
                          Consulta enviada · {formatDate(item.created_at)}
                        </p>
                      </div>
                    </div>
                    <span className={"vm-badge " + (item.status === "answered" ? "vm-badge-accent" : "")}>
                      {item.status_label ?? (item.status === "answered" ? "Respondida" : "Pendiente")}
                    </span>
                  </div>
                  <ExpandableText text={item.message} maxChars={280} className="vm-inquiry-message" />
                  {item.reply_message && (
                    <div className="vm-inquiry-reply">
                      <strong>Respuesta del vendedor</strong>
                      <ExpandableText text={item.reply_message} maxChars={280} />
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <Pagination
            page={pageInfo.page}
            pages={pageInfo.pages}
            count={pageInfo.count}
            noun="consultas"
            onChange={(nextPage) => {
              setPage(nextPage);
              document.querySelector(".vm-simple-account-panel")?.scrollIntoView({ block: "start" });
            }}
          />
        </section>
      )}

      {tab === "publish" && <SimplePublicationRequestForm isAdmin={isStaff} />}

      {tab === "profile" && (
        <section className="vm-simple-account-panel" aria-label="Perfil y seguridad">
          <Suspense fallback={<div className="vm-skeleton" style={{ height: "200px", borderRadius: "var(--vm-radius-lg)" }} />}>
            <AccountProfileSecurityTab />
          </Suspense>
        </section>
      )}
    </div>
  );
};
