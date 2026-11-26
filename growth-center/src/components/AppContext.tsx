"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";

interface Ctx {
  asOf: string | null;
  setAsOf: (d: string | null) => void;
  metrics: any | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
  tick: number; // increments on every data change; pages refetch their own lists on it
}
const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [asOf, setAsOfState] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const saved = localStorage.getItem("gc_asOf");
    if (saved) setAsOfState(saved);
  }, []);

  const setAsOf = (d: string | null) => {
    setAsOfState(d);
    if (d) localStorage.setItem("gc_asOf", d);
    else localStorage.removeItem("gc_asOf");
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api(`/api/metrics${asOf ? `?asOf=${asOf}` : ""}`)
      .then((m) => alive && (setMetrics(m), setError(null)))
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [asOf, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return <AppCtx.Provider value={{ asOf, setAsOf, metrics, loading, error, refresh, tick }}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
