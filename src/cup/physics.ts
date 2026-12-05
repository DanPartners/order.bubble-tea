/**
 * What happens in a cup that is filled, turned and tipped (DAN-126), worked
 * out with nothing but numbers: no 3D library is used here, so all of it
 * can be tested on its own. Lengths are in tenths of a metre, as the cup's
 * are, and time is in seconds. Places are measured in the cup: the middle
 * of its foot at the origin, its axis up.
 *
 * Two things are worked out. The drink: a liquid's top stays level however
 * the cup is held, so in the cup it is a flat that leans, placed so that
 * the same amount of drink lies under it, and what rises past the lip is
 * poured away. And what is in the drink: each piece falls or floats by its
 * weight against the drink's, is carried round when the drink turns, and
 * knocks against the cup and the others.
 */

/** How hard things fall: the real figure, in these lengths. */
export const GRAVITY = 98;

/** The inside of a cup: wider at the rim, with a flat floor. `rb` is its radius where the height is 0. */
export type Cone = { h: number; rt: number; rb: number; floor: number };

/** A flat through the cup: the drink is where `nx·x + ny·y + nz·z` is no more than `d`. `n` points up out of the drink and is one long. */
export type Flat = { nx: number; ny: number; nz: number; d: number };

function frustum(cup: Cone, from: number, to: number): number {
  if (to <= from) return 0;
  const lean = (cup.rt - cup.rb) / cup.h;
  if (Math.abs(lean) < 1e-6) return Math.PI * cup.rb * cup.rb * (to - from);
  const [a, b] = [cup.rb + lean * from, cup.rb + lean * to];
  return (Math.PI * (b * b * b - a * a * a)) / (3 * lean);
}

/** How much of the cup lies under a flat. The flat may lean, but not past lying on its side. */
export function volumeUnder(cup: Cone, top: Flat): number {
  const { ny, d } = top;
  if (ny <= 0) return 0;
  const across = Math.hypot(top.nx, top.nz);
  if (across < 1e-6) return frustum(cup, cup.floor, Math.min(cup.h, Math.max(cup.floor, d / ny)));
  const lean = (cup.rt - cup.rb) / cup.h;
  // Up to `full` every level of the cup is under the flat from side to side; from `empty` up none of it is.
  const full = (d - across * cup.rb) / (ny + across * lean);
  const empty = ny - across * lean > 1e-6 ? (d + across * cup.rb) / (ny - across * lean) : Infinity;
  const from = Math.min(cup.h, Math.max(cup.floor, full));
  const to = Math.min(cup.h, Math.max(cup.floor, empty));
  let volume = frustum(cup, cup.floor, from);
  const slices = 24;
  const step = (to - from) / slices;
  if (step <= 0) return volume;
  for (let i = 0; i < slices; i++) {
    const y = from + (i + 0.5) * step;
    const r = cup.rb + lean * y;
    // The flat crosses this level along a line this far from the cup's axis.
    const c = (d - ny * y) / across;
    if (c >= r) volume += Math.PI * r * r * step;
    else if (c > -r) volume += (r * r * Math.acos(-c / r) + c * Math.sqrt(r * r - c * c)) * step;
  }
  return volume;
}

/** Where a flat that leans this way must be for this much of the cup to lie under it: its `d`. */
export function levelFor(cup: Cone, nx: number, ny: number, nz: number, volume: number): number {
  const across = Math.hypot(nx, nz);
  let low = ny * cup.floor - across * (cup.rb + ((cup.rt - cup.rb) * cup.floor) / cup.h);
  let high = ny * cup.h + across * cup.rt;
  const top: Flat = { nx, ny, nz, d: 0 };
  for (let i = 0; i < 34; i++) {
    top.d = (low + high) / 2;
    if (volumeUnder(cup, top) < volume) low = top.d;
    else high = top.d;
  }
  return (low + high) / 2;
}

/** The highest a flat that leans this way can stand before the drink runs over the lowest point of the lip: its `d` there. */
export function brim(cup: Cone, nx: number, ny: number, nz: number): number {
  return ny * cup.h - Math.hypot(nx, nz) * cup.rt;
}

