import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, BookOpen, Check, CheckCircle2, Clock, Link2, Phone, ShieldCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { SpotlightSurface } from "../components/MotionPrimitives";
import type { CmsContentBlock, PublicPageData } from "../types/domain";

const PUBLIC_DOCS_LINKS = [
  { slug: "sobre-nosotros", label: "Sobre VÉRTICE Motors" },
  { slug: "aviso-legal-operador", label: "Aviso Legal" },
  { slug: "privacidad", label: "Política de Privacidad" },
];

function renderSafeBoldSegments(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((segment, index) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return <strong key={index}>{segment.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={index}>{segment}</React.Fragment>;
  });
}

function renderContentBlock(block: CmsContentBlock, idx: number): React.ReactNode {
  if (block.type === "heading" && block.text) {
    return (
      <h2
        key={idx}
        id={`cms-sec-${idx}`}
        style={{ fontSize: "1.3rem", margin: "8px 0 0", scrollMarginTop: "136px" }}
      >
        {renderSafeBoldSegments(block.text)}
      </h2>
    );
  }
  if (block.type === "bullet_list" && Array.isArray(block.items) && block.items.length > 0) {
    return (
      <ul
        key={idx}
        style={{
          margin: 0,
          paddingLeft: "20px",
          display: "grid",
          gap: "8px",
          color: "var(--vm-text-primary)",
        }}
      >
        {block.items.map((item, itemIdx) => (
          <li key={itemIdx}>{renderSafeBoldSegments(item)}</li>
        ))}
      </ul>
    );
  }
  return (
    <p key={idx} style={{ marginBottom: 0, lineHeight: 1.68 }}>
      {renderSafeBoldSegments(block.text ?? "")}
    </p>
  );
}

