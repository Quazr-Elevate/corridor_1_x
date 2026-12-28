"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { DiscardChanges } from "@/components/ui/DiscardChanges";

/**
 * Cross-component "you have unsaved changes" flag.
 *
 * The provider owns the flag + installs a `beforeunload` listener that covers
 * tab close / refresh / external navigation. In-app navigation (sidebar
 * links, back buttons) is opt-in: components call `confirmIfDirty(cb)` from
 * the hook before doing the navigation.
 */

interface Ctx {
  isDirty: boolean;
  setDirty: (d: boolean) => void;
  /** Runs `nav` immediately if not dirty, else prompts. Returns whether it ran. */
  confirmIfDirty: (nav: () => void) => boolean;
}

const UnsavedGuardContext = createContext<Ctx>({
  isDirty: false,
  setDirty: () => {},
  confirmIfDirty: (nav) => {
    nav();
    return true;
  },
});

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const [isDirty, setDirty] = useState(false);

  const [pending, setPending] = useState<{ leave: () => void; stay?: () => void } | null>(null);

  // Warn on hard navigations (refresh, close tab, url bar edit).
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // The browser only shows its own generic string in modern browsers,
      // but returnValue must be set for the dialog to appear at all.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  // Back consumes the sentinel. Restore it on cancel, or finish the original
  // navigation after the input guard has been removed.
  useEffect(() => {
    if (!isDirty) return;
    const originalHref = window.location.href;
    const mark = () => window.history.pushState(
      { __unsavedSentinel: true },
      "",
      window.location.pathname + window.location.search + "#__guard",
    );
    mark();
    const onPop = () => setPending({
      stay: mark,
      leave: () => window.setTimeout(() => window.history.back(), 20),
    });
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      setPending(null);
      // If we still have the sentinel URL in the address bar (e.g. save
      // succeeded without a navigation), quietly wipe the #__guard hash so
      // the user's URL doesn't stay marked. Uses replaceState so we don't
      // add another history entry.
      if (window.location.hash === "#__guard") {
        window.history.replaceState({}, "", originalHref);
      }
    };
  }, [isDirty]);

  const confirmIfDirty = useCallback(
    (nav: () => void) => {
      if (!isDirty) {
        nav();
        return true;
      }
      setPending({ leave: nav });
      return false;
    },
    [isDirty],
  );

  return createElement(
    UnsavedGuardContext.Provider,
    { value: { isDirty, setDirty, confirmIfDirty } },
    children,
    isDirty && pending && createElement(DiscardChanges, {
      stay: () => {
        setPending(null);
        pending.stay?.();
      },
      leave: () => {
        // Restore the pre-edit URL first. Doing it after router.push can
        // replace the destination with the form that the user just left.
        flushSync(() => {
          setPending(null);
          setDirty(false);
        });
        pending.leave();
      },
    }),
  );
}

export function useUnsavedGuard() {
  return useContext(UnsavedGuardContext);
}

/**
 * Sync a component-local dirty flag into the provider. Cleans up on unmount
 * so leaving the page implicitly clears the flag.
 */
export function useDirtyFlag(dirty: boolean) {
  const { setDirty } = useUnsavedGuard();
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
}
