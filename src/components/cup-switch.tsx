"use client";

import { useI18n } from "@/lib/i18n";
import { useLocal, writeLocal } from "@/lib/storage";
import { CubeIcon } from "./ui";

/**
 * The switch between a cup live in 3D and its picture (DAN-127): a small
 * button at the foot of the cup's stage. Lit, the cup is drawn in 3D; a tap
 * turns that off and the drink's photo is shown in its place, and a tap
 * more brings the 3D cup back. What was chosen is kept on this phone.
 *
 * It is shown only where there is something to switch between (see
 * `useCupSwitch`), and is placed by the stage it stands on.
 */
export function CupSwitch() {
  const { t } = useI18n();
  const { threeD } = useLocal();
  return (
    <button type="button" className="cup-switch press" aria-pressed={threeD} aria-label={t("cup3d")} onClick={() => writeLocal({ threeD: !threeD })} data-testid="cup-switch">
      <CubeIcon className="size-4" />
      <span aria-hidden>3D</span>
    </button>
  );
}
