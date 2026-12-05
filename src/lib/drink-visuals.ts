import { firstChoices } from "./basket";
import type { MenuItem, OptionChoice, OptionGroup, PublicOrder } from "./types";

/**
 * How a drink looks in its cup (DAN-120): what the cup draws, worked out from
 * the item's name and the choices made. The name is read first; the
 * description only when the name says nothing about the drink. A shop can
 * override any of it by item or by choice (`DrinkVisualConfig`).
 *
 * No pattern here uses a lookbehind: Safari before 16.4 cannot parse one, and
 * the whole page would fail to load there.
 */
export type DrinkStyle = "milk" | "fruit" | "tea" | "coffee" | "smoothie";
export type CupSize = "small" | "regular" | "large";

/**
 * What is in the drink besides the drink. The first five sink to the bottom,
 * in this order from the bottom up; the next two hang in the drink; a slice
 * sits against the side of the cup.
 */
export type ToppingKind = "pearl" | "bean" | "cube" | "pudding" | "popping" | "generic" | "jelly" | "sago" | "slice";

export type Liquid = {
  /** The colour at the top of the drink, and at the bottom: the same for a drink of one colour. */
  top: string;
  bottom: string;
  /** Where the two meet, from 0 (the bottom) to 1 (the top), and how softly: 0 a line, 1 a wash over the whole cup. */
  split: number;
  soft: number;
  /** 1 cannot be seen through (milk); lower lets the light, and what is in the drink, show. */
  opacity: number;
  /** Streaks of syrup down the inside of the cup, in this colour. */
  streaks?: string;
};

export type DrinkTopping = {
  /** The choice's id, or `own:<kind>` for what the drink comes with: more of that, chosen, adds to its amount. */
  key: string;
  kind: ToppingKind;
  color: string;
  /** 1 is one portion. */
  amount: number;
  label: string;
};

export type DrinkVisualState = {
  isDrink: boolean;
  style: DrinkStyle;
  size: CupSize;
  liquid: Liquid;
  /** How full the cup is, from 0 to 1 of its inside. */
  fill: number;
  /** 0 none, 1 a full scoop. */
  ice: number;
  /** 0 none, 1 full sugar: syrup that settles at the bottom. */
  sugar: number;
  /** 0 none, 1 a full cap of foam on the drink. */
  foam: number;
  foamColor: string;
  toppings: DrinkTopping[];
  /** The key of the same drink as it comes, before anything is chosen for it: what a photo of the drink is of (DAN-127). */
  comes: string;
};

export type ToppingVisual = { kind: ToppingKind; color: string; amount?: number };

export type DrinkItemOverride = {
  /** One colour for the whole drink. */
  liquidColor?: string;
  /** Or the whole of it. */
  liquid?: Partial<Liquid>;
  liquidOpacity?: number;
  style?: DrinkStyle;
  /** True always gives this item its cup; false never does. */
  forceDrink?: boolean;
};

export type DrinkChoiceOverride = {
  liquidColor?: string;
  liquidOpacity?: number;
  style?: DrinkStyle;
  size?: CupSize;
  ice?: number;
  sugar?: number;
  /** A cap of foam, from 0 to 1. */
  foam?: number;
  topping?: ToppingVisual;
};

/**
 * A shop's own say over the look, by item (its id or its number) and by
 * choice id. The place for the API or the dashboard to supply colours and
 * toppings later.
 */
export type DrinkVisualConfig = {
  items?: Record<string, DrinkItemOverride>;
  choices?: Record<string, DrinkChoiceOverride>;
};

export const DEFAULT_DRINK_VISUAL_CONFIG: DrinkVisualConfig = {};

const CREAM = "#f6eee0";
const FOAM = "#fff6e2";
const DEFAULT_TEA = "#c08a3e";

/** Mixes two colours given as #rrggbb: 0 is all of the first, 1 all of the second. */
export function mixHex(a: string, b: string, amount: number): string {
  const read = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const [x, y] = [read(a), read(b)];
  return `#${x.map((value, at) => Math.round(value + (y[at] - value) * amount).toString(16).padStart(2, "0")).join("")}`;
}

