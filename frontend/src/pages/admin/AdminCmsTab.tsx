import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import type { AdminCmsGovernanceSummary, FaqItem, PublicPageData } from "../../types/domain";

const PROTECTED_CMS_PAGE_SLUGS = new Set([
  "sobre-nosotros",
  "aviso-legal-operador",
  "privacidad",
  "condiciones-uso",
]);

function renderSafeMarkdownPreview(text: string): React.ReactNode {
  const blocks = (text || "").split(/\n{2,}/);
  return blocks.map((rawBlock, idx) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("## ")) {
      return (
        <h4 key={idx} style={{ margin: "10px 0 4px", fontSize: "1.02rem" }}>
          {trimmed.slice(3)}
        </h4>
      );
    }
    if (trimmed.startsWith("# ")) {
      return (
        <h3 key={idx} style={{ margin: "10px 0 4px", fontSize: "1.12rem" }}>
          {trimmed.slice(2)}
        </h3>
      );
    }
    const lines = trimmed.split("\n");
    if (lines.every((l) => l.trim().startsWith("- "))) {
      return (
        <ul key={idx} style={{ margin: "4px 0", paddingLeft: "20px", display: "grid", gap: "4px" }}>
          {lines.map((line, lIdx) => (
            <li key={lIdx}>{line.trim().slice(2)}</li>
          ))}
        </ul>
      );
    }
    const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={idx} style={{ margin: "4px 0", lineHeight: 1.55, color: "var(--vm-text-secondary)" }}>
        {parts.map((part, pIdx) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={pIdx} style={{ color: "var(--vm-text-primary)" }}>
              {part.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={pIdx}>{part}</React.Fragment>
          )
        )}
      </p>
    );
  });
}

interface Props {
  mfaLocked: boolean;
  onFeedback: (fb: { ok: boolean; text: string } | null) => void;
  onLoadError: (err: unknown) => void;
}