export const PublicContentPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { config } = usePlatform();
  const [page, setPage] = useState<PublicPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    setLinkCopied(false);
    if (!slug) return;
    setLoading(true);
    void (async () => {
      try {
        const res = await apiRequest<PublicPageData>(`/api/v1/cms/pages/${slug}/`);
        setPage(res);
      } catch {
        setPage(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  useEffect(() => {
    const label = page?.title || "Información oficial";
    document.title = `${label} — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [page?.title, config.sections.visual_identity.brand_name]);

  if (loading) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel" role="status">
          Cargando contenido informativo...
        </div>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ textAlign: "center", paddingBlock: "var(--vm-space-7)" }}>
          <h1>Página no encontrada</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
            La página informativa solicitada no existe o no se encuentra publicada.
          </p>
          <Link to="/" className="vm-btn vm-btn-primary">
            Ir al inicio
          </Link>
        </div>
      </div>
    );
  }

  const blocks = page.content_blocks;
  const headingEntries = Array.isArray(blocks)
    ? blocks
        .map((blk, idx) =>
          blk.type === "heading" && blk.text
            ? { id: `cms-sec-${idx}`, text: blk.text.replace(/\*\*/g, "") }
            : null
        )
        .filter((item): item is { id: string; text: string } => Boolean(item))
    : [];
  const corp = config.sections?.content_pages?.corporate_info;
  const phone = corp?.contact_phone || "+34 910 608 420";
  const phoneDial = phone.replace(/[^\d+]/g, "");
  const hours = corp?.business_hours || "Lunes a Viernes 09:30–20:00 · Sábados 10:00–14:00";

  return (
    <div className="vm-container" style={{ paddingBlock: "var(--vm-space-6)" }}>
      <nav
        aria-label="Secciones informativas de la tienda"
        className="vm-pill-rail"
        style={{ gap: "8px", marginBottom: "var(--vm-space-5)" }}
      >
        {PUBLIC_DOCS_LINKS.map((item) => {
          const active = slug === item.slug;
          return (
            <Link
              key={item.slug}
              to={`/p/${item.slug}`}
              aria-current={active ? "page" : undefined}
              style={{ flexShrink: 0, whiteSpace: "nowrap" }}
              className={`vm-btn vm-btn-sm ${active ? "vm-btn-primary" : "vm-btn-secondary"}`}
            >
              {item.label}
            </Link>
          );
        })}
        <Link
          to="/ayuda"
          className="vm-btn vm-btn-ghost vm-btn-sm"
          style={{ flexShrink: 0, whiteSpace: "nowrap" }}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>Guía práctica paso a paso</span>
        </Link>
      </nav>

      <div className="vm-cms-editorial-grid">
        <article
          key={slug}
          className="vm-panel vm-surface-enter"
          style={{
            padding: "var(--vm-space-6)",
            border: "1px solid var(--vm-border-strong)",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
            <span className="vm-badge vm-badge-accent">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Información oficial VÉRTICE Motors</span>
            </span>
            {page.reading_time_label_es && (
              <span className="vm-badge" style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                <Clock size={13} aria-hidden="true" />
                <span>{page.reading_time_label_es}</span>
              </span>
            )}
          </div>

          <h1 style={{ marginBottom: "10px" }}>{page.title}</h1>
          {page.summary && (
            <p style={{ fontSize: "1.06rem", color: "var(--vm-text-secondary)", marginBottom: 0, maxWidth: "54ch" }}>
              {page.summary}
            </p>
          )}

          <hr className="vm-divider" />

          {headingEntries.length >= 2 && (
            <nav
              data-testid="vm-cms-section-index"
              aria-label="Índice de apartados de esta página"
              style={{
                padding: "12px 14px",
                marginBottom: "18px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
                display: "grid",
                gap: "8px",
              }}
            >
              <span
                className="vm-mono"
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: "var(--vm-brand-accent)",
                }}
              >
                En esta página
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {headingEntries.map((entry) => (
                  <a
                    key={entry.id}
                    href={`#${entry.id}`}
                    className="vm-segment-pill"
                    style={{ textDecoration: "none", fontSize: "0.8rem" }}
                  >
                    {entry.text}
                  </a>
                ))}
              </div>
            </nav>
          )}

          <div
            style={{
              display: "grid",
              gap: "16px",
              color: "var(--vm-text-primary)",
              fontSize: "1rem",
              maxWidth: "55ch",
            }}
          >
            {Array.isArray(blocks) && blocks.length > 0
              ? blocks.map((block, idx) => renderContentBlock(block, idx))
              : page.body_markdown.split("\n\n").map((para, idx) => (
                  <p key={idx} style={{ marginBottom: 0, lineHeight: 1.68 }}>
                    {renderSafeBoldSegments(para)}
                  </p>
                ))}
          </div>

          <div
            style={{
              marginTop: "var(--vm-space-6)",
              paddingTop: "var(--vm-space-4)",
              borderTop: "1px solid var(--vm-border-subtle)",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
              ¿Deseas consultar los vehículos disponibles ahora mismo?
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <button
                type="button"
                data-testid="vm-cms-copy-link-btn"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={async () => {
                  const fullUrl =
                    typeof window !== "undefined" ? window.location.href : `/p/${page.slug}`;
                  try {
                    await navigator.clipboard?.writeText(fullUrl);
                  } catch {
                    // Silencioso en entornos sin portapapeles
                  }
                  setLinkCopied(true);
                }}
              >
                {linkCopied ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
                <span>{linkCopied ? "Enlace copiado" : "Copiar enlace oficial"}</span>
              </button>
              <Link to="/catalogo" className="vm-btn vm-btn-primary vm-btn-sm">
                <span>Explorar catálogo</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </article>

        <aside style={{ display: "grid", gap: "var(--vm-space-4)" }}>
          <SpotlightSurface className="vm-panel" style={{ display: "grid", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Compromisos de transparencia</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "10px", fontSize: "0.9rem" }}>
              <li style={{ display: "flex", alignItems: "flex-start", gap: "8px", color: "var(--vm-text-secondary)" }}>
                <CheckCircle2 size={17} aria-hidden="true" style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} />
                <span>Revisión humana previa de fotografías reales, kilometraje y coherencia del anuncio.</span>
              </li>
              <li style={{ display: "flex", alignItems: "flex-start", gap: "8px", color: "var(--vm-text-secondary)" }}>
                <CheckCircle2 size={17} aria-hidden="true" style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} />
                <span>Cálculo transparente de impuestos autonómicos (ITP/IVA), tasa DGT y financiación real.</span>
              </li>
              <li style={{ display: "flex", alignItems: "flex-start", gap: "8px", color: "var(--vm-text-secondary)" }}>
                <CheckCircle2 size={17} aria-hidden="true" style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} />
                <span>Comunicaciones y datos personales protegidos de extremo a extremo sin cesión a terceros.</span>
              </li>
            </ul>
          </SpotlightSurface>

          <SpotlightSurface className="vm-panel" style={{ display: "grid", gap: "10px" }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Atención directa sin intermediarios</h2>
            <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
              Si tienes cualquier duda antes de visitar un vehículo o publicar el tuyo, te ayudamos paso a paso.
            </p>
            <a
              href={`tel:${phoneDial}`}
              className="vm-mono"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                fontWeight: 700,
                color: "var(--vm-accent-ink)",
                textDecoration: "none",
              }}
            >
              <Phone size={15} aria-hidden="true" />
              <span>{phone}</span>
            </a>
            <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-muted)" }}>{hours}</div>
            <Link to="/ayuda" className="vm-btn vm-btn-secondary vm-btn-sm" style={{ marginTop: "4px" }}>
              Abrir guía fácil de uso
            </Link>
          </SpotlightSurface>
        </aside>
      </div>
    </div>
  );
};