/** The lowest point of the lip for a top that leans this way: where the drink runs over. Null while the cup stands straight. */
export function lip(cup: Cone, nx: number, nz: number): [number, number, number] | null {
  const across = Math.hypot(nx, nz);
  if (across < 1e-5) return null;
  return [(-nx / across) * cup.rt, cup.h, (-nz / across) * cup.rt];
}

/**
 * How high up the cup's side a flat stands along one bearing (`cx`, `sz` is
 * the way across the cup, one long). At the floor or under it, the flat
 * does not reach the side on that bearing: see `floorAt`.
 */
export function sideAt(cup: Cone, top: Flat, cx: number, sz: number): number {
  const across = top.nx * cx + top.nz * sz;
  const lean = (cup.rt - cup.rb) / cup.h;
  return (top.d - across * cup.rb) / (top.ny + across * lean);
}

/** How far from the cup's axis a flat comes down to the floor, along a bearing on which it does not reach the side. */
export function floorAt(cup: Cone, top: Flat, cx: number, sz: number): number {
  const across = top.nx * cx + top.nz * sz;
  const wide = cup.rb + ((cup.rt - cup.rb) * cup.floor) / cup.h;
  if (across < 1e-6) return wide;
  return Math.min(wide, Math.max(0, (top.d - top.ny * cup.floor) / across));
}

/**
 * Whether a cup held this way keeps nothing (DAN-127). `up` is how much of
 * straight up lies along the cup's axis: 1 standing, 0 on its side, under 0
 * with its mouth down. Once its lowest side slopes down to its mouth, the
 * drink runs out along it and what was in the drink slides after it.
 */
export function empties(cup: Cone, up: number): boolean {
  return up < (cup.rt - cup.rb) / Math.hypot(cup.h, cup.rt - cup.rb);
}

/** One thing in the drink: a pearl, a cube of ice. */
export type Body = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Its size, for knocking against things. */
  r: number;
  /** Its weight against the drink's: under 1 it floats, over 1 it sinks, at 1 it hangs where it is. */
  heavy: number;
  /** Over the lip and out of the cup. Its place is then measured from the ground under the cup, and `fall` moves it. */
  out: boolean;
  /** Carried by something else, or not yet let go: nothing here moves it, and nothing knocks against it. */
  held: boolean;
};

export function body(r: number, heavy: number): Body {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r, heavy, out: false, held: false };
}

/** The longest step taken at once: a longer time is taken in several. */
const STEP = 1 / 120;
/** How the drink slows what moves through it: a little at any speed, and more the faster it goes. */
const THICK = 6;
const THICKER = 14;
const AIR = 0.35;
/** How what is out of the drink is slowed as it slides against the cup or against its fellows: it slides from a cup tipped right over, and does not shoot from it (DAN-127). */
const RUB = 14;
/** How much of its speed a thing keeps when it strikes the cup. Under `SOFT` it does not bounce at all. */
const BOUNCE = 0.2;
const SOFT = 1.2;
/** How near the lip the pouring drink takes a thing out with it, and how long it is in going over. */
const TAKEN = 0.18;
const OVER = 0.14;
/** How long the drink takes to turn with a cup that is spun. */
const SPIN_UP = 0.8;
const ROUNDS = 4;

const CELL = 0.2;
const [ACROSS, UP] = [8, 16];
const [LEFT, DOWN] = [-0.8, -0.3];

/** Everything in one cup's drink, and how it moves. */
export class Contents {
  readonly bodies: Body[] = [];
  /** Those that went over the lip in the last step, for whoever keeps their places to move them to the ground. */
  readonly escaped: Body[] = [];
  /** Those out of the cup, as `fall` last found them. */
  private readonly lying: Body[] = [];
  /** How fast the drink turns in the cup: it stays behind when the cup is spun, and carries what is in it. */
  swirl = 0;
  /** Where the drink is running out, and how fast it pulls what floats near toward it. */
  readonly pull = { x: 0, y: 0, z: 0, speed: 0 };
  private spun = 0;
  private was = new Float32Array(0);
  private readonly head = new Int32Array(ACROSS * ACROSS * UP);
  private next = new Int32Array(64);
  private cell = new Int32Array(64);
  private touched = new Uint8Array(64);

  add(one: Body): void {
    this.bodies.push(one);
  }

  remove(one: Body): void {
    const at = this.bodies.indexOf(one);
    if (at >= 0) this.bodies.splice(at, 1);
  }

