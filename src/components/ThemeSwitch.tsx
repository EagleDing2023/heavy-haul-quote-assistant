"use client";
import { useSyncExternalStore } from "react";
import { THEME_KEY } from "../lib/theme.ts";
import { Icon } from "./ui.tsx";

const page = () => document.documentElement;
const isLight = () => page().dataset.theme === "light";

function watch(changed: () => void) {
  const watcher = new MutationObserver(changed);
  watcher.observe(page(), { attributeFilter: ["data-theme"] });
  // Keeps other open tabs of the app in the same mode.
  const fromOtherTab = (e: StorageEvent) => { if (e.key === THEME_KEY) page().dataset.theme = e.newValue === "light" ? "light" : "dark"; };
  window.addEventListener("storage", fromOtherTab);
  return () => { watcher.disconnect(); window.removeEventListener("storage", fromOtherTab); };
}

export function ThemeSwitch() {
  const light = useSyncExternalStore(watch, isLight, () => false);
  const other = light ? "dark" : "light";
  const flip = () => {
    page().dataset.theme = other;
    try {
      localStorage.setItem(THEME_KEY, other);
    } catch {
      // Some private windows can't save. The switch still works until the page closes.
    }
  };
  return (
    <button type="button" onClick={flip} className="inline-flex min-h-10 items-center gap-2 text-sm text-muted hover:text-accent">
      <Icon name={light ? "moon" : "sun"} className="size-5" />
      <span className="sr-only sm:not-sr-only">{light ? "Dark mode" : "Light mode"}</span>
    </button>
  );
}
