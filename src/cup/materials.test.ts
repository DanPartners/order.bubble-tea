import { statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { relief } from "./materials";

/** A field of heights with one round bead on it, 4 texels high in its middle. */
function oneBead(size: number, cx: number, cy: number): Float32Array {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = ((x - cx) ** 2 + (y - cy) ** 2) / 16;
      if (d < 1) height[y * size + x] = 4 * (1 - d);
    }
  }
  return height;
}

describe("heights, as a picture a surface is bumped with (DAN-127)", () => {
  const size = 16;
  const at = (x: number, y: number) => (y * size + x) * 4;

  it("gives a bead slopes that climb to its middle from every side, and its height", () => {
    const data = relief(oneBead(size, 8, 8), size, 0.75).image.data as Uint8Array;
    // Red is the slope across, green the slope up: over 128 where the bead climbs that way, under where it falls.
    expect(data[at(6, 8)]).toBeGreaterThan(128);
    expect(data[at(10, 8)]).toBeLessThan(128);
    expect(data[at(8, 6) + 1]).toBeGreaterThan(128);
    expect(data[at(8, 10) + 1]).toBeLessThan(128);
    // Blue is how high: none off the bead, and all of it a texel and a half up.
    expect([...data.slice(at(1, 1), at(1, 1) + 3)]).toEqual([128, 128, 0]);
    expect(data[at(8, 8) + 2]).toBe(255);
    expect(data[at(8, 8)]).toBe(128);
  });

  it("repeats without a seam: a bead that lies across the picture's edge slopes as one that does not", () => {
    const whole = relief(oneBead(size, 8, 8), size, 0.75).image.data as Uint8Array;
    const height = new Float32Array(size * size);
    // The same bead, moved so that its middle is on the picture's corner.
    const bead = oneBead(size, 8, 8);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[((y + 8) % size) * size + ((x + 8) % size)] = bead[y * size + x];
    const split = relief(height, size, 0.75).image.data as Uint8Array;
    for (const [x, y] of [[6, 8], [10, 8], [8, 6], [8, 10], [8, 8]]) {
      const moved = at((x + 8) % size, (y + 8) % size);
      expect([...split.slice(moved, moved + 3)]).toEqual([...whole.slice(at(x, y), at(x, y) + 3)]);
    }
  });
});

describe("the pictures the 3D cup is dressed in (DAN-127)", () => {
  it("are six small files: they are fetched only when a cup is drawn in 3D, and are light to fetch", () => {
    const sizes = ["beads", "froth", "ice", "pudding", "slice", "syrup"].map((name) => statSync(join(__dirname, "textures", `${name}.webp`)).size);
    expect(sizes.every((bytes) => bytes > 500)).toBe(true);
    expect(sizes.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThan(200_000);
  });
});