  /**
   * How far the one that has gone furthest has gone since this was last
   * asked. What lies in a pile is never quite still, but it goes nowhere:
   * this, asked now and again, is how to tell that everything has settled.
   */
  moved(): number {
    const bodies = this.bodies;
    let most = this.was.length === bodies.length * 3 ? 0 : Infinity;
    if (most > 0) this.was = new Float32Array(bodies.length * 3);
    const was = this.was;
    bodies.forEach((b, i) => {
      most = Math.max(most, Math.hypot(b.x - was[i * 3], b.y - was[i * 3 + 1], b.z - was[i * 3 + 2]));
      was[i * 3] = b.x;
      was[i * 3 + 1] = b.y;
      was[i * 3 + 2] = b.z;
    });
    return most;
  }

  /**
   * Moves everything on by `dt`. `top` is the drink's top, `down` the way
   * things fall, as the cup sees it. `spin` is how fast the cup is being
   * turned on its axis. A cup that is not `open` keeps everything in. The
   * answer is the speed of the fastest thing still in the cup.
   */
  step(dt: number, cup: Cone, top: Flat, down: readonly [number, number, number], spin: number, open: boolean): number {
    if (dt <= 0) return 0;
    // The drink keeps its own turning when the cup's changes, and then takes up the cup's.
    this.swirl = Math.min(14, Math.max(-14, this.swirl - (spin - this.spun))) * Math.exp(-dt / SPIN_UP);
    this.spun = spin;
    const steps = Math.max(1, Math.min(4, Math.ceil(dt / STEP - 1e-6)));
    let fastest = 0;
    for (let i = 0; i < steps; i++) fastest = this.advance(Math.min(dt / steps, STEP * 2), cup, top, down, open);
    return fastest;
  }

