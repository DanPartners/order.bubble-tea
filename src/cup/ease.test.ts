import { describe, expect, it } from "vitest";
import { arrival, bezier, Moving, travel } from "./ease";

describe("the curves", () => {
  it("start at 0 and end at 1, and never leave that range: nothing bounces", () => {
    for (const ease of [travel, arrival, bezier(0.45, 0, 0.2, 1)]) {
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
      let last = 0;
      for (let t = 0; t <= 1; t += 0.01) {
        const value = ease(t);
        expect(value).toBeGreaterThanOrEqual(last - 1e-6);
        expect(value).toBeLessThanOrEqual(1 + 1e-6);
        last = value;
      }
    }
  });

  it("match the CSS curve they are named for", () => {
    // cubic-bezier(0.45, 0, 0.1, 1) at half time, worked out by hand from the curve.
    expect(travel(0.5)).toBeCloseTo(0.816, 2);
    expect(bezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 5);
  });
});

describe("a moving number", () => {
  it("is there at once when given no time", () => {
    const n = new Moving(1);
    n.go(5, 0, 0);
    expect(n.value).toBe(5);
    expect(n.step(10)).toBe(false);
  });

  it("gets there in its time, and says when it has", () => {
    const n = new Moving(0);
    n.go(10, 100, 200);
    expect(n.step(100)).toBe(true);
    expect(n.value).toBe(0);
    expect(n.step(200)).toBe(true);
    expect(n.value).toBeGreaterThan(0);
    expect(n.value).toBeLessThan(10);
    expect(n.step(300)).toBe(false);
    expect(n.value).toBe(10);
  });

  it("turns from where it is when sent somewhere else on the way", () => {
    const n = new Moving(0);
    n.go(10, 0, 100);
    n.step(50);
    const mid = n.value;
    n.go(0, 50, 100);
    n.step(50);
    expect(n.value).toBe(mid);
    n.step(150);
    expect(n.value).toBe(0);
  });
});
