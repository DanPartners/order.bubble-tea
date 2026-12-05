import { describe, expect, it } from "vitest";
import { CUP_SIZES, FLOOR } from "./dims";
import { body, brim, Contents, empties, floorAt, levelFor, lip, sideAt, volumeUnder, type Body, type Cone, type Flat } from "./physics";

const cup: Cone = { ...CUP_SIZES.regular, floor: FLOOR };
const level = (d: number): Flat => ({ nx: 0, ny: 1, nz: 0, d });
/** A top that leans by this many degrees, its high side toward +z as the cup sees it. */
const leaning = (degrees: number, d = 0): Flat => {
  const a = (degrees * Math.PI) / 180;
  return { nx: 0, ny: Math.cos(a), nz: Math.sin(a), d };
};
const DOWN = [0, -1, 0] as const;

/** Lets the cup's contents move for this many seconds, a sixtieth at a time. */
function run(world: Contents, seconds: number, top: Flat, options: { down?: readonly [number, number, number]; spin?: number; open?: boolean } = {}): number {
  let fastest = 0;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    fastest = world.step(1 / 60, cup, top, options.down ?? DOWN, options.spin ?? 0, options.open ?? false);
    world.fall(1 / 60);
  }
  return fastest;
}

const inside = (b: Body) => Math.hypot(b.x, b.z) <= cup.rb + ((cup.rt - cup.rb) * b.y) / cup.h + 1e-6 && b.y >= cup.floor - 1e-6;

describe("the drink in a cup that is tipped (DAN-126)", () => {
  it("measures a cup standing straight exactly", () => {
    const lean = (cup.rt - cup.rb) / cup.h;
    const [a, b] = [cup.rb + lean * cup.floor, cup.rb + lean * 1];
    expect(volumeUnder(cup, level(1))).toBeCloseTo((Math.PI * (b ** 3 - a ** 3)) / (3 * lean), 9);
    expect(volumeUnder(cup, level(0))).toBe(0);
    expect(volumeUnder(cup, level(9))).toBeCloseTo(volumeUnder(cup, level(cup.h)), 9);
  });

  it("finds the level a given amount of drink stands at", () => {
    const amount = volumeUnder(cup, level(1.1));
    expect(levelFor(cup, 0, 1, 0, amount)).toBeCloseTo(1.1, 6);
  });

  it("keeps the same amount of drink under its top however the cup leans", () => {
    const amount = volumeUnder(cup, level(0.9));
    for (const degrees of [1, 5, 20, 45, 65]) {
      const top = leaning(degrees);
      top.d = levelFor(cup, top.nx, top.ny, top.nz, amount);
      expect(volumeUnder(cup, top)).toBeCloseTo(amount, 4);
    }
  });

  it("barely moves the drink's middle when the cup leans a little", () => {
    const amount = volumeUnder(cup, level(0.9));
    const top = leaning(8);
    top.d = levelFor(cup, top.nx, top.ny, top.nz, amount);
    expect(top.d / top.ny).toBeGreaterThan(0.88);
    expect(top.d / top.ny).toBeLessThan(0.92);
  });

  it("holds less the further it is tipped, and pours over the low side of the lip", () => {
    const full = volumeUnder(cup, level(cup.h));
    let last = full;
    for (const degrees of [10, 30, 50, 68]) {
      const top = leaning(degrees);
      top.d = brim(cup, top.nx, top.ny, top.nz);
      const held = volumeUnder(cup, top);
      expect(held).toBeLessThan(last);
      last = held;
    }
    expect(last).toBeGreaterThan(0);
    expect(last).toBeLessThan(full * 0.3);
    // The top's high side is toward +z, so the drink runs out at -z.
    const at = lip(cup, 0, Math.sin(0.5))!;
    expect(at[0]).toBeCloseTo(0, 9);
    expect(at[1]).toBe(cup.h);
    expect(at[2]).toBeCloseTo(-cup.rt, 9);
    expect(lip(cup, 0, 0)).toBeNull();
  });

  it("says where a leaning top meets the cup, bearing by bearing", () => {
    // Level, it meets the side at its own height all the way round.
    expect(sideAt(cup, level(0.9), 1, 0)).toBeCloseTo(0.9, 9);
    expect(sideAt(cup, level(0.9), 0, -1)).toBeCloseTo(0.9, 9);
    // Leaning, it stands higher on one side than the other, and each place it meets the side is on the flat.
    const top = leaning(30, 0.6);
    const lean = (cup.rt - cup.rb) / cup.h;
    for (const [cx, sz] of [[0, 1], [0, -1], [1, 0], [Math.SQRT1_2, Math.SQRT1_2]]) {
      const y = sideAt(cup, top, cx, sz);
      const r = cup.rb + lean * y;
      expect(top.nx * r * cx + top.ny * y + top.nz * r * sz).toBeCloseTo(top.d, 9);
    }
    expect(sideAt(cup, top, 0, -1)).toBeGreaterThan(sideAt(cup, top, 0, 1));
    // Tipped far, the floor is dry on the high side: the top comes down to it short of the side.
    const far = leaning(60, 0.2);
    expect(sideAt(cup, far, 0, 1)).toBeLessThan(cup.floor);
    const r = floorAt(cup, far, 0, 1);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(cup.rb);
    expect(far.ny * cup.floor + far.nz * r).toBeCloseTo(far.d, 9);
    // Where the two meet, they agree.
    const edge = { ...far, d: far.ny * cup.floor + far.nz * (cup.rb + lean * cup.floor) };
    expect(sideAt(cup, edge, 0, 1)).toBeCloseTo(cup.floor, 9);
    expect(floorAt(cup, edge, 0, 1)).toBeCloseTo(cup.rb + lean * cup.floor, 9);
  });
});

