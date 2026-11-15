import React from "react";
import { useAuth } from "../context/AuthContext";
import { useReauthCountdown } from "../hooks/useReauthCountdown";

function formatCountdownMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(safe / 60);
  const ss = safe % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

/**
 * Insignia de la ventana de confirmación reforzada del panel administrativo.
 *
 * Aísla el tick de la cuenta atrás en este componente hoja: el espacio de trabajo completo
 * (miles de nodos y varias secciones) no vuelve a renderizarse cada segundo.
 */
export const ReauthCountdownBadge: React.FC<{ onRequestReauth: () => void }> = ({ onRequestReauth }) => {
  const { reauthenticatedRecently } = useAuth();
  const remaining = useReauthCountdown();

  if (reauthenticatedRecently && remaining > 0) {
    return (
      <span
        className="vm-badge vm-badge-accent vm-mono"
        title="Ventana temporal de confirmación para operaciones sensibles"
      >
        Confirmación activa · {formatCountdownMmSs(remaining)}
      </span>
    );
  }

  return (
    <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm" onClick={onRequestReauth}>
      Confirmar identidad
    </button>
  );
};
