import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type CanvasTexture,
  type Material,
  type MeshPhysicalMaterial,
  type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { DrinkVisualState, ToppingKind } from "@/lib/drink-visuals";
import { CUP_SIZES, FLOOR, seeded, STRAW_ABOVE, type CupDims } from "./dims";
import { arrival, Moving, opening, travel } from "./ease";
import { cupFacts, drink, frothBubbles, glass, ice, inDrink, sliceFace, sliceFrom, softDisc, thickness, waterBeads, type Stuff } from "./materials";
import { body, brim, Contents, empties, floorAt, levelFor, lip, sideAt, volumeUnder, type Body, type Cone, type Flat } from "./physics";
import { Spill } from "./spill";
import { cupTextures, texturesNow, type CupTextures } from "./textures";

/**
 * The cup, in 3D (DAN-120, DAN-126): a clear cup, the drink in it with its
 * colours, its syrup and its foam, the ice, whatever is in the drink, and
 * the lid and straw. It is given a look and draws it; given another, it
 * moves to it: the cup grows, the ice drops in, the pearls settle. Nothing
 * here knows about the page: a stage or the picture maker holds it and
 * draws it. What each thing is made of, to the eye, is in `materials`; the
 * pictures it is dressed in, once they have been fetched, are in `textures`.
 *
 * What is in the cup behaves as it would (DAN-126): ice floats and pearls
 * sink, a cup that is spun carries its drink round, and one that is tipped
 * keeps its drink level until it runs over the lip. How that is worked out
 * is in `physics`; what leaves the cup is drawn by `spill`. None of it runs
 * until something moves the cup, and it stops when everything has come to
 * rest: a still picture is the cup as it was arranged.
 */
const SEGMENTS = 72;
/** Between the cup's side and the drink. */
const WALL_GAP = 0.008;
/** Where things in the drink press against the side: a little past the drink's own edge, so they show there. */
const INSIDE = 0.006;
/** How far up the cup's side the drink climbs where it meets it. */
const CLIMB = 0.012;
/** The drink's outline: across the floor, round its corner, up the side, and back across the top. */
const DRINK_ROWS = 2 + 4 + 41 + 6;

/**
 * Which way the cup tips, round from straight at the eye: toward the eye
 * and to its right, so that what pours out is seen from its side and the
 * inside of the cup is seen as well.
 */
const TIPS = 0.87;
/** The line it tips about, as the ground sees it. */
const TIPS_ABOUT = new Vector3(Math.cos(TIPS), 0, -Math.sin(TIPS));
/** How far a cup tipped right over is drawn back from the way it tips: what pours from it then lands nearer the middle of the picture. */
const DRAWN_BACK = 0.42;
/** How much of the cup's tipping the drink's top goes with at first, before it swings back to level. */
const CARRIED = 0.7;
/** How fast the drink's top swings, and how soon the swinging dies away. */
const SWING = 14;
const DYING = 0.25;
/** How long the drink over the lip takes to run out, and how long the last of it takes from a cup tipped right over (DAN-127). */
const RUN_OUT = 0.09;
const RUNS_DRY = 0.1;
/** Past this much of straight down along its axis, the cup is upended: the last of the drink does not run, it is gone (DAN-127). */
const UPENDED = 0.12;
/** Tipped as far as its side, the cup is held this far clear of the ground: what slides out of it lands under its lip. */
const HELD_CLEAR = 0.26;
/** However much fell out, all of it has started to drop back in within this long, in thousandths of a second (DAN-127). */
const BACK_WITHIN = 900;
/** However the cup is held, its drink is never drawn lying past this: the cup's own measure of straight up. */
const STEEPEST = 0.22;
/** How long everything must be at rest before the cup stops working it out, and how little anything may have moved in that time. */
const CALM = 0.5;
const STILL = 0.004;

const TAU = Math.PI * 2;

