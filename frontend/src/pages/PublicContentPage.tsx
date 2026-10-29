import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../api/client";
import type { PublicPageData } from "../types/domain";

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
        <div className="vm-panel">Cargando contenido...</div>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ textAlign: "center" }}>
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
    <article className="vm-container" style={{ paddingTop: "var(--vm-space-7)", maxWidth: "820px" }}>
      <h1>{page.title}</h1>
      {page.summary && (
        <p style={{ fontSize: "1.125rem", color: "var(--vm-text-secondary)" }}>{page.summary}</p>
      )}
      <hr className="vm-divider" />
      <div style={{ display: "grid", gap: "16px", color: "var(--vm-text-primary)" }}>
        {page.body_markdown.split("\n\n").map((para, idx) => (
          <p key={idx} style={{ marginBottom: 0 }}>
            {para.replace(/\*\*/g, "")}
          </p>
        ))}
      </div>
    </article>
  );
};
