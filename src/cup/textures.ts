import type { StaticImageData } from "next/image";
import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Texture, type DataTexture } from "three";
import { relief } from "./materials";
import beadsFile from "./textures/beads.webp";
import frothFile from "./textures/froth.webp";
import iceFile from "./textures/ice.webp";
import puddingFile from "./textures/pudding.webp";
import sliceFile from "./textures/slice.webp";
import syrupFile from "./textures/syrup.webp";

/**
 * What the 3D cup is dressed in (DAN-127): six small pictures made by an
 * ElevenLabs image model, worked into the files here. Water beads on the
 * cold plastic, the fine bubbles of foam, the frost at the heart of a block
 * of ice, syrup run down the inside of the cup, the pores of a pudding, and
 * a slice of lemon.
 *
 * They are fetched once, the first time a cup is to be drawn in 3D, and
 * every cup on the page then wears the same ones. A cup drawn before they
 * have come, or where they cannot be fetched, is the cup as it is worked
 * out in `materials`: beads and bubbles scattered by rule, frost from
 * noise, syrup painted in stripes, a slice that is drawn.
 */
export type CupTextures = {
  /** Water on the cup and bubbles in foam, as `relief` makes them: slopes and height. */
  beads: DataTexture;
  froth: DataTexture;
  /** Frost in a block, white on black: one face of the block. */
  ice: Texture;
  /** Syrup, white on black, once round the cup: its foot is the cup's floor, its head the top of the drink. */
  syrup: Texture;
  /** A pudding's pores, as shade to lay over its colour. */
  pudding: Texture;
  /** A slice of lemon, to colour for whichever fruit: see `sliceFrom`. */
  slice: ImageData;
};

/** As the site is built a file is a record with its address; in a test it is the address. */
type File = StaticImageData | string;

const at = (file: File): string => (typeof file === "string" ? file : file.src);

function fetched(file: File): Promise<HTMLImageElement> {
  return new Promise((done, failed) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => done(image);
    image.onerror = () => failed(new Error("A cup texture could not be fetched."));
    image.src = at(file);
  });
}

function pixels(image: HTMLImageElement): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** A grey picture as heights: white is `tall` texels high. */
function heights(image: HTMLImageElement, tall: number): Float32Array {
  const { data, width, height } = pixels(image);
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = (data[i * 4] / 255) * tall;
  return out;
}

/** A grey picture for a surface to read numbers from: it is not a colour, and is not treated as one. */
function pictured(image: HTMLImageElement, options: { round?: boolean; up?: boolean }): Texture {
  const texture = new Texture(image);
  texture.colorSpace = NoColorSpace;
  texture.wrapS = options.round ? RepeatWrapping : ClampToEdgeWrapping;
  texture.wrapT = options.up ? RepeatWrapping : ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

let held: CupTextures | null = null;
let asked: Promise<CupTextures | null> | null = null;

/** The textures, if they have been fetched. */
export function texturesNow(): CupTextures | null {
  return held;
}

/** Fetches the textures, once. Null where they cannot be had: the cup is then drawn without them. */
export function cupTextures(): Promise<CupTextures | null> {
  asked ??= Promise.all([beadsFile, frothFile, iceFile, syrupFile, puddingFile, sliceFile].map(fetched))
    .then(([beads, froth, ice, syrup, pudding, slice]) => {
      held = {
        // In the beads' file white is a bead 16 texels high; in the foam's, grey is the foam's face and white 3 above its deepest.
        beads: relief(heights(beads, 16), beads.naturalWidth, 0.75),
        froth: relief(heights(froth, 3), froth.naturalWidth, 0.55),
        ice: pictured(ice, {}),
        syrup: pictured(syrup, { round: true }),
        pudding: pictured(pudding, { round: true, up: true }),
        slice: pixels(slice),
      };
      return held;
    })
    .catch(() => null);
  return asked;
}

/** Done when the textures have been fetched, or cannot be, or `patience` thousandths of a second have gone by: whichever is first. */
export function dressed(patience: number): Promise<void> {
  return new Promise((done) => {
    const timer = window.setTimeout(done, patience);
    void cupTextures().then(() => {
      window.clearTimeout(timer);
      done();
    });
  });
}
