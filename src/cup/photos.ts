import type { StaticImageData } from "next/image";
import type { CupSize, DrinkVisualState } from "@/lib/drink-visuals";
import brownSugarSmall from "./photos/brown-sugar-pearl-milk-360.webp";
import brownSugarLarge from "./photos/brown-sugar-pearl-milk-720.webp";
import cheeseFoamSmall from "./photos/cheese-foam-jasmine-360.webp";
import cheeseFoamLarge from "./photos/cheese-foam-jasmine-720.webp";
import classicSmall from "./photos/classic-pearl-milk-tea-360.webp";
import classicLarge from "./photos/classic-pearl-milk-tea-720.webp";
import lemonSmall from "./photos/fresh-lemon-black-tea-360.webp";
import lemonLarge from "./photos/fresh-lemon-black-tea-720.webp";
import hokkaidoSmall from "./photos/hokkaido-milk-tea-360.webp";
import hokkaidoLarge from "./photos/hokkaido-milk-tea-720.webp";
import lycheeSmall from "./photos/lychee-rose-oolong-360.webp";
import lycheeLarge from "./photos/lychee-rose-oolong-720.webp";
import mangoPassionSmall from "./photos/mango-passion-green-tea-360.webp";
import mangoPassionLarge from "./photos/mango-passion-green-tea-720.webp";
import sagoSmall from "./photos/mango-pomelo-sago-360.webp";
import sagoLarge from "./photos/mango-pomelo-sago-720.webp";
import matchaSmall from "./photos/matcha-red-bean-latte-360.webp";
import matchaLarge from "./photos/matcha-red-bean-latte-720.webp";
import strawberrySmall from "./photos/strawberry-yakult-360.webp";
import strawberryLarge from "./photos/strawberry-yakult-720.webp";
import taroSmall from "./photos/taro-milk-tea-360.webp";
import taroLarge from "./photos/taro-milk-tea-720.webp";

/**
 * Studio photos of the drinks as they come (DAN-127). Each was made by an
 * ElevenLabs image model from a picture of our own 3D cup of that drink, so
 * the cup in a photo lies exactly where the 3D cup does when it is seen
 * whole (`pictureOver`), and it stands on the 3D cup's own shadow. A photo
 * is what is seen of a drink on the menu, in the place of its 3D cup until
 * that has been drawn, and wherever 3D cannot be drawn at all.
 *
 * A photo is of a look: the drink before anything is chosen for it (a
 * look's `comes`). A drink whose look as it comes is not here (one added
 * since, or one whose recipe has changed) has no photo and keeps the flat
 * cup. The straw in a photo is the shop's colour as it was when the photo
 * was taken.
 *
 * The files are the site's own and are served with it: 360 pixels wide for a
 * menu card, 720 for the stage.
 */
export type CupPhoto = {
  small: string;
  large: string;
  /** Both, for a browser to choose between by the room the picture has. */
  srcSet: string;
  /** The size of the cup in the photo. */
  size: CupSize;
};

/** As the site is built a file is a record with its address; in a test it is the address. */
type File = StaticImageData | string;

const TAKEN: Record<string, [small: File, large: File]> = {
  "regular|#dbb791|#cba177|0.5|1|1||0.9|0.8|1|0|pearl#22130b1": [classicSmall, classicLarge],
  "regular|#f5eada|#ddc9b0|0.5|1|1|#70391a|0.9|0.8|1|0|pearl#22130b1": [brownSugarSmall, brownSugarLarge],
  "regular|#bea4ce|#b190bf|0.5|1|1||0.9|0.8|1|0|": [taroSmall, taroLarge],
  "regular|#e0bc91|#d8ac7a|0.5|1|1||0.9|0.8|1|0|": [hokkaidoSmall, hokkaidoLarge],
  "regular|#f3c12c|#f6a21f|0.45|0.8|0.62||0.9|0.8|1|0|": [mangoPassionSmall, mangoPassionLarge],
  "regular|#ee9cb0|#f6d7d2|0.45|0.8|0.62||0.9|0.8|1|0|": [lycheeSmall, lycheeLarge],
  "regular|#af602e|#984a19|0.5|1|0.66||0.9|0.8|1|0|slice#f2d43a1": [lemonSmall, lemonLarge],
  "regular|#f4acb9|#f192a2|0.5|1|1||0.9|0.8|1|0|": [strawberrySmall, strawberryLarge],
  "regular|#8fae52|#f6eee0|0.46|0.2|1||0.9|0.8|1|0|bean#6e24241": [matchaSmall, matchaLarge],
  "regular|#d7c76f|#bba452|0.5|1|0.66||0.9|0.8|1|1|": [cheeseFoamSmall, cheeseFoamLarge],
  "regular|#f9cc6a|#f8be4c|0.5|1|1||0.9|0.8|1|0|bean#f08a4b0.5,sago#fbf6e61": [sagoSmall, sagoLarge],
};

const at = (file: File): string => (typeof file === "string" ? file : file.src);

const PHOTOS = new Map<string, CupPhoto>(
  Object.entries(TAKEN).map(([comes, [small, large]]) => [comes, { small: at(small), large: at(large), srcSet: `${at(small)} 360w, ${at(large)} 720w`, size: comes.slice(0, comes.indexOf("|")) as CupSize }]),
);

/** The photo of the drink this is a cup of, as it comes, if one was taken. Whatever has been chosen for the cup since, the photo is of the drink before. */
export function photoOf(look: Pick<DrinkVisualState, "comes">): CupPhoto | null {
  return PHOTOS.get(look.comes) ?? null;
}

/** How many photos there are. */
export const PHOTO_COUNT = PHOTOS.size;
