"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { canUseWebGL, drinkVisualKey, type DrinkVisualState } from "@/lib/drink-visuals";
import { useReducedMotion } from "@/stageshow/kit/reduced-motion";
import { CupStill } from "./cup-still";
import type { View, ViewName } from "./scene";
import type { CupStage } from "./stage";
import { useAccent } from "./use-accent";

const never = () => () => undefined;

/**
 * The cup, live (DAN-120): it turns into view, grows with its size, takes
 * its ice and toppings as they are chosen, and can be turned with a finger.
 * A finger also tips it (DAN-126): while it is tipped open, and until it is
 * put right, it is marked `data-held`.
 * The 3D code is fetched only when a cup is shown. Until it draws, and where
 * a browser cannot draw in 3D at all, the flat cup stands in.
 *
 * `view` is where it is looked at from; `sealed` whether the lid and straw
 * are on. Both move there when they change. A cup that has travelled here
 * from elsewhere on the page (`turnIn` false, `standIn` false) neither turns
 * into view nor shows the flat cup while it waits: its picture is already
 * in its place, and `onLive` says when the live cup has taken over.
 */
export function CupLive({
  look,
  view = "whole",
  sealed = true,
  turnIn = true,
  standIn = true,
  onLive,
  label,
  className = "",
}: {
  look: DrinkVisualState;
  view?: ViewName | View;
  sealed?: boolean;
  turnIn?: boolean;
  standIn?: boolean;
  onLive?: () => void;
  label: string;
  className?: string;
}) {
  const accent = useAccent();
  const still = useReducedMotion();
  const webgl = useSyncExternalStore(never, canUseWebGL, () => false);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<CupStage | null>(null);
  const latest = useRef({ look, view, sealed, accent, onLive });
  const firstTurn = useRef(turnIn);
  const [live, setLive] = useState(false);
  const [held, setHeld] = useState(false);
  const key = drinkVisualKey(look);
  const ready = Boolean(accent);

  useEffect(() => {
    latest.current = { look, view, sealed, accent, onLive };
  });

  useEffect(() => {
    const el = host.current;
    if (!el || !webgl || !ready) return;
    let alive = true;
    let made: CupStage | null = null;
    let sizes: ResizeObserver | null = null;
    // Its own canvas each time: one that has drawn in 3D cannot be handed to another stage.
    const canvas = document.createElement("canvas");
    canvas.className = "cup-live__canvas";
    canvas.setAttribute("aria-hidden", "true");
    import("./stage")
      .then(({ CupStage }) => {
        if (!alive) return;
        made = new CupStage(canvas, {
          still,
          turnIn: firstTurn.current,
          onDrawn: () => {
            if (!alive) return;
            setLive(true);
            latest.current.onLive?.();
          },
          onHeld: (now) => {
            if (alive) setHeld(now);
          },
        });
        stage.current = made;
        el.append(canvas);
        const size = () => {
          const box = el.getBoundingClientRect();
          made?.resize(box.width, box.height);
        };
        size();
        sizes = new ResizeObserver(size);
        sizes.observe(el);
        const now = latest.current;
        made.view(now.view);
        made.seal(now.sealed);
        made.look(now.look, now.accent);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      sizes?.disconnect();
      made?.dispose();
      canvas.remove();
      stage.current = null;
      setLive(false);
      setHeld(false);
    };
  }, [webgl, still, ready]);

  useEffect(() => {
    if (accent) stage.current?.look(latest.current.look, accent);
  }, [key, accent]);

  useEffect(() => {
    stage.current?.view(latest.current.view);
  }, [view]);

  useEffect(() => {
    stage.current?.seal(sealed);
  }, [sealed]);

  return (
    <div ref={host} className={`cup-live ${className}`} data-testid="cup-live" data-cup={live ? "live" : webgl ? "loading" : "still"} data-held={held ? "true" : undefined} data-size={look.size} data-style={look.style} role="img" aria-label={label}>
      {standIn ? <CupStill look={look} className="cup-live__still" /> : null}
    </div>
  );
}
