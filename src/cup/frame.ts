import type { CupSize } from "@/lib/drink-visuals";
import { CUP_SIZES, STRAW_ABOVE, type CupDims } from "./dims";

/**
 * How a cup is framed (DAN-120), kept apart from the 3D code so that the
 * page can work out where a cup will be without loading it.
 */

/** The camera's field of view, top to bottom, in degrees. */
export const FIELD = 24;
const HALF = Math.tan((FIELD * Math.PI) / 360);
/** A little air around the cup. */
const AIR = 1.07;
/** How far above the level the camera looks from, in the whole view. A still picture is taken from here. */
export const WHOLE_PITCH = 0.14;
/** How much wider than tall a still picture of a cup is. */
export const PICTURE_ASPECT = 360 / 468;

/**
 * How far back the camera stands for a cup of these dimensions, with its
 * straw, to fit a frame this much wider than tall; and how tall what is
 * fitted is.
 */
export function fit(dims: CupDims, aspect: number): { tall: number; distance: number } {
  const tall = dims.h + STRAW_ABOVE + 0.1;
  const wide = (dims.rt + 0.08) * 2;
  return { tall, distance: Math.max(tall / 2 / HALF, wide / 2 / (HALF * aspect)) * AIR };
}

/** How far under the cup's foot the frame starts: room for the shadow it stands in. */
const GROUND = 0.085;

/** The height looked at: `at` of the way up what is fitted. */
export function heightAt(tall: number, at: number): number {
  return tall * at - GROUND;
}

/**
 * Where a still picture of a cup of this size is put for its cup to lie
 * over the live cup, seen whole, on a stage of this width and height. The
 * stage frames the largest cup whatever the size, and a picture frames its
 * own, so the picture is made the size at which the two cups are one.
 * The answer is from the stage's top left.
 */
export function pictureOver(stage: { width: number; height: number }, size: CupSize): { x: number; y: number; width: number; height: number } {
  const live = fit(CUP_SIZES.large, stage.width / stage.height);
  const still = fit(CUP_SIZES[size], PICTURE_ASPECT);
  const height = (stage.height * still.distance) / live.distance;
  const width = height * PICTURE_ASPECT;
  const perUnit = stage.height / (2 * live.distance * HALF);
  // Each looks at the middle of what it frames: the smaller cup's middle is lower on the stage.
  const lower = (heightAt(live.tall, 0.5) - heightAt(still.tall, 0.5)) * Math.cos(WHOLE_PITCH) * perUnit;
  return { x: (stage.width - width) / 2, y: stage.height / 2 + lower - height / 2, width, height };
}