  private advance(h: number, cup: Cone, top: Flat, down: readonly [number, number, number], open: boolean): number {
    const bodies = this.bodies;
    if (this.touched.length < bodies.length) this.touched = new Uint8Array(bodies.length * 2);
    this.touched.fill(0);
    const pull = this.pull;
    for (const b of bodies) {
      if (b.held || b.out) continue;
      // How much of it is under the drink: the drink bears that much of its weight.
      const under = top.d - (top.nx * b.x + top.ny * b.y + top.nz * b.z);
      const wet = Math.min(1, Math.max(0, 0.5 + under / (2 * b.r)));
      const weight = GRAVITY * (1 - wet / b.heavy);
      // The drink where it is: turning in the cup, and running toward the lip if it is being poured.
      let [ux, uy, uz] = [this.swirl * b.z, 0, -this.swirl * b.x];
      if (pull.speed > 0 && wet > 0) {
        const [dx, dy, dz] = [pull.x - b.x, pull.y - b.y, pull.z - b.z];
        const far = Math.hypot(dx, dy, dz) || 1;
        const speed = pull.speed / (1 + (far / 0.22) * (far / 0.22)) / far;
        ux += dx * speed;
        uy += dy * speed;
        uz += dz * speed;
      }
      const drag = wet * (THICK + THICKER * Math.hypot(b.vx - ux, b.vy - uy, b.vz - uz));
      const ease = 1 / (1 + (drag + (1 - wet) * AIR) * h);
      b.vx = (b.vx + down[0] * weight * h + drag * h * ux) * ease;
      b.vy = (b.vy + down[1] * weight * h + drag * h * uy) * ease;
      b.vz = (b.vz + down[2] * weight * h + drag * h * uz) * ease;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
    }
    for (let round = 0; round < ROUNDS; round++) {
      this.knock();
      this.keep(cup, down, open);
    }
    let fastest = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.held || b.out) continue;
      if (this.touched[i]) {
        // What lies against something and has all but stopped, stops. What slides out of the drink rubs as it goes.
        const dry = Math.min(1, Math.max(0, 0.5 - (top.d - (top.nx * b.x + top.ny * b.y + top.nz * b.z)) / (2 * b.r)));
        const kept = Math.hypot(b.vx, b.vy, b.vz) < 0.25 ? 0.82 : Math.exp(-RUB * dry * h);
        b.vx *= kept;
        b.vy *= kept;
        b.vz *= kept;
      }
      fastest = Math.max(fastest, Math.hypot(b.vx - this.swirl * b.z, b.vy, b.vz + this.swirl * b.x));
    }
    return fastest;
  }

  /**
   * Keeps everything inside the cup: on its floor, within its side. Over
   * the lip of an open cup a thing is out, and so is one the pouring drink
   * takes with it. A cup that is not open and is held mouth down keeps
   * everything in at its rim, as its lid would.
   */
  private keep(cup: Cone, down: readonly [number, number, number], open: boolean): void {
    const lean = (cup.rt - cup.rb) / cup.h;
    const bodies = this.bodies;
    const pull = this.pull;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.held || b.out) continue;
      if (open && pull.speed > 0 && Math.hypot(pull.x - b.x, pull.y - b.y, pull.z - b.z) < b.r + TAKEN) {
        // It goes over the lip with the drink: thrown just hard enough to clear it.
        b.vx = (pull.x - b.x) / OVER - (down[0] * GRAVITY * OVER) / 2;
        b.vy = (pull.y - b.y) / OVER - (down[1] * GRAVITY * OVER) / 2;
        b.vz = (pull.z - b.z) / OVER - (down[2] * GRAVITY * OVER) / 2;
        b.out = true;
        this.escaped.push(b);
        continue;
      }
      if (b.y < cup.floor + b.r) {
        b.y = cup.floor + b.r;
        if (b.vy < 0) b.vy = b.vy < -SOFT ? -b.vy * BOUNCE : 0;
        this.touched[i] = 1;
      }
      if (!open && down[1] > 0 && b.y > cup.h - b.r && b.y < cup.h + b.r) {
        // Held mouth down with its lid on: the lid is there, whatever presses on it.
        b.y = cup.h - b.r;
        if (b.vy > 0) b.vy = 0;
        this.touched[i] = 1;
      }
      const across = Math.hypot(b.x, b.z);
      const within = b.y <= cup.h;
      if (!within && open) {
        // Past the rim: out once it is clear of the mouth, and at once from a cup held mouth down, which nothing falls back into.
        if (across > cup.rt || down[1] > 0) {
          b.out = true;
          this.escaped.push(b);
        }
        continue;
      }
      // Above the rim of a cup that is not open, the side goes straight on up: what drops in cannot miss.
      const slope = within ? lean : 0;
      const level = 1 / Math.hypot(1, slope);
      const room = ((within ? cup.rb + lean * b.y : cup.rt) - across) * level - b.r;
      if (room >= 0 || across < 1e-6) continue;
      const [nx, ny, nz] = [(-b.x / across) * level, slope * level, (-b.z / across) * level];
      b.x -= nx * room;
      b.y -= ny * room;
      b.z -= nz * room;
      const into = b.vx * nx + b.vy * ny + b.vz * nz;
      if (into < 0) {
        const back = into < -SOFT ? 1 + BOUNCE : 1;
        b.vx -= nx * into * back;
        b.vy -= ny * into * back;
        b.vz -= nz * into * back;
      }
      this.touched[i] = 1;
    }
  }

  /** Parts whatever overlaps, the lighter giving way more, and stops each pair closing on one another. */
  private knock(): void {
    const bodies = this.bodies;
    const count = bodies.length;
    if (this.next.length < count) {
      this.next = new Int32Array(count * 2);
      this.cell = new Int32Array(count * 2);
    }
    const { head, next, cell } = this;
    head.fill(-1);
    for (let i = 0; i < count; i++) {
      const b = bodies[i];
      cell[i] = -1;
      if (b.held || b.out) continue;
      const [cx, cy, cz] = [Math.floor((b.x - LEFT) / CELL), Math.floor((b.y - DOWN) / CELL), Math.floor((b.z - LEFT) / CELL)];
      if (cx < 0 || cx >= ACROSS || cz < 0 || cz >= ACROSS || cy < 0 || cy >= UP) continue;
      const at = cx + ACROSS * (cz + ACROSS * cy);
      cell[i] = at;
      next[i] = head[at];
      head[at] = i;
    }
    for (let i = 0; i < count; i++) {
      if (cell[i] < 0) continue;
      const a = bodies[i];
      const cx = cell[i] % ACROSS;
      const cz = Math.floor(cell[i] / ACROSS) % ACROSS;
      const cy = Math.floor(cell[i] / (ACROSS * ACROSS));
      for (let y = Math.max(0, cy - 1); y <= Math.min(UP - 1, cy + 1); y++) {
        for (let z = Math.max(0, cz - 1); z <= Math.min(ACROSS - 1, cz + 1); z++) {
          for (let x = Math.max(0, cx - 1); x <= Math.min(ACROSS - 1, cx + 1); x++) {
            for (let j = head[x + ACROSS * (z + ACROSS * y)]; j >= 0; j = next[j]) {
              if (j <= i) continue;
              const b = bodies[j];
              const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
              const reach = a.r + b.r;
              const apart = dx * dx + dy * dy + dz * dz;
              if (apart >= reach * reach) continue;
              const far = Math.sqrt(apart);
              // Two in the same place part along any line: up will do.
              const [nx, ny, nz] = far > 1e-6 ? [dx / far, dy / far, dz / far] : [0, 1, 0];
              const [ma, mb] = [a.r * a.r * a.r, b.r * b.r * b.r];
              const [ga, gb] = [mb / (ma + mb), ma / (ma + mb)];
              const over = reach - far;
              a.x -= nx * over * ga;
              a.y -= ny * over * ga;
              a.z -= nz * over * ga;
              b.x += nx * over * gb;
              b.y += ny * over * gb;
              b.z += nz * over * gb;
              const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
              if (closing < 0) {
                a.vx += nx * closing * ga;
                a.vy += ny * closing * ga;
                a.vz += nz * closing * ga;
                b.vx -= nx * closing * gb;
                b.vy -= ny * closing * gb;
                b.vz -= nz * closing * gb;
              }
              this.touched[i] = this.touched[j] = 1;
            }
          }
        }
      }
    }
  }

  /**
   * What has left the cup falls to the ground and comes to rest there,
   * beside what lies there already and not in it (DAN-127). The answer is
   * the speed of the fastest of them.
   */
  fall(dt: number): number {
    const lying = this.lying;
    lying.length = 0;
    for (const b of this.bodies) if (b.out && !b.held) lying.push(b);
    if (dt <= 0 || lying.length === 0) return 0;
    const steps = Math.max(1, Math.min(4, Math.ceil(dt / (STEP * 2) - 1e-6)));
    const h = Math.min(dt / steps, STEP * 4);
    for (let step = 0; step < steps; step++) {
      for (const b of lying) {
        b.vy -= GRAVITY * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.z += b.vz * h;
      }
      // Each pair that overlaps parts, the smaller giving way more; one that comes down on another slides off it.
      for (let i = 0; i < lying.length; i++) {
        const a = lying[i];
        for (let j = i + 1; j < lying.length; j++) {
          const b = lying[j];
          const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
          const reach = a.r + b.r;
          const apart = dx * dx + dy * dy + dz * dz;
          if (apart >= reach * reach) continue;
          const far = Math.sqrt(apart);
          const [nx, ny, nz] = far > 1e-6 ? [dx / far, dy / far, dz / far] : [0.6, 0, 0.8];
          const [ma, mb] = [a.r * a.r * a.r, b.r * b.r * b.r];
          const [ga, gb] = [mb / (ma + mb), ma / (ma + mb)];
          const over = reach - far;
          a.x -= nx * over * ga;
          a.y -= ny * over * ga;
          a.z -= nz * over * ga;
          b.x += nx * over * gb;
          b.y += ny * over * gb;
          b.z += nz * over * gb;
          const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
          if (closing < 0) {
            a.vx += nx * closing * ga;
            a.vy += ny * closing * ga;
            a.vz += nz * closing * ga;
            b.vx -= nx * closing * gb;
            b.vy -= ny * closing * gb;
            b.vz -= nz * closing * gb;
          }
        }
      }
      for (const b of lying) {
        if (b.y > b.r) continue;
        b.y = b.r;
        b.vy = b.vy < -SOFT * 2 ? -b.vy * BOUNCE : 0;
        const grip = Math.exp(-7 * h);
        b.vx *= grip;
        b.vz *= grip;
        if (Math.hypot(b.vx, b.vz) < 0.05) b.vx = b.vz = 0;
      }
    }
    let fastest = 0;
    for (const b of lying) fastest = Math.max(fastest, Math.hypot(b.vx, b.vy, b.vz));
    return fastest;
  }
}
