"use client";

import { useSyncExternalStore } from "react";

const HEX = /^#[0-9a-f]{6}$/i;

function subscribe(listener: () => void): () => void {
  // The shop's colour is painted on <html> once the shop answers.
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-theme"] });
  return () => observer.disconnect();
}

function read(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--dan-accent").trim();
  return HEX.test(value) ? value.toLowerCase() : "#b83a2e";
}

/** The shop's colour as the page has it now, for what is drawn outside CSS. Empty until the browser has the page. */
export function useAccent(): string {
  return useSyncExternalStore(subscribe, read, () => "");
}
