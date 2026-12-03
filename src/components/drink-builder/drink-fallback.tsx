"use client";

import type { DrinkVisualState } from "@/lib/drink-visuals";

const SIZE_HEIGHT: Record<DrinkVisualState["size"], string> = {
  small: "68%",
  regular: "78%",
  large: "88%",
};

/** Static cup when WebGL is missing or still loading. Colours track the same visual state. */
export function DrinkFallback({ visual, label }: { visual: DrinkVisualState; label: string }) {
  const fill = Math.round(visual.fill * 100);
  const cupHeight = SIZE_HEIGHT[visual.size];

  return (
    <div className="drink-fallback" role="img" aria-label={label} data-testid="drink-fallback">
      <div className="drink-fallback__stage">
        <div className="drink-fallback__cup" style={{ height: cupHeight }}>
          <div
            className="drink-fallback__liquid"
            style={{
              height: `${fill}%`,
              background: `linear-gradient(180deg, color-mix(in oklab, ${visual.liquidColor} 70%, white), ${visual.liquidColor})`,
              opacity: visual.liquidOpacity,
            }}
          >
            {visual.toppings.map((topping) => (
              <span
                key={topping.key}
                className={`drink-fallback__bits drink-fallback__bits--${topping.kind}`}
                style={{ color: topping.color }}
                aria-hidden
              />
            ))}
            {visual.ice > 0.2 ? <span className="drink-fallback__ice" style={{ opacity: visual.ice }} aria-hidden /> : null}
          </div>
          {visual.foam ? <div className="drink-fallback__foam" aria-hidden /> : null}
          <div className="drink-fallback__lid" aria-hidden />
          <div className="drink-fallback__straw" aria-hidden />
        </div>
      </div>
    </div>
  );
}
