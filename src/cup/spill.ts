import { CanvasTexture, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, Vector3 } from "three";
import { seeded } from "./dims";
import { GRAVITY } from "./physics";

/**
 * The drink that leaves a tipped cup (DAN-126): drops falling from its lip,
 * and the pool they make on the ground. It is for show. Nothing about the
 * order changes, and the pool is gone once the cup is set right. Places
 * here are measured from the ground under the cup, which does not turn
 * with the cup.
 */
type Drop = { p: Vector3; v: Vector3; r: number };

const DROPS = 240;
/** One drop stands for more drink than it holds: a real stream is far too many drops to draw. */
const STANDS_FOR = 8;
/** The most drops begun in one step. */
const AT_ONCE = 10;
/** The smallest and the largest a drop is. */
const [FINE, FAT] = [0.011, 0.034];

const UP = new Vector3(0, 1, 0);
const matrix = new Matrix4();
const turn = new Quaternion();
const size = new Vector3();
const way = new Vector3();

/** The pool's edge: round, but not a circle. */
function poolEdge(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#000";
  pen.fillRect(0, 0, 256, 256);
  pen.translate(128, 128);
  pen.filter = "blur(3px)";
  pen.fillStyle = "#fff";
  pen.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const r = 112 * (0.84 + 0.07 * Math.sin(a * 3 + 1) + 0.045 * Math.sin(a * 5 + 2.3) + 0.03 * Math.sin(a * 8 + 0.4));
    pen.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  pen.closePath();
  pen.fill();
  return new CanvasTexture(canvas);
}

export class Spill {
  readonly group = new Group();
  private readonly drops: Drop[] = [];
  private readonly ball = new SphereGeometry(1, 10, 8);
  private readonly flat = new PlaneGeometry(1, 1);
  private readonly edge = poolEdge();
  private readonly paint = new MeshStandardMaterial({ roughness: 0.06, transparent: true, envMapIntensity: 1.5 });
  private readonly poolPaint = new MeshStandardMaterial({ roughness: 0.05, transparent: true, alphaMap: this.edge, depthWrite: false });
  private readonly mesh = new InstancedMesh(this.ball, this.paint, DROPS);
  private readonly pool = new Mesh(this.flat, this.poolPaint);
  private readonly random = seeded("spill");
  /** Drink that has left the cup and not yet been made into drops. */
  private owed = 0;
  /** Drink on the ground, and how wide its pool is now. */
  private pooled = 0;
  private wide = 0;
  private solid = 1;
  private drying = false;
  private dry = 1;

  constructor() {
    this.flat.rotateX(-Math.PI / 2);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.pool.renderOrder = 3.5;
    this.pool.position.y = 0.004;
    this.pool.visible = false;
    this.group.add(this.pool, this.mesh);
  }

  /** Whether any drink is out of the cup. */
  get any(): boolean {
    return this.drops.length > 0 || this.pooled > 0;
  }

  /** The drink's colour, and how far from clear it is (0 to 1). */
  colour(r: number, g: number, b: number, solid: number): void {
    this.paint.color.setRGB(r, g, b, SRGBColorSpace);
    this.poolPaint.color.setRGB(r, g, b, SRGBColorSpace);
    this.solid = solid;
    this.paint.opacity = 0.35 + 0.6 * solid;
  }

