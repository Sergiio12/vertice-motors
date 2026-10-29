import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, BookOpen, ShieldCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import type { PublicPageData } from "../types/domain";

const PUBLIC_DOCS_LINKS = [
  { slug: "garantia-y-certificacion", label: "Garantía y Certificación" },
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

export const PublicContentPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<PublicPageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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

  return (
    <div className="vm-container" style={{ paddingBlock: "var(--vm-space-6)" }}>
      <nav
        aria-label="Secciones informativas de la tienda"
        style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "var(--vm-space-5)" }}
      >
        {PUBLIC_DOCS_LINKS.map((item) => {
          const active = slug === item.slug;
          return (
            <Link
              key={item.slug}
              to={`/p/${item.slug}`}
              className={`vm-btn vm-btn-sm ${active ? "vm-btn-primary" : "vm-btn-secondary"}`}
            >
              {item.label}
            </Link>
          );
        })}
        <Link to="/ayuda" className="vm-btn vm-btn-ghost vm-btn-sm">
          <BookOpen size={15} aria-hidden="true" />
          <span>Guía práctica paso a paso</span>
        </Link>
      </nav>

      <article
        className="vm-panel"
        style={{
          maxWidth: "880px",
          padding: "var(--vm-space-6)",
          border: "1px solid var(--vm-border-strong)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
          <span className="vm-badge vm-badge-accent">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Información oficial VÉRTICE Motors</span>
          </span>
        </div>

        <h1 style={{ marginBottom: "10px" }}>{page.title}</h1>
        {page.summary && (
          <p style={{ fontSize: "1.1rem", color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            {page.summary}
          </p>
        )}

        <hr className="vm-divider" />

        <div style={{ display: "grid", gap: "16px", color: "var(--vm-text-primary)", fontSize: "1.02rem" }}>
          {page.body_markdown.split("\n\n").map((para, idx) => (
            <p key={idx} style={{ marginBottom: 0 }}>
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
            ¿Deseas revisar las unidades certificadas actualmente disponibles?
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <Link to="/catalogo" className="vm-btn vm-btn-primary vm-btn-sm">
              <span>Explorar inventario verificado</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/concesionarios" className="vm-btn vm-btn-secondary vm-btn-sm">
              Ver concesionarios
            </Link>
          </div>
        </div>
      </article>
    </div>
  );
};
