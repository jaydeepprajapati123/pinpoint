"use client";

import { useSyncExternalStore } from "react";

/**
 * Light / dark / follow-the-system appearance. The choice lives in localStorage; a tiny inline
 * script ({@link THEME_SCRIPT}) applies it before the first paint so pages don't flash.
 */

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "pinpoint:theme";
const CHANGE_EVENT = "pinpoint:theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Runs in <head> before React: adds the `dark` class from the saved choice or the system setting. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");var d=t==="dark"||(t!=="light"&&matchMedia("${DARK_QUERY}").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light"}catch(e){}})()`;

function readChoice(): ThemeChoice {
  try {
    const t = window.localStorage.getItem(STORAGE_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function resolve(choice: ThemeChoice): ResolvedTheme {
  if (choice !== "system") return choice;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function apply(choice: ThemeChoice) {
  const dark = resolve(choice) === "dark";
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {}
  apply(choice);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  const onSystem = () => {
    if (readChoice() === "system") apply("system");
    onChange();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    apply(readChoice());
    onChange();
  };
  media.addEventListener("change", onSystem);
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    media.removeEventListener("change", onSystem);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** The saved choice and what it resolves to right now. */
export function useTheme(): { choice: ThemeChoice; resolved: ResolvedTheme } {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as const);
  const resolved = useSyncExternalStore(
    subscribe,
    () => resolve(readChoice()),
    () => "light" as const,
  );
  return { choice, resolved };
}