describe("what is in the drink (DAN-126)", () => {
  it("lets a pearl sink to the floor and ice float at the top", () => {
    const world = new Contents();
    const pearl = Object.assign(body(0.05, 1.25), { y: 0.8 });
    const ice = Object.assign(body(0.083, 0.82), { x: 0.1, y: 0.3 });
    world.add(pearl);
    world.add(ice);
    run(world, 4, level(1.1));
    expect(pearl.y).toBeCloseTo(cup.floor + 0.05, 2);
    // Ice floats with most of it under the drink and a little above.
    expect(ice.y).toBeGreaterThan(1.1 - 0.083);
    expect(ice.y).toBeLessThan(1.1);
  });

  it("leaves what weighs the same as the drink where it is", () => {
    const world = new Contents();
    const jelly = Object.assign(body(0.035, 1), { x: 0.1, y: 0.6 });
    world.add(jelly);
    run(world, 2, level(1.1));
    expect(jelly.y).toBeCloseTo(0.6, 3);
    expect(jelly.x).toBeCloseTo(0.1, 3);
  });

  it("drops what is above the drink into it", () => {
    const world = new Contents();
    const jelly = Object.assign(body(0.035, 1), { y: 1.2 });
    world.add(jelly);
    run(world, 2, level(0.7));
    expect(jelly.y).toBeLessThan(0.7 - 0.03);
    expect(jelly.y).toBeGreaterThan(cup.floor);
  });

  it("piles pearls on the floor without one inside another", () => {
    const world = new Contents();
    const pearls: Body[] = [];
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4;
      const one = Object.assign(body(0.05, 1.25), { x: Math.cos(a) * 0.15, y: 1.5 + i * 0.12, z: Math.sin(a) * 0.15 });
      pearls.push(one);
      world.add(one);
    }
    run(world, 8, level(1.1));
    for (const one of pearls) {
      expect(inside(one)).toBe(true);
      expect(one.y).toBeLessThan(0.4);
    }
    for (let i = 0; i < pearls.length; i++) {
      for (let j = i + 1; j < pearls.length; j++) {
        const [a, b] = [pearls[i], pearls[j]];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.1 * 0.9);
      }
    }
  });

  it("keeps everything in a cup with its lid on, even tipped", () => {
    const world = new Contents();
    const ice = Object.assign(body(0.083, 0.82), { y: 1 });
    world.add(ice);
    const a = (60 * Math.PI) / 180;
    run(world, 3, leaning(60, 0.5), { down: [0, -Math.cos(a), -Math.sin(a)], open: false });
    expect(ice.out).toBe(false);
    expect(Math.hypot(ice.x, ice.z)).toBeLessThanOrEqual(cup.rt);
  });

  it("lets ice out over the lip of an open cup tipped far enough to pour, and lays it on the ground", () => {
    const world = new Contents();
    const ice = Object.assign(body(0.083, 0.82), { y: 1.1, z: -0.2 });
    world.add(ice);
    const a = (62 * Math.PI) / 180;
    const top = leaning(62);
    top.d = brim(cup, top.nx, top.ny, top.nz);
    const at = lip(cup, top.nx, top.nz)!;
    Object.assign(world.pull, { x: at[0], y: at[1], z: at[2], speed: 2.5 });
    for (let i = 0; i < 240 && !ice.out; i++) world.step(1 / 60, cup, top, [0, -Math.cos(a), -Math.sin(a)], 0, true);
    expect(ice.out).toBe(true);
    expect(world.escaped).toContain(ice);
    // Whoever keeps its place puts it over the ground; from there it falls and lies still.
    Object.assign(ice, { x: 0, y: 0.5, z: 0.9, vx: 0, vy: 0, vz: 0.6 });
    for (let i = 0; i < 180; i++) world.fall(1 / 60);
    expect(ice.y).toBeCloseTo(0.083, 5);
    expect(Math.hypot(ice.vx, ice.vy, ice.vz)).toBe(0);
  });

  it("leaves pearls in a tipped cup: they lie in its low corner", () => {
    const world = new Contents();
    const pearl = Object.assign(body(0.05, 1.25), { y: 0.1 });
    world.add(pearl);
    const a = (62 * Math.PI) / 180;
    const top = leaning(62);
    top.d = brim(cup, top.nx, top.ny, top.nz);
    run(world, 3, top, { down: [0, -Math.cos(a), -Math.sin(a)], open: true });
    expect(pearl.out).toBe(false);
    expect(pearl.z).toBeLessThan(-0.15);
    expect(pearl.y).toBeLessThan(0.2);
  });

  it("leaves the drink behind when the cup is spun, then carries it round, then lets it settle", () => {
    const world = new Contents();
    const ice = Object.assign(body(0.083, 0.82), { x: 0.2, y: 1.05 });
    world.add(ice);
    const top = level(1.1);
    run(world, 0.5, top);
    const before = Math.atan2(ice.z, ice.x);
    // The cup is spun: seen from the cup, what floats in it goes the other way.
    world.step(1 / 60, cup, top, DOWN, 6, false);
    expect(world.swirl).toBeLessThan(-5);
    run(world, 0.3, top, { spin: 6 });
    const after = Math.atan2(ice.z, ice.x);
    expect(after).not.toBeCloseTo(before, 1);
    // Kept spinning, the drink takes up the cup's turning.
    run(world, 6, top, { spin: 6 });
    expect(Math.abs(world.swirl)).toBeLessThan(0.05);
  });

  it("can tell a pile that has settled from one that is still moving, though a pile is never quite still", () => {
    const world = new Contents();
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4;
      world.add(Object.assign(body(0.05, 1.25), { x: Math.cos(a) * 0.15, y: 1.3 + i * 0.1, z: Math.sin(a) * 0.15 }));
    }
    world.moved();
    run(world, 0.5, level(1.1));
    expect(world.moved()).toBeGreaterThan(0.1);
    run(world, 8, level(1.1));
    world.moved();
    run(world, 0.5, level(1.1));
    expect(world.moved()).toBeLessThan(0.004);
    // One more thing in the cup: nothing is known of where it was, so nothing is said to be settled.
    world.add(body(0.05, 1.25));
    expect(world.moved()).toBe(Infinity);
  });

  it("does not move what is held", () => {
    const world = new Contents();
    const waiting = Object.assign(body(0.05, 1.25), { y: 1.8, held: true });
    world.add(waiting);
    run(world, 1, level(1.1));
    expect(waiting.y).toBe(1.8);
    world.remove(waiting);
    expect(world.bodies).toHaveLength(0);
  });
});

