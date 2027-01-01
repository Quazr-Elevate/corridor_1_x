"use client";

import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Me } from "@/lib/api";
import { cn } from "@/lib/cn";
import { press } from "@/components/motion/Press";
import { SPRING } from "@/components/motion/tokens";
import { XMark } from "@/components/ui/Logo";

/**
 * The trader's lens — Selling or Buying (reference: portal /corridor top
 * cluster). It decides what the Corridor home leads with: your listings
 * and seller moves, or the live market. Defaults from the business
 * profile's trade position; the two Home URLs are independent across tabs.
 */

export type Lens = "selling" | "buying";

const KEY = "cor1x.lens";

interface LensValue {
  lens: Lens;
  setLens: (lens: Lens) => void;
}

const LensContext = createContext<LensValue>({ lens: "selling", setLens: () => {} });

export function lensFor(me: Me | null): Lens {
  const tp = me?.business.tradePosition;
  if (tp === "buyer") return "buying";
  if (tp === "seller" || tp === "both") return "selling";
  return me?.userType === "buyer" ? "buying" : "selling";
}

/** Home links in the buyer tab stay in that tab after visiting a detail page. */
export function homePath(me: Me | null, lens: Lens) {
  return me?.business.tradePosition === "both" && lens === "buying" ? "/dashboard/buying" : "/dashboard";
}

export function LensProvider({ me, children }: { me: Me | null; children: ReactNode }) {
  const pathname = usePathname();
  const [stored, setStored] = useState<Lens | null>(null);

  const setLens = useCallback((lens: Lens) => {
    setStored(lens);
    try {
      window.sessionStorage.setItem(KEY, lens);
    } catch {
      // Not remembered; still applies for this visit.
    }
  }, []);

  const onHome = pathname === "/dashboard" || pathname === "/dashboard/buying";
  const dual = me?.business.tradePosition === "both";
  const buyerPage = pathname === "/products" || pathname.startsWith("/products/") || (pathname.startsWith("/dashboard/requests") && !pathname.startsWith("/dashboard/requests/matched"));
  const homeLens = (buyerPage && dual) || pathname === "/dashboard/buying" ? "buying" : lensFor(me);
  useEffect(() => {
    if (!me || !dual) return;
    if (onHome || buyerPage) {
      setLens(homeLens);
      return;
    }
    try {
      const v = window.sessionStorage.getItem(KEY);
      if (v === "selling" || v === "buying") setStored(v);
    } catch {
      // Use the profile default if storage is blocked.
    }
  }, [me, dual, onHome, buyerPage, homeLens, setLens]);

  const lens = onHome || buyerPage || !dual ? homeLens : stored ?? homeLens;
  return <LensContext.Provider value={{ lens, setLens }}>{children}</LensContext.Provider>;
}

export function useLens(): LensValue {
  return useContext(LensContext);
}

export const LENS_LABEL: Record<Lens, string> = { selling: "Selling", buying: "Buying" };

const OPTIONS: ReadonlyArray<Lens> = ["selling", "buying"];

/**
 * Relief track, solid thumb that springs between the two sides, and the
 * small cream disc with the X sitting on the seam. A real radiogroup:
 * arrows switch, only the checked side is in the tab order.
 */
export function LensSwitch({ className }: { className?: string }) {
  const { lens, setLens } = useLens();
  const reduce = useReducedMotion();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  return (
    <div
      role="radiogroup"
      aria-label="Lens"
      className={cn("control-switch relative inline-flex shrink-0 items-center rounded-full p-1", className)}
    >
      {OPTIONS.map((value, i) => {
        const on = lens === value;
        return (
          <motion.button
            {...press}
            key={value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => setLens(value)}
            onKeyDown={(e) => {
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
              e.preventDefault();
              const next = OPTIONS[(i + 1) % OPTIONS.length];
              setLens(next);
              refs.current[OPTIONS.indexOf(next)]?.focus();
            }}
            className={cn(
              "relative z-10 flex h-9 items-center rounded-full text-[length:var(--text-caption)] font-medium tracking-[-0.01em] transition-colors duration-300 sm:text-[length:var(--text-sub)]",
              // Tighter on phones so the switch clears the top cluster at 360px.
              i === 0 ? "pl-2.5 pr-4 sm:pl-3 sm:pr-5" : "pl-4 pr-2.5 sm:pl-5 sm:pr-3",
              on ? "text-cream" : "text-fg-3 hover:text-fg",
            )}
          >
            {on ? (
              <motion.span
                layoutId="trader-lens-thumb"
                className="control-thumb absolute inset-0 -z-10 rounded-full"
                transition={reduce ? { duration: 0 } : SPRING}
              />
            ) : null}
            {LENS_LABEL[value]}
          </motion.button>
        );
      })}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 z-20 -ml-[9px] -mt-[9px] grid size-[18px] place-items-center rounded-full bg-ground text-fg shadow-[0_0_0_3px_var(--c-surface)]"
      >
        <XMark size={9} />
      </span>
    </div>
  );
}