/** A flavour: its colour in a clear drink, and in a milky one where that is not just the colour in cream. */
type Flavour = { match: RegExp; clear: string; milk?: string; style?: DrinkStyle; streaks?: string; layered?: boolean; citrus?: boolean };

const FLAVOURS: Flavour[] = [
  { match: /brown\s*sugar|黑糖|tiger|老虎/i, clear: "#8b5a2b", milk: "#f4e8d6", streaks: "#70391a" },
  { match: /taro|芋/i, clear: "#9b6b9e", milk: "#b79ac8" },
  { match: /matcha|抹茶/i, clear: "#86a34b", milk: "#8fae52", layered: true },
  { match: /thai|泰式/i, clear: "#d9742e", milk: "#e6934e" },
  { match: /chocolate|cocoa|mocha|可可|朱古力|巧克力|摩卡/i, clear: "#5c3317", milk: "#8a5a3c" },
  { match: /coffee|espresso|americano|咖啡|拿铁|拿鐵/i, clear: "#4a2a17", milk: "#7a4a2c", style: "coffee", layered: true },
  { match: /hokkaido|caramel|toffee|北海道|焦糖|太妃/i, clear: "#c98f52", milk: "#dcb485" },
  { match: /strawberry|草莓|士多啤梨/i, clear: "#e8546b", milk: "#f3a3b1" },
  { match: /mango|芒果/i, clear: "#f6a21f", milk: "#f8c659" },
  { match: /passion|百香/i, clear: "#f3c12c" },
  { match: /pomelo|grapefruit|柚|楊枝|杨枝/i, clear: "#f29a6b" },
  { match: /peach|蜜桃|水蜜桃/i, clear: "#f4a274" },
  { match: /lychee|荔枝/i, clear: "#f6d7d2" },
  { match: /rose|玫瑰/i, clear: "#ee9cb0" },
  { match: /grape|葡萄|提子/i, clear: "#7b4a9e" },
  { match: /watermelon|西瓜/i, clear: "#ea5568" },
  { match: /orange|橙|橘/i, clear: "#f28a2e" },
  { match: /pineapple|菠蘿|菠萝|鳳梨|凤梨/i, clear: "#f4cf3f" },
  { match: /blueberry|藍莓|蓝莓/i, clear: "#5b5fb0" },
  { match: /honeydew|melon|蜜瓜|哈密/i, clear: "#b9dc8c" },
  { match: /winter\s*melon|冬瓜/i, clear: "#b98a4a" },
  { match: /coconut|椰/i, clear: "#f3efe6" },
  { match: /lemon|lime|檸檬|柠檬|青檸|青柠/i, clear: "#f0d94c", citrus: true },
];

const TEAS: { match: RegExp; color: string }[] = [
  { match: /black\s*tea|earl\s*grey|ceylon|assam|紅茶|红茶|伯爵/i, color: "#a8521c" },
  { match: /oolong|烏龍|乌龙|鐵觀音|铁观音/i, color: "#c58f3f" },
  { match: /jasmine|茉莉/i, color: "#d3c263" },
  { match: /green\s*tea|綠茶|绿茶/i, color: "#c3c75c" },
  { match: /tea|茶/i, color: DEFAULT_TEA },
];

/** A cap of foam on the drink. Read, and taken out of the name, before the name is asked whether the drink is milky. */
const FOAM_WORDS = /cheese\s*foam|milk\s*foam|cream\s*cap|macchiato|奶蓋|奶盖|芝士|瑪奇朵|玛奇朵/gi;
const MILKY = /milk|latte|yakult|yogh?urt|smoothie|cream|sago|奶|昔|乳|益力多|養樂多|养乐多|優格|酸奶|甘露|西米/i;
/** Citrus: with a tea it is slices in the cup, not the colour of the drink. */
const CITRUS = /lemon|lime|檸檬|柠檬|青檸|青柠/i;

