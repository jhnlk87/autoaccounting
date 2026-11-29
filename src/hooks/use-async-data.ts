"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** True while a background refresh runs, so the list stays on screen. */
  refreshing: boolean;
}

export function useAsyncData<T>(url: string, initial: T | null = null): AsyncState<T> & {
  refresh: () => Promise<void>;
} {
  const [data, setData] = useState<T | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const first = useRef(true);

  const refresh = useCallback(async () => {
    if (first.current) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await fetch(url, { cache: "no-store" });
      const body = (await res.json()) as { error?: string } & T;
      if (!res.ok) throw new Error(body.error ?? "The request failed");
      setData(body);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
      first.current = false;
    }
  }, [url]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, error, loading, refreshing, refresh };
}
