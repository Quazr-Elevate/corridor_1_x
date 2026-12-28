"use client";

import { useSyncExternalStore } from "react";

// Staff and traders can share a browser without changing each other's theme.
function themeStore(key: string, defaultDark: boolean) {
  let temporary: boolean | undefined;

  function read() {
    if (temporary !== undefined) return temporary;
    try {
      const saved = localStorage.getItem(key);
      return saved === "dark" || saved === "light" ? saved === "dark" : defaultDark;
    } catch {
      return defaultDark;
    }
  }

  function subscribe(update: () => void) {
    window.addEventListener("storage", update);
    window.addEventListener(key, update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener(key, update);
    };
  }

  function setDark(dark: boolean) {
    try {
      localStorage.setItem(key, dark ? "dark" : "light");
      temporary = undefined;
    } catch {
      temporary = dark;
    }
    window.dispatchEvent(new Event(key));
  }

  return function useTheme() {
    return [useSyncExternalStore(subscribe, read, () => defaultDark), setDark] as const;
  };
}

export const useTraderTheme = themeStore("cor1x:trader-theme", false);
export const useStaffTheme = themeStore("cor1x:staff-theme", true);