/** The first rule that matches is the topping. In a name, one of each family at most: "popping boba" is not pearls as well. */
const TOPPING_RULES: { match: RegExp; family: string; visual: Required<ToppingVisual> }[] = [
  { match: /popping|爆珠|爆漿|爆浆/i, family: "ball", visual: { kind: "popping", color: "#f08a3c", amount: 1 } },
  { match: /crystal|白玉|芋圓|芋圆/i, family: "ball", visual: { kind: "pearl", color: "#efe6d2", amount: 1 } },
  { match: /pearl|boba|tapioca|珍珠|波霸|粉圓|粉圆/i, family: "ball", visual: { kind: "pearl", color: "#22130b", amount: 1 } },
  { match: /grass\s*jelly|仙草|涼粉|凉粉/i, family: "jelly", visual: { kind: "cube", color: "#241a16", amount: 1 } },
  { match: /aloe|蘆薈|芦荟/i, family: "jelly", visual: { kind: "jelly", color: "#dff0d2", amount: 1 } },
  { match: /jelly|椰果|蒟蒻|果凍|果冻|寒天/i, family: "jelly", visual: { kind: "jelly", color: "#f4f1e4", amount: 1 } },
  { match: /pudding|custard|布丁|布甸/i, family: "pudding", visual: { kind: "pudding", color: "#f0c64a", amount: 1 } },
  { match: /red\s*bean|adzuki|紅豆|红豆/i, family: "bean", visual: { kind: "bean", color: "#6e2424", amount: 1 } },
  { match: /sago|西米/i, family: "sago", visual: { kind: "sago", color: "#fbf6e6", amount: 1 } },
];

/** Stacked from the bottom of the cup in this order, whatever order they were ticked in. */
const TOPPING_ORDER: ToppingKind[] = ["pearl", "bean", "cube", "pudding", "popping", "generic", "jelly", "sago", "slice"];

const SIZE_RULES: { match: RegExp; size: CupSize }[] = [
  { match: /extra\s*large|\bxl\b|超大|特大/i, size: "large" },
  { match: /large|\bl\b|大杯|大份/i, size: "large" },
  { match: /small|\bs\b|小杯|小份/i, size: "small" },
  { match: /regular|medium|\bm\b|中杯|標準|标准/i, size: "regular" },
];

const ICE_RULES: { match: RegExp; ice: number }[] = [
  { match: /no\s*ice|without\s*ice|去冰|無冰|无冰|走冰/i, ice: 0 },
  { match: /less\s*ice|light\s*ice|少冰|微冰/i, ice: 0.5 },
  { match: /extra\s*ice|more\s*ice|多冰/i, ice: 1 },
  { match: /normal|regular|標準|标准|正常/i, ice: 0.8 },
];

const SUGAR_WORDS: { match: RegExp; sugar: number }[] = [
  { match: /no\s*sugar|sugar\s*free|unsweetened|無糖|无糖|走甜/i, sugar: 0 },
  { match: /微糖|三分/i, sugar: 0.3 },
  { match: /半糖|五分|half/i, sugar: 0.5 },
  { match: /少糖|七分|less/i, sugar: 0.7 },
  { match: /full|normal|regular|全糖|正常糖|標準|标准/i, sugar: 1 },
];

const DRINK_HINT = /tea|latte|milk|boba|bubble|smoothie|juice|lemonade|coffee|drink|饮|飲|茶|奶|果汁|沙冰|特调|特調/i;
const DRINK_GROUP_HINT = /size|sugar|ice|topping|sweet|杯|糖|冰|加料|配料/i;

function textOf(choice: { nameEn: string; nameZh: string; id?: string }): string {
  return `${choice.id ?? ""} ${choice.nameEn} ${choice.nameZh}`;
}

function nameOf(item: MenuItem): string {
  return `${item.nameEn} ${item.nameZh}`;
}

function groupText(group: OptionGroup): string {
  return `${group.id} ${group.nameEn} ${group.nameZh}`;
}

