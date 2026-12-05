import { AmbientLight, BackSide, BufferAttribute, DirectionalLight, DoubleSide, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, PlaneGeometry, Scene, SphereGeometry, WebGLRenderer } from "three";
import type { CupDims } from "./dims";
import { FIELD, fit, heightAt, WHOLE_PITCH } from "./frame";

/**
 * What the cup is drawn with and lit by, shared by the live stage and the
 * picture maker: a renderer on a see-through canvas (the page's own colours
 * show behind the cup), a studio to reflect in the plastic, and its lights.
 */
export function makeRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.8;
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/**
 * The room the cup stands in, as a photographer would set it for a drink in
 * clear plastic (DAN-126, DAN-127). The walls are dark, as a studio's are:
 * a clear cup is drawn by what its edges reflect, and against a pale page
 * that has to be darker than the page; and a dark tea is not washed out by
 * a bright room reflected in the cup in front of it. The table is pale and
 * lights the cup from below. Four lamps: a
 * wide one to the left, whose long reflection runs down that side of the
 * cup; a narrow one to the right, for a thin line down the other; one
 * overhead, which the ice shines with; and a wide, soft one behind, which
 * the top of the drink shines with.
 */
function studio(): { room: Scene; dispose: () => void } {
  const room = new Scene();
  const made: { dispose: () => void }[] = [];

  const dome = new SphereGeometry(40, 48, 24);
  const places = dome.attributes.position;
  const greys = new Float32Array(places.count * 3);
  for (let i = 0; i < places.count; i++) {
    const up = places.getY(i) / 40;
    const grey = up >= 0 ? 0.07 + 0.3 * Math.pow(up, 0.7) : 0.07 + 0.55 * Math.pow(-up, 0.45);
    greys.fill(grey, i * 3, i * 3 + 3);
  }
  dome.setAttribute("color", new BufferAttribute(greys, 3));
  const walls = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
  room.add(new Mesh(dome, walls));
  made.push(dome, walls);

  // A lamp is brightest in its middle and falls away to its edges, as a photographer's soft box does: its reflection has no hard edge.
  const face = new PlaneGeometry(1, 1, 12, 12);
  const spots = face.attributes.position;
  const glows = new Float32Array(spots.count * 3);
  for (let i = 0; i < spots.count; i++) {
    const [x, y] = [spots.getX(i) * 2, spots.getY(i) * 2];
    glows.fill(Math.pow(Math.max(0, 1 - x * x), 0.8) * Math.pow(Math.max(0, 1 - y * y), 0.35), i * 3, i * 3 + 3);
  }
  face.setAttribute("color", new BufferAttribute(glows, 3));
  made.push(face);
  const lamp = (bright: number, at: [number, number, number], wide: number, tall: number) => {
    const paint = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: DoubleSide });
    paint.color.setScalar(bright);
    const mesh = new Mesh(face, paint);
    mesh.position.set(...at);
    mesh.scale.set(wide, tall, 1);
    mesh.lookAt(0, at[1] > 12 ? 0 : at[1], 0);
    room.add(mesh);
    made.push(paint);
  };
  // The cup's side leans out and is seen from a little above, so it reflects what is low: the lamps reach down past the table.
  lamp(15, [-12.5, 2, 3.4], 6, 24);
  lamp(9, [11.5, 2, -4.2], 1.6, 22);
  lamp(8, [0.5, 17, 1.5], 11, 11);
  lamp(4, [1, 7, -14], 16, 10);

  return { room, dispose: () => made.forEach((one) => one.dispose()) };
}

/** A scene with its studio and its lights. Call `light()` again after the browser gives a lost canvas back. */
export function makeScene(renderer: WebGLRenderer): { scene: Scene; light: () => void; dispose: () => void } {
  const scene = new Scene();
  const key = new DirectionalLight(0xfff6ea, 1.95);
  key.position.set(-2.4, 3.2, 2.8);
  const rim = new DirectionalLight(0xffffff, 0.55);
  rim.position.set(2.4, 1.4, -2.2);
  // The room is dark, for the plastic to reflect. The drink is lit as in a studio, with its shadows filled: this light is on what is matt and is not reflected.
  const fill = new AmbientLight(0xfffaf2, 0.62);
  scene.add(key, rim, fill);
  let room: Scene["environment"] = null;
  const light = () => {
    scene.environment?.dispose();
    const maker = new PMREMGenerator(renderer);
    const source = studio();
    scene.environment = maker.fromScene(source.room, 0.025).texture;
    scene.environmentIntensity = 1;
    source.dispose();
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
      fill.dispose();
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
  whole: { yaw: 0.5, pitch: WHOLE_PITCH, zoom: 1, at: 0.5 },
  /** Low, by the syrup at the bottom. */
  sugar: { yaw: 0.05, pitch: 0.09, zoom: 1.42, at: 0.26 },
  /** From the top, down into the open cup: the ice is seen to drop in and float. */
  ice: { yaw: 1.05, pitch: 1.1, zoom: 1.5, at: 0.6 },
  /** Close on the bottom, where the pearls settle. */
  toppings: { yaw: -0.5, pitch: 0.07, zoom: 1.5, at: 0.24 },
} satisfies Record<string, View>;

export type ViewName = keyof typeof VIEWS;

/** Puts the camera for a view of a cup of these dimensions, in a picture this much wider than tall. */
export function aim(camera: PerspectiveCamera, view: View, dims: CupDims, aspect: number): void {
  const { tall, distance: whole } = fit(dims, aspect);
  const distance = whole / view.zoom;
  const y = heightAt(tall, view.at);
  camera.fov = FIELD;
  camera.aspect = aspect;
  camera.near = 0.1;
  camera.far = 60;
  camera.position.set(0, y + Math.sin(view.pitch) * distance, Math.cos(view.pitch) * distance);
  camera.lookAt(0, y, 0);
  camera.updateProjectionMatrix();
}
