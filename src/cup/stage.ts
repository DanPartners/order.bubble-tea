import { PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { CUP_SIZES } from "./dims";
import { CupModel } from "./model";
import type { DrinkVisualState } from "@/lib/drink-visuals";
import { arrival, Moving, travel } from "./ease";
import { aim, makeRenderer, makeScene, VIEWS, type View, type ViewName } from "./scene";

/**
 * The cup, live, on a canvas (DAN-120). It draws only when something has
 * changed: a new look, a new view, a finger turning the cup. Left alone it
 * costs nothing. It does nothing on a loop.
 */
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

  private readonly yaw = new Moving(VIEWS.whole.yaw);
  private readonly pitch = new Moving(VIEWS.whole.pitch);
  private readonly zoom = new Moving(VIEWS.whole.zoom);
  private readonly at = new Moving(VIEWS.whole.at);
  /** How far a finger has turned the cup from its view. */
  private readonly turned = new Moving(0);
  private readonly tipped = new Moving(0);

  private frame = 0;
  private drawn = false;
  private entered = false;
  private gone = false;
  private aspect = 1;
  private drag: { id: number; x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement, options: { still: boolean; turnIn?: boolean; onDrawn?: () => void }) {
    this.canvas = canvas;
    this.still = options.still;
    // A cup that has travelled here is already in its place: it does not turn into view as well.
    this.entered = options.turnIn === false;
    this.onDrawn = options.onDrawn;
    this.renderer = makeRenderer(canvas);
    const made = makeScene(this.renderer);
    this.scene = made.scene;
    this.relight = made.light;
    this.unlight = made.dispose;
    this.scene.add(this.model.root);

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
    const view = typeof name === "string" ? VIEWS[name] : name;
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
    this.model.seal(on, performance.now(), !this.still && this.drawn);
    this.ask();
  }

  /** Draws on the next frame, if nothing has asked already. */
  private ask(): void {
    if (this.frame || this.gone) return;
    this.frame = window.requestAnimationFrame(this.draw);
  }

  private readonly draw = (): void => {
    this.frame = 0;
    if (this.gone || this.renderer.getContext().isContextLost()) return;
    const now = performance.now();
    let moving = this.model.step(now);
    for (const value of [this.yaw, this.pitch, this.zoom, this.at, this.turned, this.tipped]) if (value.step(now)) moving = true;
    this.model.root.rotation.y = this.yaw.value + this.turned.value;
    const pitch = Math.min(1.1, Math.max(0.02, this.pitch.value + this.tipped.value));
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
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
    const now = performance.now();
    this.turned.go(this.turned.value, now, 0);
    this.tipped.go(this.tipped.value, now, 0);
    this.ask();
  };

  private readonly move = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.id) return;
    const now = performance.now();
    this.turned.go(this.turned.value + (event.clientX - this.drag.x) * 0.011, now, 0);
    this.tipped.go(Math.min(0.5, Math.max(-0.2, this.tipped.value + (event.clientY - this.drag.y) * 0.004)), now, 0);
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
  };

  private readonly up = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.id) return;
    this.drag = null;
    // Let go, the cup turns back to its view, the short way round.
    const now = performance.now();
    const full = Math.PI * 2;
    const rest = this.turned.value - Math.round(this.turned.value / full) * full;
    this.turned.go(rest, now, 0);
    this.turned.go(0, now, this.still ? 0 : 720, travel);
    this.tipped.go(0, now, this.still ? 0 : 720, travel);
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