function overrideFor(item: MenuItem, config: DrinkVisualConfig): DrinkItemOverride | undefined {
  return config.items?.[item.id] ?? config.items?.[String(item.number)];
}

/** What a piece of text says the drink is: its flavours in the order they are named, its tea, and whether it is milky. */
function read(text: string): { flavours: Flavour[]; tea: string | null; milky: boolean; foam: boolean } {
  const foam = text.search(FOAM_WORDS) >= 0;
  const plain = text.replace(FOAM_WORDS, " ");
  const flavours = FLAVOURS.map((flavour) => ({ flavour, at: plain.search(flavour.match) }))
    .filter((entry) => entry.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((entry) => entry.flavour);
  const tea = TEAS.find((entry) => entry.match.test(plain))?.color ?? null;
  return { flavours, tea, milky: MILKY.test(plain), foam };
}

type Recipe = { liquid: Liquid; style: DrinkStyle; foam: number; own: DrinkTopping[] };

function own(kind: ToppingKind, color: string, amount = 1): DrinkTopping {
  return { key: `own:${kind}`, kind, color, amount, label: "" };
}

/** The drink as its name gives it, before any choice is made. */
function recipeFor(item: MenuItem): Recipe {
  const name = nameOf(item);
  let said = read(name);
  // A name that says nothing about the drink ("House special"): the description is asked instead.
  if (said.flavours.length === 0 && !said.tea && !said.milky) said = read(`${name} ${item.descriptionEn}`);

  const citrusGarnish = Boolean(said.tea) && CITRUS.test(name);
  const flavours = citrusGarnish ? said.flavours.filter((flavour) => !flavour.citrus) : said.flavours;
  const [first, second] = flavours;
  let liquid: Liquid;
  let style: DrinkStyle;

  if (said.milky) {
    style = first?.style ?? (/smoothie|昔|沙冰|sago|甘露/i.test(name) ? "smoothie" : "milk");
    if (!first) {
      // Milk tea, or milk on its own.
      const body = said.tea ? "#d6ad82" : CREAM;
      liquid = { top: mixHex(body, "#ffffff", 0.12), bottom: mixHex(body, "#8a5a33", said.tea ? 0.14 : 0.04), split: 0.5, soft: 1, opacity: 1 };
    } else if (first.layered) {
      // Poured over milk and left to sit: the flavour above, the milk below.
      const body = first.milk ?? mixHex(first.clear, CREAM, 0.45);
      liquid = { top: body, bottom: CREAM, split: 0.46, soft: 0.2, opacity: 1 };
    } else {
      const body = first.milk ?? mixHex(first.clear, CREAM, 0.5);
      liquid = { top: mixHex(body, "#ffffff", 0.1), bottom: mixHex(body, first.clear, 0.22), split: 0.5, soft: 1, opacity: 1 };
      if (first.streaks) liquid.streaks = first.streaks;
      // With tea in it the milk is not white any more.
      if (first.streaks && said.tea) Object.assign(liquid, { top: "#dcb78c", bottom: "#c2915f" });
    }
  } else if (first) {
    style = first.style ?? (said.tea ? "tea" : "fruit");
    const top = second?.clear ?? (said.tea ? mixHex(said.tea, first.clear, 0.45) : mixHex(first.clear, "#ffffff", 0.18));
    liquid = { top, bottom: first.clear, split: 0.45, soft: 0.8, opacity: said.tea ? 0.62 : 0.74 };
    if (first.style === "coffee") liquid.opacity = 0.92;
  } else if (said.tea) {
    style = "tea";
    liquid = { top: mixHex(said.tea, "#ffffff", 0.08), bottom: mixHex(said.tea, "#5a2c0c", 0.2), split: 0.5, soft: 1, opacity: 0.66 };
  } else {
    style = "tea";
    liquid = { top: "#cdaf8c", bottom: "#b99670", split: 0.5, soft: 1, opacity: 0.82 };
  }

  const comes: DrinkTopping[] = [];
  const families: string[] = [];
  for (const rule of TOPPING_RULES) {
    if (!rule.match.test(name) || families.includes(rule.family)) continue;
    families.push(rule.family);
    comes.push(own(rule.visual.kind, rule.visual.color));
  }
  if (/pomelo|楊枝|杨枝|柚/i.test(name)) comes.push(own("bean", "#f08a4b", 0.5));
  if (citrusGarnish) comes.push(own("slice", /lime|青檸|青柠/i.test(name) ? "#b9d94c" : "#f2d43a"));

  return { liquid, style, foam: said.foam ? 1 : 0, own: comes };
}

function toppingFor(text: string, override?: DrinkChoiceOverride): Required<ToppingVisual> | null {
  if (override?.topping) return { amount: 1, ...override.topping };
  return TOPPING_RULES.find((rule) => rule.match.test(text))?.visual ?? null;
}

function sizeFor(text: string): CupSize | null {
  return SIZE_RULES.find((rule) => rule.match.test(text))?.size ?? null;
}

function iceFor(text: string): number | null {
  return ICE_RULES.find((rule) => rule.match.test(text))?.ice ?? null;
}

function sugarFor(text: string): number | null {
  // A figure is the plainest: "50% sugar". The whole number is read, so "50%" is never taken for "0%".
  const figure = text.match(/(\d{1,3})\s*%/);
  if (figure) return Math.min(1, Math.max(0, Number(figure[1]) / 100));
  return SUGAR_WORDS.find((rule) => rule.match.test(text))?.sugar ?? null;
}

/**
 * Whether this item is a drink that gets a cup: by the shape of its options
 * (size, sugar, ice, toppings) and by its name, or because the shop says so.
 */
export function isDrinkBuilderItem(item: MenuItem, config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): boolean {
  const override = overrideFor(item, config);
  if (override?.forceDrink === false) return false;
  if (override?.forceDrink) return true;
  if (override?.liquidColor || override?.liquid || override?.style) return true;

  const text = `${nameOf(item)} ${item.descriptionEn}`;
  const groups = item.options ?? [];
  if (groups.length === 0) return DRINK_HINT.test(text);

  let signals = 0;
  for (const group of groups) {
    const g = groupText(group);
    if (/size|杯型|规格|規格/i.test(g)) signals += 1;
    if (/sugar|甜|糖/i.test(g)) signals += 1;
    if (/ice|冰/i.test(g)) signals += 1;
    if (/topping|extra|加料|配料|珍珠/i.test(g)) signals += 1;
    if (DRINK_GROUP_HINT.test(g)) signals += 0.25;
  }
  if (signals >= 2) return true;
  if (signals >= 1 && DRINK_HINT.test(text)) return true;
  return DRINK_HINT.test(text) && groups.some((group) => group.kind === "any");
}

function selectedChoices(item: MenuItem, selectedIds: string[]): { group: OptionGroup; choice: OptionChoice }[] {
  const out: { group: OptionGroup; choice: OptionChoice }[] = [];
  for (const group of item.options ?? []) {
    for (const choice of group.choices) {
      if (selectedIds.includes(choice.id)) out.push({ group, choice });
    }
  }
  return out;
}

/** The cup for an item with these choices made. */
export function resolveDrinkVisual(item: MenuItem, selectedIds: string[], config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): DrinkVisualState {
  return { ...cupOf(item, selectedIds, config), comes: drinkVisualKey(cupOf(item, firstChoices(item), config)) };
}

function cupOf(item: MenuItem, selectedIds: string[], config: DrinkVisualConfig): Omit<DrinkVisualState, "comes"> {
  const itemOverride = overrideFor(item, config);
  const recipe = recipeFor(item);
  let liquid: Liquid = { ...recipe.liquid, ...itemOverride?.liquid };
  if (itemOverride?.liquidColor) liquid = { ...liquid, top: itemOverride.liquidColor, bottom: itemOverride.liquidColor, streaks: undefined };
  if (itemOverride?.liquidOpacity != null) liquid.opacity = itemOverride.liquidOpacity;
  let style = itemOverride?.style ?? recipe.style;
  let size: CupSize = "regular";
  let ice = 0.8;
  let sugar = 1;
  let foam = recipe.foam;
  const toppings: DrinkTopping[] = recipe.own.map((entry) => ({ ...entry }));

  for (const { group, choice } of selectedChoices(item, selectedIds)) {
    const override = config.choices?.[choice.id];
    const text = textOf(choice);
    const about = groupText(group);

    if (override?.liquidColor) liquid = { ...liquid, top: override.liquidColor, bottom: override.liquidColor, streaks: undefined };
    if (override?.liquidOpacity != null) liquid.opacity = override.liquidOpacity;
    if (override?.style) style = override.style;

    // A choice is read for what its own group is about: "Regular" is a size in the size group and an amount of ice in the ice group.
    const isSize = /size|杯/i.test(about);
    const isIce = /ice|冰/i.test(about);
    const isSugar = /sugar|sweet|糖|甜/i.test(about);
    const known = isSize || isIce || isSugar;
    if (override?.size) size = override.size;
    else if (isSize || (!known && group.kind === "one")) size = sizeFor(text) ?? size;
    if (override?.ice != null) ice = override.ice;
    else if (isIce) ice = iceFor(text) ?? ice;
    else if (!known && /ice|冰/i.test(text)) ice = iceFor(text) ?? ice;
    if (override?.sugar != null) sugar = override.sugar;
    else if (isSugar) sugar = sugarFor(text) ?? sugar;
    else if (!known && /sugar|糖/i.test(text)) sugar = sugarFor(text) ?? sugar;
    if (known && !override?.topping && override?.foam == null) continue;

    if (override?.foam != null) {
      foam = override.foam;
      continue;
    }
    if (!override?.topping && text.search(FOAM_WORDS) >= 0) {
      foam = 1;
      continue;
    }
    const topping = toppingFor(text, override) ?? (group.kind === "any" && /topping|extra|加料|配料/i.test(about) ? { kind: "generic" as const, color: "#c9a273", amount: 1 } : null);
    if (!topping) continue;
    const label = choice.nameEn || choice.nameZh || choice.id;
    // More of what the drink already comes with adds to it; anything else is its own.
    const same = toppings.find((entry) => entry.kind === topping.kind && entry.color === topping.color);
    if (same) Object.assign(same, { amount: same.amount + topping.amount, label: same.label || label });
    else toppings.push({ key: choice.id, kind: topping.kind, color: topping.color, amount: topping.amount, label });
  }

  toppings.sort((a, b) => TOPPING_ORDER.indexOf(a.kind) - TOPPING_ORDER.indexOf(b.kind));

  return {
    isDrink: isDrinkBuilderItem(item, config),
    style,
    size,
    liquid,
    fill: 0.9,
    ice,
    sugar,
    foam,
    foamColor: FOAM,
    toppings,
  };
}

/**
 * A colour that stands for the drink, for what is put around its cup (its
 * card on the menu, the studio's stage): the drink's own, and for a pale
 * drink with streaks down it, some of the streaks' colour too.
 */
export function drinkTint(look: DrinkVisualState): string {
  const { liquid } = look;
  return liquid.streaks ? mixHex(liquid.top, liquid.streaks, 0.4) : liquid.top;
}

/**
 * The cup of a line of an order, as it was built: the item on the menu with
 * the choices the line names. Null when the item is no drink the site
 * draws, or has left the menu.
 */
export function lineLook(items: MenuItem[], line: { number: number; options?: { choiceId?: string }[] }, config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): DrinkVisualState | null {
  const item = items.find((candidate) => candidate.number === line.number);
  if (!item || !isDrinkBuilderItem(item, config)) return null;
  const chosen = (line.options ?? []).flatMap((option) => (option.choiceId ? [option.choiceId] : []));
  return resolveDrinkVisual(item, chosen, config);
}

/** The drinks of an order that the site can draw, each with its cup as built. */
export function orderDrinks<Line extends { number: number; options?: { choiceId?: string }[] }>(items: MenuItem[], lines: Line[], config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): { line: Line; look: DrinkVisualState }[] {
  return lines.flatMap((line) => {
    const look = lineLook(items, line, config);
    return look ? [{ line, look }] : [];
  });
}

/** How far along a drink is: its cup still empty, the drink made with the lid off, or sealed. */
export type CupProgress = "empty" | "made" | "sealed";

/**
 * How far along the drinks of an order are, by where the order has got to.
 * Null for an order that came to nothing: no cup is shown for it.
 */
export function cupProgress(status: PublicOrder["status"]): CupProgress | null {
  if (status === "awaiting_payment" || status === "new") return "empty";
  if (status === "preparing") return "made";
  if (status === "ready" || status === "completed") return "sealed";
  return null;
}

/** A drink's cup this far along: until it is made there is nothing in it. */
export function lookSoFar(look: DrinkVisualState, progress: CupProgress): DrinkVisualState {
  return progress === "empty" ? { ...look, fill: 0, ice: 0, sugar: 0, foam: 0, toppings: [] } : look;
}

/** What part of the cup a group of choices is about. */
export type DrinkAspect = "size" | "sugar" | "ice" | "toppings";

const toppingsOf = (look: DrinkVisualState) => `${look.foam}|${look.toppings.map((entry) => `${entry.kind}${entry.color}${entry.amount}`).join(",")}`;

/**
 * What a group of choices changes about the cup, found by trying each choice
 * on its own: a group none of whose choices change anything the cup shows is
 * about nothing (null).
 */
export function groupAspect(item: MenuItem, group: OptionGroup, config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): DrinkAspect | null {
  const plain = resolveDrinkVisual(item, [], config);
  const seen: Record<DrinkAspect, number> = { size: 0, sugar: 0, ice: 0, toppings: 0 };
  for (const choice of group.choices) {
    const look = resolveDrinkVisual(item, [choice.id], config);
    if (look.size !== plain.size) seen.size += 1;
    if (look.sugar !== plain.sugar) seen.sugar += 1;
    if (look.ice !== plain.ice) seen.ice += 1;
    if (toppingsOf(look) !== toppingsOf(plain)) seen.toppings += 1;
  }
  const order: DrinkAspect[] = ["size", "sugar", "ice", "toppings"];
  const most = order.reduce((best, aspect) => (seen[aspect] > seen[best] ? aspect : best), order[0]);
  return seen[most] > 0 ? most : null;
}

/** The colour a choice puts in the cup (a topping's, or foam's), for a dot beside its name; null when it adds nothing to see. */
export function choiceSwatch(item: MenuItem, choice: OptionChoice, config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): string | null {
  const plain = resolveDrinkVisual(item, [], config);
  const look = resolveDrinkVisual(item, [choice.id], config);
  if (look.foam > plain.foam) return look.foamColor;
  for (const topping of look.toppings) {
    const before = plain.toppings.find((entry) => entry.key === topping.key);
    if (!before || before.amount < topping.amount) return topping.color;
  }
  return null;
}

/** One string for one look: two cups with the same key are drawn the same. */
export function drinkVisualKey(visual: Omit<DrinkVisualState, "comes">): string {
  const { liquid } = visual;
  return [
    visual.size,
    liquid.top,
    liquid.bottom,
    liquid.split,
    liquid.soft,
    liquid.opacity,
    liquid.streaks ?? "",
    visual.fill,
    visual.ice,
    visual.sugar,
    visual.foam,
    visual.toppings.map((entry) => `${entry.kind}${entry.color}${entry.amount}`).join(","),
  ].join("|");
}

let webgl: boolean | null = null;

/**
 * Whether this browser can draw in 3D. On the client only. Asked once: each
 * asking opens a 3D canvas, and a browser allows a page only so many.
 */
export function canUseWebGL(): boolean {
  if (typeof document === "undefined") return false;
  if (webgl !== null) return webgl;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    webgl = Boolean(context);
    // Given straight back.
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}
