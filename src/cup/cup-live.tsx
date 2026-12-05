"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { canUseWebGL, drinkVisualKey, type DrinkVisualState } from "@/lib/drink-visuals";
import { useReducedMotion } from "@/stageshow/kit/reduced-motion";
import { shownOnceLoaded } from "./cup-picture";
import { CupStill } from "./cup-still";
import { pictureOver } from "./frame";
import { photoOf } from "./photos";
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
 * a browser cannot draw in 3D at all, the drink's studio photo stands in
 * (DAN-127): it is laid where the live cup is when seen whole, so the one
 * gives way to the other in place, and the live cup does not turn into view
 * behind it. A photo is of a sealed cup: a drink with no photo, and a cup
 * that is open (an order not yet ready), has the flat cup stand in.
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
  const [live, setLive] = useState(false);
  const [held, setHeld] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const key = drinkVisualKey(look);
  const ready = Boolean(accent);
  const taken = standIn && sealed ? photoOf(look) : null;
  const photo = taken && taken.small !== lost ? taken : null;
  const pictured = Boolean(photo);
  const firstTurn = useRef(turnIn && !pictured);
  const over = photo && room ? pictureOver(room, photo.size) : null;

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

  // The photo is laid over the live cup: where that is depends on the room the cup has.
  useEffect(() => {
    const el = host.current;
    if (!el || !pictured) return;
    const sizes = new ResizeObserver(([entry]) => setRoom({ width: entry.contentRect.width, height: entry.contentRect.height }));
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [pictured]);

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
    <div ref={host} className={`cup-live ${className}`} data-testid="cup-live" data-cup={live ? "live" : webgl ? "loading" : "still"} data-photo={photo ? "true" : undefined} data-held={held ? "true" : undefined} data-size={look.size} data-style={look.style} role="img" aria-label={label}>
      {photo ? (
        over ? (
          // eslint-disable-next-line @next/next/no-img-element -- the site's own file, made the right size already
          <img
            key={photo.small}
            ref={shownOnceLoaded}
            className="cup-live__photo"
            style={{ left: over.x, top: over.y, width: over.width, height: over.height }}
            src={photo.large}
            srcSet={photo.srcSet}
            sizes={`${Math.ceil(over.width)}px`}
            alt=""
            decoding="async"
            onLoad={(event) => shownOnceLoaded(event.currentTarget)}
            onError={() => setLost(photo.small)}
            data-testid="cup-photo"
          />
        ) : null
      ) : standIn ? (
        <CupStill look={look} className="cup-live__still" />
      ) : null}
    </div>
  );
}
