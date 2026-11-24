import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

/**
 * Cuenta atrás local de la ventana de confirmación reforzada (paso de operaciones sensibles).
 *
 * El proveedor de sesión solo publica la marca temporal de caducidad, de modo que el árbol
 * completo de la aplicación no se re-renderiza cada segundo: el temporizador vive únicamente
 * en los componentes que muestran el contador (insignia del panel y centro de seguridad).
 */
export function useReauthCountdown(): number {
  const { reauthenticatedRecently, reauthDeadlineTs, reauthRemainingSeconds } = useAuth();
  const active = Boolean(reauthenticatedRecently) && reauthDeadlineTs > 0;

  const computeRemaining = () =>
    active ? Math.max(0, Math.ceil((reauthDeadlineTs - Date.now()) / 1000)) : reauthRemainingSeconds;

  const [remaining, setRemaining] = useState<number>(computeRemaining);

  useEffect(() => {
    if (!active) {
      setRemaining(reauthRemainingSeconds);
      return;
    }
    const tick = () => setRemaining(Math.max(0, Math.ceil((reauthDeadlineTs - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [active, reauthDeadlineTs, reauthRemainingSeconds]);

  return remaining;
}
