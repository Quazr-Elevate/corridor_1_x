"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import styles from "./SignInTransition.module.css";

type Arrival = { dark: boolean; destination: string };
const BeginSignIn = createContext<(arrival: Arrival) => void>(() => {});

export function useSignInTransition() {
  return useContext(BeginSignIn);
}

// Login unmounts during navigation. The confirmation stays in the shared
// layout so the authenticated page can mount and start fetching underneath.
export function SignInTransition({ children }: { children: ReactNode }) {
  const [arrival, setArrival] = useState<Arrival | null>(null);
  return (
    <BeginSignIn.Provider value={setArrival}>
      <div className="contents" inert={!!arrival}>
        {children}
      </div>
      {arrival && <Confirmation {...arrival} finish={setArrival} />}
    </BeginSignIn.Provider>
  );
}

function Confirmation({ dark, destination, finish }: Arrival & { finish: (value: null) => void }) {
  const path = usePathname();
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 850 : 2000;
    const timer = window.setTimeout(() => setElapsed(true), duration);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (elapsed && path !== "/login") finish(null);
  }, [elapsed, path, finish]);

  return (
    <div className={styles.arrival} data-dark={dark} role="status">
      {path === "/login" && (
        <div className={styles.waiting} aria-hidden={!elapsed}>
          <p>Loading your workspace…</p>
          {elapsed && <a href={destination}>Continue</a>}
        </div>
      )}
      {!elapsed && (
        <div className={styles.cover}>
          <div className={styles.message}>
            <svg viewBox="0 0 96 96" fill="none" strokeLinecap="round" aria-hidden="true">
              <circle cx="48" cy="48" r="43" pathLength="1" strokeWidth="3" />
              <path d="m28 48 13 13 27-28" pathLength="1" strokeWidth="5" strokeLinejoin="round" />
            </svg>
            <strong>You’re signed in</strong>
          </div>
        </div>
      )}
    </div>
  );
}
