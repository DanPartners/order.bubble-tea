"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { canUseWebGL, drinkVisualKey, type DrinkVisualState } from "@/lib/drink-visuals";
import { useLocal } from "@/lib/storage";
import { useReducedMotion } from "@/stageshow/kit/reduced-motion";
import { CupStill } from "./cup-still";
import { pictureOver } from "./frame";
import { photoOf } from "./photos";
import type { View, ViewName } from "./scene";
import type { CupStage } from "./stage";
import { useAccent } from "./use-accent";

const never = () => () => undefined;

/**
 * Whether a cup of this drink can be switched between live 3D and its
 * picture (DAN-127): this browser can draw in 3D, and the drink has a photo
 * to show in its place.
 */
export function useCupSwitch(look: Pick<DrinkVisualState, "comes">): boolean {
  const webgl = useSyncExternalStore(never, canUseWebGL, () => false);
  return webgl && Boolean(photoOf(look));
}

/**
 * The cup, live (DAN-120): it turns into view, grows with its size, takes
 * its ice and toppings as they are chosen, and can be turned with a finger.
 * A finger also tips it (DAN-126): while it is tipped open, and until it is
 * put right, it is marked `data-held`.
 * The 3D code is fetched only when a cup is shown. Until it draws, and where
 * a browser cannot draw in 3D at all, the drink's studio photo stands in
 * (DAN-127): it is laid where the live cup is when seen whole, so the one
 * gives way to the other in place, and the live cup does not turn into view
 * behind it. A drink with no photo has the flat cup stand in, and so has a
 * cup that is not the drink its photo is of (`photoFits` false: the empty
 * cup of an order not yet being made).
 *
 * A customer can turn the 3D cup off (`CupSwitch`). Nothing is then drawn in
 * 3D for a drink that has a photo, and what stands in for the cup stays.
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
  photoFits = true,
  onLive,
  label,
  className = "",
}: {
  look: DrinkVisualState;
  view?: ViewName | View;
  sealed?: boolean;
  turnIn?: boolean;
  standIn?: boolean;
  photoFits?: boolean;
  onLive?: () => void;
  label: string;
  className?: string;
}) {
  const accent = useAccent();
  const still = useReducedMotion();
  const webgl = useSyncExternalStore(never, canUseWebGL, () => false);
  const { threeD } = useLocal();
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<CupStage | null>(null);
  const [live, setLive] = useState(false);
  const [held, setHeld] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const key = drinkVisualKey(look);
  const ready = Boolean(accent);
  const taken = photoOf(look);
  // Turned off, 3D is not drawn for a drink that has a picture to show instead.
  const draws = webgl && (threeD || !taken);
  const photo = standIn && photoFits && taken && taken.small !== lost ? taken : null;
  const pictured = Boolean(photo);
  const over = photo && room ? pictureOver(room, photo.size) : null;
  // A cup whose photo is in its place is drawn where the photo is, and does not turn into view.
  const latest = useRef({ look, view, sealed, accent, onLive, turnsIn: turnIn && !pictured });

  useEffect(() => {
    latest.current = { look, view, sealed, accent, onLive, turnsIn: turnIn && !pictured };
  });

  useEffect(() => {
    const el = host.current;
    if (!el || !draws || !ready) return;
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
          turnIn: latest.current.turnsIn,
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
  }, [draws, still, ready]);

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
    <div ref={host} className={`cup-live ${className}`} data-testid="cup-live" data-cup={live ? "live" : draws ? "loading" : "still"} data-photo={photo ? "true" : undefined} data-held={held ? "true" : undefined} data-size={look.size} data-style={look.style} role="img" aria-label={label}>
      {photo ? (
        over ? (
          // The smaller file, which the menu has fetched already, is under the larger until that has come.
          // eslint-disable-next-line @next/next/no-img-element -- the site's own file, made the right size already
          <img
            key={photo.small}
            className="cup-live__photo"
            style={{ left: over.x, top: over.y, width: over.width, height: over.height, backgroundImage: `url("${photo.small}")` }}
            src={photo.large}
            srcSet={photo.srcSet}
            sizes={`${Math.ceil(over.width)}px`}
            alt=""
            decoding="async"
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
