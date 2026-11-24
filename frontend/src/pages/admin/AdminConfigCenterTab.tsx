import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Eye, Lock, RotateCcw, Save, Search, UploadCloud } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import { ReauthModal } from "../../components/ReauthModal";
import { ADMIN_SECTION_DESCRIPTIONS_ES, humanizeAdminKey } from "./adminFieldLabels";

interface SectionMeta {
  key: string;
  order: number;
  title: string;
  permission?: string;
  canEdit?: boolean;
  public: boolean;
  requiresReauth: boolean;
}

interface ConfigVersionItem {
  versionNumber?: number;
  version_number?: number;
  changeSummary?: string;
  change_summary?: string;
  publishedBy?: string;
  published_by_identifier?: string;
  createdAt?: string;
  created_at?: string;
}

interface AdminConfigHubPayload {
  publishedVersion: number;
  hasUnpublishedChanges: boolean;
  updatedAt: string;
  sectionsMeta: SectionMeta[];
  published: Record<string, Record<string, unknown>>;
  draft: Record<string, Record<string, unknown>>;
  versions: ConfigVersionItem[];
}

interface AuditEventItem {
  id: number;
  actor_identifier: string;
  actor_role: string;
  actor_role_label?: string;
  domain: string;
  domain_label?: string;
  action: string;
  action_label?: string;
  outcome: string;
  outcome_label?: string;
  summary: string;
  created_at: string;
}

interface DiffChangeItem {
  section: string;
  section_title?: string;
  field: string;
  before: unknown;
  after: unknown;
}

interface LinkEntry {
  label: string;
  href: string;
  external?: boolean;
}

interface SelectOptionEntry {
  value: string;
  label: string;
}

function isLinkArray(val: unknown): val is LinkEntry[] {
  return (
    Array.isArray(val) &&
    val.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        "label" in item &&
        "href" in item &&
        typeof (item as LinkEntry).label === "string" &&
        typeof (item as LinkEntry).href === "string"
    )
  );
}

function isSelectOptionArray(val: unknown): val is SelectOptionEntry[] {
  return (
    Array.isArray(val) &&
    val.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        "value" in item &&
        "label" in item &&
        typeof (item as SelectOptionEntry).value === "string" &&
        typeof (item as SelectOptionEntry).label === "string"
    )
  );
}

function isStringArray(val: unknown): val is string[] {
  return Array.isArray(val) && val.every((item) => typeof item === "string");
}

function isNumberRecord(val: unknown): val is Record<string, number> {
  if (typeof val !== "object" || val === null || Array.isArray(val)) return false;
  const entries = Object.values(val as Record<string, unknown>);
  return entries.length > 0 && entries.every((v) => typeof v === "number");
}

function isEmailTemplatesMap(
  key: string,
  val: unknown
): val is Record<string, { subject: string; body: string }> {
  if (key !== "templates" || typeof val !== "object" || val === null || Array.isArray(val)) {
    return false;
  }
  return Object.values(val as Record<string, unknown>).every(
    (entry) =>
      typeof entry === "object" &&
      entry !== null &&
      "subject" in entry &&
      "body" in entry
  );
}

function toSafeSlugValue(label: string, fallbackIndex: number): string {
  const normalized = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || `opcion_${fallbackIndex}`;
}

const COLOR_FIELD_KEYS = new Set([
  "bg_primary",
  "bg_surface",
  "bg_elevated",
  "brand_forest",
  "brand_accent",
  "text_on_accent",
  "text_primary",
  "text_secondary",
  "border_subtle",
  "border_strong",
]);

