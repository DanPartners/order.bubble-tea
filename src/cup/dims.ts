import type { CupSize } from "@/lib/drink-visuals";

/**
 * The cup's measurements, for the 3D cup and the still one alike. Lengths
 * are in tenths of a metre: a regular cup is 13 cm tall.
 */
export type CupDims = { h: number; rt: number; rb: number };

export const CUP_SIZES: Record<CupSize, CupDims> = {
  small: { h: 1.12, rt: 0.42, rb: 0.3 },
  regular: { h: 1.32, rt: 0.44, rb: 0.3 },
  large: { h: 1.6, rt: 0.455, rb: 0.305 },
};

/** How far the straw stands above the rim. */
export const STRAW_ABOVE = 0.46;
/** The inside of the cup's floor. */
export const FLOOR = 0.03;

/** The same numbers every time for the same word: a cup is drawn the same wherever it is drawn. */
export function seeded(word: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
