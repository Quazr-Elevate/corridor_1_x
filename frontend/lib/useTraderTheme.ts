"use client";

import { useSyncExternalStore } from "react";

const key = "cor1x:trader-theme";
let temporary: boolean | undefined;

function read() {
  if (temporary !== undefined) return temporary;
  try {
    return localStorage.getItem(key) === "dark";
  } catch {
    return false;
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

export function useTraderTheme() {
  return [useSyncExternalStore(subscribe, read, () => false), setDark] as const;
}
