import { PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { drinkVisualKey, type DrinkVisualState } from "@/lib/drink-visuals";
import { CUP_SIZES } from "./dims";
import { CupModel } from "./model";
import { aim, makeRenderer, makeScene, VIEWS } from "./scene";
import { dressed } from "./textures";

/**
 * Still pictures of cups, for the menu and the bill (DAN-120): the same 3D
 * cup as the live one, drawn once and kept. One hidden canvas draws them
 * all, one a frame, so a menu of drinks costs one 3D context, not one each.
 */
export type PictureSize = "card" | "line";

/** In real pixels: sharp on a phone's screen at the size the page shows them. */
const SIZES: Record<PictureSize, [number, number]> = { card: [360, 468], line: [132, 172] };
const KEPT = 40;
/** How much of a picture, at its foot, the ground thins out over. */
const FOOT = 0.035;
/** How long the first picture waits for the cup's textures, in thousandths of a second. */
const PATIENCE = 1500;

type Job = { key: string; look: DrinkVisualState; accent: string; size: PictureSize; done: (picture: HTMLCanvasElement | null) => void };

let maker: { renderer: WebGLRenderer; scene: Scene; model: CupModel; camera: PerspectiveCamera } | null = null;
let broken = false;
let running = false;
const waiting: Job[] = [];
const kept = new Map<string, HTMLCanvasElement>();
const asked = new Map<string, Promise<HTMLCanvasElement | null>>();

function start(): typeof maker {
  if (maker || broken) return maker;
  try {
    const canvas = document.createElement("canvas");
    const renderer = makeRenderer(canvas);
    renderer.setPixelRatio(1);
    const { scene } = makeScene(renderer);
    const model = new CupModel();
    scene.add(model.root);
    canvas.addEventListener("webglcontextlost", () => {
      // Whatever is kept stays; the next picture starts a new maker.
      maker = null;
    });
    maker = { renderer, scene, model, camera: new PerspectiveCamera() };
  } catch {
    broken = true;
  }
  return maker;
}

function work(): void {
  const job = waiting.shift();
  if (!job) {
    running = false;
    return;
  }
  const made = start();
  let picture: HTMLCanvasElement | null = null;
  if (made) {
    try {
      const [width, height] = SIZES[job.size];
      made.renderer.setSize(width, height, false);
      made.model.set(job.look, { now: 0, animate: false, accent: job.accent });
      made.model.seal(true, 0, false);
      made.model.step(0);
      made.model.root.rotation.y = VIEWS.whole.yaw;
      aim(made.camera, VIEWS.whole, CUP_SIZES[job.look.size], width / height);
      made.renderer.render(made.scene, made.camera);
      picture = document.createElement("canvas");
      picture.width = width;
      picture.height = height;
      const pen = picture.getContext("2d")!;
      pen.drawImage(made.renderer.domElement, 0, 0);
      // The shadow the cup stands in runs off the foot of the picture: it thins to nothing there, so no edge is seen.
      const from = Math.round(height * (1 - FOOT));
      const thin = pen.createLinearGradient(0, from, 0, height);
      thin.addColorStop(0, "rgba(0, 0, 0, 0)");
      thin.addColorStop(1, "rgba(0, 0, 0, 1)");
      pen.globalCompositeOperation = "destination-out";
      pen.fillStyle = thin;
      pen.fillRect(0, from, width, height - from);
      kept.set(job.key, picture);
      // The oldest goes when there are too many.
      if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
    } catch {
      picture = null;
    }
  }
  job.done(picture);
  asked.delete(job.key);
  window.requestAnimationFrame(work);
}

function keyOf(look: DrinkVisualState, accent: string, size: PictureSize): string {
  return `${size}|${accent}|${drinkVisualKey(look)}`;
}

/** The picture of this look, if it has been drawn already. */
export function pictureNow(look: DrinkVisualState, accent: string, size: PictureSize): HTMLCanvasElement | null {
  return kept.get(keyOf(look, accent, size)) ?? null;
}

/** The picture of this look, drawn if it has not been. Null where 3D cannot be drawn. */
export function picture(look: DrinkVisualState, accent: string, size: PictureSize): Promise<HTMLCanvasElement | null> {
  const key = keyOf(look, accent, size);
  const have = kept.get(key);
  if (have) return Promise.resolve(have);
  const already = asked.get(key);
  if (already) return already;
  const promise = new Promise<HTMLCanvasElement | null>((done) => {
    waiting.push({ key, look, accent, size, done });
    if (!running) {
      running = true;
      // The cup is drawn dressed, where it can be: the first picture waits a moment for that.
      void dressed(PATIENCE).then(() => window.requestAnimationFrame(work));
    }
  });
  asked.set(key, promise);
  return promise;
}
