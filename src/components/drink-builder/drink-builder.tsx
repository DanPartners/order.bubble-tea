"use client";

import dynamic from "next/dynamic";
import { Component, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  canUseWebGL,
  DEFAULT_DRINK_VISUAL_CONFIG,
  resolveDrinkVisual,
  type DrinkVisualConfig,
} from "@/lib/drink-visuals";
import type { MenuItem } from "@/lib/types";
import { useReducedMotion } from "@/stageshow/kit/reduced-motion";
import { DrinkFallback } from "./drink-fallback";

const DrinkCanvas = dynamic(() => import("./drink-canvas"), {
  ssr: false,
  loading: () => null,
});

function subscribeWebGL(onStoreChange: () => void) {
  void onStoreChange;
  return () => undefined;
}

function webglSnapshot(): boolean {
  return canUseWebGL();
}

/**
 * Interactive 3D cup at the top of dish customisation. Lazy-loads three.js,
 * caps pixel ratio inside the canvas, falls back to a static cup without
 * WebGL, and respects prefers-reduced-motion.
 *
 * Pass `visualConfig` (or extend DEFAULT_DRINK_VISUAL_CONFIG) when shops gain
 * per-item colour / topping overrides from the API.
 *
 * `active` should be true once the host sheet is open and laid out, so the
 * canvas mounts at a real size (avoids a blank or clipped WebGL view).
 */
export function DrinkBuilder({
  item,
  selectedOptions,
  label,
  active = true,
  visualConfig = DEFAULT_DRINK_VISUAL_CONFIG,
}: {
  item: MenuItem;
  selectedOptions: string[];
  label: string;
  /** False until the dish sheet is open and measurable. */
  active?: boolean;
  visualConfig?: DrinkVisualConfig;
}) {
  const reducedMotion = useReducedMotion();
  const webgl = useSyncExternalStore(subscribeWebGL, webglSnapshot, () => false);
  const [failed, setFailed] = useState(false);
  const [cupReady, setCupReady] = useState(false);
  const [sized, setSized] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  const visual = useMemo(() => resolveDrinkVisual(item, selectedOptions, visualConfig), [item, selectedOptions, visualConfig]);
  const show3d = webgl && !failed && active && sized;

  useEffect(() => {
    const el = stage.current;
    if (!el || !active) return;
    let alive = true;
    const check = () => {
      const rect = el.getBoundingClientRect();
      const next = rect.width >= 64 && rect.height >= 64;
      if (alive) setSized(next);
    };
    // Wait one frame so the open sheet has laid out before WebGL mounts.
    const frame = window.requestAnimationFrame(check);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    window.addEventListener("resize", check);
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [active]);

  return (
    <div
      className="drink-builder"
      data-testid="drink-builder"
      data-size={visual.size}
      data-style={visual.style}
      data-cup-ready={show3d ? (cupReady ? "true" : "false") : "fallback"}
    >
      <div className="drink-builder__glow" aria-hidden />
      <div ref={stage} className="drink-builder__canvas" aria-label={label} role="img">
        {show3d ? (
          <Suspense fallback={<DrinkFallback visual={visual} label={label} />}>
            <CanvasBoundary
              fallback={<DrinkFallback visual={visual} label={label} />}
              onError={() => {
                setFailed(true);
                setCupReady(false);
              }}
            >
              <DrinkCanvas visual={visual} reducedMotion={reducedMotion} onReady={() => setCupReady(true)} />
            </CanvasBoundary>
          </Suspense>
        ) : (
          <DrinkFallback visual={visual} label={label} />
        )}
      </div>
    </div>
  );
}

class CanvasBoundary extends Component<{ children: ReactNode; fallback: ReactNode; onError: () => void }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.broken) return this.props.fallback;
    return this.props.children;
  }
}
