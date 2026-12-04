import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { choiceSwatch, cupProgress, drinkTint, drinkVisualKey, groupAspect, isDrinkBuilderItem, lineLook, lookSoFar, mixHex, orderDrinks, resolveDrinkVisual, type DrinkVisualConfig } from "./drink-visuals";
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
  it("colours taro milk tea and adds pearls and pudding", () => {
    const item = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶" }, pearlPartyOptions);
    const visual = resolveDrinkVisual(item, ["large", "sugar-50", "ice-less", "pearls", "pudding"]);
    expect(visual.isDrink).toBe(true);
    expect(visual.liquid.opacity).toBe(1);
    expect(visual.liquid.bottom).toMatch(/^#[0-9a-f]{6}$/);
    expect(visual.style).toBe("milk");
    expect(visual.size).toBe("large");
    expect(visual.sugar).toBe(0.5);
    expect(visual.ice).toBe(0.5);
    expect(visual.toppings.map((entry) => entry.kind)).toEqual(["pearl", "pudding"]);
    expect(visual.foam).toBe(0);
  });

  it("reads the name before the description (DAN-120)", () => {
    // The description speaks of brown sugar pearls; the drink is a milk tea, and was drawn as brown sugar.
    const classic = drink({ nameEn: "Classic Pearl Milk Tea", nameZh: "珍珠奶茶", descriptionEn: "Black tea shaken with milk, over chewy brown sugar pearls." }, pearlPartyOptions);
    const brown = drink({ nameEn: "Brown Sugar Pearl Milk", nameZh: "黑糖珍珠鮮奶" }, pearlPartyOptions);
    const none = ["regular", "sugar-100", "ice-normal"];
    expect(resolveDrinkVisual(classic, none).liquid.streaks).toBeUndefined();
    expect(resolveDrinkVisual(brown, none).liquid.streaks).toBeDefined();
    expect(resolveDrinkVisual(classic, none).liquid.top).not.toBe(resolveDrinkVisual(brown, none).liquid.top);
  });

  it("asks the description when the name says nothing of the drink", () => {
    const item = drink({ nameEn: "House Special", nameZh: "招牌", descriptionEn: "Taro and fresh milk." }, pearlPartyOptions);
    expect(resolveDrinkVisual(item, []).liquid.top).toBe(resolveDrinkVisual(drink({ nameEn: "Taro Milk" }, pearlPartyOptions), []).liquid.top);
  });

  it("gives a drink what its name says it comes with, and adds to it when more is chosen", () => {
    const classic = drink({ nameEn: "Classic Pearl Milk Tea", nameZh: "珍珠奶茶" }, pearlPartyOptions);
    expect(resolveDrinkVisual(classic, []).toppings).toMatchObject([{ key: "own:pearl", kind: "pearl", amount: 1 }]);
    expect(resolveDrinkVisual(classic, ["pearls"]).toppings).toMatchObject([{ key: "own:pearl", kind: "pearl", amount: 2 }]);
    const matcha = drink({ nameEn: "Matcha Red Bean Latte", nameZh: "抹茶紅豆鮮奶" }, pearlPartyOptions);
    const look = resolveDrinkVisual(matcha, []);
    expect(look.toppings.map((entry) => entry.kind)).toEqual(["bean"]);
    // Matcha poured over milk: two colours, meeting in a line.
    expect(look.liquid.top).not.toBe(look.liquid.bottom);
    expect(look.liquid.soft).toBeLessThan(0.5);
    const sago = drink({ nameEn: "Mango Pomelo Sago", nameZh: "楊枝甘露" }, pearlPartyOptions);
    expect(resolveDrinkVisual(sago, []).toppings.map((entry) => entry.kind)).toEqual(["bean", "sago"]);
    expect(resolveDrinkVisual(sago, []).style).toBe("smoothie");
  });

  it("puts lemon in a tea as slices, not as the colour of the tea", () => {
    const item = drink({ nameEn: "Fresh Lemon Black Tea", nameZh: "鮮檸檬紅茶" }, pearlPartyOptions);
    const tea = drink({ nameEn: "Black Tea", nameZh: "紅茶" }, pearlPartyOptions);
    const look = resolveDrinkVisual(item, []);
    expect(look.toppings.map((entry) => entry.kind)).toEqual(["slice"]);
    expect(look.liquid).toEqual(resolveDrinkVisual(tea, []).liquid);
    expect(look.liquid.opacity).toBeLessThan(0.7);
  });

  it("turns cheese foam into a cap of foam, chosen or in the name", () => {
    const item = drink({ nameEn: "Jasmine Green Tea", nameZh: "茉莉绿茶" }, pearlPartyOptions);
    const visual = resolveDrinkVisual(item, ["regular", "sugar-100", "ice-normal", "cheese-foam"]);
    expect(visual.foam).toBe(1);
    expect(visual.toppings).toHaveLength(0);
    expect(visual.style).toBe("tea");
    const named = drink({ nameEn: "Cheese Foam Jasmine", nameZh: "芝士奶蓋茉莉綠茶" }, pearlPartyOptions);
    expect(resolveDrinkVisual(named, []).foam).toBe(1);
    // The foam's 奶 does not make the tea under it milky.
    expect(resolveDrinkVisual(named, []).liquid.opacity).toBeLessThan(0.7);
  });

  it("applies the shop's overrides, a choice's over an item's", () => {
    const item = drink({ nameEn: "House Tea", nameZh: "店茶" }, pearlPartyOptions);
    const config: DrinkVisualConfig = {
      choices: { regular: { liquidColor: "#112233" } },
      items: { "item-1": { liquidColor: "#445566" } },
    };
    expect(resolveDrinkVisual(item, ["sugar-100"], config).liquid.top).toBe("#445566");
    expect(resolveDrinkVisual(item, ["regular", "sugar-100", "ice-normal"], config).liquid).toMatchObject({ top: "#112233", bottom: "#112233" });
  });

  it("maps no ice and no sugar, and reads every sugar figure whole", () => {
    const item = drink({ nameEn: "Lemon Tea", nameZh: "柠檬茶" }, pearlPartyOptions);
    const visual = resolveDrinkVisual(item, ["regular", "sugar-0", "ice-none"]);
    expect(visual.size).toBe("regular");
    expect(visual.ice).toBe(0);
    expect(visual.sugar).toBe(0);
    expect(resolveDrinkVisual(item, ["sugar-50"]).sugar).toBe(0.5);
    expect(resolveDrinkVisual(item, ["sugar-100"]).sugar).toBe(1);
  });

  it("gives the same key to the same look, and another to another", () => {
    const item = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶" }, pearlPartyOptions);
    const a = drinkVisualKey(resolveDrinkVisual(item, ["regular", "pearls"]));
    expect(drinkVisualKey(resolveDrinkVisual(item, ["pearls", "regular"]))).toBe(a);
    expect(drinkVisualKey(resolveDrinkVisual(item, ["large", "pearls"]))).not.toBe(a);
    expect(drinkVisualKey(resolveDrinkVisual(item, ["regular"]))).not.toBe(a);
  });
});

