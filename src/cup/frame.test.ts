import { describe, expect, it } from "vitest";
import { CUP_SIZES } from "./dims";
import { fit, PICTURE_ASPECT, pictureOver } from "./frame";

describe("how a cup is framed (DAN-120)", () => {
  it("stands further back for a taller cup, and for a narrower frame", () => {
    expect(fit(CUP_SIZES.large, 1).distance).toBeGreaterThan(fit(CUP_SIZES.regular, 1).distance);
    expect(fit(CUP_SIZES.regular, 0.2).distance).toBeGreaterThan(fit(CUP_SIZES.regular, 1).distance);
  });

  it("puts a picture of the largest cup squarely over a stage of the picture's own shape", () => {
    const over = pictureOver({ width: 360, height: 468 }, "large");
    expect(over.x).toBeCloseTo(0, 5);
    expect(over.y).toBeCloseTo(0, 5);
    expect(over.width).toBeCloseTo(360, 5);
    expect(over.height).toBeCloseTo(468, 5);
  });

  it("makes a picture of a smaller cup smaller, in the middle and lower down, its foot where the largest cup's is", () => {
    const stage = { width: 390, height: 300 };
    const large = pictureOver(stage, "large");
    const regular = pictureOver(stage, "regular");
    expect(regular.height).toBeLessThan(large.height);
    expect(regular.width / regular.height).toBeCloseTo(PICTURE_ASPECT, 5);
    expect(regular.x + regular.width / 2).toBeCloseTo(195, 5);
    expect(regular.y + regular.height / 2).toBeGreaterThan(large.y + large.height / 2);
    // Both cups stand on the same floor: the foot of each picture is within a few pixels of the other's.
    expect(Math.abs(regular.y + regular.height - (large.y + large.height))).toBeLessThan(4);
  });
});