describe("a cup tipped right over (DAN-127)", () => {
  /** Which way things fall in a cup tipped by this many degrees, its mouth toward -z. */
  const tipped = (degrees: number): [number, number, number] => {
    const a = (degrees * Math.PI) / 180;
    return [0, -Math.cos(a), -Math.sin(a)];
  };
  /** A drink that has run out: its top lies under everything. */
  const dry = (): Flat => ({ ...leaning(77), d: -2 });
  const filled = (): { world: Contents; all: Body[] } => {
    const world = new Contents();
    const all: Body[] = [];
    for (let i = 0; i < 14; i++) all.push(Object.assign(body(0.05, 1.25), { x: 0.1 * Math.cos(i * 2.4), y: 0.1 + 0.03 * i, z: 0.1 * Math.sin(i * 2.4) }));
    for (let i = 0; i < 4; i++) all.push(Object.assign(body(0.083, 0.82), { x: 0.12 * Math.cos(i * 1.6), y: 0.8 + 0.1 * i, z: 0.12 * Math.sin(i * 1.6) }));
    for (const one of all) world.add(one);
    return { world, all };
  };

  it("knows when a cup keeps nothing: once its lowest side slopes down to its mouth", () => {
    const up = (degrees: number) => Math.cos((degrees * Math.PI) / 180);
    expect(empties(cup, up(0))).toBe(false);
    expect(empties(cup, up(69))).toBe(false);
    expect(empties(cup, up(80))).toBe(false);
    expect(empties(cup, up(86))).toBe(true);
    expect(empties(cup, up(90))).toBe(true);
    expect(empties(cup, up(115))).toBe(true);
  });

  it("lets everything slide out of an open cup held mouth down: pearls as well as ice", () => {
    const { world, all } = filled();
    const down = tipped(112);
    let left = 0;
    for (let i = 0; i < 300; i++) {
      world.step(1 / 60, cup, dry(), down, 0, true);
      left += world.escaped.length;
      world.escaped.length = 0;
    }
    expect(all.every((one) => one.out)).toBe(true);
    expect(left).toBe(all.length);
  });

  it("slides them out, and does not shoot them out: they rub against the cup as they go", () => {
    const { world, all } = filled();
    const down = tipped(112);
    let quickest = 0;
    for (let i = 0; i < 300; i++) {
      world.step(1 / 60, cup, dry(), down, 0, true);
      for (const one of world.escaped) quickest = Math.max(quickest, Math.hypot(one.vx, one.vy, one.vz));
      world.escaped.length = 0;
    }
    expect(all.every((one) => one.out)).toBe(true);
    // Left to slide freely down the length of the cup they would leave it at 9 or more.
    expect(quickest).toBeLessThan(6);
  });

  it("still keeps pearls in an open cup that is only tipped far, not over", () => {
    const { world, all } = filled();
    run(world, 4, dry(), { down: tipped(70), open: true });
    expect(all.filter((one) => one.r === 0.05).every((one) => !one.out)).toBe(true);
  });

  it("keeps everything in a cup that is not open, even held mouth down", () => {
    const { world, all } = filled();
    run(world, 4, dry(), { down: tipped(112), open: false });
    expect(all.every((one) => !one.out)).toBe(true);
    // At the rim, give or take what the pile pressing on them pushes them.
    expect(all.every((one) => one.y <= cup.h - one.r + 0.01)).toBe(true);
    expect(all.every(inside)).toBe(true);
  });

  it("lays what falls out beside what is there already, not in it, and it comes to rest", () => {
    const world = new Contents();
    const all: Body[] = [];
    for (let i = 0; i < 16; i++) all.push(Object.assign(body(i % 4 === 0 ? 0.083 : 0.05, 1.25), { x: 0.9 + 0.01 * (i % 3), y: 0.3 + 0.12 * i, z: 0.2 - 0.01 * (i % 2), vx: 0.4, out: true }));
    for (const one of all) world.add(one);
    let fastest = Infinity;
    for (let i = 0; i < 360; i++) fastest = world.fall(1 / 60);
    for (const one of all) expect(one.y).toBeGreaterThanOrEqual(one.r - 1e-6);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i], all[j]];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(a.r + b.r - 0.004);
      }
    }
    // Nothing is left standing on anything else, and nothing is still going anywhere.
    expect(all.every((one) => one.y < one.r + 0.01)).toBe(true);
    expect(fastest).toBeLessThan(0.05);
  });

  it("does nothing to the ground when nothing has left the cup", () => {
    const { world } = filled();
    expect(world.fall(1 / 60)).toBe(0);
  });
});
