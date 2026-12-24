"use client";

import { useEffect, useState } from "react";
import { errorStatus } from "@/lib/adminApi";

/** Each panel is keyed by deal. Ignore late responses after switching stages. */
export function useExecutionRead<T>(code: string, read: (code: string) => Promise<T>, onLoad?: (data: T) => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    read(code).then(
      (result) => {
        if (!live) return;
        onLoad?.(result);
        setData(result);
      },
      (err) => {
        if (live) setError(err);
      },
    );
    return () => {
      live = false;
    };
  }, [code, read, attempt, onLoad]);

  function reload() {
    setError(null);
    setData(null);
    setAttempt((n) => n + 1);
  }

  return { data, setData, error, reload };
}

/** The desk can read a deal before every execution stage is available. */
export function ExecutionLoad({
  error,
  stage,
  retry,
  changeDeal,
}: {
  error: unknown;
  stage: "Journey" | "Production" | "Inspection" | "Shipment" | "Delivery" | "Claims";
  retry: () => void;
  changeDeal?: () => void;
}) {
  if (!error) return <p className="op-empty" role="status">Loading {stage.toLowerCase()}…</p>;

  const status = errorStatus(error);
  if (stage === "Production" && status === 409) {
    return (
      <div className="op-empty" role="status">
        <strong className="t-title3 text-fg">Production unavailable</strong>
        <span>Production updates require an effective purchase contract. This deal has none.</span>
      </div>
    );
  }

  const message =
    status === 404
      ? "Check the deal code. Execution starts when the buyer selects an offer."
      : status === 401
        ? "Your session has ended. Sign in again to continue."
        : status === 403
          ? "Your staff role doesn’t have access to this stage."
          : status === 429
            ? "Too many requests. Wait a moment and try again."
            : "Couldn’t load this stage. Please try again.";

  return (
    <div className="op-empty" role="alert">
      <strong className="t-title3 text-fg">{stage} unavailable</strong>
      <span>{message}</span>
      {status === 404 && changeDeal ? (
        <button className="ct-secondary" onClick={changeDeal}>Change deal code</button>
      ) : status === 401 ? (
        <a className="ct-secondary" href="/admin/login">Sign in</a>
      ) : status !== 403 && status !== 404 ? (
        <button className="ct-secondary" onClick={retry}>Try again</button>
      ) : null}
    </div>
  );
}
