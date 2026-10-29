import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { VehicleListing } from "../types/domain";

interface CompareContextValue {
  compared: VehicleListing[];
  toggleCompare: (vehicle: VehicleListing) => void;
  clearCompare: () => void;
  isCompared: (publicId: string) => boolean;
}

const CompareContext = createContext<CompareContextValue | null>(null);

export const CompareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [compared, setCompared] = useState<VehicleListing[]>([]);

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
