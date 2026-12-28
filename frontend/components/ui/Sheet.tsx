"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { IconButton } from "./Button";

function canFocus(el: HTMLElement) {
  return el.tabIndex >= 0 && !el.matches(":disabled") &&
    !el.closest('[hidden], [inert], [aria-hidden="true"]') &&
    el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
}

/**
 * Sheet — a glass panel that floats over a scrim. Bottom sheet on phones,
 * contextual drawer or focused decision on wider screens. Esc and scrim-click close it; focus
 * moves into the sheet on open and returns on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  traderNight,
  drawer = false,
  size = "md",
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  traderNight?: boolean;
  drawer?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const heading = useId();
  const closeFromKeyboard = useEffectEvent(onClose);
  const reduce = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement as HTMLElement | null;

    // Focus trap. `aria-modal="true"` on the panel promises containment
    // to assistive tech — we have to actually deliver it. Tab from the
    // last focusable element wraps to the first; Shift+Tab from the
    // first wraps to the last; focus that has somehow escaped the panel
    // (e.g. user clicked the dim backdrop then pressed Tab) snaps back.
    const onKey = (e: KeyboardEvent) => {
      // A picker handles its own Escape first. Only the top sheet owns Tab.
      const panels = document.querySelectorAll('[data-sheet-panel]');
      if (document.querySelector("dialog:modal") || e.defaultPrevented || panels[panels.length - 1] !== panelRef.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeFromKeyboard();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;

      const panel = panelRef.current;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], area[href], button, input, textarea, select, details, iframe, [tabindex]',
        ),
      ).filter(canFocus);

      // Panel has nothing to tab through — pin focus on the panel itself.
      if (focusables.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      // Focus has escaped (background click or a programmatic focus() by
      // some library). Snap it back to the nearest edge of the panel.
      if (!active || active === panel || !panel.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => {
      const panel = panelRef.current;
      // Never move focus back to the first field after an early tap or Tab.
      if (!panel || panel.contains(document.activeElement) || document.querySelector("dialog:modal")) return;
      const panels = document.querySelectorAll("[data-sheet-panel]");
      if (panels[panels.length - 1] !== panel) return;
      const choices = panel.querySelectorAll<HTMLElement>(
        "[autofocus], input, textarea, select, button:not([data-close]), a[href]",
      );
      (Array.from(choices).find(canFocus) ?? panel).focus({ preventScroll: true });
    }, 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      window.clearTimeout(t);
      lastFocus.current?.focus?.();
    };
  }, [open]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div
          className="sheet-layer fixed inset-0 z-[80] flex items-end justify-center"
          data-placement={drawer ? "drawer" : "decision"}
          data-surface={traderNight !== undefined ? "trader" : undefined}
          data-night={traderNight}
        >
          <motion.div
            className="absolute inset-0 bg-[rgb(40_32_18/0.28)] backdrop-blur-[2px] [[data-surface=tower]_&]:bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.22 }}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            data-sheet-panel=""
            aria-labelledby={heading}
            aria-describedby={description ? heading + "-description" : undefined}
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              "glass relative w-full rounded-t-sheet p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none sm:rounded-sheet sm:p-8",
              size === "sm" && "sm:max-w-[420px]",
              size === "md" && "sm:max-w-[520px]",
              size === "lg" && "sm:max-w-[720px]",
              "max-h-[92dvh] overflow-y-auto overscroll-contain",
              className,
            )}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h2 id={heading} className="t-title2 text-fg">{title}</h2>
                {description ? <p id={heading + "-description"} className="t-callout mt-2 text-fg-2">{description}</p> : null}
              </div>
              <IconButton icon="close" label="Close" onClick={onClose} data-close className="-mr-2 -mt-1 shrink-0" />
            </div>
            {children ? <div className="mt-6">{children}</div> : null}
            {footer ? <div className="mt-8 flex flex-wrap items-center justify-end gap-3">{footer}</div> : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
