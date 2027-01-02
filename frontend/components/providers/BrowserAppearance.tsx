"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useStaffTheme, useTraderTheme } from "@/lib/useTraderTheme";

const entryTitles: Record<string, string> = {
  "/login": "Sign in",
  "/signup": "Create an account",
  "/forgot-password": "Reset password",
  "/admin/login": "Control Tower sign in",
};

// Keep public listing metadata intact. Never include private names or identifiers in tabs.
export function usePageTitle(label?: string) {
  useEffect(() => {
    if (!label) return;
    const previous = document.title;
    const title = label + " — Corridor One X";
    // App Router can stream the root metadata after hydration. Only replace
    // that fallback, leaving specific server titles (including 404s) alone.
    const metadata = new MutationObserver(() => {
      if (document.title === "Corridor One X — Trade direct. Settle certain.") {
        document.title = title;
      }
    });
    document.title = title;
    metadata.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      metadata.disconnect();
      if (document.title === title) document.title = previous;
    };
  }, [label]);
}

export function BrowserAppearance() {
  const path = usePathname();
  const [staffDark] = useStaffTheme();
  const [traderDark] = useTraderTheme();
  const dark = path === "/admin" || path.startsWith("/admin/") ? staffDark : traderDark;
  usePageTitle(entryTitles[path]);

  useEffect(() => {
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }, [dark]);

  return <meta name="theme-color" content={dark ? "#101311" : "#E8E4DA"} />;
}
