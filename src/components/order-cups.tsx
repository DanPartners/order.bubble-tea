"use client";

import { useState } from "react";
import { CupLive, useCupSwitch } from "@/cup/cup-live";
import { CupPicture } from "@/cup/cup-picture";
import type { View } from "@/cup/scene";
import { drinkTint, lookSoFar, type CupProgress, type DrinkVisualState } from "@/lib/drink-visuals";
import { primaryName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { PricedLine } from "@/lib/types";
import { Roll } from "@/stageshow/kit/motion/Roll";
import { CupSwitch } from "./cup-switch";

/** While a cup is open it is looked at from a little above, into it; sealed, it is seen whole. */
const OPEN: View = { yaw: 0.5, pitch: 0.3, zoom: 1.04, at: 0.5 };

/**
 * The order's drinks on its own page (DAN-120): the cup of the one looked
 * at, live, as far along as the order is. Received, the cup stands empty;
 * being made, the drink is in it and the lid is off; ready, it is sealed.
 * With more than one drink the others stand small beside it, as they will
 * be, and a tap brings one forward. Each change happens once, as the order
 * moves on: nothing here runs on a loop.
 *
 * Until the live cup has drawn, and where 3D is off or cannot be drawn, the
 * drink's photo stands in its place once there is a drink in the cup
 * (DAN-127). An empty cup is not what the photo is of: it is drawn flat.
 */
export function OrderCups({ drinks, progress }: { drinks: { line: PricedLine; look: DrinkVisualState }[]; progress: CupProgress }) {
  const { t, locale } = useI18n();
  const [picked, setPicked] = useState(0);
  const at = Math.min(picked, drinks.length - 1);
  const now = drinks[at];
  const switchable = useCupSwitch(now.look);
  const named = (line: PricedLine) => `${line.qty > 1 ? `${line.qty} × ` : ""}${primaryName(line.nameEn, line.nameZh, locale)}`;
  return (
    <div className="order-cups" style={{ "--drink": drinkTint(now.look) } as React.CSSProperties} data-testid="order-cups" data-progress={progress}>
      <div className="order-cups__stage">
        <CupLive className="order-cups__cup" look={lookSoFar(now.look, progress)} view={progress === "sealed" ? "whole" : OPEN} sealed={progress === "sealed"} photoFits={progress !== "empty"} label={named(now.line)} />
        {switchable ? <CupSwitch /> : null}
      </div>
      {/* One drink is named by the bill below; of several, the one looked at is named here. */}
      {drinks.length > 1 ? (
        <div className="order-cups__foot">
          <p className="order-cups__name" aria-hidden>
            <Roll variant="fade">{named(now.line)}</Roll>
          </p>
          <div className="order-cups__row" role="group" aria-label={t("orderDrinks")}>
            {drinks.map(({ line, look }, index) => (
              <button
                key={index}
                type="button"
                className="order-cups__pick press"
                style={{ "--drink": drinkTint(look) } as React.CSSProperties}
                aria-pressed={index === at}
                aria-label={named(line)}
                onClick={() => setPicked(index)}
                data-testid="order-cup-pick"
              >
                <CupPicture look={look} size="line" />
                {line.qty > 1 ? <span className="order-cups__count">×{line.qty}</span> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
