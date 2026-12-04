import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, Scene, WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { STRAW_ABOVE, type CupDims } from "./dims";

/**
 * What the cup is drawn with and lit by, shared by the live stage and the
 * picture maker: a renderer on a see-through canvas (the page's own colours
 * show behind the cup), a room to reflect in the plastic, and one light.
 */
export function makeRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/** A scene with its room and its light. Call `light()` again after the browser gives a lost canvas back. */
export function makeScene(renderer: WebGLRenderer): { scene: Scene; light: () => void; dispose: () => void } {
  const scene = new Scene();
  const key = new DirectionalLight(0xfff4e6, 1.5);
  key.position.set(-2.2, 3.4, 2.6);
  const rim = new DirectionalLight(0xffffff, 0.5);
  rim.position.set(2.4, 1.2, -2);
  scene.add(key, rim);
  let room: Scene["environment"] = null;
  const light = () => {
    scene.environment?.dispose();
    const maker = new PMREMGenerator(renderer);
    const source = new RoomEnvironment();
    // Two tall lamps, as a photographer stands them by a glass: the long highlights down the cup's side.
    const lamp = new BoxGeometry(1, 1, 1);
    const paints = [new MeshBasicMaterial({ color: 0xffffff }), new MeshBasicMaterial({ color: 0xffffff })];
    paints[0].color.setScalar(34);
    paints[1].color.setScalar(12);
    const near = new Mesh(lamp, paints[0]);
    near.position.set(-8.5, 6.5, 10);
    near.scale.set(1.5, 15, 1.5);
    const far = new Mesh(lamp, paints[1]);
    far.position.set(11, 6, 3);
    far.scale.set(1.2, 13, 1.2);
    source.add(near, far);
    scene.environment = maker.fromScene(source, 0.03).texture;
    scene.environmentIntensity = 0.95;
    source.dispose();
    lamp.dispose();
    paints.forEach((paint) => paint.dispose());
    maker.dispose();
    room = scene.environment;
  };
  light();
  return {
    scene,
    light,
    dispose: () => {
      room?.dispose();
      key.dispose();
      rim.dispose();
    },
  };
}

/**
 * Where the cup is looked at from. The cup turns (`yaw`); the camera only
 * rises (`pitch`) and comes closer (`zoom`, 1 being the whole cup with its
 * straw in the frame). `at` is the height looked at, from 0 at the base to
 * 1 at the top of the straw.
 */
export type View = { yaw: number; pitch: number; zoom: number; at: number };

export const VIEWS = {
  /** The whole cup, turned a little. */
  whole: { yaw: 0.5, pitch: 0.14, zoom: 1, at: 0.5 },
  /** Low, by the syrup at the bottom. */
  sugar: { yaw: 0.05, pitch: 0.09, zoom: 1.42, at: 0.26 },
  /** From above, into the open cup. */
  ice: { yaw: 1.05, pitch: 0.46, zoom: 1.4, at: 0.56 },
  /** Close on the bottom, where the pearls settle. */
  toppings: { yaw: -0.5, pitch: 0.07, zoom: 1.5, at: 0.24 },
} satisfies Record<string, View>;

export type ViewName = keyof typeof VIEWS;

export const FIELD = 24;

/** Puts the camera for a view of a cup of these dimensions, in a picture this much wider than tall. */
export function aim(camera: PerspectiveCamera, view: View, dims: CupDims, aspect: number): void {
  const tall = dims.h + STRAW_ABOVE + 0.1;
  const wide = (dims.rt + 0.08) * 2;
  const half = Math.tan((FIELD * Math.PI) / 360);
  const distance = (Math.max(tall / 2 / half, wide / 2 / (half * aspect)) * 1.07) / view.zoom;
  const y = -0.04 + tall * view.at;
  camera.fov = FIELD;
  camera.aspect = aspect;
  camera.near = 0.1;
  camera.far = 60;
  camera.position.set(0, y + Math.sin(view.pitch) * distance, Math.cos(view.pitch) * distance);
  camera.lookAt(0, y, 0);
  camera.updateProjectionMatrix();
}