export const AdminCmsTab: React.FC<Props> = ({ mfaLocked, onFeedback, onLoadError }) => {
  const [cmsPages, setCmsPages] = useState<PublicPageData[]>([]);
  const [cmsSummary, setCmsSummary] = useState<AdminCmsGovernanceSummary | null>(null);
  const [cmsFaqs, setCmsFaqs] = useState<FaqItem[]>([]);
  const [cmsSearch, setCmsSearch] = useState<string>("");
  const [cmsPreviewSlugs, setCmsPreviewSlugs] = useState<Record<string, boolean>>({});
  const [confirmCmsPageDeleteSlug, setConfirmCmsPageDeleteSlug] = useState<string | null>(null);
  const [confirmFaqDeleteId, setConfirmFaqDeleteId] = useState<number | null>(null);

  const [newPageTitle, setNewPageTitle] = useState<string>("");
  const [newPageSummary, setNewPageSummary] = useState<string>("");
  const [newPageBody, setNewPageBody] = useState<string>("");
  const [newFaqQ, setNewFaqQ] = useState("");
  const [newFaqA, setNewFaqA] = useState("");

  const loadCms = useCallback(async () => {
    if (mfaLocked) return;
    const [pRes, fRes] = await Promise.all([
      apiRequest<{ results: PublicPageData[]; summary?: AdminCmsGovernanceSummary }>(
        "/api/v1/admin/cms/pages/"
      ),
      apiRequest<{ results: FaqItem[] }>("/api/v1/admin/cms/faqs/"),
    ]);
    setCmsPages(pRes?.results ?? []);
    setCmsSummary(pRes?.summary ?? null);
    setCmsFaqs(fRes?.results ?? []);
  }, [mfaLocked]);

  useEffect(() => {
    void loadCms().catch(onLoadError);
  }, [loadCms, onLoadError]);

  const handleCreateFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);
    try {
      await apiRequest("/api/v1/admin/cms/faqs/", {
        method: "POST",
        body: {
          question: newFaqQ,
          answer: newFaqA,
          display_order: cmsFaqs.length + 1,
          is_visible: true,
        },
      });
      setNewFaqQ("");
      setNewFaqA("");
      await loadCms();
      onFeedback({ ok: true, text: "Pregunta frecuente publicada en la ayuda." });
    } catch (err) {
      onFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo guardar la pregunta frecuente.",
      });
    }
  };

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
      {cmsSummary && (
        <section
          data-testid="vm-admin-cms-governance-strip"
          className="vm-panel"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "10px",
            padding: "14px 16px",
          }}
        >
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
              Páginas publicadas
            </div>
            <strong
              className="vm-mono"
              style={{
                fontSize: "1.1rem",
                color: "var(--vm-brand-accent)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {cmsSummary.published_pages_count} / {cmsSummary.total_pages}
            </strong>
          </div>
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
              Páginas ocultas
            </div>
            <strong
              className="vm-mono"
              style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}
            >
              {cmsSummary.hidden_pages_count}
            </strong>
          </div>
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
              Legales protegidas
            </div>
            <strong
              className="vm-mono"
              style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}
            >
              {cmsSummary.protected_legal_count}
            </strong>
          </div>
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div style={{ fontSize: "0.78rem", color: "var(--vm-text-primary)" }}>
              FAQs visibles
            </div>
            <strong
              className="vm-mono"
              style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}
            >
              {cmsSummary.visible_faqs_count}
            </strong>
          </div>
        </section>
      )}

      <section className="vm-panel" style={{ display: "grid", gap: "16px" }}>
        <div>
          <h2 style={{ marginTop: 0, marginBottom: "4px" }}>Páginas informativas de la tienda</h2>
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
            Edite libremente el texto legal y corporativo en español, cree páginas adicionales y compruebe su presentación antes de guardar.
          </p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newPageTitle.trim() || !newPageBody.trim()) return;
            try {
              const created = await apiRequest<PublicPageData>("/api/v1/admin/cms/pages/", {
                method: "POST",
                body: {
                  title: newPageTitle.trim(),
                  summary: newPageSummary.trim() || newPageTitle.trim(),
                  body_markdown: newPageBody.trim(),
                  is_published: true,
                },
              });
              setCmsPages((prev) => [...prev, created]);
              setNewPageTitle("");
              setNewPageSummary("");
              setNewPageBody("");
              onFeedback({
                ok: true,
                text: `Nueva página informativa «${created.title}» publicada con éxito.`,
              });
            } catch (err) {
              onFeedback({
                ok: false,
                text: err instanceof ApiRequestError ? err.message : "No se pudo crear la página informativa.",
              });
            }
          }}
          style={{
            padding: "16px",
            background: "var(--vm-bg-elevated)",
            borderRadius: "var(--vm-radius-md)",
            border: "1px solid var(--vm-border-subtle)",
            display: "grid",
            gap: "12px",
          }}
        >
          <strong>Nueva página informativa</strong>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "10px",
            }}
          >
            <div className="vm-field">
              <label htmlFor="cms-new-title" className="vm-label">
                Título de la nueva página
              </label>
              <input
                id="cms-new-title"
                type="text"
                className="vm-input"
                placeholder="Ej. Guía de compra y entrega"
                value={newPageTitle}
                onChange={(e) => setNewPageTitle(e.target.value)}
              />
            </div>
            <div className="vm-field">
              <label htmlFor="cms-new-summary" className="vm-label">
                Resumen breve de la página
              </label>
              <input
                id="cms-new-summary"
                type="text"
                className="vm-input"
                placeholder="Ej. Pasos previos recomendados antes de formalizar la operación"
                value={newPageSummary}
                onChange={(e) => setNewPageSummary(e.target.value)}
              />
            </div>
          </div>
          <div className="vm-field">
            <label htmlFor="cms-new-body" className="vm-label">
              Contenido de la nueva página
            </label>
            <textarea
              id="cms-new-body"
              rows={4}
              className="vm-textarea"
              placeholder="## Apartado principal&#10;&#10;Redacte aquí el contenido informativo en español..."
              value={newPageBody}
              onChange={(e) => setNewPageBody(e.target.value)}
            />
          </div>
          <div>
            <button
              type="submit"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              disabled={!newPageTitle.trim() || !newPageBody.trim()}
            >
              Publicar nueva página
            </button>
          </div>
        </form>

        {cmsPages.length > 0 && (
          <div className="vm-field">
            <label htmlFor="cms-search-pages" className="vm-label">
              Filtrar páginas informativas
            </label>
            <input
              id="cms-search-pages"
              type="search"
              className="vm-input"
              placeholder="Buscar página por título o contenido..."
              value={cmsSearch}
              onChange={(e) => setCmsSearch(e.target.value)}
            />
          </div>
        )}

        {cmsPages
          .filter((pg) => {
            const q = cmsSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              pg.title.toLowerCase().includes(q) ||
              (pg.summary || "").toLowerCase().includes(q) ||
              pg.body_markdown.toLowerCase().includes(q)
            );
          })
          .map((pg) => {
            const previewActive = Boolean(cmsPreviewSlugs[pg.slug]);
            const isProtectedPage = PROTECTED_CMS_PAGE_SLUGS.has(pg.slug);
            const appendSnippet = (snippet: string) => {
              setCmsPages((prev) =>
                prev.map((item) =>
                  item.slug === pg.slug
                    ? {
                        ...item,
                        body_markdown: `${item.body_markdown.trimEnd()}\n\n${snippet}`,
                      }
                    : item
                )
              );
            };

            return (
              <div
                key={pg.slug}
                style={{
                  padding: "16px",
                  background: "var(--vm-bg-elevated)",
                  borderRadius: "var(--vm-radius-md)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong>{pg.title}</strong>
                    {isProtectedPage && (
                      <span className="vm-badge">Página legal obligatoria</span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "0.8rem",
                        color: "var(--vm-text-secondary)",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={pg.is_published !== false}
                        onChange={(e) =>
                          setCmsPages((prev) =>
                            prev.map((item) =>
                              item.slug === pg.slug
                                ? { ...item, is_published: e.target.checked }
                                : item
                            )
                          )
                        }
                      />
                      <span>Visible en tienda</span>
                    </label>
                    <button
                      type="button"
                      className={`vm-btn vm-btn-sm ${previewActive ? "vm-btn-secondary" : "vm-btn-ghost"}`}
                      onClick={() =>
                        setCmsPreviewSlugs((prev) => ({ ...prev, [pg.slug]: !prev[pg.slug] }))
                      }
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>{previewActive ? "Ocultar vista previa" : "Vista previa"}</span>
                    </button>
                    {pg.is_published !== false ? (
                      <Link to={`/p/${pg.slug}`} className="vm-btn vm-btn-ghost vm-btn-sm">
                        Abrir vista pública
                      </Link>
                    ) : (
                      <span className="vm-badge" style={{ fontSize: "0.75rem" }}>
                        Oculta al público
                      </span>
                    )}
                    {!isProtectedPage &&
                      (confirmCmsPageDeleteSlug === pg.slug ? (
                        <span style={{ display: "inline-flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            aria-label={`Confirmar eliminación de ${pg.title}`}
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{
                              borderColor: "var(--vm-status-danger)",
                              color: "var(--vm-status-danger)",
                            }}
                            onClick={async () => {
                              try {
                                await apiRequest(`/api/v1/admin/cms/pages/${pg.slug}/`, {
                                  method: "DELETE",
                                });
                                setConfirmCmsPageDeleteSlug(null);
                                setCmsPages((prev) => prev.filter((item) => item.slug !== pg.slug));
                                onFeedback({
                                  ok: true,
                                  text: `Página «${pg.title}» eliminada.`,
                                });
                              } catch (err) {
                                onFeedback({
                                  ok: false,
                                  text:
                                    err instanceof ApiRequestError
                                      ? err.message
                                      : "No se pudo eliminar la página.",
                                });
                              }
                            }}
                          >
                            Confirmar eliminación
                          </button>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            onClick={() => setConfirmCmsPageDeleteSlug(null)}
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Eliminar página ${pg.title}`}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ color: "var(--vm-status-danger)" }}
                          onClick={() => setConfirmCmsPageDeleteSlug(pg.slug)}
                        >
                          Eliminar
                        </button>
                      ))}
                    <button
                      type="button"
                      className="vm-btn vm-btn-primary vm-btn-sm"
                      onClick={async () => {
                        try {
                          await apiRequest(`/api/v1/admin/cms/pages/${pg.slug}/`, {
                            method: "PATCH",
                            body: {
                              title: pg.title,
                              summary: pg.summary,
                              body_markdown: pg.body_markdown,
                              is_published: pg.is_published !== false,
                            },
                          });
                          onFeedback({ ok: true, text: `Página «${pg.title}» guardada con éxito.` });
                        } catch (err) {
                          onFeedback({
                            ok: false,
                            text:
                              err instanceof ApiRequestError
                                ? err.message
                                : "No se pudo guardar la página.",
                          });
                        }
                      }}
                    >
                      Guardar cambios
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  aria-label={`Título de ${pg.title}`}
                  className="vm-input"
                  value={pg.title}
                  onChange={(e) =>
                    setCmsPages((prev) =>
                      prev.map((item) =>
                        item.slug === pg.slug ? { ...item, title: e.target.value } : item
                      )
                    )
                  }
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                  <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                    Insertar formato rápido:
                  </span>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    style={{ fontSize: "0.78rem", minHeight: "30px", paddingBlock: "3px" }}
                    onClick={() => appendSnippet("## Nuevo apartado informativo")}
                  >
                    + Subtítulo
                  </button>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    style={{ fontSize: "0.78rem", minHeight: "30px", paddingBlock: "3px" }}
                    onClick={() => appendSnippet("**Dato importante para el cliente:** escriba aquí el detalle.")}
                  >
                    + Frase destacada
                  </button>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    style={{ fontSize: "0.78rem", minHeight: "30px", paddingBlock: "3px" }}
                    onClick={() => appendSnippet("- Primer punto claro\n- Segundo punto claro")}
                  >
                    + Lista de puntos
                  </button>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: previewActive ? "repeat(auto-fit, minmax(260px, 1fr))" : "1fr",
                    gap: "12px",
                  }}
                >
                  <textarea
                    rows={6}
                    aria-label={`Contenido de ${pg.title}`}
                    className="vm-textarea"
                    value={pg.body_markdown}
                    onChange={(e) =>
                      setCmsPages((prev) =>
                        prev.map((item) =>
                          item.slug === pg.slug ? { ...item, body_markdown: e.target.value } : item
                        )
                      )
                    }
                  />
                  {previewActive && (
                    <div
                      aria-label={`Vista previa formateada de ${pg.title}`}
                      style={{
                        padding: "14px",
                        borderRadius: "var(--vm-radius-md)",
                        background: "var(--vm-bg-primary)",
                        border: "1px solid var(--vm-border-subtle)",
                        fontSize: "0.9rem",
                      }}
                    >
                      {renderSafeMarkdownPreview(pg.body_markdown)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
      </section>

      <section className="vm-panel" style={{ display: "grid", gap: "14px" }}>
        <div>
          <h2 style={{ marginTop: 0, marginBottom: "4px" }}>Preguntas frecuentes publicadas ({cmsFaqs.length})</h2>
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
            Respuestas visibles en portada y en la ayuda de la tienda para resolver dudas habituales de clientes.
          </p>
        </div>

        {cmsFaqs.length === 0 ? (
          <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
            Todavía no hay preguntas frecuentes registradas.
          </p>
        ) : (
          <div style={{ display: "grid", gap: "12px" }}>
            {cmsFaqs.map((faq) => (
              <div
                key={faq.id}
                style={{
                  padding: "14px",
                  background: "var(--vm-bg-elevated)",
                  borderRadius: "var(--vm-radius-md)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <input
                  type="text"
                  aria-label={`Pregunta frecuente: ${faq.question}`}
                  className="vm-input"
                  value={faq.question}
                  onChange={(e) =>
                    setCmsFaqs((prev) =>
                      prev.map((f) => (f.id === faq.id ? { ...f, question: e.target.value } : f))
                    )
                  }
                />
                <textarea
                  rows={2}
                  aria-label={`Respuesta para: ${faq.question}`}
                  className="vm-textarea"
                  value={faq.answer}
                  onChange={(e) =>
                    setCmsFaqs((prev) =>
                      prev.map((f) => (f.id === faq.id ? { ...f, answer: e.target.value } : f))
                    )
                  }
                />
                <div style={{ display: "flex", gap: "8px", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                  <span className={`vm-badge ${faq.is_visible ? "vm-badge-accent" : ""}`}>
                    {faq.is_visible ? "Visible en tienda" : "Oculta temporalmente"}
                  </span>

                  <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={async () => {
                        const nextVisible = !faq.is_visible;
                        await apiRequest(`/api/v1/admin/cms/faqs/${faq.id}/`, {
                          method: "PATCH",
                          body: {
                            question: faq.question,
                            answer: faq.answer,
                            is_visible: nextVisible,
                          },
                        });
                        setCmsFaqs((prev) =>
                          prev.map((f) => (f.id === faq.id ? { ...f, is_visible: nextVisible } : f))
                        );
                        onFeedback({
                          ok: true,
                          text: nextVisible
                            ? "Pregunta frecuente publicada nuevamente en la tienda."
                            : "Pregunta frecuente ocultada temporalmente sin perder su texto.",
                        });
                      }}
                    >
                      {faq.is_visible ? "Ocultar en tienda" : "Mostrar en tienda"}
                    </button>

                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={async () => {
                        await apiRequest(`/api/v1/admin/cms/faqs/${faq.id}/`, {
                          method: "PATCH",
                          body: {
                            question: faq.question,
                            answer: faq.answer,
                            is_visible: faq.is_visible,
                          },
                        });
                        onFeedback({ ok: true, text: "Pregunta frecuente actualizada." });
                      }}
                    >
                      Guardar respuesta
                    </button>

                    {confirmFaqDeleteId === faq.id ? (
                      <>
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/cms/faqs/${faq.id}/`, {
                              method: "DELETE",
                            });
                            setConfirmFaqDeleteId(null);
                            await loadCms();
                            onFeedback({ ok: true, text: "Pregunta frecuente retirada de la tienda." });
                          }}
                        >
                          Confirmar retirada
                        </button>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          onClick={() => setConfirmFaqDeleteId(null)}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={() => setConfirmFaqDeleteId(faq.id)}
                      >
                        Retirar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <form onSubmit={handleCreateFaq} className="vm-panel" style={{ display: "grid", gap: "12px" }}>
        <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Añadir nueva pregunta frecuente</h2>
        <div className="vm-field">
          <label className="vm-label" htmlFor="faq-q">
            Pregunta habitual del cliente
          </label>
          <input
            id="faq-q"
            type="text"
            required
            className="vm-input"
            value={newFaqQ}
            onChange={(e) => setNewFaqQ(e.target.value)}
          />
        </div>
        <div className="vm-field">
          <label className="vm-label" htmlFor="faq-a">
            Respuesta clara
          </label>
          <textarea
            id="faq-a"
            rows={3}
            required
            className="vm-textarea"
            value={newFaqA}
            onChange={(e) => setNewFaqA(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
            Publicar pregunta frecuente
          </button>
        </div>
      </form>
    </div>
  );
};
