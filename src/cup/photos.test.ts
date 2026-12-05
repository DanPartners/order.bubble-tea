import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drinkVisualKey, resolveDrinkVisual } from "../lib/drink-visuals";
import type { MenuItem, OptionGroup } from "../lib/types";
import { PHOTO_COUNT, photoOf } from "./photos";

const choice = (id: string, nameEn: string, pricePence = 0) => ({ id, nameEn, nameZh: "", pricePence, allergens: [] });

/** What Pearl Party asks of every drink. */
const asked: OptionGroup[] = [
  { id: "size", nameEn: "Size", nameZh: "杯型", kind: "one", choices: [choice("regular", "Regular"), choice("large", "Large", 80)] },
  { id: "sugar", nameEn: "Sugar", nameZh: "糖度", kind: "one", choices: [choice("sugar-100", "100% sugar"), choice("sugar-50", "50% sugar"), choice("sugar-0", "No sugar")] },
  { id: "ice", nameEn: "Ice", nameZh: "冰量", kind: "one", choices: [choice("ice-normal", "Normal ice"), choice("ice-less", "Less ice"), choice("ice-none", "No ice")] },
  { id: "toppings", nameEn: "Toppings", nameZh: "加料", kind: "any", choices: [choice("pearls", "Pearls", 60), choice("pudding", "Egg pudding", 70)] },
];

/** Pearl Party's drinks, as its menu names and describes them. */
const drinks: [name: string, description: string][] = [
  ["Classic Pearl Milk Tea", "Black tea shaken with milk, over chewy brown sugar pearls."],
  ["Brown Sugar Pearl Milk", "Fresh milk over warm brown sugar pearls, with caramel stripes down the cup. No tea in this one."],
  ["Taro Milk Tea", "Creamy taro blended into milk tea, nutty and gently sweet."],
  ["Hokkaido Milk Tea", "Rich, creamy milk tea with a toasty caramel note."],
  ["Mango Passion Green Tea", "Jasmine green tea shaken with mango and passion fruit."],
  ["Lychee Rose Oolong", "Floral oolong tea with lychee and a hint of rose."],
  ["Fresh Lemon Black Tea", "Black tea with slices of fresh lemon, bright and zesty."],
  ["Strawberry Yakult", "Strawberry shaken with the cultured milk drink, sweet and tangy."],
  ["Matcha Red Bean Latte", "Stone-ground matcha poured over fresh milk and sweet red beans."],
  ["Cheese Foam Jasmine", "Jasmine green tea under a salted cream cheese foam. Sip it through the foam."],
  ["Mango Pomelo Sago", "Mango, pomelo and sago in coconut milk: the Hong Kong dessert, in a cup."],
];

function drink(nameEn: string, descriptionEn = "", number = 1): MenuItem {
  return { id: `item-${number}`, number, categoryId: "drinks", nameEn, nameZh: "", descriptionEn, pricePence: 490, allergens: [], soldOut: false, kind: "item", includes: [], options: asked };
}

const asItComes = ["regular", "sugar-100", "ice-normal"];

describe("a drink's studio photo (DAN-127)", () => {
  it("was taken of every drink on Pearl Party's menu, each its own", () => {
    const photos = drinks.map(([name, description], index) => photoOf(resolveDrinkVisual(drink(name, description, index + 1), asItComes)));
    expect(photos.every(Boolean)).toBe(true);
    expect(new Set(photos.map((photo) => photo!.small)).size).toBe(drinks.length);
    expect(PHOTO_COUNT).toBe(drinks.length);
  });

  it("is of the drink as it comes, whatever is chosen for it since", () => {
    const taro = drink("Taro Milk Tea");
    const plain = resolveDrinkVisual(taro, asItComes);
    const built = resolveDrinkVisual(taro, ["large", "sugar-50", "ice-less", "pearls", "pudding"]);
    expect(plain.comes).toBe(drinkVisualKey(plain));
    expect(built.comes).toBe(plain.comes);
    expect(drinkVisualKey(built)).not.toBe(plain.comes);
    expect(photoOf(built)).toBe(photoOf(plain));
    // Nothing chosen at all is not the drink as it comes, but it is the same drink.
    expect(photoOf(resolveDrinkVisual(taro, []))).toBe(photoOf(plain));
  });

  it("says the size of the cup in it, and has a file for a card and a larger one for the stage", () => {
    const photo = photoOf(resolveDrinkVisual(drink("Taro Milk Tea"), asItComes))!;
    expect(photo.size).toBe("regular");
    expect(photo.small).toMatch(/taro-milk-tea-360\.webp$/);
    expect(photo.large).toMatch(/taro-milk-tea-720\.webp$/);
    expect(photo.srcSet).toBe(`${photo.small} 360w, ${photo.large} 720w`);
    for (const file of ["taro-milk-tea-360.webp", "taro-milk-tea-720.webp"]) expect(existsSync(join(__dirname, "photos", file))).toBe(true);
  });

  it("is none for a drink no photo was taken of: one added since, or one that comes differently now", () => {
    expect(photoOf(resolveDrinkVisual(drink("Thai Milk Tea"), asItComes))).toBeNull();
    // The same drink, where the shop now offers the large cup first.
    const larger = { ...drink("Taro Milk Tea"), options: [{ ...asked[0], choices: [...asked[0].choices].reverse() }, ...asked.slice(1)] };
    expect(photoOf(resolveDrinkVisual(larger, ["large", "sugar-100", "ice-normal"]))).toBeNull();
  });
});
