import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { ApiRequestError, apiRequest } from "../../api/client";
import { Pagination } from "../../components/Pagination";
import type { AdminUsersGovernanceSummary, UserProfile } from "../../types/domain";

interface RoleItem {
  slug: string;
  name: string;
  description: string;
  hierarchy_level: number;
  is_system: boolean;
  requires_mfa: boolean;
  permissions: string[];
}

interface AdminUsersDirectoryTabProps {
  currentUserPublicId: string;
  canManageAccounts: boolean;
  canManageRoles: boolean;
  userSearch: string;
  setUserSearch: (v: string) => void;
  onUsersLoaded: (users: UserProfile[]) => void;
  onFeedback: (fb: { ok: boolean; text: string } | null) => void;
  onRequestReauth: (afterVerified: () => Promise<void>) => void;
  onDownloadCsv: (filename: string, headers: string[], rows: string[][]) => void;
}

export const AdminUsersDirectoryTab: React.FC<AdminUsersDirectoryTabProps> = ({
  currentUserPublicId,
  canManageAccounts,
  canManageRoles,
  userSearch,
  setUserSearch,
  onUsersLoaded,
  onFeedback,
  onRequestReauth,
  onDownloadCsv,
}) => {
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [usersGovernanceSummary, setUsersGovernanceSummary] =
    useState<AdminUsersGovernanceSummary | null>(null);
  const [userRoleFilter, setUserRoleFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState<{
    page: number;
    pages: number;
    next: boolean;
    previous: boolean;
    count: number;
  } | null>(null);
  const [sanctionNotes, setSanctionNotes] = useState<Record<string, string>>({});
  const [confirmUserDeleteId, setConfirmUserDeleteId] = useState<string | null>(null);
  const [rolesList, setRolesList] = useState<RoleItem[]>([]);

  const loadUsersAndRoles = useCallback(async () => {
    try {
      const [uRes, rRes] = await Promise.all([
        apiRequest<{
          results: UserProfile[];
          summary?: AdminUsersGovernanceSummary;
          page?: number;
          pages?: number;
          next?: boolean;
          previous?: boolean;
          count?: number;
        }>("/api/v1/admin/users/?page=" + page),
        apiRequest<{ roles: RoleItem[] }>("/api/v1/admin/roles/"),
      ]);
      const list = uRes?.results ?? [];
      setUsersList(list);
      onUsersLoaded(list);
      setUsersGovernanceSummary(uRes?.summary ?? null);
      setPageInfo({
        page: Number(uRes?.page ?? page),
        pages: Number(uRes?.pages ?? 1),
        next: Boolean(uRes?.next),
        previous: Boolean(uRes?.previous),
        count: Number(uRes?.count ?? list.length),
      });
      setRolesList(rRes?.roles ?? []);
    } catch (err) {
      onFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudieron cargar las cuentas de usuarios.",
      });
    }
  }, [onFeedback, onUsersLoaded, page]);

  useEffect(() => {
    void loadUsersAndRoles();
  }, [loadUsersAndRoles]);

  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      if (userRoleFilter === "admin" && u.role_slug !== "admin") return false;
      if (userRoleFilter === "user" && u.role_slug !== "user") return false;
      if (userRoleFilter === "suspended" && u.account_status === "active") return false;
      if (userRoleFilter === "no_mfa" && u.mfa_enabled) return false;
      if (userRoleFilter === "active_sessions" && (u.active_sessions_count ?? 0) <= 0) return false;
      const q = userSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.role_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [usersList, userRoleFilter, userSearch]);

  const handleUpdateUserAccount = async (targetId: string, body: Record<string, unknown>) => {
    onFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/users/${targetId}/`, {
        method: "PATCH",
        body,
      });
      await loadUsersAndRoles();
      onFeedback({ ok: true, text: "Cuenta actualizada correctamente." });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        onRequestReauth(() => handleUpdateUserAccount(targetId, body));
        return;
      }
      onFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Operación denegada.",
      });
    }
  };

  const handleRevokeUserSessions = async (targetUser: UserProfile) => {
    onFeedback(null);
    try {
      const res = await apiRequest<{ revoked_count: number }>(
        `/api/v1/admin/users/${targetUser.public_id}/revoke-sessions/`,
        { method: "POST", body: {} }
      );
      onFeedback({
        ok: true,
        text: `Sesiones cerradas remotamente para ${targetUser.full_name} (${res.revoked_count ?? 0} dispositivos).`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        onRequestReauth(() => handleRevokeUserSessions(targetUser));
        return;
      }
      onFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No fue posible cerrar las sesiones de la cuenta.",
      });
    }
  };

  const handleDeleteUserAccount = async (targetId: string) => {
    onFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/users/${targetId}/`, {
        method: "DELETE",
      });
      setConfirmUserDeleteId(null);
      await loadUsersAndRoles();
      onFeedback({ ok: true, text: "Cuenta de usuario eliminada." });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        onRequestReauth(() => handleDeleteUserAccount(targetId));
        return;
      }
      onFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudo dar de baja la cuenta.",
      });
    }
  };

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-6)", minWidth: 0, maxWidth: "100%" }}>
      <section className="vm-panel" style={{ display: "grid", gap: "16px", minWidth: 0, maxWidth: "100%" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            minWidth: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0 }}>Directorio de cuentas de usuarios ({filteredUsers.length})</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
              Gestione permisos, estado operativo y sesiones conectadas en tiempo real.
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", minWidth: 0, maxWidth: "100%" }}>
            <input
              type="search"
              aria-label="Buscar cuenta de usuario"
              className="vm-input"
              placeholder="Filtrar por nombre o correo..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              style={{ minWidth: "min(100%, 230px)", minHeight: "38px" }}
            />
            {filteredUsers.length > 0 && (
              <button
                type="button"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() =>
                  onDownloadCsv(
                    "directorio-cuentas.csv",
                    ["Nombre", "Correo", "Rol", "Estado", "Doble verificación"],
                    filteredUsers.map((u) => [
                      u.full_name,
                      u.email,
                      u.role_slug === "admin" ? "Administrador" : "Usuario",
                      u.account_status === "active" ? "Activa" : "Suspendida",
                      u.mfa_enabled ? "Activa" : "No configurada",
                    ])
                  )
                }
              >
                <Download size={15} aria-hidden="true" /> Exportar CSV
              </button>
            )}
          </div>
        </div>

        {usersGovernanceSummary && (
          <div
            data-testid="vm-admin-users-governance-strip"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
              gap: "12px",
              padding: "12px 14px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-primary)",
              border: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                Cuentas registradas
              </div>
              <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                {usersGovernanceSummary.total_accounts}
              </strong>
            </div>
            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                Adopción MFA
              </div>
              <strong className="vm-mono" style={{ fontSize: "1.15rem", color: "var(--vm-brand-accent)" }}>
                {usersGovernanceSummary.mfa_adoption_pct} %
              </strong>
            </div>
            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                Sesiones activas
              </div>
              <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                {usersGovernanceSummary.active_sessions_count}
              </strong>
            </div>
            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                Suspendidas
              </div>
              <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                {usersGovernanceSummary.suspended_count}
              </strong>
            </div>
          </div>
        )}

        <div
          className="vm-pill-rail"
          tabIndex={0}
          role="region"
          aria-label="Filtros del directorio de cuentas"
          style={{ minWidth: 0, maxWidth: "100%" }}
        >
          {(
            [
              ["", "Todas las cuentas", undefined],
              ["admin", "Administradores", undefined],
              ["user", "Usuarios", undefined],
              ["no_mfa", "Sin MFA", "btn-users-filter-no-mfa"],
              ["active_sessions", "Con sesión activa", "btn-users-filter-active-sessions"],
              ["suspended", "Cuentas suspendidas", undefined],
            ] as const
          ).map(([val, label, testId]) => (
            <button
              key={val}
              type="button"
              data-testid={testId}
              style={{ flexShrink: 0, whiteSpace: "nowrap" }}
              className={`vm-btn vm-btn-sm ${userRoleFilter === val ? "vm-btn-primary" : "vm-btn-ghost"}`}
              onClick={() => setUserRoleFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>

        {pageInfo && (
          <Pagination
            page={pageInfo.page}
            pages={pageInfo.pages}
            count={pageInfo.count}
            noun="cuentas"
            onChange={setPage}
          />
        )}

        <div style={{ display: "grid", gap: "12px" }}>
          {filteredUsers.map((u) => {
            const cleanName = u.full_name.replace(/\s*\([^)]*\)\s*$/, "");
            return (
              <div
                key={u.public_id}
                style={{
                  display: "grid",
                  gap: "10px",
                  paddingBottom: "14px",
                  borderBottom: "1px solid var(--vm-border-subtle)",
                }}
              >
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
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                      <strong>{cleanName}</strong>
                      <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                        {u.email}
                      </span>
                      <span
                        className={`vm-badge ${
                          u.account_status === "active" ? "vm-badge-accent" : "vm-badge-sold"
                        }`}
                      >
                        {u.account_status === "active" ? "Cuenta activa" : "Suspendida"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                      Rol: <strong>{u.role_slug === "admin" ? "Administrador" : "Usuario"}</strong> · Doble
                      verificación: <strong>{u.mfa_enabled ? "Activa" : "No configurada"}</strong>
                      {typeof u.published_listings_count === "number"
                        ? ` · ${u.published_listings_count} publicados`
                        : ""}
                      {typeof u.active_sessions_count === "number"
                        ? ` · ${u.active_sessions_count} sesiones activas`
                        : ""}
                      {u.sanction_reason ? ` · Motivo sanción: ${u.sanction_reason}` : ""}
                    </div>
                  </div>

                  {u.public_id !== currentUserPublicId && canManageAccounts && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                      {canManageRoles && (
                        <select
                          aria-label={`Cambiar rol de ${u.email}`}
                          className="vm-select"
                          style={{ minHeight: "38px", width: "auto", minWidth: "155px" }}
                          value={u.role_slug}
                          onChange={(e) =>
                            void handleUpdateUserAccount(u.public_id, { role_slug: e.target.value })
                          }
                        >
                          <option value="user">Usuario</option>
                          <option value="admin">Administrador</option>
                        </select>
                      )}

                      <button
                        type="button"
                        aria-label={`Cerrar sesiones de ${cleanName}`}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={() => void handleRevokeUserSessions(u)}
                      >
                        Cerrar sesiones
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateUserAccount(u.public_id, {
                            account_status: u.account_status === "active" ? "suspended" : "active",
                            sanction_reason:
                              u.account_status === "active"
                                ? sanctionNotes[u.public_id]?.trim() ||
                                  "Cuenta sancionada por administración"
                                : "",
                          })
                        }
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        {u.account_status === "active" ? "Sancionar / Suspender" : "Reactivar cuenta"}
                      </button>

                      {confirmUserDeleteId !== u.public_id ? (
                        <button
                          type="button"
                          onClick={() => setConfirmUserDeleteId(u.public_id)}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ color: "var(--vm-status-danger)" }}
                        >
                          Eliminar cuenta
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDeleteUserAccount(u.public_id)}
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                          >
                            Confirmar baja
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUserDeleteId(null)}
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                          >
                            Cancelar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {u.public_id !== currentUserPublicId &&
                  canManageAccounts &&
                  u.account_status === "active" && (
                    <input
                      type="text"
                      aria-label={`Motivo de sanción opcional para ${cleanName}`}
                      placeholder="Motivo de suspensión opcional (visible para el titular si se suspende)..."
                      className="vm-input"
                      style={{ minHeight: "34px", fontSize: "0.84rem" }}
                      value={sanctionNotes[u.public_id] ?? ""}
                      onChange={(e) =>
                        setSanctionNotes({ ...sanctionNotes, [u.public_id]: e.target.value })
                      }
                    />
                  )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="vm-panel">
        <h3 style={{ marginTop: 0 }}>Perfiles de usuario disponibles</h3>
        <div style={{ display: "grid", gap: "10px" }}>
          {rolesList.map((r) => (
            <div
              key={r.slug}
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                paddingBottom: "10px",
                borderBottom: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div>
                <strong>{r.name}</strong>
                <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  {r.description}
                </div>
              </div>
              <span className="vm-badge">
                {r.requires_mfa ? "Doble verificación obligatoria" : "Acceso con contraseña"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
