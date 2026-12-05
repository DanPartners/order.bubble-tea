"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { canUseWebGL, drinkVisualKey, type DrinkVisualState } from "@/lib/drink-visuals";
import { CupStill } from "./cup-still";
import { photoOf } from "./photos";
import type { PictureSize } from "./pictures";
import { useAccent } from "./use-accent";

const never = () => () => undefined;

/** How wide a picture is on the page, for a browser to choose which file of a photo to fetch. */
const ROOM: Record<PictureSize, string> = { card: "(min-width: 640px) 220px, 120px", line: "48px" };

/** Marks a photo that the browser already holds, as its load does: it is then shown without waiting. */
export function shownOnceLoaded(el: HTMLImageElement | null): void {
  if (el?.complete && el.naturalWidth > 0) el.dataset.loaded = "true";
}

/**
 * A picture of a cup (DAN-120): on a menu card, on a line of the bill.
 *
 * A card shows a drink as it comes, and that is what its studio photo is of
 * (DAN-127): where one was taken the card shows the photo, and nothing is
 * drawn in 3D for it. Anything else is drawn: a drink with no photo, and the
 * cup on a line, which is the drink as it was built. The flat cup holds its
 * place at once; the 3D picture is drawn a moment later and takes over.
 * Where 3D cannot be drawn a line shows the drink's photo, and the flat cup
 * only where there is none. A photo that cannot be fetched gives way to the
 * drawn cup.
 */
export function CupPicture({ look, size = "card", label, className = "" }: { look: DrinkVisualState; size?: PictureSize; label?: string; className?: string }) {
  const accent = useAccent();
  // Taken as able to draw until the browser says otherwise: the page as first sent is the drawn cup's.
  const webgl = useSyncExternalStore(never, canUseWebGL, () => true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(look);
  const [drawn, setDrawn] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const key = drinkVisualKey(look);
  const taken = photoOf(look);
  const photo = taken && taken.small !== lost && (size === "card" ? key === look.comes : !webgl) ? taken : null;
  const draws = !photo;

  useEffect(() => {
    latest.current = look;
  });

  useEffect(() => {
    if (!draws || !accent || !canUseWebGL()) return;
    let alive = true;
    import("./pictures")
      .then(({ picture }) => picture(latest.current, accent, size))
      .then((made) => {
        const el = canvas.current;
        if (!alive || !made || !el) return;
        el.width = made.width;
        el.height = made.height;
        el.getContext("2d")?.drawImage(made, 0, 0);
        setDrawn(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [draws, key, accent, size]);

  return (
    <span className={`cup-picture ${className}`} data-drawn={draws && drawn} data-photo={photo ? "true" : undefined} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the site's own file, made the right size already
        <img
          key={photo.small}
          ref={shownOnceLoaded}
          className="cup-picture__photo"
          src={photo.small}
          srcSet={photo.srcSet}
          sizes={ROOM[size]}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={(event) => shownOnceLoaded(event.currentTarget)}
          onError={() => setLost(photo.small)}
        />
      ) : (
        <>
          <CupStill look={look} className="cup-picture__still" />
          <canvas ref={canvas} className="cup-picture__drawn" aria-hidden />
        </>
      )}
    </span>
  );
}
