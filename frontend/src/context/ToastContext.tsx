import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
  dismiss: (id: string) => void;
}

const noop = () => {};
const ToastContext = createContext<ToastContextValue>({ notify: noop, dismiss: noop });

export const useToast = () => useContext(ToastContext);

const TOAST_DURATION_MS = 4000;
let toastCounter = 0;

function nextToastId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  toastCounter += 1;
  return "toast-" + Date.now() + "-" + toastCounter;
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const text = String(message ?? "").trim();
      if (!text) return;
      const id = nextToastId();
      // Como máximo se apilan tres avisos; el más antiguo deja paso al nuevo.
      setToasts((previous) => [...previous.slice(-2), { id, message: text, tone }]);
      const timer = window.setTimeout(() => dismiss(id), TOAST_DURATION_MS);
      timers.current.set(id, timer);
    },
    [dismiss]
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="vm-toast-stack" role="region" aria-label="Notificaciones">
        {toasts.map((toast) => {
          const Icon = toast.tone === "success" ? CheckCircle2 : toast.tone === "error" ? AlertCircle : Info;
          return (
            <div
              key={toast.id}
              className={"vm-toast vm-toast--" + toast.tone}
              role={toast.tone === "error" ? "alert" : "status"}
            >
              <Icon size={18} aria-hidden="true" className="vm-toast-icon" />
              <span className="vm-toast-message">{toast.message}</span>
              <button
                type="button"
                className="vm-toast-close"
                aria-label="Cerrar notificación"
                onClick={() => dismiss(toast.id)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
