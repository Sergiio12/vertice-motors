import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { VehicleListing } from "../types/domain";

interface CompareContextValue {
  compared: VehicleListing[];
  toggleCompare: (vehicle: VehicleListing) => void;
  clearCompare: () => void;
  isCompared: (publicId: string) => boolean;
}

const COMPARE_SESSION_KEY = "vm_compare_public_v1";

function loadInitialCompare(): VehicleListing[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(COMPARE_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is VehicleListing =>
          Boolean(item && typeof item === "object" && "public_id" in item && "slug" in item)
      )
      .slice(0, 3);
  } catch {
    return [];
  }
}

const CompareContext = createContext<CompareContextValue | null>(null);

export const CompareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [compared, setCompared] = useState<VehicleListing[]>(loadInitialCompare);

  useEffect(() => {
    try {
      if (compared.length === 0) {
        window.sessionStorage.removeItem(COMPARE_SESSION_KEY);
      } else {
        window.sessionStorage.setItem(COMPARE_SESSION_KEY, JSON.stringify(compared));
      }
    } catch {
      // Ignorado en modo privado estricto
    }
  }, [compared]);

  const toggleCompare = useCallback((vehicle: VehicleListing) => {
    setCompared((prev) => {
      if (prev.some((v) => v.public_id === vehicle.public_id)) {
        return prev.filter((v) => v.public_id !== vehicle.public_id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), vehicle];
      }
      return [...prev, vehicle];
    });
  }, []);

  const clearCompare = useCallback(() => setCompared([]), []);

  const isCompared = useCallback(
    (publicId: string) => compared.some((v) => v.public_id === publicId),
    [compared]
  );

  const value = useMemo(
    () => ({ compared, toggleCompare, clearCompare, isCompared }),
    [compared, toggleCompare, clearCompare, isCompared]
  );

  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
};

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error("useCompare debe usarse dentro de CompareProvider");
  return ctx;
}
