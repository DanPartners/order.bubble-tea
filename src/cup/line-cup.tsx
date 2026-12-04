"use client";

import { drinkTint, type DrinkVisualState } from "@/lib/drink-visuals";
import { CupPicture } from "./cup-picture";

/**
 * A drink's cup beside its line on the bill (DAN-120): small, as it was
 * built, on the drink's own colour. The line's words say what is in it.
 */
export function LineCup({ look, className = "" }: { look: DrinkVisualState; className?: string }) {
  return (
    <span className={`line-cup ${className}`} style={{ "--drink": drinkTint(look) } as React.CSSProperties} data-size={look.size} data-testid="line-cup">
      <CupPicture look={look} size="line" />
    </span>
  );
}