function smooth(a: number, b: number, x: number): number {
  if (a === b) return x < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A drink's top that leans: the flat it lies in, the cup it is in, the
 * height its outline was drawn to, and which rows of the outline are its
 * top (2) and the rim of its top (3).
 */
type Leaning = Flat & { cup: Cone; level: number; rows: ArrayLike<number> };

/** A shape turned on the cup's axis from an outline, whose outline can change without the shape being rebuilt. */
class Turned {
  readonly geometry = new BufferGeometry();
  readonly rows: number;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  readonly colors: Float32Array | null;
  /** For a drink: at each point, whether it is the drink's top, and how much foam is there. */
  readonly parts: Float32Array | null;
  private static cos: Float32Array | null = null;
  private static sin: Float32Array | null = null;
  /** For a top that leans, bearing by bearing: how far out it ends, how much of its height the side keeps, and how the top slopes. */
  private static readonly edge = new Float32Array(SEGMENTS + 1);
  private static readonly scale = new Float32Array(SEGMENTS + 1);
  private static readonly across = new Float32Array(SEGMENTS + 1);

  constructor(rows: number, coloured = false) {
    this.rows = rows;
    const count = rows * (SEGMENTS + 1);
    this.positions = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.colors = coloured ? new Float32Array(count * 4) : null;
    this.parts = coloured ? new Float32Array(count * 2) : null;
    // How far round the cup each point is, from 0 to 1: a pattern laid round the cup follows it.
    const around = new Float32Array(count);
    for (let i = 0; i < rows; i++) for (let j = 0; j <= SEGMENTS; j++) around[i * (SEGMENTS + 1) + j] = j / SEGMENTS;
    const index: number[] = [];
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < SEGMENTS; j++) {
        const a = i * (SEGMENTS + 1) + j;
        const b = a + SEGMENTS + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.geometry.setIndex(index);
    this.geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute("normal", new BufferAttribute(this.normals, 3));
    this.geometry.setAttribute("around", new BufferAttribute(around, 1));
    if (this.colors) this.geometry.setAttribute("color", new BufferAttribute(this.colors, 4));
    if (this.parts) this.geometry.setAttribute("part", new BufferAttribute(this.parts, 2));
    if (!Turned.cos) {
      Turned.cos = new Float32Array(SEGMENTS + 1);
      Turned.sin = new Float32Array(SEGMENTS + 1);
      for (let j = 0; j <= SEGMENTS; j++) {
        Turned.cos[j] = Math.cos((j / SEGMENTS) * TAU);
        Turned.sin[j] = Math.sin((j / SEGMENTS) * TAU);
      }
    }
  }

  /**
   * The outline as radius and height, row by row, going up the outside: faces then look outward.
   *
   * A drink whose top leans is given that top too. Its outline is the one
   * it has standing straight; here each bearing round the cup is drawn
   * to where the top meets the side on that bearing. The side keeps its
   * rows, closer or further apart; where the top comes down to the floor
   * short of the side, they lie on the floor; and the top runs from there
   * to the cup's axis, flat.
   */
  shape(outline: ArrayLike<number>, top?: Leaning): void {
    const [cos, sin] = [Turned.cos!, Turned.sin!];
    const [edge, scale, across] = [Turned.edge, Turned.scale, Turned.across];
    if (top) {
      for (let j = 0; j <= SEGMENTS; j++) {
        const side = sideAt(top.cup, top, cos[j], sin[j]);
        const wet = side > top.cup.floor + 1e-4;
        across[j] = top.nx * cos[j] + top.nz * sin[j];
        scale[j] = wet ? (side - top.cup.floor) / (top.level - top.cup.floor) : 0;
        edge[j] = wet ? top.cup.rb + ((top.cup.rt - top.cup.rb) * side) / top.cup.h : floorAt(top.cup, top, cos[j], sin[j]);
      }
    }
    const lean = top ? (top.cup.rt - top.cup.rb) / top.cup.h : 0;
    const floor = top ? top.cup.floor : 0;
    const wide = top ? top.cup.rb + lean * top.level : 1;
    for (let i = 0; i < this.rows; i++) {
      const [before, after] = [Math.max(0, i - 1), Math.min(this.rows - 1, i + 1)];
      let tx = outline[after * 2] - outline[before * 2];
      let ty = outline[after * 2 + 1] - outline[before * 2 + 1];
      const length = Math.hypot(tx, ty) || 1;
      tx /= length;
      ty /= length;
      const [r, y] = [outline[i * 2], outline[i * 2 + 1]];
      const kind = top ? top.rows[i] : 0;
      for (let j = 0; j <= SEGMENTS; j++) {
        const at = (i * (SEGMENTS + 1) + j) * 3;
        let [pr, py] = [r, y];
        if (top && kind > 1.5) {
          // The top and its rim: on the flat, as far out as they were of the way to the side.
          pr = (r / wide) * edge[j];
          // Never under the floor: of a drink that has all but run out, what is short of the side lies on it.
          py = Math.max(floor, (top.d - across[j] * pr) / top.ny + (y - top.level) * Math.min(1, scale[j]));
        } else if (top) {
          py = floor + (y - floor) * scale[j];
          pr = r + lean * (py - y);
          if (scale[j] === 0) pr = Math.min(pr, edge[j]);
        }
        this.positions[at] = pr * cos[j];
        this.positions[at + 1] = py;
        this.positions[at + 2] = pr * sin[j];
        if (top && kind > 1.5 && kind < 2.5) {
          this.normals[at] = top.nx;
          this.normals[at + 1] = top.ny;
          this.normals[at + 2] = top.nz;
        } else {
          this.normals[at] = ty * cos[j];
          this.normals[at + 1] = -tx;
          this.normals[at + 2] = ty * sin[j];
        }
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }

  colour(): void {
    this.geometry.attributes.color.needsUpdate = true;
    this.geometry.attributes.part.needsUpdate = true;
  }
}

/**
 * Where a piece is arranged to be, how it is turned and how big it is. `r`
 * is its size for knocking against things; `tint` makes it a little lighter
 * or darker than its neighbours.
 */
type Pose = { p: [number, number, number]; q: Quaternion; s: [number, number, number]; r: number; tint?: number };

type Piece = {
  /** Where it is, and how it moves. */
  body: Body;
  /** How it is turned: as the cup sees it, or, once it lies out of the cup, as the ground does. */
  q: Quaternion;
  s: Vector3;
  tint: number;
  /** Where it was arranged to be, and how it was turned there. */
  home: Vector3;
  rest: Quaternion;
  /** When it is let go into the cup, if it has not been yet. Until then it is not seen. */
  due: number | null;
  /** On its way out of the cup for good, lifted away. */
  leaving: { from: Vector3; to: Vector3; start: number } | null;
  /** Out of the cup, and turned as the ground sees it. */
  lying: boolean;
};

/** How a piece turns as it moves: not so that it shows, rolling over, or keeping its face to the side of the cup. */
type Turns = "no" | "tumbles" | "faces";

const matrix = new Matrix4();
const shade = new Color();
const at = new Vector3();
const turn = new Quaternion();
const axis = new Vector3();
const NOTHING = new Vector3(0, 0, 0);
const ONE = new Vector3(1, 1, 1);
const UP = new Vector3(0, 1, 0);
const ALONG = new Vector3(1, 0, 0);
/** How long a piece is in being lifted away. */
const LIFTED = 420;
/** How much room a slice of fruit needs above and below its middle. */
const SLICE_ROOM = 0.145;

/**
 * Many of one thing in the drink: pearls, cubes of ice. Each is arranged
 * in a place. In a still picture that is where it is. In a live cup it is
 * let go above the cup's mouth and finds its own place, and from then on
 * it is wherever the drink and the cup have taken it.
 */
class Pieces {
  readonly mesh: InstancedMesh;
  private pieces: Piece[] = [];
  private readonly capacity: number;
  private readonly world: Contents;
  private readonly heavy: number;
  private readonly turns: Turns;
  private above = 0;

  constructor(geometry: BufferGeometry, material: Material, capacity: number, order: number, world: Contents, heavy: number, turns: Turns) {
    this.capacity = capacity;
    this.world = world;
    this.heavy = heavy;
    this.turns = turns;
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  get empty(): boolean {
    return this.pieces.length === 0;
  }

  /**
   * Arranges the pieces. With `animate`, a new one is let go above the cup
   * and drops in, one that is there already is left where the drink has
   * taken it, and one with no place any more is lifted away. Without, each
   * is put where it is arranged to be. True when something was set moving.
   */
  place(poses: Pose[], above: number, now: number, animate: boolean, delay = 0): boolean {
    this.above = above;
    const staying = this.pieces.filter((piece) => !piece.leaving);
    const leaving = animate ? this.pieces.filter((piece) => piece.leaving) : [];
    if (!animate) for (const piece of this.pieces) if (piece.leaving) this.world.remove(piece.body);
    const next: Piece[] = [];
    let stirred = false;
    poses.slice(0, this.capacity).forEach((pose, i) => {
      let piece = staying[i];
      if (piece) {
        piece.home.set(...pose.p);
        piece.rest.copy(pose.q);
        piece.s.set(...pose.s);
        piece.tint = pose.tint ?? 1;
        piece.body.r = pose.r;
      } else {
        piece = { body: body(pose.r, this.heavy), q: pose.q.clone(), s: new Vector3(...pose.s), tint: pose.tint ?? 1, home: new Vector3(...pose.p), rest: pose.q.clone(), due: null, leaving: null, lying: false };
        this.world.add(piece.body);
        if (animate) {
          this.lift(piece, i);
          // They follow one another in.
          piece.due = now + delay + Math.min(i * 12, 600);
          stirred = true;
        }
      }
      if (!animate) this.put(piece);
      next.push(piece);
    });
    staying.slice(poses.length).forEach((piece, i) => {
      const b = piece.body;
      if (!animate || piece.due !== null || b.out) {
        this.world.remove(b);
        return;
      }
      b.held = true;
      piece.leaving = { from: new Vector3(b.x, b.y, b.z), to: new Vector3(b.x * 0.55, above + 0.3, b.z * 0.55), start: now + Math.min(i * 8, 160) };
      leaving.push(piece);
      stirred = true;
    });
    const all = [...next, ...leaving];
    for (const piece of all.slice(this.capacity)) this.world.remove(piece.body);
    this.pieces = all.slice(0, this.capacity);
    return stirred;
  }

  /** Where it is arranged to be, and still. */
  private put(piece: Piece): void {
    Object.assign(piece.body, { x: piece.home.x, y: piece.home.y, z: piece.home.z, vx: 0, vy: 0, vz: 0, out: false, held: false });
    piece.q.copy(piece.rest);
    piece.due = null;
    piece.lying = false;
  }

  /** Above the cup's mouth, over its place, held until it is let go. */
  private lift(piece: Piece, i: number): void {
    Object.assign(piece.body, { x: piece.home.x * 0.9, y: this.above + 0.12 + (i % 7) * 0.045, z: piece.home.z * 0.9, vx: 0, vy: 0, vz: 0, out: false, held: true });
    piece.q.copy(piece.rest);
    piece.lying = false;
  }

  /** Whatever has left the cup is brought back, to drop in again from above. The answer is how many. */
  take(now: number): number {
    const back = this.pieces.filter((piece) => piece.body.out && !piece.leaving);
    // They follow one another in. However many they are, the last is not long after the first.
    const apart = Math.min(45, BACK_WITHIN / Math.max(1, back.length));
    back.forEach((piece, i) => {
      this.lift(piece, i);
      piece.due = now + 560 + i * apart;
    });
    return back.length;
  }

  /** Lets go what is due, and lifts away what is leaving. True while any is waiting or on its way. */
  step(now: number): boolean {
    let busy = false;
    this.pieces = this.pieces.filter((piece) => {
      const b = piece.body;
      if (piece.due !== null) {
        busy = true;
        if (now >= piece.due) {
          piece.due = null;
          b.held = false;
          b.vy = -1.5;
        }
        return true;
      }
      if (!piece.leaving) return true;
      const t = (now - piece.leaving.start) / LIFTED;
      if (t >= 1) {
        this.world.remove(b);
        return false;
      }
      busy = true;
      at.lerpVectors(piece.leaving.from, piece.leaving.to, t <= 0 ? 0 : opening(t));
      [b.x, b.y, b.z] = [at.x, at.y, at.z];
      return true;
    });
    return busy;
  }

  /**
   * Turns each piece as it moves: a cube rolls over as it goes, a slice of
   * fruit keeps its face to the side of the cup and stays under the drink.
   * One that has just left the cup is from now on turned as the ground
   * sees it (`out` is from the cup's turning to the ground's). In a cup
   * that keeps nothing (`loose`) a slice is held under no drink.
   */
  turn(dt: number, top: Flat, floor: number, out: Quaternion, loose: boolean): void {
    for (const piece of this.pieces) {
      const b = piece.body;
      if (b.out && !piece.lying) {
        piece.q.premultiply(out);
        piece.lying = true;
      }
      if (b.held) continue;
      if (this.turns === "faces" && !b.out) {
        piece.q.setFromAxisAngle(UP, Math.atan2(piece.home.z, piece.home.x) - Math.atan2(b.z, b.x)).multiply(piece.rest);
        // A cup that keeps nothing has no drink to hold it under: it slides out with the rest.
        if (loose) continue;
        const high = (top.d - top.nx * b.x - top.nz * b.z) / top.ny - SLICE_ROOM;
        const low = floor + SLICE_ROOM;
        const y = high < low ? Math.max(floor + b.r, (high + low) / 2) : Math.min(high, Math.max(low, b.y));
        if (y !== b.y) [b.y, b.vy] = [y, 0];
      } else if (this.turns === "tumbles") {
        const speed = Math.hypot(b.vx, b.vy, b.vz);
        if (speed < 0.25) continue;
        // Each rolls its own way: the way it was turned to begin with.
        axis.set(piece.rest.x, piece.rest.y, piece.rest.z);
        if (axis.lengthSq() < 1e-6) axis.copy(ALONG);
        piece.q.premultiply(turn.setFromAxisAngle(axis.normalize(), Math.min(10, speed / (3 * b.r)) * dt));
      }
    }
  }

  /** Puts each piece where it is. What lies out of the cup is placed from the ground (`into` and `turnIn` are from the ground to the cup). */
  draw(into: Matrix4, turnIn: Quaternion): void {
    this.pieces.forEach((piece, i) => {
      const b = piece.body;
      at.set(b.x, b.y, b.z);
      turn.copy(piece.q);
      if (b.out) {
        at.applyMatrix4(into);
        turn.premultiply(turnIn);
      }
      matrix.compose(at, turn, piece.due === null ? piece.s : NOTHING);
      this.mesh.setMatrixAt(i, matrix);
      this.mesh.setColorAt(i, shade.setScalar(piece.tint));
    });
    this.mesh.count = this.pieces.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Lets go of every piece: the cup is done with. */
  clear(): void {
    for (const piece of this.pieces) this.world.remove(piece.body);
    this.pieces = [];
  }
}

/**
 * How each thing in a drink is made: its shape, and how it catches the
 * light. `coat` is a wet shine over it, `glow` the light that comes through
 * its edges, `vary` how much one differs from the next. `heavy` is its
 * weight against the drink's: over 1 it sinks, at 1 it hangs where it is.
 */
const SHAPES: Record<ToppingKind, { r: number; rows: number; rough: number; heavy: number; turns: Turns; opacity?: number; coat?: number; glow?: number; vary?: number }> = {
  pearl: { r: 0.055, rows: 2, rough: 0.24, heavy: 1.25, turns: "no", coat: 1, glow: 0.5, vary: 0.3 },
  bean: { r: 0.03, rows: 2, rough: 0.6, heavy: 1.2, turns: "tumbles", vary: 0.3 },
  cube: { r: 0.04, rows: 2, rough: 0.2, heavy: 1.15, turns: "tumbles", coat: 0.7, glow: 0.5 },
  pudding: { r: 0.056, rows: 1.2, rough: 0.32, heavy: 1.12, turns: "tumbles", coat: 0.4, vary: 0.08 },
  popping: { r: 0.04, rows: 2, rough: 0.1, heavy: 1.1, turns: "no", opacity: 0.9, coat: 1, glow: 0.9, vary: 0.12 },
  generic: { r: 0.04, rows: 2, rough: 0.4, heavy: 1.15, turns: "no", vary: 0.15 },
  jelly: { r: 0.03, rows: 0, rough: 0.12, heavy: 1, turns: "tumbles", opacity: 0.7, coat: 0.8, glow: 0.4 },
  sago: { r: 0.017, rows: 0, rough: 0.25, heavy: 1, turns: "no", opacity: 0.9, coat: 0.6, glow: 0.5 },
  slice: { r: 0.135, rows: 0, rough: 0.45, heavy: 1, turns: "faces", coat: 0.5, glow: 0.35 },
};
/** Ice against the drink it floats in. */
const ICE_HEAVY = 0.82;

const SINKS: ToppingKind[] = ["pearl", "bean", "cube", "pudding", "popping", "generic"];

type Topped = { pieces: Pieces; material: MeshPhysicalMaterial; kind: ToppingKind; hex: string };

export class CupModel {
  /** Everything, with the middle of the cup's base at the origin. */
  readonly root = new Group();

  private readonly h = new Moving(CUP_SIZES.regular.h);
  private readonly rt = new Moving(CUP_SIZES.regular.rt);
  private readonly rb = new Moving(CUP_SIZES.regular.rb);
  private readonly fill = new Moving(0.9);
  private readonly split = new Moving(0.5);
  private readonly soft = new Moving(1);
  /** How quickly the drink hides what is in it. */
  private readonly thick = new Moving(55);
  /** How much water has gathered on the cup. */
  private readonly wet = new Moving(0);
  private readonly sugar = new Moving(1);
  private readonly foam = new Moving(0);
  private readonly streak = new Moving(0);
  private readonly sealed = new Moving(1);
  /** How much of the drink is still in the cup: less once some has been tipped out. */
  private readonly kept = new Moving(1);
  private readonly tones: Record<"top" | "bottom" | "streak" | "foam" | "accent", [Moving, Moving, Moving]>;

  private readonly shell = new Turned(25);
  private readonly drink = new Turned(DRINK_ROWS, true);
  private readonly lid = new Turned(9);
  private readonly shellOutline = new Float32Array(25 * 2);
  private readonly drinkOutline = new Float32Array(DRINK_ROWS * 2);
  private readonly lidOutline = new Float32Array(9 * 2);
  /** How far up the drink each row of it is, from 0 to 1; 2 for the top, and 3 for the top's rim, where it climbs the side. */
  private readonly drinkRows = new Float32Array(DRINK_ROWS);

  /** What every surface is told of the cup and the drink: see `materials`. */
  private readonly facts = cupFacts();
  /** Water on the cup and bubbles in foam, worked out: what is worn until the photographed ones have been fetched. */
  private readonly beads = waterBeads();
  private readonly froth = frothBubbles();
  /** The pictures the cup is dressed in, once they are there. They are every cup's: not this one's to throw away. */
  private dress: CupTextures | null = null;
  /** Told when the cup has been dressed after it was made: it needs drawing again. */
  onDressed: (() => void) | null = null;
  private disposed = false;
  private readonly shellBack = glass(this.facts, { opacity: 0.03, roughness: 0.1, side: BackSide, shine: 0.5, edge: 0.3 });
  private readonly shellFront = glass(this.facts, { opacity: 0.045, roughness: 0.045, side: FrontSide, shine: 1.2, edge: 0.6, beads: true });
  private readonly lidGlass = glass(this.facts, { opacity: 0.05, roughness: 0.05, side: DoubleSide, shine: 1.4, edge: 0.42 });
  private readonly iceGlass = ice(this.facts);
  private readonly drinkPaint = drink(this.facts);
  private readonly strawPaint = inDrink(this.facts, { color: "#ffffff", roughness: 0.3, coat: 0.6, opacity: 1 });
  private readonly strawMouth = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 });
  private readonly shadowPaint: MeshBasicMaterial;
  private readonly footPaint: MeshBasicMaterial;
  private readonly glowPaint: MeshBasicMaterial;

  /** What is tipped when the cup is: the cup, its drink and what is in it. */
  private readonly body = new Group();
  /** What is not: the ground, which does not turn with the cup either. */
  private readonly ground = new Group();
  private readonly spill = new Spill();
  private readonly world = new Contents();

  private readonly drinkMesh: Mesh;
  private readonly lidMesh: Mesh;
  private readonly straw = new Group();
  private readonly shadow: Mesh;
  /** The dark where the cup's foot meets the ground. */
  private readonly foot: Mesh;
  private readonly glow: Mesh;
  private readonly ice: Pieces;
  private readonly toppings = new Map<string, Topped>();
  private readonly gone: Topped[] = [];

  private readonly ball = new SphereGeometry(1, 18, 14);
  private readonly block = new RoundedBoxGeometry(2, 2, 2, 3, 0.36);
  private readonly round = new CylinderGeometry(1, 1, 0.16, 48);
  private readonly disc = softDisc();
  /** The face of a slice of fruit, by the fruit's colour. */
  private readonly sliceMaps = new Map<string, CanvasTexture>();

  private look: DrinkVisualState | null = null;
  private dirty = true;
  private wasMoving = false;
  private readonly streaks: { at: number; wide: number; long: number }[];

  /** How the cup is held: how far a finger has turned it, how far it is tipped toward the eye, and whether it can spill. */
  private turned = 0;
  private turnedWas = 0;
  private tip = 0;
  private tipWas = 0;
  private open = false;
  /** Which way the drink's top faces, as the ground sees it: up, but for a while after the cup is tipped; and how it is swinging. */
  private readonly facing = new Vector3(0, 1, 0);
  private readonly swing = new Vector3();
  /** The drink's top as the cup sees it. */
  private readonly flat: Flat = { nx: 0, ny: 1, nz: 0, d: FLOOR };
  private leant = false;
  /** How fast the drink is leaving the cup. */
  private pouring = 0;
  /** Tipped right over with its lid off: the cup keeps nothing (DAN-127). */
  private emptying = false;
  /** Whether what is in the cup is being worked out, when it last was, and how long all of it has been at rest. */
  private awake = false;
  private last = 0;
  private calm = 0;
  /** From the cup's own space to the ground's, and back. */
  private readonly outOf = new Matrix4();
  private readonly into = new Matrix4();
  private readonly turnOut = new Quaternion();
  private readonly turnIn = new Quaternion();

  constructor() {
    const tone = () => [new Moving(1), new Moving(1), new Moving(1)] as [Moving, Moving, Moving];
    this.tones = { top: tone(), bottom: tone(), streak: tone(), foam: tone(), accent: tone() };

    const random = seeded("streaks");
    this.streaks = Array.from({ length: 9 }, (_, i) => ({ at: (i / 9) * TAU + random() * 0.5, wide: 0.07 + random() * 0.1, long: 0.45 + random() * 0.5 }));

    this.facts.uBeads.value = this.beads;
    this.facts.uFroth.value = this.froth;

    this.shadowPaint = new MeshBasicMaterial({ map: this.disc, color: 0x1b1206, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
    this.footPaint = new MeshBasicMaterial({ map: this.disc, color: 0x120b04, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false });
    this.glowPaint = new MeshBasicMaterial({ map: this.disc, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
    const ground = new PlaneGeometry(1, 1);
    ground.rotateX(-Math.PI / 2);
    this.shadow = new Mesh(ground, this.shadowPaint);
    this.shadow.renderOrder = 1;
    this.foot = new Mesh(ground, this.footPaint);
    this.foot.renderOrder = 2;
    this.glow = new Mesh(ground, this.glowPaint);
    this.glow.renderOrder = 3;
    this.shadow.position.y = 0.001;
    this.foot.position.y = 0.0015;
    this.glow.position.y = 0.002;

    // Drawn from the back of the cup to the front: the far side, the drink, what is in it, the near side, the lid.
    const back = new Mesh(this.shell.geometry, this.shellBack);
    back.renderOrder = 4;
    // Each time the cup is drawn, every surface is told where it is seen from.
    back.onBeforeRender = (_renderer, _scene, camera) => {
      this.facts.uToCup.value.copy(this.body.matrixWorld).invert();
      this.facts.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.facts.uToCup.value);
    };
    this.drinkMesh = new Mesh(this.drink.geometry, this.drinkPaint);
    this.drinkMesh.renderOrder = 5;
    const front = new Mesh(this.shell.geometry, this.shellFront);
    front.renderOrder = 20;
    this.lidMesh = new Mesh(this.lid.geometry, this.lidGlass);
    this.lidMesh.renderOrder = 22;

    const tube = new Mesh(new CylinderGeometry(0.056, 0.056, 1, 24, 1, true), this.strawPaint);
    tube.position.y = 0.5;
    const mouth = new Mesh(new CylinderGeometry(0.05, 0.05, 0.004, 24), this.strawMouth);
    mouth.position.y = 1;
    this.strawPaint.side = DoubleSide;
    tube.renderOrder = mouth.renderOrder = 11;
    this.straw.add(tube, mouth);

    this.ice = new Pieces(new RoundedBoxGeometry(0.165, 0.165, 0.165, 4, 0.03), this.iceGlass, 16, 12, this.world, ICE_HEAVY, "tumbles");

    for (const mesh of [back, front, this.drinkMesh, this.lidMesh]) mesh.frustumCulled = false;
    this.body.add(back, this.drinkMesh, this.straw, this.ice.mesh, front, this.lidMesh);
    this.ground.add(this.spill.group);
    this.root.add(this.shadow, this.foot, this.glow, this.ground, this.body);

    const now = texturesNow();
    if (now) this.wear(now);
    else {
      void cupTextures().then((made) => {
        if (!made || this.disposed) return;
        this.wear(made);
        this.onDressed?.();
      });
    }
  }

  /** Dresses the cup in the fetched pictures, in place of what was worked out. */
  private wear(dress: CupTextures): void {
    this.dress = dress;
    this.facts.uBeads.value = dress.beads;
    this.facts.uFroth.value = dress.froth;
    this.facts.uIce.value = dress.ice;
    this.facts.uSyrup.value = dress.syrup;
    this.facts.uReal.value = 1;
    for (const map of this.sliceMaps.values()) map.dispose();
    this.sliceMaps.clear();
    for (const topped of [...this.toppings.values(), ...this.gone]) {
      const map = this.mapFor(topped.kind, topped.hex);
      if (!map) continue;
      topped.material.map = map;
      if (topped.kind === "slice") topped.material.emissiveMap = map;
      topped.material.needsUpdate = true;
    }
    // The syrup is no longer painted with the drink.
    this.dirty = true;
  }

  /** The picture laid on a thing in the drink, for those that have one: a slice of fruit its face, a pudding its pores. */
  private mapFor(kind: ToppingKind, hex: string): Texture | null {
    if (kind === "pudding") return this.dress?.pudding ?? null;
    if (kind !== "slice") return null;
    if (!this.sliceMaps.has(hex)) this.sliceMaps.set(hex, this.dress ? sliceFrom(this.dress.slice, hex) : sliceFace(hex));
    return this.sliceMaps.get(hex)!;
  }

  /** The height the cup is heading for, and its width at the rim. */
  get dims(): CupDims {
    return { h: this.h.target, rt: this.rt.target, rb: this.rb.target };
  }

  /**
   * Draws this look from now on. With `animate`, it moves there: the cup
   * grows, ice and toppings drop in. `accent` is the shop's colour, for the
   * straw.
   */
  set(look: DrinkVisualState, options: { now: number; animate: boolean; accent?: string }): void {
    const { now, animate } = options;
    const first = this.look === null;
    const dur = animate && !first ? 520 : 0;
    const dims = CUP_SIZES[look.size];
    this.h.go(dims.h, now, dur, travel);
    this.rt.go(dims.rt, now, dur, travel);
    this.rb.go(dims.rb, now, dur, travel);
    this.fill.go(look.fill, now, animate && !first ? 900 : 0, opening);
    this.split.go(look.liquid.split, now, dur, opening);
    this.soft.go(look.liquid.soft, now, dur, opening);
    this.sugar.go(look.sugar, now, dur, opening);
    this.foam.go(look.foam, now, dur, opening);
    this.streak.go(look.liquid.streaks ? 1 : 0, now, dur, opening);
    this.tone("top", look.liquid.top, now, dur);
    this.tone("bottom", look.liquid.bottom, now, dur);
    this.tone("foam", look.foamColor, now, dur);
    if (look.liquid.streaks) this.tone("streak", look.liquid.streaks, now, this.streak.value > 0 ? dur : 0);
    if (options.accent) this.tone("accent", options.accent, now, dur);

    this.thick.go(thickness(look.liquid.opacity), now, dur, opening);
    // A cold drink draws water onto the cup: more of it the more ice is in the drink.
    this.wet.go(look.fill > 0.05 ? 0.4 + 0.6 * look.ice : 0, now, animate && !first ? 1400 : 0, opening);

    this.look = look;
    if (this.arrange(look, now, animate && !first)) this.wake(now);
    if (!animate || first) {
      // Put as it was arranged: nothing is left moving.
      this.world.swirl = 0;
      this.facing.set(0, 1, 0);
      this.swing.set(0, 0, 0);
    }
    this.dirty = true;
  }

  /** The lid and straw, on (1) or off (0). They come down onto the cup, and lift away from it; `delay` is how long they wait first. */
  seal(on: boolean, now: number, animate: boolean, delay = 0): void {
    this.sealed.go(on ? 1 : 0, now, animate ? (on ? 520 : 380) : 0, on ? arrival : opening, animate ? delay : 0);
    this.dirty = true;
  }

  /**
   * How the cup is held, from now on: how far a finger has turned it on
   * its axis, how far it is tipped toward the eye (see `TIPS`; away, under 0), and
   * whether it is `open`, so that what is in it can leave over the lip.
   * The drink is carried round by the turning and stays level through the
   * tipping; what is in it goes where that takes it.
   */
  hold(turned: number, tip: number, open: boolean, now: number): void {
    if (turned === this.turned && tip === this.tip && open === this.open) return;
    this.turned = turned;
    this.tip = tip;
    this.open = open;
    this.wake(now);
  }

  /**
   * Makes good what was tipped out: the drink comes back, what fell out
   * drops in again, and the ground dries. True when something has to drop
   * back in: the lid should wait for it.
   */
  recover(now: number): boolean {
    this.kept.go(1, now, 900, opening);
    this.spill.mop();
    let back = 0;
    for (const pieces of this.everything()) back += pieces.take(now);
    this.wake(now);
    return back > 0;
  }

  private wake(now: number): void {
    if (!this.awake) {
      this.awake = true;
      this.last = now;
      this.turnedWas = this.turned;
      this.tipWas = this.tip;
    }
    this.calm = 0;
  }

  private *everything(): Generator<Pieces> {
    yield this.ice;
    for (const topped of this.toppings.values()) yield topped.pieces;
    for (const topped of this.gone) yield topped.pieces;
  }

  private tone(name: keyof CupModel["tones"], hex: string, now: number, dur: number): void {
    const color = new Color(hex).convertLinearToSRGB();
    this.tones[name][0].go(color.r, now, dur, opening);
    this.tones[name][1].go(color.g, now, dur, opening);
    this.tones[name][2].go(color.b, now, dur, opening);
  }

  /** The cup's outside at a height, as it will be once it has finished growing. */
  private wall(y: number, dims: CupDims): number {
    return dims.rb + (dims.rt - dims.rb) * Math.min(1, Math.max(0, y / dims.h));
  }

  /** Works out where everything in the drink goes, and puts it or sends it there. True when something was set moving. */
  private arrange(look: DrinkVisualState, now: number, animate: boolean): boolean {
    let stirred = false;
    const dims = CUP_SIZES[look.size];
    const surface = FLOOR + look.fill * (dims.h - FLOOR);
    const inside = (y: number) => this.wall(y, dims) - INSIDE;
    const above = dims.h;
    // With the lid on, what drops in waits for it to lift.
    const wait = animate && this.sealed.value > 0.5 ? 200 : 0;

    const seen = new Set<string>();
    let stack = FLOOR;
    for (const topping of look.toppings) {
      const key = `${topping.key}:${topping.kind}:${topping.color}`;
      const shape = SHAPES[topping.kind];
      const random = seeded(key);
      // No two pearls are quite the same shade.
      const shades = seeded(`${key}:shade`);
      const tint = () => 1 + (shades() - 0.5) * (shape.vary ?? 0);
      const poses: Pose[] = [];
      const turn = () => new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * TAU);

      if (SINKS.includes(topping.kind)) {
        const rows = Math.max(1, Math.round(shape.rows * topping.amount));
        const r = shape.r;
        for (let row = 0; row < rows; row++) {
          const y = stack + r + row * r * 1.72;
          if (y > surface - r) break;
          const phase = random() * TAU;
          for (let c = inside(y) - r * 0.95, ring = 0; c > r * 0.5 || ring === 0; c -= r * 1.95, ring++) {
            const n = c < r ? 1 : Math.max(1, Math.floor((TAU * c) / (r * 2.06)));
            for (let i = 0; i < n; i++) {
              const a = phase + ((i + (row % 2) * 0.5 + ring * 0.37) / n) * TAU;
              const wobble = ring === 0 ? 0 : (random() - 0.5) * r * 0.3;
              const scale: [number, number, number] = topping.kind === "bean" ? [r * 1.3, r * 0.82, r * 0.86] : topping.kind === "cube" || topping.kind === "pudding" ? [r * 0.88, r * 0.88, r * 0.88] : [r, r, r];
              poses.push({ p: [Math.cos(a) * (c + wobble), y + wobble, Math.sin(a) * (c + wobble)], q: topping.kind === "pearl" || topping.kind === "popping" || topping.kind === "generic" ? new Quaternion() : turn(), s: scale, r, tint: tint() });
            }
            if (c < r) break;
          }
        }
        stack += Math.min(rows, Math.max(1, Math.floor((surface - stack) / (r * 1.72)))) * r * 1.72 + r * 0.3;
      } else if (topping.kind === "slice") {
        const n = Math.max(1, Math.round(3 * topping.amount));
        // The first faces the front of the cup as the menu shows it.
        const phase = 1.72;
        for (let i = 0; i < n; i++) {
          const y = FLOOR + (surface - FLOOR) * (0.36 + (i % 3) * 0.2);
          const a = phase + i * 2.1;
          // Its middle pressed to the side: bright there, and deeper in the drink toward its edge.
          const c = inside(y) - 0.0125;
          // Flat against the side of the cup, each at its own lean.
          const q = new Quaternion()
            .setFromAxisAngle(new Vector3(0, 1, 0), -a)
            .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (random() - 0.5) * 1.1))
            .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2));
          // Thin: it is its middle that presses on the side.
          poses.push({ p: [Math.cos(a) * c, y, Math.sin(a) * c], q, s: [shape.r, shape.r, shape.r], r: 0.0125 });
        }
      } else {
        // Hanging in the drink: most of it against the side, where it is seen.
        const sago = topping.kind === "sago";
        const n = Math.round((sago ? 70 : 18) * topping.amount);
        const [low, high] = [stack + 0.04, sago ? stack + 0.04 + (surface - stack) * 0.6 : surface - 0.22];
        for (let i = 0; i < n; i++) {
          const y = low + (high - low) * random();
          const a = random() * TAU;
          const c = random() < 0.78 ? inside(y) - shape.r * (sago ? 0.9 : 1.5) : random() * (inside(y) - 0.1);
          poses.push({ p: [Math.cos(a) * c, y, Math.sin(a) * c], q: sago ? new Quaternion() : turn(), s: sago ? [shape.r, shape.r, shape.r] : [shape.r * 0.9, shape.r * 1.5, shape.r * 0.9], r: shape.r });
        }
      }

      seen.add(key);
      let topped = this.toppings.get(key);
      if (!topped) {
        topped = this.make(topping.kind, topping.color);
        this.toppings.set(key, topped);
        this.body.add(topped.pieces.mesh);
      }
      if (topped.pieces.place(poses, above, now, animate, wait)) stirred = true;
    }
    for (const [key, topped] of this.toppings) {
      if (seen.has(key)) continue;
      if (topped.pieces.place([], above, now, animate)) stirred = true;
      this.toppings.delete(key);
      this.gone.push(topped);
    }

    const cubes: Pose[] = [];
    const random = seeded("ice");
    // No two cubes are quite the same size.
    const sizes = seeded("ice:size");
    const size = () => 0.86 + sizes() * 0.26;
    const count = Math.round(look.ice * 11);
    for (let i = 0; i < count; i++) {
      const top = i < 6;
      const y = top ? surface - 0.03 + (random() - 0.5) * 0.02 : surface - 0.19 + (random() - 0.5) * 0.02;
      const a = top ? 0.3 + (i / Math.min(count, 6)) * TAU + (random() - 0.5) * 0.2 : 0.9 + ((i - 6) / Math.max(1, count - 6)) * TAU;
      const c = inside(y) - 0.083;
      // A face to the side of the cup, each cube at its own lean.
      const q = new Quaternion()
        .setFromAxisAngle(new Vector3(0, 1, 0), -a)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (random() - 0.5) * 1.5))
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (random() - 0.5) * 0.24));
      const s: [number, number, number] = [size(), size(), size()];
      cubes.push({ p: [Math.cos(a) * c, y, Math.sin(a) * c], q, s, r: 0.029 * (s[0] + s[1] + s[2]) });
    }
    if (this.ice.place(cubes, above, now, animate, wait)) stirred = true;
    return stirred;
  }

  private make(kind: ToppingKind, hex: string): Topped {
    const shape = SHAPES[kind];
    const stuff: Stuff = { color: hex, roughness: shape.rough, coat: shape.coat, opacity: shape.opacity, glow: shape.glow };
    let geometry: BufferGeometry = this.ball;
    if (kind === "cube" || kind === "pudding" || kind === "jelly") geometry = this.block;
    if (kind === "slice") {
      geometry = this.round;
      // The slice's colours are in its picture, and the light comes through it.
      stuff.color = "#ffffff";
      stuff.lit = 0.32;
    }
    stuff.map = this.mapFor(kind, hex) ?? undefined;
    const material = inDrink(this.facts, stuff);
    const capacity = kind === "sago" ? 160 : kind === "bean" ? 220 : kind === "slice" ? 8 : 140;
    return { pieces: new Pieces(geometry, material, capacity, shape.opacity !== undefined ? 11 : 6, this.world, shape.heavy, shape.turns), material, kind, hex };
  }

  /**
   * Moves everything to where it is at `now`, ready to be drawn. True while
   * anything is still moving: the picture needs drawing again.
   */
  step(now: number): boolean {
    let moving = false;
    // The cup itself changing: what is in it moves with it.
    let shifting = false;
    for (const value of [this.h, this.rt, this.rb, this.fill, this.kept]) if (value.step(now)) shifting = true;
    for (const value of [this.split, this.soft, this.thick, this.wet, this.sugar, this.foam, this.streak, this.sealed]) if (value.step(now)) moving = true;
    for (const tone of Object.values(this.tones)) for (const part of tone) if (part.step(now)) moving = true;
    if (shifting) moving = true;
    // Once more after the last of them has arrived: it is then where it was going, and has to be drawn there.
    const rebuilt = moving || this.dirty || this.wasMoving;
    this.wasMoving = moving;
    if (rebuilt) this.build();
    this.dirty = false;

    let busy = false;
    if (this.ice.step(now)) busy = true;
    for (const topped of this.toppings.values()) if (topped.pieces.step(now)) busy = true;
    for (let i = this.gone.length - 1; i >= 0; i--) {
      const topped = this.gone[i];
      if (topped.pieces.step(now)) busy = true;
      else if (topped.pieces.empty) {
        this.body.remove(topped.pieces.mesh);
        topped.pieces.mesh.dispose();
        topped.material.dispose();
        this.gone.splice(i, 1);
      }
    }
    if (busy || (shifting && this.world.bodies.length > 0)) this.wake(now);

    // A long gap, as when the page was put aside, is not caught up on.
    const dt = this.awake ? Math.min(0.05, Math.max(0, (now - this.last) / 1000)) : 0;
    this.last = now;
    this.pose();
    let stirring = false;
    if (this.awake && this.sway(dt)) stirring = true;
    if (this.awake || rebuilt) this.level(dt, rebuilt);
    if (this.awake && this.stir(dt)) stirring = true;
    if (this.awake || rebuilt || busy) for (const pieces of this.everything()) pieces.draw(this.into, this.turnIn);
    if (this.awake) {
      this.calm = stirring || busy || shifting ? 0 : this.calm + dt;
      if (this.calm > CALM) {
        // Nothing is pushing anything about: has it all stopped where it is?
        if (this.world.moved() < STILL) this.sleep();
        else this.calm = 0;
      }
    }
    return moving || busy || this.awake;
  }

  /** Everything has come to rest: nothing more is worked out until the cup is moved again. */
  private sleep(): void {
    this.awake = false;
    this.world.swirl = 0;
    this.world.pull.speed = 0;
    this.swing.set(0, 0, 0);
    if (Math.hypot(this.facing.x, this.facing.z) < 0.02) this.facing.set(0, 1, 0);
  }

  /** Puts the cup as it is held: tipped about its middle, and lifted so that its foot clears the ground. */
  private pose(): void {
    const [round, tip] = [this.root.rotation.y, this.tip];
    const [h, rb] = [this.h.value, this.rb.value];
    // Tipped the same way to the eye, whichever way the cup is turned.
    this.body.quaternion.setFromAxisAngle(axis.set(Math.cos(round - TIPS), 0, Math.sin(round - TIPS)), tip);
    at.set(0, h / 2, 0);
    this.body.position.copy(at).applyQuaternion(this.body.quaternion).negate().add(at);
    const far = Math.abs(tip);
    if (far > 0) {
      // Whichever is lowest clears the ground: the edge of its foot, or, tipped right over, its lip.
      const [foot, mouth] = [rb * Math.sin(far) - (h / 2) * (1 - Math.cos(far)), (this.rt.value + 0.03) * Math.sin(far) - (h / 2) * (1 + Math.cos(far))];
      this.body.position.y += Math.max(0, foot, mouth) + 0.1 * smooth(0, 0.3, far) + HELD_CLEAR * smooth(1.15, 1.6, far);
      // The hand that tips it draws it back: across the line it tips about. Past lying on its side, no further.
      const back = DRAWN_BACK * Math.sign(tip) * Math.sin(Math.min(far, Math.PI / 2));
      this.body.position.x += Math.sin(round - TIPS) * back;
      this.body.position.z -= Math.cos(round - TIPS) * back;
    }
    // Its shadow stays under it.
    for (const under of [this.shadow, this.foot]) [under.position.x, under.position.z] = [this.body.position.x, this.body.position.z];
    this.glow.position.x = this.body.position.x;
    this.glow.position.z = this.body.position.z + rb * 0.35;
    this.ground.rotation.y = -round;
    this.turnOut.setFromAxisAngle(UP, round).multiply(this.body.quaternion);
    this.turnIn.copy(this.turnOut).invert();
    this.outOf.compose(this.body.position, this.body.quaternion, ONE).premultiply(matrix.makeRotationY(round));
    this.into.copy(this.outOf).invert();
    // Off the ground, it no longer presses its dark on it.
    const up = smooth(0, 0.2, far);
    this.footPaint.opacity = 0.42 * (1 - up);
    this.shadowPaint.opacity = 0.3 * (1 - 0.35 * up);
  }

  /**
   * The drink's top goes with the cup at first as it is tipped, then swings
   * back to level, past it, and settles. True while it has not settled.
   */
  private sway(dt: number): boolean {
    const [facing, swing] = [this.facing, this.swing];
    const tipped = this.tip - this.tipWas;
    this.tipWas = this.tip;
    if (tipped !== 0) facing.applyAxisAngle(TIPS_ABOUT, tipped * CARRIED);
    for (let left = dt; left > 1e-6; ) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      // Toward straight up, along the way there from where it faces.
      const up = facing.y;
      swing.x += (SWING * SWING * -up * facing.x - 2 * DYING * SWING * swing.x) * h;
      swing.y += (SWING * SWING * (1 - up * up) - 2 * DYING * SWING * swing.y) * h;
      swing.z += (SWING * SWING * -up * facing.z - 2 * DYING * SWING * swing.z) * h;
      facing.addScaledVector(swing, h).normalize();
      swing.addScaledVector(facing, -swing.dot(facing));
    }
    // It never leans far: a drink is heavy.
    const lean = Math.hypot(facing.x, facing.z);
    if (lean > 0.48) {
      facing.set((facing.x / lean) * 0.48, Math.sqrt(1 - 0.48 * 0.48), (facing.z / lean) * 0.48);
      swing.multiplyScalar(0.5);
    }
    return lean > 0.004 || swing.lengthSq() > 0.001;
  }

  /**
   * Lays the drink's top where it stands in the cup as it is held: level
   * to the ground, with the drink that is left under it. What is over the
   * lip of an open cup runs out.
   */
  private level(dt: number, rebuilt: boolean): void {
    const [h, rt, rb] = [this.h.value, this.rt.value, this.rb.value];
    const surface = FLOOR + this.fill.value * (h - FLOOR);
    const has = surface - FLOOR > 0.05;
    const flat = this.flat;
    at.copy(this.facing).applyQuaternion(this.turnIn);
    // Tipped right over with its lid off, the cup keeps nothing: its side slopes down to its mouth (DAN-127).
    const emptying = this.open && this.sealed.value < 0.5 && empties({ h, rt, rb, floor: FLOOR }, at.y);
    this.emptying = emptying;
    // Its mouth well below its foot, nothing is left to run: it has gone.
    const upended = at.y < -UPENDED;
    if (at.y < STEEPEST) {
      const lean = Math.hypot(at.x, at.z) || 1;
      const most = Math.sqrt(1 - STEEPEST * STEEPEST);
      at.set((at.x / lean) * most, STEEPEST, (at.z / lean) * most);
    }
    this.pouring = 0;
    if (Math.hypot(at.x, at.z) < 1e-5 && this.kept.value >= 1) {
      // Standing straight, with all its drink: as it was drawn before any of this.
      Object.assign(flat, { nx: 0, ny: 1, nz: 0, d: has ? surface : FLOOR });
      if (!rebuilt && !this.leant) return;
      this.leant = false;
      this.drinkMesh.visible = has;
      if (has) this.drink.shape(this.drinkOutline);
      this.facts.uTop.value.set(0, 1, 0, flat.d);
      return;
    }
    this.leant = true;
    Object.assign(flat, { nx: at.x, ny: at.y, nz: at.z });
    const cup: Cone = { h, rt: rt - WALL_GAP, rb: rb - WALL_GAP, floor: FLOOR };
    const full = has ? volumeUnder(cup, { nx: 0, ny: 1, nz: 0, d: surface }) : 0;
    const amount = full * this.kept.value;
    flat.d = levelFor(cup, flat.nx, flat.ny, flat.nz, amount);
    // The lip, at its lowest. A last little is never poured, but from a cup tipped right over: the drink's top is drawn out from the cup's axis.
    const limit = Math.max(brim(cup, flat.nx, flat.ny, flat.nz), flat.ny * (FLOOR + 0.02));
    if (emptying) {
      if (dt > 0 && amount > 0) {
        // What is left runs out along the cup's side, and is gone.
        const out = this.kept.value < 0.004 || upended ? amount : amount * (1 - Math.exp(-dt / RUNS_DRY));
        const where = lip(cup, flat.nx, flat.nz);
        this.kept.go(Math.max(0, (amount - out) / full), 0, 0);
        this.pouring = out / dt;
        if (where) {
          at.set(...where).applyMatrix4(this.outOf);
          axis.set(0, h, 0).applyMatrix4(this.outOf);
          axis.subVectors(at, axis).setY(0).normalize();
          this.spill.pour(out, at.addScaledVector(axis, 0.03), axis, 1.2 + Math.min(2.5, this.pouring * 2), dt);
        }
      }
    } else if (flat.d > limit) {
      flat.d = limit;
      if (this.open && this.sealed.value < 0.5 && dt > 0 && full > 0) {
        const out = Math.max(0, amount - volumeUnder(cup, flat)) * (1 - Math.exp(-dt / RUN_OUT));
        const where = lip(cup, flat.nx, flat.nz);
        if (out > 0 && where) {
          this.kept.go(Math.max(0, this.kept.value - out / full), 0, 0);
          this.pouring = out / dt;
          // Over the lip, and away from the middle of the cup's mouth along the ground.
          at.set(...where).applyMatrix4(this.outOf);
          axis.set(0, h, 0).applyMatrix4(this.outOf);
          axis.subVectors(at, axis).setY(0).normalize();
          this.spill.pour(out, at.addScaledVector(axis, 0.03), axis, 1.2 + Math.min(2.5, this.pouring * 2), dt);
        }
      }
    }
    if (!emptying) flat.d = Math.max(flat.d, flat.ny * (FLOOR + 0.004));
    const seen = has && amount > 0.003;
    this.drinkMesh.visible = seen;
    if (seen) this.drink.shape(this.drinkOutline, { ...flat, cup, level: surface, rows: this.drinkRows });
    else flat.d = -10;
    this.facts.uTop.value.set(flat.nx, flat.ny, flat.nz, flat.d);
  }

  /**
   * Moves what is in the drink: it falls and floats, is carried round when
   * the cup is spun, and goes over the lip with the drink. What is out of
   * the cup falls to the ground. True while something is still pushing it
   * about; whether it has all stopped where it is, is for `step` to see.
   */
  private stir(dt: number): boolean {
    const world = this.world;
    const flat = this.flat;
    const [h, rt, rb] = [this.h.value, this.rt.value, this.rb.value];
    const cup: Cone = { h, rt: rt - INSIDE, rb: rb - INSIDE, floor: FLOOR };
    // How fast a finger is turning the cup: the short way, when it has been let go and turns back.
    let spun = this.turned - this.turnedWas;
    this.turnedWas = this.turned;
    spun -= Math.round(spun / TAU) * TAU;
    const spinning = dt > 0 ? spun / dt : 0;
    at.set(0, -1, 0).applyQuaternion(this.turnIn);
    const down: [number, number, number] = [at.x, at.y, at.z];
    // The drink that is running out takes what floats near the lip with it.
    const where = this.pouring > 0 ? lip(cup, flat.nx, flat.nz) : null;
    if (where) [world.pull.x, world.pull.y, world.pull.z] = where;
    const pulls = where ? Math.min(3, this.pouring * 4) : 0;
    world.pull.speed += (pulls - world.pull.speed) * (1 - Math.exp(-dt / 0.08));
    if (pulls === 0 && world.pull.speed < 0.05) world.pull.speed = 0;
    const open = this.open && this.sealed.value < 0.5;
    if (dt > 0) world.step(dt, cup, flat, down, spinning, open);
    // What went over the lip is now the ground's: it falls from where it is.
    for (const one of world.escaped) {
      at.set(one.x, one.y, one.z).applyMatrix4(this.outOf);
      [one.x, one.y, one.z] = [at.x, at.y, at.z];
      at.set(one.vx, one.vy, one.vz).applyQuaternion(this.turnOut);
      [one.vx, one.vy, one.vz] = [at.x, at.y, at.z];
    }
    world.escaped.length = 0;
    const falling = world.fall(dt);
    for (const pieces of this.everything()) pieces.turn(dt, flat, FLOOR, this.turnOut, this.emptying);
    const wet = this.spill.step(dt);
    return falling > 0.05 || Math.abs(world.swirl) > 0.05 || world.pull.speed > 0 || this.pouring > 0 || wet;
  }

  /** Shapes and colours the cup, the drink and the lid from where the numbers are now. */
  private build(): void {
    const [h, rt, rb] = [this.h.value, this.rt.value, this.rb.value];
    const wall = (y: number) => rb + (rt - rb) * Math.min(1, Math.max(0, y / h));

    // The cup: across its base, round the corner, up the side, and over the rolled rim.
    const corner = 0.035;
    let at = 0;
    const cup = (r: number, y: number) => {
      this.shellOutline[at++] = r;
      this.shellOutline[at++] = y;
    };
    cup(0, 0);
    cup(rb * 0.6, 0);
    for (let k = 0; k <= 4; k++) {
      const a = (k / 4) * (Math.PI / 2);
      cup(wall(corner) - corner + corner * Math.sin(a), corner - corner * Math.cos(a));
    }
    for (let k = 1; k <= 10; k++) {
      const y = corner + ((h - corner) * k) / 10;
      cup(wall(y), y);
    }
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI;
      cup(rt - 0.005 + 0.016 * Math.cos(a), h + 0.016 * Math.sin(a));
    }
    cup(rt - 0.02, h - 0.03);
    this.shell.shape(this.shellOutline);

    // The drink, as it stands in a cup that is straight: `level` lays its top as the cup is held.
    const surface = FLOOR + this.fill.value * (h - FLOOR);
    const tall = surface - FLOOR;
    if (tall > 0.05) {
      this.outline(this.drinkOutline, wall, WALL_GAP, surface, this.drinkRows);
      this.paint(tall);
    }
    // What every surface is told: where the drink's side is, how thick it is, how wet the cup.
    this.facts.uCone.value.set(rb - WALL_GAP, rt - WALL_GAP, h, FLOOR);
    this.facts.uThick.value = this.thick.value;
    this.facts.uTint.value.set(0, 0, 0);
    for (const name of ["top", "bottom"] as const) {
      const [r, g, b] = this.tones[name].map((part) => part.value);
      shade.setRGB(r, g, b, SRGBColorSpace);
      this.facts.uTint.value.x += shade.r / 2;
      this.facts.uTint.value.y += shade.g / 2;
      this.facts.uTint.value.z += shade.b / 2;
    }
    this.facts.uCap.value = tall > 0.05 ? this.foam.value * Math.min(0.24, 0.26 / Math.max(0.6, tall)) * tall : 0;
    this.facts.uWet.value = this.wet.value;
    shade.setRGB(this.tones.streak[0].value, this.tones.streak[1].value, this.tones.streak[2].value, SRGBColorSpace);
    this.facts.uStreak.value.set(shade.r, shade.g, shade.b, this.streak.value);
    this.facts.uLevel.value = surface;

    // The lid: up its skirt, over its edge, and flat across.
    at = 0;
    const lid = (r: number, y: number) => {
      this.lidOutline[at++] = r;
      this.lidOutline[at++] = y;
    };
    lid(rt + 0.024, h - 0.06);
    lid(rt + 0.027, h - 0.012);
    lid(rt + 0.025, h + 0.02);
    lid(rt + 0.012, h + 0.032);
    lid(rt - 0.03, h + 0.032);
    lid(rt - 0.052, h + 0.018);
    lid(rt * 0.6, h + 0.018);
    lid(rt * 0.3, h + 0.018);
    lid(0, h + 0.018);
    this.lid.shape(this.lidOutline);

    const sealed = this.sealed.value;
    const accent = new Color().setRGB(this.tones.accent[0].value, this.tones.accent[1].value, this.tones.accent[2].value, SRGBColorSpace);
    this.lidMesh.visible = sealed > 0.01;
    this.lidMesh.position.y = (1 - sealed) * 0.8;
    // The lid is clear plastic, as the cup is: it is seen by its edges and by what it reflects.
    this.lidGlass.opacity = 0.05 * sealed;
    // The straw leans across the cup, its foot near the floor on one side and its top past the rim on the other.
    const foot = new Vector3(-rb * 0.42, FLOOR + 0.02, rb * 0.1);
    const top = new Vector3(rt * 0.3, h + STRAW_ABOVE, -rt * 0.08);
    this.straw.visible = sealed > 0.01;
    this.straw.position.copy(foot).setY(foot.y + (1 - sealed) * 1.9);
    this.straw.scale.set(1, foot.distanceTo(top), 1);
    this.straw.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), top.clone().sub(foot).normalize());
    this.strawPaint.color.copy(accent);
    this.strawPaint.opacity = Math.min(1, sealed * 1.6);
    this.strawMouth.opacity = 0.35 * sealed;

    this.shadow.scale.set(rb * 5.2, 1, rb * 4.4);
    this.foot.scale.set(rb * 2.5, 1, rb * 2.3);
    this.glow.scale.set(rb * 3.6, 1, rb * 3.2);
    this.glowPaint.color.setRGB(this.tones.bottom[0].value, this.tones.bottom[1].value, this.tones.bottom[2].value, SRGBColorSpace);
    this.glowPaint.opacity = tall > 0.05 ? 0.34 * Math.min(1, this.fill.value * 1.4) : 0;

    // What is tipped out is the colour of the drink, both its colours run together.
    const [above, below] = [this.tones.top, this.tones.bottom];
    const seen = 1 - Math.exp(-this.thick.value * 0.12);
    this.spill.colour((above[0].value + below[0].value) / 2, (above[1].value + below[1].value) / 2, (above[2].value + below[2].value) / 2, 0.5 + 0.5 * seen);
  }

  /**
   * The drink's outline for a gap from the cup's side: across the floor, up
   * the side, and back across the top. Where it meets the side it climbs
   * a little, as a liquid does, and that rim catches the light.
   */
  private outline(out: Float32Array, wall: (y: number) => number, gap: number, surface: number, rows: Float32Array): void {
    const tall = surface - FLOOR;
    const corner = Math.min(0.03, tall * 0.4);
    let at = 0;
    const add = (r: number, y: number, up: number) => {
      rows[at / 2] = up;
      out[at++] = Math.max(0, r);
      out[at++] = y;
    };
    add(0, FLOOR, 0);
    add((wall(FLOOR) - gap) * 0.5, FLOOR, 0);
    for (let k = 0; k <= 3; k++) {
      const a = (k / 3) * (Math.PI / 2);
      const y = FLOOR + corner - corner * Math.cos(a);
      add(wall(FLOOR + corner) - gap - corner + corner * Math.sin(a), y, (y - FLOOR) / tall);
    }
    const [from, to] = [FLOOR + corner, surface - 0.004];
    for (let k = 1; k <= 41; k++) {
      const y = from + ((to - from) * k) / 41;
      add(wall(y) - gap, y, (y - FLOOR) / tall);
    }
    const climb = Math.min(CLIMB, tall * 0.2);
    const edge = wall(surface) - gap;
    add(edge, surface + climb, 1);
    add(edge - 0.003, surface + climb * 0.55, 3);
    add(edge - 0.011, surface + climb * 0.14, 3);
    add(edge - 0.028, surface, 2);
    add(edge * 0.55, surface, 2);
    add(0, surface, 2);
  }

  /** Colours the drink: two colours meeting, syrup settled at the bottom, streaks down the side, foam on top. */
  private paint(tall: number): void {
    const colors = this.drink.colors!;
    const read = (name: keyof CupModel["tones"]) => this.tones[name].map((part) => part.value) as [number, number, number];
    const [top, bottom, streak, foam] = [read("top"), read("bottom"), read("streak"), read("foam")];
    // Syrup lies dark under milk. Under a clear tea the light of the table comes up through it, and it glows.
    const clear = 1 - smooth(6, 30, this.thick.value);
    const syrup: [number, number, number] = [bottom[0] * (0.6 + 0.52 * clear), bottom[1] * (0.46 + 0.5 * clear), bottom[2] * (0.36 + 0.22 * clear)];
    const [split, sugar, streaked] = [this.split.value, this.sugar.value, this.streak.value];
    const parts = this.drink.parts!;
    const half = Math.max(0.012, this.soft.value * 0.5);
    const sharp = this.soft.value < 0.5;
    const cap = this.foam.value * Math.min(0.24, 0.26 / Math.max(0.6, tall));
    const color = new Color();

    for (let i = 0; i < this.drink.rows; i++) {
      const up = this.drinkRows[i];
      const onTop = up > 1.5;
      const v = Math.min(1, up);
      for (let j = 0; j <= SEGMENTS; j++) {
        const phi = (j / SEGMENTS) * TAU;
        // The line where two colours meet is never quite level.
        const wave = sharp ? 0.02 * Math.sin(phi * 2 + 0.6) + 0.012 * Math.sin(phi * 5 + 1.9) : 0;
        const k = smooth(split - half, split + half, v + wave);
        let r = bottom[0] + (top[0] - bottom[0]) * k;
        let g = bottom[1] + (top[1] - bottom[1]) * k;
        let b = bottom[2] + (top[2] - bottom[2]) * k;
        // How solid this point is whatever the drink: syrup and foam are seen where a clear tea is not.
        let a = 0;
        let froth = 0;

        const settled = sugar * (1 - smooth(0, 0.16 + 0.2 * sugar, v)) * 0.48;
        r += (syrup[0] - r) * settled;
        g += (syrup[1] - g) * settled;
        b += (syrup[2] - b) * settled;
        a += (1 - a) * settled * 0.6;

        // Syrup down the side is painted here only until its picture has been fetched: see `materials`.
        if (streaked > 0 && !onTop && !this.dress) {
          let most = 0;
          for (const one of this.streaks) {
            let d = Math.abs(phi - one.at) % TAU;
            if (d > Math.PI) d = TAU - d;
            const wide = one.wide * (1 - v * 0.55);
            most = Math.max(most, Math.exp(-(d * d) / (wide * wide)) * (1 - smooth(one.long - 0.3, one.long, v)));
          }
          const s = Math.min(1, most + (1 - smooth(0, 0.14, v)) * 0.8) * 0.88 * streaked;
          r += (streak[0] - r) * s;
          g += (streak[1] - g) * s;
          b += (streak[2] - b) * s;
        }

        if (cap > 0.002) {
          const f = onTop ? 1 : smooth(1 - cap - 0.012, 1 - cap + 0.012, v + 0.012 * Math.sin(phi * 3 + 0.4) + 0.008 * Math.sin(phi * 7 + 2.1));
          r += (foam[0] - r) * f;
          g += (foam[1] - g) * f;
          b += (foam[2] - b) * f;
          a += (1 - a) * f;
          froth = f;
        }
        // The rim of the drink's top is seen even in a clear tea: a line round the inside of the cup.
        if (up > 2.5) a = Math.max(a, 0.55);

        color.setRGB(r, g, b, SRGBColorSpace);
        const at = (i * (SEGMENTS + 1) + j) * 4;
        colors[at] = color.r;
        colors[at + 1] = color.g;
        colors[at + 2] = color.b;
        colors[at + 3] = a;
        const of = (i * (SEGMENTS + 1) + j) * 2;
        parts[of] = onTop ? 1 : 0;
        parts[of + 1] = froth;
      }
    }
    this.drink.colour();
  }

  dispose(): void {
    this.disposed = true;
    for (const topped of [...this.toppings.values(), ...this.gone]) {
      topped.pieces.mesh.dispose();
      topped.material.dispose();
    }
    this.ice.mesh.dispose();
    for (const pieces of this.everything()) pieces.clear();
    this.spill.dispose();
    for (const turned of [this.shell, this.drink, this.lid]) turned.geometry.dispose();
    for (const geometry of [this.ball, this.block, this.round, this.shadow.geometry]) geometry.dispose();
    for (const material of [this.shellBack, this.shellFront, this.lidGlass, this.iceGlass, this.drinkPaint, this.strawPaint, this.strawMouth, this.shadowPaint, this.footPaint, this.glowPaint]) material.dispose();
    this.disc.dispose();
    this.beads.dispose();
    this.froth.dispose();
    for (const map of this.sliceMaps.values()) map.dispose();
    this.straw.traverse((part) => {
      if (part instanceof Mesh) part.geometry.dispose();
    });
  }
}
