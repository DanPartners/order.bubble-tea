import { PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { CUP_SIZES } from "./dims";
import { CupModel } from "./model";
import type { DrinkVisualState } from "@/lib/drink-visuals";
import { arrival, Moving, travel } from "./ease";
import { aim, makeRenderer, makeScene, VIEWS, type View, type ViewName } from "./scene";
import { dressed } from "./textures";

/**
 * The cup, live, on a canvas (DAN-120). It draws only when something has
 * changed: a new look, a new view, a finger on the cup. Left alone it
 * costs nothing. It does nothing on a loop.
 *
 * A finger moves the cup itself (DAN-126). Across, it spins it, and the
 * drink is carried round. Up or down, it tips it, toward the eye or away:
 * tipped far enough, the lid and straw lift away, the camera steps back to
 * take in the whole cup, and what is in the cup can pour out; tipped right
 * over, all of it does, the drink and what is in it (DAN-127). A while
 * after it is let go, the cup is put right: turned back, stood up, filled
 * again. Where motion is to be kept down (`still`) none of that happens: a
 * finger turns the cup as it always did, and it goes back at once.
 */

/** How far the cup spins and tips for each pixel a finger moves. */
const SPIN = 0.011;
const TIP = 0.008;
/** The furthest the cup tips, toward the eye and away: right over, its mouth lower than its foot, so that everything in it falls out (DAN-127). */
const TIP_MOST = 2;
const TIP_LEAST = -2;
/** A finger spinning the cup wanders up and down this many pixels without tipping it. */
const WANDER = 24;
/** Tipped past this, the cup is open: its lid and straw are off. */
const OPENS = 0.12;
/** How long after it is let go the cup is put right. */
const RESTS = 3000;
/** Where an open cup is seen from: further back, and from higher, so what leaves it is seen to land. */
const HELD = { pitch: 0.46, zoom: 0.74, at: 0.3 };
/** Tipped past this the cup is nearly over, and is seen from further back still: what falls out of it lies wider than what pours from it (DAN-127). */
const NEARLY_OVER = 1.3;
const EMPTIED = { pitch: 0.46, zoom: 0.64, at: 0.3 };
/** How long the first drawing waits for the cup's textures, in thousandths of a second. The drink's photo or the flat cup is on show meanwhile. */
const PATIENCE = 1500;

export class CupStage {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly relight: () => void;
  private readonly unlight: () => void;
  private readonly camera = new PerspectiveCamera();
  private readonly model = new CupModel();
  private readonly still: boolean;
  private readonly onDrawn?: () => void;
  private readonly onHeld?: (held: boolean) => void;

  private readonly yaw = new Moving(VIEWS.whole.yaw);
  private readonly pitch = new Moving(VIEWS.whole.pitch);
  private readonly zoom = new Moving(VIEWS.whole.zoom);
  private readonly at = new Moving(VIEWS.whole.at);
  /** How far a finger has turned the cup from its view. */
  private readonly turned = new Moving(0);
  private readonly tipped = new Moving(0);

  private frame = 0;
  /** Whether the cup may be drawn yet: it is first drawn dressed, where it can be. */
  private ready = false;
  private drawn = false;
  private entered = false;
  private gone = false;
  private aspect = 1;
  private drag: { id: number; x: number; y: number; wandered: number; tipping: boolean } | null = null;
  /** Tipped open: the lid is off, the camera stands back, and the cup can spill. */
  private open = false;
  /** Tipped nearly over since it was opened: the camera has stepped back a second time, and stays there until the cup is put right. */
  private over = false;
  /** The view and the lid the page last asked for: what an open cup goes back to. */
  private wanted: View = VIEWS.whole;
  private sealed = true;
  private resting = 0;

  constructor(canvas: HTMLCanvasElement, options: { still: boolean; turnIn?: boolean; onDrawn?: () => void; onHeld?: (held: boolean) => void }) {
    this.canvas = canvas;
    this.still = options.still;
    // A cup that has travelled here is already in its place: it does not turn into view as well.
    this.entered = options.turnIn === false;
    this.onDrawn = options.onDrawn;
    this.onHeld = options.onHeld;
    this.renderer = makeRenderer(canvas);
    const made = makeScene(this.renderer);
    this.scene = made.scene;
    this.relight = made.light;
    this.unlight = made.dispose;
    this.scene.add(this.model.root);
    // Dressed after all, having been drawn without: drawn again.
    this.model.onDressed = () => this.ask();
    void dressed(PATIENCE).then(() => {
      this.ready = true;
      this.ask();
    });

    canvas.addEventListener("pointerdown", this.down);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerup", this.up);
    canvas.addEventListener("pointercancel", this.up);
    canvas.addEventListener("webglcontextlost", this.lost);
    canvas.addEventListener("webglcontextrestored", this.restored);
    document.addEventListener("visibilitychange", this.shown);
    window.addEventListener("pageshow", this.shown);
  }

  /** The canvas's size on the page, in CSS pixels. */
  resize(width: number, height: number): void {
    if (width < 2 || height < 2) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.aspect = width / height;
    this.ask();
  }

  look(look: DrinkVisualState, accent: string): void {
    const now = performance.now();
    // A new drink is not made in a cup that has been left tipped: it is put right first.
    if (this.open && !this.drag) this.recover();
    this.model.set(look, { now, animate: !this.still, accent });
    if (!this.entered) {
      // The cup turns into view, once.
      this.entered = true;
      if (!this.still) {
        this.yaw.go(this.yaw.target - 1.1, now, 0);
        this.yaw.go(this.yaw.value + 1.1, now, 1100, arrival);
      }
    }
    this.ask();
  }

  view(name: ViewName | View): void {
    this.wanted = typeof name === "string" ? VIEWS[name] : name;
    // An open cup keeps the view it is held in until it is put right.
    if (!this.open) this.see(this.wanted);
  }

  private see(view: View): void {
    const now = performance.now();
    const dur = this.still || !this.drawn ? 0 : 760;
    this.yaw.go(view.yaw, now, dur, travel);
    this.pitch.go(view.pitch, now, dur, travel);
    this.zoom.go(view.zoom, now, dur, travel);
    this.at.go(view.at, now, dur, travel);
    this.ask();
  }

  /** The lid and the straw: on, or lifted away. */
  seal(on: boolean): void {
    this.sealed = on;
    if (this.open) return;
    this.model.seal(on, performance.now(), !this.still && this.drawn);
    this.ask();
  }

  /** Tipped far enough: the lid and straw lift away, and the camera steps back. */
  private lift(): void {
    this.open = true;
    this.onHeld?.(true);
    this.model.seal(false, performance.now(), true);
    this.see({ ...HELD, yaw: this.wanted.yaw });
  }

  /** Puts the cup right: turned back the short way, stood up, filled again, and seen as the page last asked. */
  private readonly recover = (): void => {
    window.clearTimeout(this.resting);
    this.resting = 0;
    const now = performance.now();
    const full = Math.PI * 2;
    this.turned.go(this.turned.value - Math.round(this.turned.value / full) * full, now, 0);
    this.turned.go(0, now, this.still ? 0 : 720, travel);
    this.tipped.go(0, now, this.still ? 0 : 720, travel);
    if (this.open) {
      this.open = false;
      this.over = false;
      this.onHeld?.(false);
      // The lid waits for whatever has to drop back in.
      const back = this.model.recover(now);
      this.model.seal(this.sealed, now, true, back ? 1500 : 420);
      this.see(this.wanted);
    }
    this.ask();
  };

  /** Draws on the next frame, if nothing has asked already. */
  private ask(): void {
    if (this.frame || this.gone || !this.ready) return;
    this.frame = window.requestAnimationFrame(this.draw);
  }

  private readonly draw = (): void => {
    this.frame = 0;
    if (this.gone || this.renderer.getContext().isContextLost()) return;
    const now = performance.now();
    let moving = false;
    for (const value of [this.yaw, this.pitch, this.zoom, this.at, this.turned, this.tipped]) if (value.step(now)) moving = true;
    this.model.root.rotation.y = this.yaw.value + this.turned.value;
    if (!this.still) this.model.hold(this.turned.value, this.tipped.value, this.open, now);
    if (this.model.step(now)) moving = true;
    // Where motion is kept down the cup does not tip: a finger moving up raises the eye a little instead, as it always did.
    const pitch = Math.min(this.still ? 1.1 : 1.3, Math.max(0.02, this.pitch.value + (this.still ? this.tipped.value : 0)));
    // The frame is the tallest cup's, whatever the size: a larger cup is seen to be larger.
    aim(this.camera, { yaw: 0, pitch, zoom: this.zoom.value, at: this.at.value }, CUP_SIZES.large, this.aspect);
    this.renderer.render(this.scene, this.camera);
    if (!this.drawn) {
      this.drawn = true;
      this.onDrawn?.();
    }
    if (moving || this.drag) this.ask();
  };

  private readonly down = (event: PointerEvent): void => {
    if (this.drag) return;
    // A cup that is still tipped is taken up as it is: nothing has wandered.
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, wandered: 0, tipping: this.tipped.value !== 0 };
    this.canvas.setPointerCapture(event.pointerId);
    window.clearTimeout(this.resting);
    this.resting = 0;
    const now = performance.now();
    this.turned.go(this.turned.value, now, 0);
    this.tipped.go(this.tipped.value, now, 0);
    this.ask();
  };

  private readonly move = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.id) return;
    const now = performance.now();
    const [across, along] = [event.clientX - this.drag.x, event.clientY - this.drag.y];
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
    this.turned.go(this.turned.value + across * SPIN, now, 0);
    if (this.still) {
      this.tipped.go(Math.min(0.5, Math.max(-0.2, this.tipped.value + along * 0.004)), now, 0);
      return;
    }
    let tips = along;
    if (!this.drag.tipping) {
      this.drag.wandered += along;
      if (Math.abs(this.drag.wandered) < WANDER) return;
      // Past what a finger wanders, it is tipping: by what is over.
      this.drag.tipping = true;
      tips = this.drag.wandered - Math.sign(this.drag.wandered) * WANDER;
    }
    this.tipped.go(Math.min(TIP_MOST, Math.max(TIP_LEAST, this.tipped.value + tips * TIP)), now, 0);
    if (!this.open && Math.abs(this.tipped.value) > OPENS) this.lift();
    if (this.open && !this.over && Math.abs(this.tipped.value) > NEARLY_OVER) {
      this.over = true;
      this.see({ ...EMPTIED, yaw: this.wanted.yaw });
    }
  };

  private readonly up = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.id) return;
    this.drag = null;
    // Where motion is kept down the cup goes back at once. Otherwise it rests as it was left, and is then put right.
    if (this.still) this.recover();
    else this.resting = window.setTimeout(this.recover, RESTS);
    this.ask();
  };

  private readonly lost = (event: Event): void => {
    // Said so the browser gives the canvas back when it can.
    event.preventDefault();
  };

  private readonly restored = (): void => {
    this.relight();
    this.ask();
  };

  private readonly shown = (): void => {
    // A phone's browser may empty a canvas it has put aside: draw it again.
    if (document.visibilityState === "visible") this.ask();
  };

  dispose(): void {
    this.gone = true;
    window.cancelAnimationFrame(this.frame);
    window.clearTimeout(this.resting);
    this.canvas.removeEventListener("pointerdown", this.down);
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerup", this.up);
    this.canvas.removeEventListener("pointercancel", this.up);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.canvas.removeEventListener("webglcontextrestored", this.restored);
    document.removeEventListener("visibilitychange", this.shown);
    window.removeEventListener("pageshow", this.shown);
    this.model.dispose();
    this.unlight();
    this.renderer.dispose();
    // Given back at once: a browser allows a page only so many 3D canvases.
    this.renderer.forceContextLoss();
  }
}
