import { describe, expect, it } from "vitest";
import { isDrinkBuilderItem, resolveDrinkVisual, type DrinkVisualConfig } from "./drink-visuals";
import type { MenuItem, OptionGroup } from "./types";

function drink(partial: Partial<MenuItem> & Pick<MenuItem, "nameEn">, options?: OptionGroup[]): MenuItem {
  return {
    id: partial.id ?? "item-1",
    number: partial.number ?? 1,
    categoryId: "drinks",
    nameEn: partial.nameEn,
    nameZh: partial.nameZh ?? "",
    descriptionEn: partial.descriptionEn ?? "",
    pricePence: partial.pricePence ?? 490,
    allergens: partial.allergens ?? [],
    soldOut: false,
    kind: "item",
    includes: [],
    options,
  };
}

const pearlPartyOptions: OptionGroup[] = [
  {
    id: "size",
    nameEn: "Size",
    nameZh: "杯型",
    kind: "one",
    choices: [
      { id: "regular", nameEn: "Regular", nameZh: "中杯", pricePence: 0, allergens: [] },
      { id: "large", nameEn: "Large", nameZh: "大杯", pricePence: 80, allergens: [] },
    ],
  },
  {
    id: "sugar",
    nameEn: "Sugar",
    nameZh: "糖度",
    kind: "one",
    choices: [
      { id: "sugar-100", nameEn: "100% sugar", nameZh: "全糖", pricePence: 0, allergens: [] },
      { id: "sugar-50", nameEn: "50% sugar", nameZh: "半糖", pricePence: 0, allergens: [] },
      { id: "sugar-0", nameEn: "No sugar", nameZh: "无糖", pricePence: 0, allergens: [] },
    ],
  },
  {
    id: "ice",
    nameEn: "Ice",
    nameZh: "冰量",
    kind: "one",
    choices: [
      { id: "ice-normal", nameEn: "Normal ice", nameZh: "正常冰", pricePence: 0, allergens: [] },
      { id: "ice-less", nameEn: "Less ice", nameZh: "少冰", pricePence: 0, allergens: [] },
      { id: "ice-none", nameEn: "No ice", nameZh: "去冰", pricePence: 0, allergens: [] },
    ],
  },
  {
    id: "toppings",
    nameEn: "Toppings",
    nameZh: "加料",
    kind: "any",
    choices: [
      { id: "pearls", nameEn: "Pearls", nameZh: "珍珠", pricePence: 60, allergens: [] },
      { id: "pudding", nameEn: "Egg pudding", nameZh: "布丁", pricePence: 70, allergens: ["eggs"] },
      { id: "cheese-foam", nameEn: "Cheese foam", nameZh: "奶盖", pricePence: 80, allergens: ["milk"] },
    ],
  },
];

describe("isDrinkBuilderItem", () => {
  it("treats Pearl Party style drinks as cup-builder items", () => {
    const item = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶" }, pearlPartyOptions);
    expect(isDrinkBuilderItem(item)).toBe(true);
  });

  it("leaves a plain takoyaki dish alone", () => {
    const item = drink({
      nameEn: "Takoyaki (6)",
      nameZh: "章鱼烧",
      descriptionEn: "Octopus balls",
    });
    expect(isDrinkBuilderItem(item)).toBe(false);
  });

  it("honours a forceDrink override", () => {
    const item = drink({ id: "special", nameEn: "House special" });
    const config: DrinkVisualConfig = { items: { special: { forceDrink: true, liquidColor: "#abcdef" } } };
    expect(isDrinkBuilderItem(item, config)).toBe(true);
  });
});

describe("resolveDrinkVisual", () => {
  it("colours taro milk tea and drops pearls and pudding", () => {
    const item = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶" }, pearlPartyOptions);
    const visual = resolveDrinkVisual(item, ["large", "sugar-50", "ice-less", "pearls", "pudding"]);
    expect(visual.isDrink).toBe(true);
    expect(visual.liquidColor).toBe("#9b6b9e");
    expect(visual.style).toBe("milk");
    expect(visual.size).toBe("large");
    expect(visual.sugar).toBe(0.5);
    expect(visual.ice).toBe(0.35);
    expect(visual.toppings.map((entry) => entry.kind).sort()).toEqual(["pearl", "pudding"]);
    expect(visual.foam).toBe(false);
  });

  it("turns cheese foam into a foam layer", () => {
    const item = drink({ nameEn: "Jasmine Green Tea", nameZh: "茉莉绿茶" }, pearlPartyOptions);
    const visual = resolveDrinkVisual(item, ["regular", "sugar-100", "ice-normal", "cheese-foam"]);
    expect(visual.foam).toBe(true);
    expect(visual.toppings).toHaveLength(0);
    expect(visual.style).toBe("tea");
  });

  it("applies choice colour overrides", () => {
    const item = drink({ nameEn: "House Tea", nameZh: "店茶" }, pearlPartyOptions);
    const config: DrinkVisualConfig = {
      choices: { regular: { liquidColor: "#112233" } },
      items: { "item-1": { liquidColor: "#445566" } },
    };
    const visual = resolveDrinkVisual(item, ["regular", "sugar-100", "ice-normal"], config);
    // Choice override wins over the item base once that choice is selected.
    expect(visual.liquidColor).toBe("#112233");
  });

  it("maps no ice and no sugar", () => {
    const item = drink({ nameEn: "Lemon Tea", nameZh: "柠檬茶" }, pearlPartyOptions);
    const visual = resolveDrinkVisual(item, ["regular", "sugar-0", "ice-none"]);
    expect(visual.size).toBe("regular");
    expect(visual.ice).toBe(0);
    expect(visual.sugar).toBe(0);
    expect(visual.liquidColor).toBe("#e8d44a");
  });
});
