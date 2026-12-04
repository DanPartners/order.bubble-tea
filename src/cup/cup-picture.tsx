"use client";

import { useEffect, useRef, useState } from "react";
import { canUseWebGL, drinkVisualKey, type DrinkVisualState } from "@/lib/drink-visuals";
import { CupStill } from "./cup-still";
import type { PictureSize } from "./pictures";
import { useAccent } from "./use-accent";

/**
 * A picture of a cup (DAN-120): on a menu card, on a line of the bill. The
 * flat cup holds its place at once; the 3D picture is drawn a moment later
 * and takes over. Where 3D cannot be drawn, the flat cup stays.
 */
export function CupPicture({ look, size = "card", label, className = "" }: { look: DrinkVisualState; size?: PictureSize; label?: string; className?: string }) {
  const accent = useAccent();
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(look);
  const [drawn, setDrawn] = useState(false);
  const key = drinkVisualKey(look);

  useEffect(() => {
    latest.current = look;
  });

  useEffect(() => {
    if (!accent || !canUseWebGL()) return;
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
  }, [key, accent, size]);

  return (
    <span className={`cup-picture ${className}`} data-drawn={drawn} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <CupStill look={look} className="cup-picture__still" />
      <canvas ref={canvas} className="cup-picture__drawn" aria-hidden />
    </span>
  );
}
