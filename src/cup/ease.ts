/**
 * The site's three curves (the UI and Motion Standard), as functions of time
 * from 0 to 1, for what the cup animates itself: CSS cannot reach inside a
 * 3D picture.
 */
export type Ease = (t: number) => number;

/** A CSS cubic-bezier as a function. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a: number, b: number, t: number) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-5) break;
      t -= (at(x1, x2, t) - x) / d;
    }
    if (!(t >= 0 && t <= 1)) {
      // Newton's method left the range: halve the way there instead.
      let [lo, hi] = [0, 1];
      t = x;
      for (let i = 0; i < 24; i++) {
        if (at(x1, x2, t) < x) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return at(y1, y2, t);
  };
}

/** Something crossing from one place to another. */
export const travel = bezier(0.45, 0, 0.1, 1);
/** Something coming to rest. */
export const arrival = bezier(0.25, 0.8, 0.25, 1);
/** Something opening or closing. */
export const opening = bezier(0.45, 0, 0.2, 1);

/** A number on its way to another, and where it is at a given time. */
export class Moving {
  value: number;
  private from: number;
  private to: number;
  private start = 0;
  private dur = 0;
  private ease: Ease = travel;

  constructor(value: number) {
    this.value = this.from = this.to = value;
  }

  get target(): number {
    return this.to;
  }

  /** Heads for `to`, over `dur` milliseconds from `now`; 0 is there at once. */
  go(to: number, now: number, dur: number, ease: Ease = travel, delay = 0): void {
    if (dur <= 0) {
      this.value = this.from = this.to = to;
      this.dur = 0;
      return;
    }
    if (to === this.to && this.dur > 0) return;
    if (to === this.value && this.dur === 0) return;
    this.from = this.value;
    this.to = to;
    this.start = now + delay;
    this.dur = dur;
    this.ease = ease;
  }

  /** Moves to where it is at `now`. True while it is still on its way. */
  step(now: number): boolean {
    if (this.dur === 0) return false;
    const t = (now - this.start) / this.dur;
    if (t >= 1) {
      this.value = this.to;
      this.dur = 0;
      return false;
    }
    this.value = t <= 0 ? this.from : this.from + (this.to - this.from) * this.ease(t);
    return true;
  }
}
