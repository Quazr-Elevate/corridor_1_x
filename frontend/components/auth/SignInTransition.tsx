"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import styles from "./SignInTransition.module.css";

type Arrival = { dark: boolean; destination: string } & (
  { from?: "/login" | "/signup" | "/admin/login" } | { from: "/forgot-password"; email: string }
);

// Carry the reset email across this navigation only, without exposing it in a URL or storage.
const ResetEmail = createContext("");
export function useResetEmail() {
  return useContext(ResetEmail);
}

const BeginSignIn = createContext<(arrival: Arrival) => void>(() => {});

export function useSignInTransition() {
  return useContext(BeginSignIn);
}

// The authentication form unmounts during navigation. The confirmation stays in the shared
// layout so the authenticated page can mount and start fetching underneath.
export function SignInTransition({ children }: { children: ReactNode }) {
  const [arrival, setArrival] = useState<Arrival | null>(null);
  return (
    <BeginSignIn.Provider value={setArrival}>
      <div className="contents" inert={!!arrival}>
        <ResetEmail.Provider value={arrival?.from === "/forgot-password" ? arrival.email : ""}>
          {children}
        </ResetEmail.Provider>
      </div>
      {arrival && <Confirmation {...arrival} finish={setArrival} />}
    </BeginSignIn.Provider>
  );
}

function Confirmation({
  dark,
  destination,
  from = "/login",
  finish,
}: Arrival & { finish: (value: null) => void }) {
  const path = usePathname();
  const recovery = from === "/forgot-password";
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 850 : 2000;
    const timer = window.setTimeout(() => setElapsed(true), duration);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (elapsed && path !== from) finish(null);
  }, [elapsed, path, finish, from]);

  return (
    <div className={styles.arrival} data-dark={dark} data-recovery={recovery || undefined} role="status">
      {path === from && (
        <div className={styles.waiting} aria-hidden={!elapsed}>
          <p>
            {recovery
              ? "Loading sign-in…"
              : from === "/signup"
                ? "Loading your business profile…"
                : "Loading your workspace…"}
          </p>
          {elapsed && <a href={destination}>Continue</a>}
        </div>
      )}
      {!elapsed && (
        <div className={styles.cover}>
          <div className={styles.message}>
            <div className={recovery ? styles.lock : undefined} aria-hidden="true">
              <svg viewBox="0 0 96 96" fill="none" strokeLinecap="round" aria-hidden="true">
                <circle cx="48" cy="48" r="43" pathLength="1" strokeWidth="3" />
                <path d="m28 48 13 13 27-28" pathLength="1" strokeWidth="5" strokeLinejoin="round" />
              </svg>
            </div>
            <strong>
              {recovery ? "Password reset" : from === "/signup" ? "Account created" : "You’re signed in"}
            </strong>
          </div>
        </div>
      )}
    </div>
  );
}
