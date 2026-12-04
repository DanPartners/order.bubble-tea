import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Side,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { DrinkVisualState, ToppingKind } from "@/lib/drink-visuals";
import { CUP_SIZES, FLOOR, seeded, STRAW_ABOVE, type CupDims } from "./dims";
import { arrival, Moving, opening, travel, type Ease } from "./ease";

/**
 * The cup, in 3D (DAN-120): a clear cup, the drink in it with its colours,
 * its syrup and its foam, the ice, whatever is in the drink, and the lid and
 * straw. It is given a look and draws it; given another, it moves to it:
 * the cup grows, the ice drops in, the pearls settle. Nothing here knows
 * about the page: a stage or the picture maker holds it and draws it.
 */
const SEGMENTS = 72;
/** Between the cup's side and the drink. */
const WALL_GAP = 0.008;
/** A drink that cannot be seen through hides what is this far inside it; what is nearer the side shows against it. */
const DEPTH_GAP = 0.038;
/** Where things in the drink press against the side. */
const INSIDE = 0.006;

const TAU = Math.PI * 2;

function smooth(a: number, b: number, x: number): number {
  if (a === b) return x < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** A shape turned on the cup's axis from an outline, whose outline can change without the shape being rebuilt. */
class Turned {
  readonly geometry = new BufferGeometry();
  readonly rows: number;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  readonly colors: Float32Array | null;
  private static cos: Float32Array | null = null;
  private static sin: Float32Array | null = null;

  constructor(rows: number, coloured = false) {
    this.rows = rows;
    const count = rows * (SEGMENTS + 1);
    this.positions = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.colors = coloured ? new Float32Array(count * 4) : null;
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
    if (this.colors) this.geometry.setAttribute("color", new BufferAttribute(this.colors, 4));
    if (!Turned.cos) {
      Turned.cos = new Float32Array(SEGMENTS + 1);
      Turned.sin = new Float32Array(SEGMENTS + 1);
      for (let j = 0; j <= SEGMENTS; j++) {
        Turned.cos[j] = Math.cos((j / SEGMENTS) * TAU);
        Turned.sin[j] = Math.sin((j / SEGMENTS) * TAU);
      }
    }
  }

  /** The outline as radius and height, row by row, going up the outside: faces then look outward. */
  shape(outline: ArrayLike<number>): void {
    const [cos, sin] = [Turned.cos!, Turned.sin!];
    for (let i = 0; i < this.rows; i++) {
      const [before, after] = [Math.max(0, i - 1), Math.min(this.rows - 1, i + 1)];
      let tx = outline[after * 2] - outline[before * 2];
      let ty = outline[after * 2 + 1] - outline[before * 2 + 1];
      const length = Math.hypot(tx, ty) || 1;
      tx /= length;
      ty /= length;
      const [r, y] = [outline[i * 2], outline[i * 2 + 1]];
      for (let j = 0; j <= SEGMENTS; j++) {
        const at = (i * (SEGMENTS + 1) + j) * 3;
        this.positions[at] = r * cos[j];
        this.positions[at + 1] = y;
        this.positions[at + 2] = r * sin[j];
        this.normals[at] = ty * cos[j];
        this.normals[at + 1] = -tx;
        this.normals[at + 2] = ty * sin[j];
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }

  colour(): void {
    this.geometry.attributes.color.needsUpdate = true;
  }
}

/**
 * Clear plastic, ice, the lid: seen through, and still shining. A see-through
 * material in the library dims its shine along with itself; here the shine
 * is kept whole and only the body is seen through.
 */
function glass(options: { color?: number; opacity: number; roughness: number; side: Side; depthWrite?: boolean; shine?: number }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: options.color ?? 0xffffff,
    roughness: options.roughness,
    metalness: 0,
    transparent: true,
    opacity: options.opacity,
    side: options.side,
    depthWrite: options.depthWrite ?? false,
    envMapIntensity: options.shine ?? 1,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float glassShine = max( max( totalSpecular.r, totalSpecular.g ), totalSpecular.b );
      float glassAlpha = clamp( diffuseColor.a + glassShine, 0.0, 1.0 );
      outgoingLight = ( totalDiffuse * diffuseColor.a + totalSpecular ) / max( glassAlpha, 0.0001 );
      diffuseColor.a = glassAlpha;
      #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => "dan-glass";
  return material;
}

/** A soft round patch, dark in the middle and gone at the edge: the cup's shadow, and the light the drink throws. */
function softDisc(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.62)");
  gradient.addColorStop(0.7, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

/** A slice of citrus, seen flat: rind, pith and segments. White where the fruit's colour goes. */
function sliceFace(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(64, 64, 64, 0, TAU);
  context.fill();
  context.fillStyle = "#fff6d8";
  context.beginPath();
  context.arc(64, 64, 55, 0, TAU);
  context.fill();
  context.fillStyle = "#f4f0d2";
  for (let i = 0; i < 9; i++) {
    const [a, b] = [(i / 9) * TAU + 0.07, ((i + 1) / 9) * TAU - 0.07];
    context.beginPath();
    context.moveTo(64 + Math.cos((a + b) / 2) * 7, 64 + Math.sin((a + b) / 2) * 7);
    context.arc(64, 64, 50, a, b);
    context.closePath();
    context.fillStyle = "rgba(255,255,255,0.62)";
    context.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

type Pose = { p: [number, number, number]; q: Quaternion; s: [number, number, number] };
type Piece = { from: Vector3; to: Vector3; at: Vector3; q: Quaternion; s: Vector3; start: number; dur: number; ease: Ease; leaving: boolean };

const matrix = new Matrix4();

/** Many of one thing in the drink: pearls, cubes of ice. Each has its place, and moves to it. */
class Pieces {
  readonly mesh: InstancedMesh;
  private pieces: Piece[] = [];
  private readonly capacity: number;

  constructor(geometry: BufferGeometry, material: MeshStandardMaterial, capacity: number, order: number) {
    this.capacity = capacity;
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  get empty(): boolean {
    return this.pieces.length === 0;
  }

  /**
   * Gives the pieces their places. One that has a place already moves to its
   * new one; a new one drops in from above the cup; one with no place any
   * more leaves the way it came.
   */
  place(poses: Pose[], above: number, now: number, animate: boolean, delay = 0): void {
    const staying = this.pieces.filter((piece) => !piece.leaving);
    const leaving = this.pieces.filter((piece) => piece.leaving);
    const next: Piece[] = [];
    poses.slice(0, this.capacity).forEach((pose, i) => {
      const to = new Vector3(...pose.p);
      const old = staying[i];
      if (old) {
        if (!old.to.equals(to)) Object.assign(old, { from: old.at.clone(), to, start: now, dur: animate ? 480 : 0, ease: travel });
        old.q.copy(pose.q);
        old.s.set(...pose.s);
        next.push(old);
        return;
      }
      // It falls inside the mouth of the cup, toward its place.
      const from = new Vector3(pose.p[0] * 0.55, above + 0.25 + (i % 5) * 0.07, pose.p[2] * 0.55);
      next.push({ from, to, at: animate ? from.clone() : to.clone(), q: pose.q.clone(), s: new Vector3(...pose.s), start: now + delay + Math.min(i * 14, 420), dur: animate ? 640 : 0, ease: arrival, leaving: false });
    });
    staying.slice(poses.length).forEach((piece, i) => {
      if (!animate) return;
      Object.assign(piece, { from: piece.at.clone(), to: new Vector3(piece.at.x * 0.55, above + 0.3, piece.at.z * 0.55), start: now + Math.min(i * 8, 160), dur: 420, ease: opening, leaving: true });
      leaving.push(piece);
    });
    this.pieces = [...next, ...leaving].slice(0, this.capacity);
  }

  /** Moves each piece to where it is now. True while any is still moving. */
  step(now: number): boolean {
    let moving = false;
    this.pieces = this.pieces.filter((piece) => {
      const t = piece.dur > 0 ? (now - piece.start) / piece.dur : 1;
      if (t >= 1) {
        piece.at.copy(piece.to);
        piece.dur = 0;
        return !piece.leaving;
      }
      moving = true;
      if (t <= 0) piece.at.copy(piece.from);
      else piece.at.lerpVectors(piece.from, piece.to, piece.ease(t));
      return true;
    });
    this.pieces.forEach((piece, i) => {
      matrix.compose(piece.at, piece.q, piece.s);
      this.mesh.setMatrixAt(i, matrix);
    });
    this.mesh.count = this.pieces.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    return moving;
  }
}

/** How each thing in a drink is made: its shape, and how it catches the light. */
const SHAPES: Record<ToppingKind, { r: number; rows: number; rough: number; opacity?: number }> = {
  pearl: { r: 0.05, rows: 2, rough: 0.2 },
  bean: { r: 0.03, rows: 2, rough: 0.45 },
  cube: { r: 0.04, rows: 2, rough: 0.16 },
  pudding: { r: 0.056, rows: 1.2, rough: 0.34 },
  popping: { r: 0.04, rows: 2, rough: 0.12, opacity: 0.88 },
  generic: { r: 0.04, rows: 2, rough: 0.4 },
  jelly: { r: 0.03, rows: 0, rough: 0.14, opacity: 0.72 },
  sago: { r: 0.017, rows: 0, rough: 0.3, opacity: 0.92 },
  slice: { r: 0.135, rows: 0, rough: 0.5 },
};

const SINKS: ToppingKind[] = ["pearl", "bean", "cube", "pudding", "popping", "generic"];

type Topped = { pieces: Pieces; material: MeshStandardMaterial; kind: ToppingKind };

export class CupModel {
  /** Everything, with the middle of the cup's base at the origin. */
  readonly root = new Group();

  private readonly h = new Moving(CUP_SIZES.regular.h);
  private readonly rt = new Moving(CUP_SIZES.regular.rt);
  private readonly rb = new Moving(CUP_SIZES.regular.rb);
  private readonly fill = new Moving(0.9);
  private readonly split = new Moving(0.5);
  private readonly soft = new Moving(1);
  private readonly alpha = new Moving(1);
  private readonly sugar = new Moving(1);
  private readonly foam = new Moving(0);
  private readonly streak = new Moving(0);
  private readonly sealed = new Moving(1);
  private readonly tones: Record<"top" | "bottom" | "streak" | "foam" | "accent", [Moving, Moving, Moving]>;

  private readonly shell = new Turned(25);
  private readonly drink = new Turned(52, true);
  private readonly hidden = new Turned(52);
  private readonly lid = new Turned(9);
  private readonly shellOutline = new Float32Array(25 * 2);
  private readonly drinkOutline = new Float32Array(52 * 2);
  private readonly hiddenOutline = new Float32Array(52 * 2);
  private readonly lidOutline = new Float32Array(9 * 2);
  /** How far up the drink each row of it is, from 0 to 1; 2 for the top. */
  private readonly drinkRows = new Float32Array(52);

  private readonly shellBack = glass({ opacity: 0.07, roughness: 0.08, side: BackSide, shine: 0.55 });
  private readonly shellFront = glass({ opacity: 0.1, roughness: 0.05, side: FrontSide, shine: 1.15 });
  private readonly lidGlass = glass({ opacity: 0.4, roughness: 0.3, side: DoubleSide, shine: 0.9 });
  private readonly iceGlass = glass({ opacity: 0.22, roughness: 0.14, side: FrontSide, depthWrite: true, shine: 1.5 });
  private readonly solid = new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0, depthWrite: false });
  private readonly clear = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, transparent: true, depthWrite: false });
  private readonly depth = new MeshBasicMaterial({ colorWrite: false });
  private readonly strawPaint = new MeshStandardMaterial({ roughness: 0.42, metalness: 0, transparent: true });
  private readonly strawMouth = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 });
  private readonly shadowPaint: MeshBasicMaterial;
  private readonly glowPaint: MeshBasicMaterial;

  private readonly drinkMesh: Mesh;
  private readonly hiddenMesh: Mesh;
  private readonly lidMesh: Mesh;
  private readonly straw = new Group();
  private readonly shadow: Mesh;
  private readonly glow: Mesh;
  private readonly ice: Pieces;
  private readonly toppings = new Map<string, Topped>();
  private readonly gone: Topped[] = [];

  private readonly ball = new SphereGeometry(1, 18, 14);
  private readonly block = new RoundedBoxGeometry(2, 2, 2, 3, 0.36);
  private readonly round = new CylinderGeometry(1, 1, 0.16, 28);
  private readonly disc = softDisc();
  private sliceMap: CanvasTexture | null = null;

  private look: DrinkVisualState | null = null;
  private opaque = true;
  private dirty = true;
  private readonly streaks: { at: number; wide: number; long: number }[];

  constructor() {
    const tone = () => [new Moving(1), new Moving(1), new Moving(1)] as [Moving, Moving, Moving];
    this.tones = { top: tone(), bottom: tone(), streak: tone(), foam: tone(), accent: tone() };

    const random = seeded("streaks");
    this.streaks = Array.from({ length: 9 }, (_, i) => ({ at: (i / 9) * TAU + random() * 0.5, wide: 0.07 + random() * 0.1, long: 0.45 + random() * 0.5 }));

    this.shadowPaint = new MeshBasicMaterial({ map: this.disc, color: 0x1b1206, transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false });
    this.glowPaint = new MeshBasicMaterial({ map: this.disc, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
    const ground = new PlaneGeometry(1, 1);
    ground.rotateX(-Math.PI / 2);
    this.shadow = new Mesh(ground, this.shadowPaint);
    this.shadow.renderOrder = 1;
    this.glow = new Mesh(ground, this.glowPaint);
    this.glow.renderOrder = 2;
    this.glow.position.y = 0.002;
    this.shadow.position.y = 0.001;

    const back = new Mesh(this.shell.geometry, this.shellBack);
    back.renderOrder = 10;
    const front = new Mesh(this.shell.geometry, this.shellFront);
    front.renderOrder = 20;
    this.drinkMesh = new Mesh(this.drink.geometry, this.solid);
    this.hiddenMesh = new Mesh(this.hidden.geometry, this.depth);
    this.hiddenMesh.renderOrder = 1;
    this.lidMesh = new Mesh(this.lid.geometry, this.lidGlass);
    this.lidMesh.renderOrder = 22;

    const tube = new Mesh(new CylinderGeometry(0.056, 0.056, 1, 20, 1, true), this.strawPaint);
    tube.position.y = 0.5;
    const mouth = new Mesh(new CylinderGeometry(0.05, 0.05, 0.004, 20), this.strawMouth);
    mouth.position.y = 1;
    this.strawPaint.side = DoubleSide;
    tube.renderOrder = mouth.renderOrder = 11;
    this.straw.add(tube, mouth);

    this.ice = new Pieces(new RoundedBoxGeometry(0.165, 0.165, 0.165, 3, 0.026), this.iceGlass, 16, 12);

    for (const mesh of [back, front, this.drinkMesh, this.hiddenMesh, this.lidMesh]) mesh.frustumCulled = false;
    this.root.add(this.shadow, this.glow, back, this.drinkMesh, this.hiddenMesh, this.straw, this.ice.mesh, front, this.lidMesh);
  }

  /** The height the cup is heading for, and its width at the rim. */
  get dims(): CupDims {
    return { h: this.h.target, rt: this.rt.target, rb: this.rb.target };
  }

  /**
   * Draws this look from now on. With `animate`, it moves there: the cup
   * grows, ice and toppings drop in. `accent` is the shop's colour, for the
   * straw and the lid.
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

    const opaque = look.liquid.opacity >= 0.93;
    if (opaque !== this.opaque || first) {
      this.opaque = opaque;
      this.drinkMesh.material = opaque ? this.solid : this.clear;
      this.drinkMesh.renderOrder = opaque ? 0 : 14;
      this.hiddenMesh.visible = opaque;
    }
    this.alpha.go(opaque ? 1 : look.liquid.opacity, now, dur, opening);

    this.look = look;
    this.arrange(look, now, animate && !first);
    this.dirty = true;
  }

  /** The lid and straw, on (1) or off (0). They come down onto the cup, and lift away from it. */
  seal(on: boolean, now: number, animate: boolean): void {
    this.sealed.go(on ? 1 : 0, now, animate ? (on ? 520 : 380) : 0, on ? arrival : opening);
    this.dirty = true;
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

  /** Works out where everything in the drink goes, and sends it there. */
  private arrange(look: DrinkVisualState, now: number, animate: boolean): void {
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
              poses.push({ p: [Math.cos(a) * (c + wobble), y + wobble, Math.sin(a) * (c + wobble)], q: topping.kind === "pearl" || topping.kind === "popping" || topping.kind === "generic" ? new Quaternion() : turn(), s: scale });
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
          poses.push({ p: [Math.cos(a) * c, y, Math.sin(a) * c], q, s: [shape.r, shape.r, shape.r] });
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
          poses.push({ p: [Math.cos(a) * c, y, Math.sin(a) * c], q: sago ? new Quaternion() : turn(), s: sago ? [shape.r, shape.r, shape.r] : [shape.r * 0.9, shape.r * 1.5, shape.r * 0.9] });
        }
      }

      seen.add(key);
      let topped = this.toppings.get(key);
      if (!topped) {
        topped = this.make(topping.kind, topping.color);
        this.toppings.set(key, topped);
        this.root.add(topped.pieces.mesh);
      }
      topped.pieces.place(poses, above, now, animate, wait);
    }
    for (const [key, topped] of this.toppings) {
      if (seen.has(key)) continue;
      topped.pieces.place([], above, now, animate);
      this.toppings.delete(key);
      this.gone.push(topped);
    }

    const cubes: Pose[] = [];
    const random = seeded("ice");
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
      cubes.push({ p: [Math.cos(a) * c, y, Math.sin(a) * c], q, s: [1, 1, 1] });
    }
    this.ice.place(cubes, above, now, animate, wait);
  }

  private make(kind: ToppingKind, hex: string): Topped {
    const shape = SHAPES[kind];
    const material = new MeshStandardMaterial({ color: new Color(hex), roughness: shape.rough, metalness: 0, transparent: shape.opacity !== undefined, opacity: shape.opacity ?? 1, envMapIntensity: 1.1 });
    let geometry: BufferGeometry = this.ball;
    if (kind === "cube" || kind === "pudding" || kind === "jelly") geometry = this.block;
    if (kind === "slice") {
      geometry = this.round;
      this.sliceMap ??= sliceFace();
      material.map = this.sliceMap;
    }
    const capacity = kind === "sago" ? 160 : kind === "bean" ? 220 : kind === "slice" ? 8 : 140;
    return { pieces: new Pieces(geometry, material, capacity, shape.opacity !== undefined ? 11 : 3), material, kind };
  }

  /**
   * Moves everything to where it is at `now`, ready to be drawn. True while
   * anything is still moving: the picture needs drawing again.
   */
  step(now: number): boolean {
    let moving = false;
    for (const value of [this.h, this.rt, this.rb, this.fill, this.split, this.soft, this.alpha, this.sugar, this.foam, this.streak, this.sealed]) {
      if (value.step(now)) moving = true;
    }
    for (const tone of Object.values(this.tones)) for (const part of tone) if (part.step(now)) moving = true;
    if (moving || this.dirty) this.build();
    this.dirty = false;

    if (this.ice.step(now)) moving = true;
    for (const topped of this.toppings.values()) if (topped.pieces.step(now)) moving = true;
    for (let i = this.gone.length - 1; i >= 0; i--) {
      const topped = this.gone[i];
      if (topped.pieces.step(now)) moving = true;
      else if (topped.pieces.empty) {
        this.root.remove(topped.pieces.mesh);
        topped.pieces.mesh.dispose();
        topped.material.dispose();
        this.gone.splice(i, 1);
      }
    }
    return moving;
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

    // The drink, and the part of it that hides what is deep inside.
    const surface = FLOOR + this.fill.value * (h - FLOOR);
    const tall = surface - FLOOR;
    this.drinkMesh.visible = tall > 0.05;
    this.hiddenMesh.visible = this.opaque && tall > 0.05;
    if (tall > 0.05) {
      this.outline(this.drinkOutline, wall, WALL_GAP, surface, this.drinkRows);
      this.outline(this.hiddenOutline, wall, DEPTH_GAP, surface - 0.002, null);
      this.drink.shape(this.drinkOutline);
      this.hidden.shape(this.hiddenOutline);
      this.paint(tall);
    }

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
    this.lidGlass.opacity = 0.4 * sealed;
    this.lidGlass.color.copy(new Color(0xffffff).lerp(accent, 0.3));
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
    this.glow.scale.set(rb * 3.6, 1, rb * 3.2);
    this.glow.position.z = rb * 0.35;
    this.glowPaint.color.setRGB(this.tones.bottom[0].value, this.tones.bottom[1].value, this.tones.bottom[2].value, SRGBColorSpace);
    this.glowPaint.opacity = tall > 0.05 ? 0.34 * Math.min(1, this.fill.value * 1.4) : 0;
  }

  /** The drink's outline for a gap from the cup's side: across the floor, up the side, and back across the top. */
  private outline(out: Float32Array, wall: (y: number) => number, gap: number, surface: number, rows: Float32Array | null): void {
    const tall = surface - FLOOR;
    const corner = Math.min(0.03, tall * 0.4);
    let at = 0;
    const add = (r: number, y: number, up: number) => {
      if (rows) rows[at / 2] = up;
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
    const [from, to] = [FLOOR + corner, surface - 0.008];
    for (let k = 1; k <= 41; k++) {
      const y = from + ((to - from) * k) / 41;
      add(wall(y) - gap, y, (y - FLOOR) / tall);
    }
    add(wall(surface) - gap - 0.003, surface - 0.003, 1);
    add(wall(surface) - gap - 0.012, surface, 2);
    add((wall(surface) - gap) * 0.75, surface, 2);
    add((wall(surface) - gap) * 0.4, surface, 2);
    add(0, surface, 2);
  }

  /** Colours the drink: two colours meeting, syrup settled at the bottom, streaks down the side, foam on top. */
  private paint(tall: number): void {
    const colors = this.drink.colors!;
    const read = (name: keyof CupModel["tones"]) => this.tones[name].map((part) => part.value) as [number, number, number];
    const [top, bottom, streak, foam] = [read("top"), read("bottom"), read("streak"), read("foam")];
    const syrup: [number, number, number] = [bottom[0] * 0.6, bottom[1] * 0.46, bottom[2] * 0.36];
    const [split, sugar, streaked, alpha] = [this.split.value, this.sugar.value, this.streak.value, this.alpha.value];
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
        let a = alpha;

        const settled = sugar * (1 - smooth(0, 0.16 + 0.2 * sugar, v)) * 0.6;
        r += (syrup[0] - r) * settled;
        g += (syrup[1] - g) * settled;
        b += (syrup[2] - b) * settled;
        a += (1 - a) * settled * 0.5;

        if (streaked > 0 && !onTop) {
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
        } else if (onTop) {
          // The top of the drink catches the light.
          r += (1 - r) * 0.1;
          g += (1 - g) * 0.1;
          b += (1 - b) * 0.1;
          a = Math.max(a, 0.86);
        }

        color.setRGB(r, g, b, SRGBColorSpace);
        const at = (i * (SEGMENTS + 1) + j) * 4;
        colors[at] = color.r;
        colors[at + 1] = color.g;
        colors[at + 2] = color.b;
        colors[at + 3] = a;
      }
    }
    this.drink.colour();
  }

  dispose(): void {
    for (const topped of [...this.toppings.values(), ...this.gone]) {
      topped.pieces.mesh.dispose();
      topped.material.dispose();
    }
    this.ice.mesh.dispose();
    for (const turned of [this.shell, this.drink, this.hidden, this.lid]) turned.geometry.dispose();
    for (const geometry of [this.ball, this.block, this.round, this.shadow.geometry]) geometry.dispose();
    for (const material of [this.shellBack, this.shellFront, this.lidGlass, this.iceGlass, this.solid, this.clear, this.depth, this.strawPaint, this.strawMouth, this.shadowPaint, this.glowPaint]) material.dispose();
    this.disc.dispose();
    this.sliceMap?.dispose();
    this.straw.traverse((part) => {
      if (part instanceof Mesh) part.geometry.dispose();
    });
  }
}