  /** This much drink leaves the cup at `from` over `dt` seconds, going `toward` (a level direction) at `speed`. */
  pour(amount: number, from: Vector3, toward: Vector3, speed: number, dt: number): void {
    this.owed += amount;
    if (this.drying) {
      // A cup tipped again before the pool has dried: the pool is wet again.
      this.drying = false;
      this.dry = 1;
    }
    const random = this.random;
    // A trickle is of fine drops and a gush of fat ones: either way they follow close on one another.
    const about = Math.min(FAT, Math.max(FINE, Math.cbrt(this.owed / (AT_ONCE * 0.6 * (4 / 3) * Math.PI * STANDS_FOR))));
    for (let made = 0; made < AT_ONCE && this.owed > 0 && this.drops.length < DROPS; made++) {
      const r = about * (0.75 + random() * 0.5);
      this.owed -= (4 / 3) * Math.PI * r * r * r * STANDS_FOR;
      // Across the lip, not all from one point.
      way.crossVectors(UP, toward).multiplyScalar((random() - 0.5) * 0.09);
      const quick = speed * (0.7 + random() * 0.6);
      const drop = {
        p: from.clone().add(way).addScaledVector(toward, random() * 0.03),
        v: new Vector3(toward.x * quick + (random() - 0.5) * 0.3, 0.2 + random() * 0.5, toward.z * quick + (random() - 0.5) * 0.3),
        r,
      };
      // They left at different moments within this time: each is that much further on its way.
      const since = random() * dt;
      drop.p.addScaledVector(drop.v, since).y -= (GRAVITY * since * since) / 2;
      drop.v.y -= GRAVITY * since;
      this.drops.push(drop);
    }
    // What cannot be drawn as drops goes straight to the pool.
    if (this.owed > 0.012) {
      this.land(this.owed - 0.012, from.x + toward.x * 0.2, from.z + toward.z * 0.2);
      this.owed = 0.012;
    }
  }

  private land(amount: number, x: number, z: number): void {
    const share = amount / (this.pooled + amount);
    this.pool.position.x += (x - this.pool.position.x) * share;
    this.pool.position.z += (z - this.pool.position.z) * share;
    this.pooled += amount;
  }

  /** The pool dries away. */
  mop(): void {
    if (this.pooled > 0) this.drying = true;
    this.owed = 0;
  }

  /** Moves the drops on. True while anything here is still changing. */
  step(dt: number): boolean {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i];
      drop.v.y -= GRAVITY * dt;
      drop.p.addScaledVector(drop.v, dt);
      if (drop.p.y > drop.r * 0.4) continue;
      if (!this.drying) this.land((4 / 3) * Math.PI * drop.r * drop.r * drop.r * STANDS_FOR, drop.p.x, drop.p.z);
      this.drops.splice(i, 1);
    }
    this.drops.forEach((drop, i) => {
      // A falling drop is drawn out along its fall.
      const speed = drop.v.length();
      turn.setFromUnitVectors(UP, way.copy(drop.v).divideScalar(speed || 1));
      size.set(drop.r * 0.85, drop.r * (1 + Math.min(3.4, speed * 0.3)), drop.r * 0.85);
      this.mesh.setMatrixAt(i, matrix.compose(drop.p, turn, size));
    });
    this.mesh.count = this.drops.length;
    this.mesh.instanceMatrix.needsUpdate = true;

    let changing = this.drops.length > 0;
    if (this.drying) {
      this.dry = Math.max(0, this.dry - dt / 0.5);
      changing = true;
      if (this.dry === 0) {
        this.drying = false;
        this.dry = 1;
        this.pooled = 0;
        this.wide = 0;
        this.pool.position.set(0, 0.004, 0);
      }
    }
    const want = this.pooled > 0 ? Math.min(0.62, 0.14 + 1.1 * Math.sqrt(this.pooled)) : 0;
    if (Math.abs(want - this.wide) > 0.002) {
      this.wide += (want - this.wide) * (1 - Math.exp(-dt * 5));
      changing = true;
    }
    this.pool.visible = this.wide > 0.01;
    this.pool.scale.set(this.wide * 2, 1, this.wide * 1.8);
    this.poolPaint.opacity = this.solid * 0.92 * (this.drying ? this.dry : 1);
    return changing;
  }

  dispose(): void {
    this.mesh.dispose();
    this.ball.dispose();
    this.flat.dispose();
    this.edge.dispose();
    this.paint.dispose();
    this.poolPaint.dispose();
  }
}
