"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Each source can fail independently. A newer request must win after a mutation.
export function useResource<T>(request: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const active = useRef<Promise<T> | null>(null);
  const reload = useCallback(() => {
    const current = request();
    active.current = current;
    void current
      .then((value) => {
        if (active.current !== current) return;
        setFailed(false);
        setData(value);
      })
      .catch(() => {
        if (active.current === current) {
          setData(null);
          setFailed(true);
        }
      });
  }, [request]);
  useEffect(() => {
    reload();
    function visible() {
      if (document.visibilityState === "visible") reload();
    }
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
    };
  }, [reload]);
  function replace(update: (current: T | null) => T | null) {
    active.current = null;
    setData(update);
  }
  return { data, reload, failed, replace };
}
export type Resource<T> = ReturnType<typeof useResource<T>>;