describe("what a group of choices is about (DAN-120)", () => {
  const item = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶" }, pearlPartyOptions);
  const group = (id: string) => pearlPartyOptions.find((entry) => entry.id === id)!;

  it("reads each group for the part of the cup its choices change", () => {
    expect(groupAspect(item, group("size"))).toBe("size");
    expect(groupAspect(item, group("sugar"))).toBe("sugar");
    expect(groupAspect(item, group("ice"))).toBe("ice");
    expect(groupAspect(item, group("toppings"))).toBe("toppings");
  });

  it("is about nothing where no choice changes the cup", () => {
    const straw: OptionGroup = {
      id: "straw",
      nameEn: "Straw",
      nameZh: "",
      kind: "one",
      choices: [
        { id: "paper", nameEn: "Paper", nameZh: "", pricePence: 0, allergens: [] },
        { id: "none", nameEn: "No straw", nameZh: "", pricePence: 0, allergens: [] },
      ],
    };
    expect(groupAspect(drink({ nameEn: "Taro Milk Tea" }, [...pearlPartyOptions, straw]), straw)).toBeNull();
  });

  it("gives a topping the colour it puts in the cup, and other choices none", () => {
    const [pearls, pudding, foam] = group("toppings").choices;
    expect(choiceSwatch(item, pearls)).toMatch(/^#[0-9a-f]{6}$/);
    expect(choiceSwatch(item, pudding)).not.toBe(choiceSwatch(item, pearls));
    expect(choiceSwatch(item, foam)).toBe(resolveDrinkVisual(item, []).foamColor);
    expect(choiceSwatch(item, group("size").choices[1])).toBeNull();
    expect(choiceSwatch(item, group("sugar").choices[1])).toBeNull();
  });

  it("gives more of what the drink comes with the colour it already has", () => {
    const pearly = drink({ nameEn: "Classic Pearl Milk Tea", nameZh: "珍珠奶茶" }, pearlPartyOptions);
    const own = resolveDrinkVisual(pearly, []).toppings.find((entry) => entry.kind === "pearl");
    expect(own).toBeDefined();
    expect(choiceSwatch(pearly, group("toppings").choices[0])).toBe(own!.color);
  });
});

describe("the colour that stands for a drink (DAN-120)", () => {
  it("is the drink's own", () => {
    const look = resolveDrinkVisual(drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶" }, pearlPartyOptions), []);
    expect(look.liquid.streaks).toBeUndefined();
    expect(drinkTint(look)).toBe(look.liquid.top);
  });

  it("takes some of the streaks' colour for a pale drink with streaks down it", () => {
    const look = resolveDrinkVisual(drink({ nameEn: "Brown Sugar Pearl Milk", nameZh: "黑糖珍珠鮮奶" }, pearlPartyOptions), []);
    expect(look.liquid.streaks).toBeDefined();
    expect(drinkTint(look)).toBe(mixHex(look.liquid.top, look.liquid.streaks!, 0.4));
    expect(drinkTint(look)).not.toBe(look.liquid.top);
  });
});

describe("the cup of a line of an order (DAN-120)", () => {
  const taro = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶", number: 3 }, pearlPartyOptions);
  const cake = drink({ nameEn: "Egg Tart", number: 20 });

  it("is the item's cup with the choices the line names", () => {
    const look = lineLook([cake, taro], { number: 3, options: [{ choiceId: "large" }, { choiceId: "sugar-50" }] });
    expect(look).toEqual(resolveDrinkVisual(taro, ["large", "sugar-50"]));
    expect(look?.size).toBe("large");
  });

  it("is the drink as it comes where the line names no choices, as an older cloud's does not", () => {
    expect(lineLook([taro], { number: 3 })).toEqual(resolveDrinkVisual(taro, []));
    expect(lineLook([taro], { number: 3, options: [{}] })).toEqual(resolveDrinkVisual(taro, []));
  });

  it("is nothing for an item that is no drink, or has left the menu", () => {
    expect(lineLook([cake, taro], { number: 20 })).toBeNull();
    expect(lineLook([cake, taro], { number: 99 })).toBeNull();
  });
});

describe("the drinks of an order, and how far along they are (DAN-120)", () => {
  const taro = drink({ nameEn: "Taro Milk Tea", nameZh: "香芋奶茶", number: 3 }, pearlPartyOptions);
  const cake = drink({ nameEn: "Egg Tart", number: 20 });

  it("are the lines that are drinks, in the order's own order, each with its cup as built", () => {
    const lines = [
      { number: 20, qty: 1 },
      { number: 3, qty: 2, options: [{ choiceId: "large" }] },
      { number: 3, qty: 1 },
    ];
    const drinks = orderDrinks([cake, taro], lines);
    expect(drinks.map((entry) => entry.line)).toEqual([lines[1], lines[2]]);
    expect(drinks.map((entry) => entry.look.size)).toEqual(["large", "regular"]);
  });

  it("stand empty until the order is being made, are made with the lid off, and are sealed once it is ready", () => {
    expect(cupProgress("awaiting_payment")).toBe("empty");
    expect(cupProgress("new")).toBe("empty");
    expect(cupProgress("preparing")).toBe("made");
    expect(cupProgress("ready")).toBe("sealed");
    expect(cupProgress("completed")).toBe("sealed");
  });

  it("are not shown for an order that came to nothing", () => {
    for (const status of ["expired", "rejected", "cancelled"] as const) expect(cupProgress(status)).toBeNull();
  });

  it("have nothing in the cup while it is empty, and everything in it after", () => {
    const look = resolveDrinkVisual(taro, ["large", "sugar-100"]);
    const empty = lookSoFar(look, "empty");
    expect(empty).toMatchObject({ fill: 0, ice: 0, sugar: 0, foam: 0, toppings: [], size: "large" });
    expect(empty.liquid).toEqual(look.liquid);
    expect(lookSoFar(look, "made")).toBe(look);
    expect(lookSoFar(look, "sealed")).toBe(look);
  });
});

describe("the patterns", () => {
  it("use no lookbehind, which Safari before 16.4 cannot parse (DAN-120)", () => {
    const source = readFileSync(join(__dirname, "drink-visuals.ts"), "utf8");
    // The pattern is spelt in two halves so that this file passes its own test.
    expect(source).not.toMatch(new RegExp("\\(\\?" + "<[=!]"));
  });
});