const HEX_COLOR_EXACT_RE = /^#[0-9A-Fa-f]{6}$/;

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const rgb = [0, 2, 4].map((idx) => parseInt(clean.slice(idx, idx + 2), 16) / 255);
  const linear = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function computeHexContrastRatio(c1: string, c2: string): number | null {
  if (!HEX_COLOR_EXACT_RE.test(c1) || !HEX_COLOR_EXACT_RE.test(c2)) return null;
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

function formatDiffValueEs(val: unknown): string {
  if (typeof val === "boolean") return val ? "Activado" : "Desactivado";
  if (val === null || val === undefined || val === "") return "Sin definir";
  if (typeof val === "number") return String(val);
  if (typeof val === "string") return val;
  if (isStringArray(val)) return val.join(", ");
  if (isSelectOptionArray(val)) return val.map((o) => o.label).join(", ");
  if (isLinkArray(val)) return val.map((l) => `${l.label} (${l.href})`).join(", ");
  return "Ajuste actualizado";
}

export const AdminConfigCenterTab: React.FC = () => {
  const { refreshPublicConfig, previewMode, enablePreviewMode } = usePlatform();
  const [hub, setHub] = useState<AdminConfigHubPayload | null>(null);
  const [selectedSection, setSelectedSection] = useState<string>("visual_identity");
  const [sectionDraft, setSectionDraft] = useState<Record<string, unknown>>({});
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [auditDomain, setAuditDomain] = useState("");
  const [auditOutcome, setAuditOutcome] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [auditLoadedOnce, setAuditLoadedOnce] = useState(false);
  const [exportingAuditCsv, setExportingAuditCsv] = useState(false);
  const [exportingSnapshot, setExportingSnapshot] = useState(false);
  const [publishSummary, setPublishSummary] = useState("");
  const [fieldFilter, setFieldFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => Promise<void>) | null>(null);
  const [diffChanges, setDiffChanges] = useState<DiffChangeItem[] | null>(null);

  const reloadAuditLogs = useCallback(async (domain: string, outcome: string, q: string) => {
    const params = new URLSearchParams();
    if (domain) params.set("domain", domain);
    if (outcome) params.set("outcome", outcome);
    if (q.trim()) params.set("q", q.trim());
    const qs = params.toString();
    const audData = await apiRequest<{ results: AuditEventItem[] }>(
      qs ? `/api/v1/admin/audit-logs/?${qs}` : "/api/v1/admin/audit-logs/"
    ).catch(() => ({ results: [] }));
    const list = Array.isArray(audData?.results) ? audData.results.slice(0, 20) : [];
    setAuditEvents(list);
    if (list.length > 0) setAuditLoadedOnce(true);
  }, []);

  const selectedSectionRef = useRef(selectedSection);
  selectedSectionRef.current = selectedSection;

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgData, audOutcome] = await Promise.all([
        apiRequest<AdminConfigHubPayload>("/api/v1/admin/config/"),
        apiRequest<{ results: AuditEventItem[] }>("/api/v1/admin/audit-logs/")
          .then((res) => ({ ok: true, results: res?.results ?? [] }))
          .catch(() => ({ ok: false, results: [] as AuditEventItem[] })),
      ]);
      setHub(cfgData);
      const initialAudit = Array.isArray(audOutcome.results) ? audOutcome.results.slice(0, 20) : [];
      setAuditEvents(initialAudit);
      if (audOutcome.ok) setAuditLoadedOnce(true);
      const firstKey = cfgData.sectionsMeta?.[0]?.key ?? "visual_identity";
      const nextKey = (cfgData.sectionsMeta ?? []).some((s) => s.key === selectedSectionRef.current)
        ? selectedSectionRef.current
        : firstKey;
      setSelectedSection(nextKey);
      if (cfgData.draft?.[nextKey]) {
        setSectionDraft(structuredClone(cfgData.draft[nextKey]));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const prevSelectedSectionRef = useRef(selectedSection);
  const configRailRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (prevSelectedSectionRef.current !== selectedSection) {
      prevSelectedSectionRef.current = selectedSection;
      if (hub && hub.draft[selectedSection]) {
        setSectionDraft(structuredClone(hub.draft[selectedSection]));
      }
    }
    const rail = configRailRef.current;
    if (!rail || typeof rail.scrollTo !== "function") return;
    const activeBtn = rail.querySelector(".vm-admin-config-sec-btn--active") as HTMLElement | null;
    if (!activeBtn) return;
    const targetLeft = Math.max(
      0,
      activeBtn.offsetLeft - rail.clientWidth / 2 + activeBtn.offsetWidth / 2
    );
    rail.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, [hub, selectedSection]);

  const runWithReauthSupport = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingAction(() => fn);
        setReauthOpen(true);
        return;
      }
      const detailMsg =
        err instanceof ApiRequestError && err.details
          ? `${err.message} ${Object.values(err.details).join(" · ")}`
          : err instanceof Error
            ? err.message
            : "No se pudo completar la operación.";
      setFeedback({ type: "err", msg: detailMsg });
    }
  };

  const handleSaveSectionDraft = async () => {
    setFeedback(null);
    await runWithReauthSupport(async () => {
      setSaving(true);
      try {
        await apiRequest(`/api/v1/admin/config/sections/${selectedSection}/`, {
          method: "PATCH",
          body: { values: sectionDraft },
        });
        await loadHub();
        if (previewMode) await refreshPublicConfig(true);
        setFeedback({
          type: "ok",
          msg: "Cambios guardados en borrador. Puede previsualizarlos en la tienda antes de publicarlos.",
        });
      } finally {
        setSaving(false);
      }
    });
  };

  const handlePublish = async () => {
    setFeedback(null);
    await runWithReauthSupport(async () => {
      setSaving(true);
      try {
        await apiRequest("/api/v1/admin/config/publish/", {
          method: "POST",
          body: {
            change_summary: publishSummary || "Actualización comercial desde el panel de administración",
          },
        });
        setPublishSummary("");
        await loadHub();
        await refreshPublicConfig(previewMode);
        setFeedback({
          type: "ok",
          msg: "Cambios aplicados y visibles en toda la tienda.",
        });
      } finally {
        setSaving(false);
      }
    });
  };

  const handleDiscardDraft = async () => {
    setFeedback(null);
    await runWithReauthSupport(async () => {
      setSaving(true);
      try {
        await apiRequest("/api/v1/admin/config/discard/", { method: "POST" });
        setDiffChanges(null);
        await loadHub();
        if (previewMode) await refreshPublicConfig(false);
        setFeedback({
          type: "ok",
          msg: "Borrador descartado; se mantiene la versión publicada actual.",
        });
      } finally {
        setSaving(false);
      }
    });
  };

  const handleExportAuditCsv = async () => {
    setExportingAuditCsv(true);
    try {
      const params = new URLSearchParams({ enc_csv: "1" });
      if (auditDomain) params.set("domain", auditDomain);
      if (auditOutcome) params.set("outcome", auditOutcome);
      if (auditQuery.trim()) params.set("q", auditQuery.trim());
      const res = await apiRequest<{ filename: string; rows_count: number; csv_content: string }>(
        `/api/v1/admin/audit-logs/export-csv/?${params.toString()}`
      );
      const blob = new Blob(["\uFEFF" + (res.csv_content ?? "")], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = res.filename || "auditoria_operativa_vertice_motors.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setFeedback({
        type: "ok",
        msg: `Informe CSV de actividad exportado (${res.rows_count ?? 0} registros).`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof ApiRequestError ? err.message : "No se pudo exportar el CSV de actividad.",
      });
    } finally {
      setExportingAuditCsv(false);
    }
  };

  const handleExportConfigSnapshot = async () => {
    setFeedback(null);
    setExportingSnapshot(true);
    try {
      const res = await apiRequest<{
        publishedVersion: number;
        exportedAt: string;
        sectionsCount: number;
        sections: Record<string, unknown>;
      }>("/api/v1/admin/config/export-snapshot/");
      const ver = res?.publishedVersion ?? hub?.publishedVersion ?? 1;
      const blob = new Blob([JSON.stringify(res, null, 2)], {
        type: "application/octet-stream;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `respaldo-ajustes-v${ver}.bak`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setFeedback({
        type: "ok",
        msg: `Respaldo completo de ajustes publicados (v${ver}) descargado correctamente.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof ApiRequestError ? err.message : "No se pudo descargar el respaldo de ajustes.",
      });
    } finally {
      setExportingSnapshot(false);
    }
  };

  const handleLoadDiff = async () => {
    const res = await apiRequest<{ changes: DiffChangeItem[] }>(
      "/api/v1/admin/config/diff/?from=published&to=draft"
    );
    setDiffChanges(res.changes);
  };

  const handleRollback = async (versionNumber: number) => {
    setFeedback(null);
    await runWithReauthSupport(async () => {
      setSaving(true);
      try {
        await apiRequest(`/api/v1/admin/config/rollback/${versionNumber}/`, { method: "POST" });
        await loadHub();
        await refreshPublicConfig(previewMode);
        setFeedback({
          type: "ok",
          msg: `Se ha restaurado con éxito la versión anterior v${versionNumber}.`,
        });
      } finally {
        setSaving(false);
      }
    });
  };

  const updateField = (key: string, val: unknown) => {
    setSectionDraft((prev) => ({ ...prev, [key]: val }));
  };

  const updateNestedField = (parentKey: string, childKey: string, val: unknown) => {
    setSectionDraft((prev) => {
      const parentObj = (prev[parentKey] as Record<string, unknown>) ?? {};
      return { ...prev, [parentKey]: { ...parentObj, [childKey]: val } };
    });
  };

  const hasLocalSectionEdits = useMemo(() => {
    if (!hub) return false;
    const savedDraftSec = hub.draft?.[selectedSection] ?? {};
    return JSON.stringify(sectionDraft) !== JSON.stringify(savedDraftSec);
  }, [hub, selectedSection, sectionDraft]);

  const handleResetSectionLocal = () => {
    if (!hub) return;
    setSectionDraft(structuredClone(hub.draft?.[selectedSection] ?? {}));
    setFeedback({
      type: "ok",
      msg: "Se han descartado los cambios locales sin guardar en esta área.",
    });
  };

  if (loading || !hub) {
    return <div className="vm-panel">Cargando panel de personalización comercial...</div>;
  }

  const currentMeta = hub.sectionsMeta.find((s) => s.key === selectedSection);
  const sectionTitlesByKey = Object.fromEntries(hub.sectionsMeta.map((s) => [s.key, s.title]));
  const normalizedFilter = fieldFilter.trim().toLowerCase();

  const matchesFieldFilter = (rawKey: string) => {
    if (!normalizedFilter) return true;
    const label = humanizeAdminKey(rawKey).toLowerCase();
    return label.includes(normalizedFilter);
  };

  const renderFieldInput = (key: string, value: unknown) => {
    if (key === "announcement_enabled" || key === "announcement_text") {
      return null;
    }
    if (!matchesFieldFilter(key)) {
      return null;
    }
    const labelText = humanizeAdminKey(key);

    if (typeof value === "boolean") {
      return (
        <label
          key={key}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            padding: "10px 14px",
            background: "var(--vm-bg-elevated)",
            borderRadius: "var(--vm-radius-sm)",
            border: "1px solid var(--vm-border-subtle)",
            cursor: "pointer",
          }}
        >
          <span style={{ fontSize: "0.9rem", fontWeight: 500 }}>{labelText}</span>
          <input
            type="checkbox"
            checked={value}
            onChange={(e) => updateField(key, e.target.checked)}
            style={{ width: "18px", height: "18px", accentColor: "var(--vm-brand-accent)" }}
          />
        </label>
      );
    }

    if (typeof value === "number") {
      return (
        <div key={key} className="vm-field">
          <label className="vm-label" htmlFor={`cfg-${key}`}>
            {labelText}
          </label>
          <input
            id={`cfg-${key}`}
            type="number"
            step="any"
            className="vm-input vm-mono"
            value={value}
            onChange={(e) => updateField(key, Number(e.target.value))}
          />
        </div>
      );
    }

    if (typeof value === "string") {
      if (key === "theme_mode" || key === "default_theme_mode") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="dark">Modo oscuro corporativo</option>
              <option value="light">Modo claro</option>
            </select>
          </div>
        );
      }
      if (key === "radius_profile") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="sharp">Esquinas rectas (0–6 px)</option>
              <option value="precision">Precisión técnica (6–20 px)</option>
              <option value="soft">Redondeado suave (10–28 px)</option>
              <option value="pill">Cápsula / Píldora (Pill)</option>
            </select>
          </div>
        );
      }
      if (key === "button_style") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="solid">Sólido de alto contraste</option>
              <option value="outline">Contorno minimalista</option>
              <option value="pill">Cápsula redondeada</option>
            </select>
          </div>
        );
      }
      if (key === "border_style") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="subtle">Línea sutil</option>
              <option value="defined">Contorno acentuado</option>
              <option value="none">Sin bordes visibles</option>
            </select>
          </div>
        );
      }
      if (key === "shadow_style") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="none">Plana sin sombras</option>
              <option value="soft">Elevación suave</option>
              <option value="deep">Profundidad pronunciada</option>
            </select>
          </div>
        );
      }
      if (key === "container_width") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="compact">Compacto (1140 px)</option>
              <option value="standard">Estándar (1320 px)</option>
              <option value="wide">Panorámico (1520 px)</option>
            </select>
          </div>
        );
      }
      if (key === "card_density") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="compact">Compacto (más fichas en pantalla)</option>
              <option value="balanced">Equilibrado</option>
              <option value="spacious">Amplio tipo exposición</option>
            </select>
          </div>
        );
      }
      if (key === "default_sort") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="-published_at">Más recientes primero</option>
              <option value="price_asc">Precio: de menor a mayor</option>
              <option value="price_desc">Precio: de mayor a menor</option>
              <option value="mileage_asc">Menor kilometraje primero</option>
              <option value="year_desc">Año de matriculación más reciente</option>
            </select>
          </div>
        );
      }
      if (key === "default_new_user_role") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="user">Usuario</option>
            </select>
          </div>
        );
      }
      if (key === "font_display") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="Sora">Sora (Moderna y editorial)</option>
              <option value="Outfit">Outfit (Geométrica y limpia)</option>
              <option value="Manrope">Manrope (Clásica y clara)</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans (Ejecutiva)</option>
            </select>
          </div>
        );
      }
      if (key === "font_body") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="Manrope">Manrope</option>
              <option value="DM Sans">DM Sans</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
              <option value="Inter">Inter</option>
            </select>
          </div>
        );
      }
      if (key === "font_mono") {
        return (
          <div key={key} className="vm-field">
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            <select
              id={`cfg-${key}`}
              className="vm-select"
              value={value}
              onChange={(e) => updateField(key, e.target.value)}
            >
              <option value="IBM Plex Mono">IBM Plex Mono (Precisión tabular)</option>
              <option value="JetBrains Mono">JetBrains Mono (Técnica)</option>
            </select>
          </div>
        );
      }

      const publishedSample = String(hub.published?.[selectedSection]?.[key] ?? "");
      const isColorField = COLOR_FIELD_KEYS.has(key) || HEX_COLOR_EXACT_RE.test(publishedSample);
      const isValidHex = HEX_COLOR_EXACT_RE.test(value);
      return (
        <div key={key} className="vm-field">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <label className="vm-label" htmlFor={`cfg-${key}`}>
              {labelText}
            </label>
            {!isColorField && value !== "" && (
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.75rem" }}
                onClick={() => updateField(key, "")}
              >
                Vaciar texto
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            {isColorField ? (
              <>
                <input
                  id={`cfg-${key}`}
                  type="color"
                  aria-label={`Selector de ${labelText}`}
                  value={isValidHex ? value : HEX_COLOR_EXACT_RE.test(publishedSample) ? publishedSample : "#0A0D0B"}
                  onChange={(e) => updateField(key, e.target.value)}
                  style={{
                    width: "52px",
                    height: "42px",
                    border: "1px solid var(--vm-border-strong)",
                    borderRadius: "8px",
                    background: "transparent",
                    cursor: "pointer",
                  }}
                />
                <input
                  type="text"
                  aria-label={`Código hexadecimal de ${labelText}`}
                  className="vm-input vm-mono"
                  value={value}
                  onChange={(e) => updateField(key, e.target.value)}
                  style={{
                    maxWidth: "140px",
                    borderColor: isValidHex ? undefined : "var(--vm-status-danger)",
                  }}
                />
                {!isValidHex && (
                  <span style={{ fontSize: "0.75rem", color: "var(--vm-status-danger)" }}>
                    Formato #RRGGBB
                  </span>
                )}
              </>
            ) : (
              <input
                id={`cfg-${key}`}
                type="text"
                className="vm-input"
                placeholder="Vacío = texto oculto"
                value={value}
                onChange={(e) => updateField(key, e.target.value)}
              />
            )}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--vm-space-6)" }}>
      <ReauthModal
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          if (pendingAction) void pendingAction();
        }}
      />

      <div
        className="vm-panel"
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "var(--vm-space-4)",
          background: "linear-gradient(135deg, var(--vm-bg-surface), var(--vm-brand-forest))",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
            <strong>Versión activa en tienda: v{hub.publishedVersion}</strong>
            {hub.hasUnpublishedChanges && (
              <span className="vm-badge vm-badge-accent">Cambios en borrador sin publicar</span>
            )}
          </div>
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
            {hub.hasUnpublishedChanges
              ? "Revise los cambios pendientes o previsualícelos antes de publicarlos para todos los clientes."
              : "Todos los ajustes visibles coinciden actualmente con lo que ven los clientes en la tienda."}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <button
            type="button"
            disabled={exportingSnapshot}
            className="vm-btn vm-btn-ghost vm-btn-sm"
            onClick={() => void handleExportConfigSnapshot()}
          >
            <Download size={15} aria-hidden="true" />
            Descargar respaldo
          </button>

          <button
            type="button"
            className={`vm-btn vm-btn-sm ${previewMode ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => void enablePreviewMode(!previewMode)}
          >
            <Eye size={15} />
            {previewMode ? "Salir de vista previa" : "Previsualizar en tienda"}
          </button>

          {hub.hasUnpublishedChanges && (
            <>
              <button
                type="button"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => void handleLoadDiff()}
              >
                Ver cambios pendientes
              </button>
              <input
                type="text"
                aria-label="Resumen de cambios a publicar"
                placeholder="Breve motivo del cambio..."
                className="vm-input"
                style={{ minHeight: "38px", width: "220px" }}
                value={publishSummary}
                onChange={(e) => setPublishSummary(e.target.value)}
              />
              <button
                type="button"
                className="vm-btn vm-btn-primary vm-btn-sm"
                disabled={saving}
                onClick={() => void handlePublish()}
              >
                <UploadCloud size={15} /> Publicar en tienda
              </button>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                disabled={saving}
                onClick={() => void handleDiscardDraft()}
              >
                Descartar borrador
              </button>
            </>
          )}
        </div>
      </div>

      {diffChanges && (
        <div
          className="vm-panel"
          style={{ border: "1px solid var(--vm-brand-accent)", display: "grid", gap: "10px" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong>Resumen de cambios pendientes de publicar ({diffChanges.length})</strong>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => setDiffChanges(null)}
            >
              Cerrar resumen
            </button>
          </div>
          {diffChanges.length === 0 ? (
            <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
              No hay diferencias pendientes respecto a la tienda publicada.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "8px", fontSize: "0.875rem" }}>
              {diffChanges.map((ch, idx) => (
                <div
                  key={`${ch.section}-${ch.field}-${idx}`}
                  style={{
                    padding: "8px 12px",
                    background: "var(--vm-bg-elevated)",
                    borderRadius: "var(--vm-radius-sm)",
                  }}
                >
                  <strong>{ch.section_title ?? sectionTitlesByKey[ch.section] ?? "Ajustes"}</strong> ·{" "}
                  <span>{humanizeAdminKey(ch.field)}</span>:{" "}
                  <span style={{ color: "var(--vm-text-secondary)" }}>
                    Antes: {formatDiffValueEs(ch.before)}
                  </span>{" "}
                  · <strong style={{ color: "var(--vm-accent-ink)" }}>Ahora: {formatDiffValueEs(ch.after)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="alert"
          className={`vm-alert ${feedback.type === "ok" ? "vm-alert-success" : "vm-alert-error"}`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="vm-admin-config-grid">
        <nav
          ref={configRailRef}
          aria-label="Áreas funcionales de personalización"
          className="vm-panel vm-admin-config-rail"
        >
          {hub.sectionsMeta.map((sec) => {
            const active = sec.key === selectedSection;
            const draftDiffersFromPublished =
              JSON.stringify(hub.draft?.[sec.key] ?? {}) !==
              JSON.stringify(hub.published?.[sec.key] ?? {});
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => {
                  setSelectedSection(sec.key);
                  setFieldFilter("");
                  setFeedback(null);
                }}
                className={`vm-admin-config-sec-btn ${active ? "vm-admin-config-sec-btn--active" : ""}`}
              >
                <span>
                  {sec.order}. {sec.title}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  {sec.requiresReauth && (
                    <Lock size={13} aria-hidden="true" style={{ color: "var(--vm-text-secondary)" }} />
                  )}
                  {draftDiffersFromPublished && (
                    <span
                      title="Con cambios en borrador"
                      aria-hidden="true"
                      style={{
                        width: "8px",
                        height: "8px",
                        borderRadius: "999px",
                        background: "var(--vm-brand-accent)",
                      }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--vm-space-6)", minWidth: 0 }}>
          <section className="vm-panel" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "var(--vm-space-5)", minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
                  <h2 style={{ margin: 0, fontSize: "1.35rem" }}>{currentMeta?.title}</h2>
                  {currentMeta?.requiresReauth && (
                    <span className="vm-badge">
                      <Lock size={12} aria-hidden="true" style={{ marginRight: "4px" }} />
                      Protegida con confirmación
                    </span>
                  )}
                  {hasLocalSectionEdits && (
                    <span className="vm-badge vm-badge-accent">Edición local sin guardar</span>
                  )}
                </div>
                <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  {ADMIN_SECTION_DESCRIPTIONS_ES[selectedSection] ??
                    "Ajustes comerciales aplicables de forma inmediata sin conocimientos técnicos."}
                </span>
              </div>
              <div className="vm-admin-config-header-actions" style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", width: "100%", maxWidth: "fit-content" }}>
                <div className="vm-admin-config-filter-wrap" style={{ position: "relative" }}>
                  <Search
                    size={14}
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: "10px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--vm-text-secondary)",
                    }}
                  />
                  <input
                    type="search"
                    aria-label="Filtrar ajustes de esta área"
                    placeholder="Filtrar ajustes..."
                    className="vm-input"
                    value={fieldFilter}
                    onChange={(e) => setFieldFilter(e.target.value)}
                    style={{ minHeight: "36px", paddingLeft: "30px", width: "180px" }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleResetSectionLocal}
                  disabled={!hasLocalSectionEdits || saving}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                >
                  <RotateCcw size={14} /> Restablecer área
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveSectionDraft()}
                  disabled={saving}
                  className="vm-btn vm-btn-primary vm-btn-sm"
                >
                  <Save size={15} /> Guardar en borrador
                </button>
              </div>
            </div>

            {selectedSection === "visual_identity" && (() => {
              const VISUAL_CURATED_PRESETS: Array<{
                id: string;
                name: string;
                subtitle: string;
                values: Record<string, string>;
              }> = [
                {
                  id: "esmeralda",
                  name: "Esmeralda Obsidiana",
                  subtitle: "Oscuro corporativo",
                  values: {
                    theme_mode: "dark",
                    bg_primary: "#0A0D0B",
                    bg_elevated: "#16231C",
                    brand_accent: "#B8F23A",
                    text_on_accent: "#0A0D0B",
                    text_primary: "#F4F7F5",
                    text_secondary: "#A5B4AC",
                    border_subtle: "#22342A",
                    radius_profile: "precision",
                    button_style: "solid",
                  },
                },
                {
                  id: "platino",
                  name: "Platino Nocturno",
                  subtitle: " Ejecutivo frío",
                  values: {
                    theme_mode: "dark",
                    bg_primary: "#0B0E11",
                    bg_elevated: "#161C22",
                    brand_accent: "#5EEAD4",
                    text_on_accent: "#0B0E11",
                    text_primary: "#F3F6F9",
                    text_secondary: "#9FB0C0",
                    border_subtle: "#26323F",
                    radius_profile: "sharp",
                    button_style: "solid",
                  },
                },
                {
                  id: "oro-gt",
                  name: "Oro Gran Turismo",
                  subtitle: "Cálido de colección",
                  values: {
                    theme_mode: "dark",
                    bg_primary: "#0D0B09",
                    bg_elevated: "#1D1813",
                    brand_accent: "#FACC15",
                    text_on_accent: "#0D0B09",
                    text_primary: "#F9F6F0",
                    text_secondary: "#B8ADA0",
                    border_subtle: "#332B21",
                    radius_profile: "soft",
                    button_style: "solid",
                  },
                },
                {
                  id: "marfil",
                  name: "Marfil Editorial",
                  subtitle: "Claro luminoso",
                  values: {
                    theme_mode: "light",
                    bg_primary: "#F6F8F6",
                    bg_elevated: "#E8EEEA",
                    brand_accent: "#14532D",
                    text_on_accent: "#FFFFFF",
                    text_primary: "#0F1713",
                    text_secondary: "#3F4E45",
                    border_subtle: "#C8D5CD",
                    radius_profile: "soft",
                    button_style: "solid",
                  },
                },
              ];

              const bgPrimary = HEX_COLOR_EXACT_RE.test(String(sectionDraft.bg_primary ?? ""))
                ? String(sectionDraft.bg_primary)
                : "#0A0D0B";
              const bgElevated = HEX_COLOR_EXACT_RE.test(String(sectionDraft.bg_elevated ?? ""))
                ? String(sectionDraft.bg_elevated)
                : "#16231C";
              const brandAccent = HEX_COLOR_EXACT_RE.test(String(sectionDraft.brand_accent ?? ""))
                ? String(sectionDraft.brand_accent)
                : "#B8F23A";
              const textOnAccent = HEX_COLOR_EXACT_RE.test(String(sectionDraft.text_on_accent ?? ""))
                ? String(sectionDraft.text_on_accent)
                : "#0A0D0B";
              const textPrimary = HEX_COLOR_EXACT_RE.test(String(sectionDraft.text_primary ?? ""))
                ? String(sectionDraft.text_primary)
                : "#F4F7F5";
              const textSecondary = HEX_COLOR_EXACT_RE.test(String(sectionDraft.text_secondary ?? ""))
                ? String(sectionDraft.text_secondary)
                : "#A5B4AC";
              const borderSubtle = HEX_COLOR_EXACT_RE.test(String(sectionDraft.border_subtle ?? ""))
                ? String(sectionDraft.border_subtle)
                : "#22342A";
              const radiusProfile = String(sectionDraft.radius_profile ?? "precision");
              const buttonStyle = String(sectionDraft.button_style ?? "solid");
              const previewRadius =
                radiusProfile === "sharp"
                  ? "4px"
                  : radiusProfile === "soft"
                  ? "16px"
                  : radiusProfile === "pill"
                  ? "24px"
                  : "10px";
              const btnRadius =
                buttonStyle === "pill" || radiusProfile === "pill" ? "999px" : previewRadius;

              const contrastPairs = [
                {
                  label: "Texto principal sobre fondo",
                  ratio: computeHexContrastRatio(textPrimary, bgPrimary),
                },
                {
                  label: "Texto secundario sobre fondo",
                  ratio: computeHexContrastRatio(textSecondary, bgPrimary),
                },
                {
                  label: "Texto de acción sobre acento",
                  ratio: computeHexContrastRatio(textOnAccent, brandAccent),
                },
              ];

              return (
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "12px", minWidth: 0 }}>
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: "var(--vm-radius-md)",
                      background: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "10px",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                      <strong style={{ fontSize: "0.875rem" }}>Estilos curados listos para aplicar</strong>
                      <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                        Cargue una combinación verificada y personalícela al detalle antes de guardar
                      </span>
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                        gap: "8px",
                        minWidth: 0,
                      }}
                    >
                      {VISUAL_CURATED_PRESETS.map((preset) => {
                        const isActivePreset =
                          String(sectionDraft.brand_accent ?? "").toUpperCase() ===
                            preset.values.brand_accent.toUpperCase() &&
                          String(sectionDraft.bg_primary ?? "").toUpperCase() ===
                            preset.values.bg_primary.toUpperCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setSectionDraft((prev) => ({
                                ...prev,
                                ...preset.values,
                              }));
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              padding: "10px 12px",
                              borderRadius: "var(--vm-radius-md)",
                              background: "var(--vm-bg-primary)",
                              border: isActivePreset
                                ? "1px solid var(--vm-brand-accent)"
                                : "1px solid var(--vm-border-subtle)",
                              color: "var(--vm-text-primary)",
                              cursor: "pointer",
                              textAlign: "left",
                              minWidth: 0,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                display: "inline-flex",
                                flexShrink: 0,
                                width: "26px",
                                height: "26px",
                                borderRadius: "999px",
                                background: `linear-gradient(135deg, ${preset.values.bg_primary} 50%, ${preset.values.brand_accent} 50%)`,
                                border: "1px solid var(--vm-border-strong)",
                              }}
                            />
                            <span style={{ display: "grid", minWidth: 0 }}>
                              <strong style={{ fontSize: "0.82rem", lineHeight: 1.25 }}>{preset.name}</strong>
                              <span style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                                {preset.subtitle.trim()}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="vm-admin-live-studio">
                  <div
                    style={{
                      padding: "16px",
                      borderRadius: previewRadius,
                      background: bgPrimary,
                      border: `1px solid ${borderSubtle}`,
                      color: textPrimary,
                      display: "grid",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                      <strong style={{ fontSize: "0.95rem" }}>
                        {String(sectionDraft.brand_name || "VÉRTICE Motors")}
                      </strong>
                      <span
                        style={{
                          fontSize: "0.75rem",
                          padding: "2px 8px",
                          borderRadius: btnRadius,
                          background: bgElevated,
                          color: textSecondary,
                          border: `1px solid ${borderSubtle}`,
                        }}
                      >
                        Vista en vivo de identidad y contraste
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.83rem", color: textSecondary }}>
                      {String(
                        sectionDraft.brand_tagline ||
                          "Previsualización instantánea de superficies, tipografía y botones antes de guardar."
                      )}
                    </p>
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: previewRadius,
                        background: bgElevated,
                        border: `1px solid ${borderSubtle}`,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.85rem", fontWeight: 600 }}>Porsche 911 Carrera GTS</div>
                        <div className="vm-mono" style={{ fontSize: "0.82rem", color: textSecondary }}>
                          2024 · 8.900 km · 149.500 €
                        </div>
                      </div>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          padding: "6px 12px",
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          borderRadius: btnRadius,
                          background: buttonStyle === "outline" ? "transparent" : brandAccent,
                          color: buttonStyle === "outline" ? brandAccent : textOnAccent,
                          border: `1px solid ${brandAccent}`,
                        }}
                      >
                        Ver vehículo
                      </span>
                    </div>
                  </div>

                  <div className="vm-admin-contrast-grid">
                    <strong style={{ fontSize: "0.85rem" }}>
                      Verificación automática de legibilidad (WCAG 2.2 AA ≥ 4,5:1)
                    </strong>
                    {contrastPairs.map((pair) => {
                      const ok = pair.ratio !== null && pair.ratio >= 4.5;
                      return (
                        <div key={pair.label} className="vm-admin-contrast-card">
                          <span>{pair.label}</span>
                          <span
                            className={`vm-badge ${ok ? "vm-badge-accent" : "vm-badge-sold"} vm-mono`}
                          >
                            {pair.ratio !== null ? `${pair.ratio.toFixed(1)}:1` : "—"} ·{" "}
                            {ok ? "Cumple AA" : "Contraste insuficiente"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                </div>
              );
            })()}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
                gap: "var(--vm-space-4)",
                minWidth: 0,
              }}
            >
              {Object.entries(sectionDraft).map(([k, v]) => renderFieldInput(k, v))}
            </div>

            {/* Mapas autonómicos o numéricos (ej. ITP % por Comunidad Autónoma) */}
            {Object.entries(sectionDraft).map(([k, v]) => {
              if (!isNumberRecord(v)) return null;
              return (
                <div
                  key={k}
                  style={{
                    borderTop: "1px solid var(--vm-border-subtle)",
                    paddingTop: "var(--vm-space-4)",
                    display: "grid",
                    gap: "12px",
                  }}
                >
                  <div>
                    <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{humanizeAdminKey(k)}</h3>
                    <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                      Indique el porcentaje aplicable en cada comunidad para la calculadora orientativa de cambio de titularidad.
                    </p>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    {Object.entries(v).map(([regionName, rateVal]) => (
                      <div key={regionName} className="vm-field">
                        <label className="vm-label" htmlFor={`cfg-num-${k}-${regionName}`}>
                          {regionName} (%)
                        </label>
                        <input
                          id={`cfg-num-${k}-${regionName}`}
                          type="number"
                          step="0.1"
                          min={0}
                          max={20}
                          className="vm-input vm-mono"
                          value={rateVal}
                          onChange={(e) =>
                            updateNestedField(k, regionName, Number(e.target.value))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Diccionarios planos de textos o interruptores (ej. ui_labels, corporate_info, sections_visibility) */}
            {Object.entries(sectionDraft).map(([k, v]) => {
              if (
                typeof v === "object" &&
                v !== null &&
                !Array.isArray(v) &&
                !isNumberRecord(v) &&
                !isEmailTemplatesMap(k, v)
              ) {
                const entries = Object.entries(v as Record<string, unknown>);
                const isSimpleMap = entries.every(
                  ([, cv]) => typeof cv === "string" || typeof cv === "boolean"
                );
                if (isSimpleMap) {
                  return (
                    <div
                      key={k}
                      style={{
                        borderTop: "1px solid var(--vm-border-subtle)",
                        paddingTop: "var(--vm-space-4)",
                      }}
                    >
                      <h3 style={{ fontSize: "1rem", marginBottom: "12px" }}>{humanizeAdminKey(k)}</h3>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                          gap: "12px",
                        }}
                      >
                        {entries.map(([ck, cv]) =>
                          typeof cv === "boolean" ? (
                            <label
                              key={ck}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: "10px",
                                padding: "8px 12px",
                                background: "var(--vm-bg-elevated)",
                                borderRadius: "6px",
                                cursor: "pointer",
                              }}
                            >
                              <span style={{ fontSize: "0.875rem" }}>{humanizeAdminKey(ck)}</span>
                              <input
                                type="checkbox"
                                checked={cv}
                                onChange={(e) => updateNestedField(k, ck, e.target.checked)}
                              />
                            </label>
                          ) : (
                            <div key={ck} className="vm-field">
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "8px",
                                }}
                              >
                                <label className="vm-label" htmlFor={`cfg-nested-${k}-${ck}`}>
                                  {humanizeAdminKey(ck)}
                                </label>
                                {String(cv) !== "" && (
                                  <button
                                    type="button"
                                    className="vm-btn vm-btn-ghost"
                                    style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.75rem" }}
                                    onClick={() => updateNestedField(k, ck, "")}
                                  >
                                    Vaciar
                                  </button>
                                )}
                              </div>
                              <input
                                id={`cfg-nested-${k}-${ck}`}
                                type="text"
                                className="vm-input"
                                placeholder="Vacío = ocultar texto"
                                value={String(cv)}
                                onChange={(e) => updateNestedField(k, ck, e.target.value)}
                              />
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  );
                }
              }
              return null;
            })}

            {/* Enlaces de menú y pie de página */}
            {Object.entries(sectionDraft).map(([k, v]) => {
              if (!isLinkArray(v)) return null;
              return (
                <div
                  key={k}
                  style={{
                    borderTop: "1px solid var(--vm-border-subtle)",
                    paddingTop: "var(--vm-space-4)",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3 style={{ fontSize: "1rem", margin: 0 }}>{humanizeAdminKey(k)}</h3>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() =>
                        updateField(k, [...v, { label: "Nuevo enlace", href: "/catalogo", external: false }])
                      }
                    >
                      + Añadir enlace al menú
                    </button>
                  </div>
                  {v.map((link, idx) => (
                    <div
                      key={`${k}-${idx}`}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(140px, 1fr) minmax(160px, 1.2fr) auto",
                        gap: "8px",
                        alignItems: "center",
                        padding: "8px 10px",
                        background: "var(--vm-bg-elevated)",
                        borderRadius: "var(--vm-radius-sm)",
                      }}
                    >
                      <input
                        type="text"
                        aria-label={`Texto del enlace #${idx + 1} en ${humanizeAdminKey(k)}`}
                        className="vm-input"
                        placeholder="Texto visible (ej. Catálogo)"
                        value={link.label}
                        onChange={(e) => {
                          const next = [...v];
                          next[idx] = { ...next[idx], label: e.target.value };
                          updateField(k, next);
                        }}
                      />
                      <input
                        type="text"
                        aria-label={`Destino del enlace #${idx + 1} en ${humanizeAdminKey(k)}`}
                        className="vm-input"
                        placeholder="Dirección (ej. /catalogo)"
                        value={link.href}
                        onChange={(e) => {
                          const next = [...v];
                          next[idx] = { ...next[idx], href: e.target.value };
                          updateField(k, next);
                        }}
                      />
                      <button
                        type="button"
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={() => updateField(k, v.filter((_, i) => i !== idx))}
                      >
                        Quitar
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}

            {/* Listas de opciones comerciales (sin exponer identificadores internos) */}
            {Object.entries(sectionDraft).map(([k, v]) => {
              if (!isSelectOptionArray(v)) return null;
              return (
                <div
                  key={k}
                  style={{
                    borderTop: "1px solid var(--vm-border-subtle)",
                    paddingTop: "var(--vm-space-4)",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3 style={{ fontSize: "1rem", margin: 0 }}>{humanizeAdminKey(k)}</h3>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() =>
                        updateField(k, [
                          ...v,
                          { value: `opcion_${v.length + 1}`, label: "Nueva opción" },
                        ])
                      }
                    >
                      + Añadir opción
                    </button>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "8px",
                    }}
                  >
                    {v.map((opt, idx) => (
                      <div
                        key={`${k}-opt-${idx}`}
                        style={{
                          display: "flex",
                          gap: "8px",
                          alignItems: "center",
                          padding: "8px 10px",
                          background: "var(--vm-bg-elevated)",
                          borderRadius: "var(--vm-radius-sm)",
                        }}
                      >
                        <input
                          type="text"
                          aria-label={`Nombre visible #${idx + 1} en ${humanizeAdminKey(k)}`}
                          className="vm-input"
                          placeholder="Etiqueta mostrada al cliente"
                          value={opt.label}
                          onChange={(e) => {
                            const nextLabel = e.target.value;
                            const next = [...v];
                            const shouldSyncValue = opt.value.startsWith("opcion_");
                            next[idx] = {
                              value: shouldSyncValue
                                ? toSafeSlugValue(nextLabel, idx + 1)
                                : opt.value,
                              label: nextLabel,
                            };
                            updateField(k, next);
                          }}
                        />
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          onClick={() => updateField(k, v.filter((_, i) => i !== idx))}
                        >
                          Quitar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Listas simples de etiquetas o motivos */}
            {Object.entries(sectionDraft).map(([k, v]) => {
              if (!isStringArray(v)) return null;
              return (
                <div
                  key={k}
                  style={{
                    borderTop: "1px solid var(--vm-border-subtle)",
                    paddingTop: "var(--vm-space-4)",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3 style={{ fontSize: "1rem", margin: 0 }}>{humanizeAdminKey(k)}</h3>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => updateField(k, [...v, "Nuevo elemento"])}
                    >
                      + Añadir elemento
                    </button>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "8px",
                    }}
                  >
                    {v.map((item, idx) => (
                      <div key={`${k}-str-${idx}`} style={{ display: "flex", gap: "6px" }}>
                        <input
                          type="text"
                          aria-label={`Elemento #${idx + 1} de ${humanizeAdminKey(k)}`}
                          className="vm-input"
                          value={item}
                          onChange={(e) => {
                            const next = [...v];
                            next[idx] = e.target.value;
                            updateField(k, next);
                          }}
                        />
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          onClick={() => updateField(k, v.filter((_, i) => i !== idx))}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Avisos automáticos a clientes */}
            {Object.entries(sectionDraft).map(([k, v]) => {
              if (!isEmailTemplatesMap(k, v)) return null;
              return (
                <div
                  key={k}
                  style={{
                    borderTop: "1px solid var(--vm-border-subtle)",
                    paddingTop: "var(--vm-space-4)",
                    display: "grid",
                    gap: "14px",
                  }}
                >
                  <div>
                    <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{humanizeAdminKey(k)}</h3>
                    <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                      Redacte con naturalidad el asunto y el texto de cada aviso enviado automáticamente a compradores y vendedores.
                    </p>
                  </div>
                  {Object.entries(v).map(([tplKey, tplVal]) => (
                    <div
                      key={tplKey}
                      style={{
                        padding: "12px",
                        background: "var(--vm-bg-elevated)",
                        borderRadius: "var(--vm-radius-sm)",
                        display: "grid",
                        gap: "8px",
                      }}
                    >
                      <strong style={{ fontSize: "0.9rem" }}>{humanizeAdminKey(tplKey)}</strong>
                      <div className="vm-field">
                        <label className="vm-label" htmlFor={`tpl-subj-${tplKey}`}>
                          Asunto del correo
                        </label>
                        <input
                          id={`tpl-subj-${tplKey}`}
                          type="text"
                          className="vm-input"
                          value={tplVal.subject}
                          onChange={(e) =>
                            updateNestedField(k, tplKey, { ...tplVal, subject: e.target.value })
                          }
                        />
                      </div>
                      <div className="vm-field">
                        <label className="vm-label" htmlFor={`tpl-body-${tplKey}`}>
                          Mensaje principal
                        </label>
                        <input
                          id={`tpl-body-${tplKey}`}
                          type="text"
                          className="vm-input"
                          value={tplVal.body}
                          onChange={(e) =>
                            updateNestedField(k, tplKey, { ...tplVal, body: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </section>

          <section className="vm-panel">
            <h3 style={{ fontSize: "1.1rem", marginBottom: "12px" }}>
              Historial de versiones publicadas
            </h3>
            <div style={{ display: "grid", gap: "8px" }}>
              {hub.versions.slice(0, 8).map((ver, idx) => {
                const vNum = ver.versionNumber ?? ver.version_number ?? idx + 1;
                const vSummary = ver.changeSummary ?? ver.change_summary ?? "Publicación registrada";
                const vBy = ver.publishedBy ?? ver.published_by_identifier ?? "Administración";
                const vDate = ver.createdAt ?? ver.created_at ?? "";
                return (
                  <div
                    key={`ver-${vNum}`}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      padding: "10px 12px",
                      background: "var(--vm-bg-elevated)",
                      borderRadius: "var(--vm-radius-sm)",
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                        Versión {vNum}
                      </span>{" "}
                      — <span>{vSummary}</span>
                      <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                        Publicado por {vBy}
                        {vDate ? ` · ${new Date(vDate).toLocaleString("es-ES")}` : ""}
                      </div>
                    </div>
                    {vNum === hub.publishedVersion ? (
                      <span className="vm-badge vm-badge-accent">
                        <Check size={12} /> Activa ahora
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRollback(vNum)}
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        <RotateCcw size={13} /> Restaurar esta versión
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {(auditLoadedOnce || auditEvents.length > 0) && (
            <section className="vm-panel">
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  marginBottom: "12px",
                }}
              >
                <h3 style={{ fontSize: "1.1rem", margin: 0 }}>
                  Actividad administrativa reciente
                </h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <select
                    aria-label="Filtrar auditoría por ámbito"
                    className="vm-select"
                    value={auditDomain}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAuditDomain(val);
                      void reloadAuditLogs(val, auditOutcome, auditQuery);
                    }}
                    style={{ minHeight: "36px", width: "auto" }}
                  >
                    <option value="">Todos los ámbitos</option>
                    <option value="config">Configuración</option>
                    <option value="catalog">Catálogo</option>
                    <option value="moderation">Moderación</option>
                    <option value="cms">Páginas y ayuda</option>
                    <option value="security">Protección y sesiones</option>
                    <option value="auth">Acceso y seguridad</option>
                    <option value="users">Usuarios</option>
                  </select>
                  <select
                    aria-label="Filtrar auditoría por resultado"
                    className="vm-select"
                    value={auditOutcome}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAuditOutcome(val);
                      void reloadAuditLogs(auditDomain, val, auditQuery);
                    }}
                    style={{ minHeight: "36px", width: "auto" }}
                  >
                    <option value="">Todos los estados</option>
                    <option value="success">Completado</option>
                    <option value="denied">Rechazado</option>
                  </select>
                  <input
                    type="search"
                    aria-label="Buscar en actividad administrativa"
                    className="vm-input"
                    placeholder="Buscar responsable o detalle..."
                    value={auditQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAuditQuery(val);
                      void reloadAuditLogs(auditDomain, auditOutcome, val);
                    }}
                    style={{ minHeight: "36px", maxWidth: "220px" }}
                  />
                  <button
                    type="button"
                    disabled={exportingAuditCsv}
                    onClick={() => void handleExportAuditCsv()}
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{exportingAuditCsv ? "Exportando..." : "Exportar actividad CSV"}</span>
                  </button>
                </div>
              </div>
              {auditEvents.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  No hay eventos de auditoría que coincidan con el filtro seleccionado.
                </p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Tabla de actividad administrativa reciente"
                  style={{ overflowX: "auto" }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
                    <thead>
                      <tr
                        style={{
                          borderBottom: "1px solid var(--vm-border-subtle)",
                          textAlign: "left",
                          color: "var(--vm-text-secondary)",
                        }}
                      >
                        <th style={{ padding: "8px" }}>Fecha y hora</th>
                        <th style={{ padding: "8px" }}>Responsable</th>
                        <th style={{ padding: "8px" }}>Operación</th>
                        <th style={{ padding: "8px" }}>Estado</th>
                        <th style={{ padding: "8px" }}>Detalle</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditEvents.map((ev) => (
                        <tr key={ev.id} style={{ borderBottom: "1px solid var(--vm-border-subtle)" }}>
                          <td style={{ padding: "8px", whiteSpace: "nowrap" }}>
                            {new Date(ev.created_at).toLocaleString("es-ES")}
                          </td>
                          <td style={{ padding: "8px" }}>
                            <strong>{ev.actor_identifier}</strong>{" "}
                            <span style={{ color: "var(--vm-text-secondary)" }}>
                              ({ev.actor_role_label ?? "Administración"})
                            </span>
                          </td>
                          <td style={{ padding: "8px" }}>
                            {ev.action_label ?? "Operación administrativa"}
                          </td>
                          <td style={{ padding: "8px" }}>
                            <span
                              className={`vm-badge ${
                                ev.outcome === "success" ? "vm-badge-accent" : "vm-badge-sold"
                              }`}
                            >
                              {ev.outcome_label ??
                                (ev.outcome === "success" ? "Completado" : "Rechazado")}
                            </span>
                          </td>
                          <td style={{ padding: "8px" }}>{ev.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {(hasLocalSectionEdits || hub.hasUnpublishedChanges) && (
            <div
              role="region"
              aria-label="Acciones rápidas de guardado y publicación"
              className="vm-panel"
              style={{
                position: "sticky",
                bottom: "max(12px, env(safe-area-inset-bottom))",
                zIndex: 40,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                padding: "10px 14px",
                borderColor: "var(--vm-brand-accent)",
                boxShadow: "0 14px 36px rgba(0, 0, 0, 0.72)",
              }}
            >
              <span style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--vm-text-primary)" }}>
                {hasLocalSectionEdits
                  ? `Cambios sin guardar en «${currentMeta?.title ?? "esta área"}»`
                  : "Borrador listo para publicar en tienda"}
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                {hasLocalSectionEdits && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveSectionDraft()}
                    className="vm-btn vm-btn-primary vm-btn-sm"
                  >
                    <Save size={14} aria-hidden="true" /> Guardar borrador
                  </button>
                )}
                {hub.hasUnpublishedChanges && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handlePublish()}
                    className={`vm-btn vm-btn-sm ${hasLocalSectionEdits ? "vm-btn-secondary" : "vm-btn-primary"}`}
                  >
                    <UploadCloud size={14} aria-hidden="true" /> Publicar ahora
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
