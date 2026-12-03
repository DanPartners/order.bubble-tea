import type { MenuItem, OptionChoice, OptionGroup } from "./types";

/**
 * How a drink looks in the cup builder. Shops can override colours and
 * topping kinds later (by item id / choice id) without changing the heuristics.
 */
export type DrinkStyle = "milk" | "fruit" | "tea" | "coffee" | "smoothie";
export type CupSize = "small" | "regular" | "large";
export type ToppingKind = "pearl" | "jelly" | "pudding" | "foam" | "popping" | "generic";

export type ToppingVisual = {
  kind: ToppingKind;
  color: string;
  /** How many pieces to show for one selected choice. */
  count: number;
};

export type DrinkItemOverride = {
  liquidColor?: string;
  liquidOpacity?: number;
  style?: DrinkStyle;
  /** When true, always use the cup builder for this item. */
  forceDrink?: boolean;
};

export type DrinkChoiceOverride = {
  liquidColor?: string;
  liquidOpacity?: number;
  style?: DrinkStyle;
  size?: CupSize;
  ice?: number;
  sugar?: number;
  topping?: ToppingVisual;
};

/**
 * Shop / menu overrides. Clear place for the API or dashboard to supply
 * colours and topping looks later (for example from menu metadata).
 */
export type DrinkVisualConfig = {
  items?: Record<string, DrinkItemOverride>;
  /** By option choice id. */
  choices?: Record<string, DrinkChoiceOverride>;
};

export const DEFAULT_DRINK_VISUAL_CONFIG: DrinkVisualConfig = {};

export type DrinkToppingState = {
  key: string;
  kind: ToppingKind;
  color: string;
  count: number;
  label: string;
};

export type DrinkVisualState = {
  isDrink: boolean;
  liquidColor: string;
  liquidOpacity: number;
  style: DrinkStyle;
  size: CupSize;
  /** 0 empty → ~0.82 full cup. */
  fill: number;
  /** 0 none → 1 extra ice. */
  ice: number;
  /** 0 none → 1 full sugar (subtle sweetness cue). */
  sugar: number;
  foam: boolean;
  toppings: DrinkToppingState[];
};

const DEFAULT_LIQUID = "#c4a484";
const DEFAULT_OPACITY = 0.82;

/** Name → liquid colour. Matched against English and Chinese names. */
const DRINK_COLOURS: { match: RegExp; color: string; style?: DrinkStyle; opacity?: number }[] = [
  { match: /taro|芋/i, color: "#9b6b9e", style: "milk", opacity: 0.9 },
  { match: /matcha|抹茶/i, color: "#7a9a4a", style: "milk", opacity: 0.88 },
  { match: /brown\s*sugar|黑糖|黑糖/i, color: "#8b5a2b", style: "milk", opacity: 0.92 },
  { match: /thai|泰式/i, color: "#d4782e", style: "milk", opacity: 0.9 },
  { match: /coffee|咖啡|espresso|拿铁|latte/i, color: "#6b3f24", style: "coffee", opacity: 0.9 },
  { match: /chocolate|可可|可可|摩卡|mocha/i, color: "#5c3317", style: "milk", opacity: 0.92 },
  { match: /strawberry|草莓/i, color: "#e86a7a", style: "fruit", opacity: 0.78 },
  { match: /mango|芒果/i, color: "#f0a830", style: "fruit", opacity: 0.75 },
  { match: /passion|百香/i, color: "#e8b84a", style: "fruit", opacity: 0.72 },
  { match: /lemon|柠檬|檸檬/i, color: "#e8d44a", style: "fruit", opacity: 0.55 },
  { match: /peach|蜜桃|水蜜桃/i, color: "#f0a070", style: "fruit", opacity: 0.7 },
  { match: /lychee|荔枝/i, color: "#f2c4c8", style: "fruit", opacity: 0.6 },
  { match: /grape|葡萄/i, color: "#7b4a9e", style: "fruit", opacity: 0.7 },
  { match: /watermelon|西瓜/i, color: "#e85a6a", style: "fruit", opacity: 0.65 },
  { match: /orange|橙|橘子/i, color: "#f08a30", style: "fruit", opacity: 0.7 },
  { match: /winter\s*melon|冬瓜/i, color: "#c8d4a0", style: "tea", opacity: 0.55 },
  { match: /oolong|乌龙|烏龍/i, color: "#c9a66b", style: "tea", opacity: 0.55 },
  { match: /jasmine|茉莉/i, color: "#d8e0b8", style: "tea", opacity: 0.45 },
  { match: /green\s*tea|绿茶|綠茶/i, color: "#a8c46a", style: "tea", opacity: 0.5 },
  { match: /black\s*tea|红茶|紅茶/i, color: "#b87333", style: "tea", opacity: 0.55 },
  { match: /milk\s*tea|奶茶|鲜奶|鮮奶|milk/i, color: "#d4b896", style: "milk", opacity: 0.9 },
  { match: /smoothie|昔|沙冰/i, color: "#e8a0b0", style: "smoothie", opacity: 0.85 },
  { match: /fruit|水果|茶/i, color: "#d4a574", style: "tea", opacity: 0.6 },
];

const TOPPING_RULES: { match: RegExp; visual: ToppingVisual }[] = [
  { match: /pearl|boba|tapioca|珍珠|波霸|粉圆|粉圓/i, visual: { kind: "pearl", color: "#2a1810", count: 14 } },
  { match: /popping|爆珠|爆浆|爆漿/i, visual: { kind: "popping", color: "#e86a9a", count: 12 } },
  { match: /jelly|椰果|仙草|蒟蒻|果冻|果凍/i, visual: { kind: "jelly", color: "#e8f0e0", count: 8 } },
  { match: /pudding|布丁/i, visual: { kind: "pudding", color: "#e8c84a", count: 5 } },
  { match: /foam|cheese|奶盖|奶蓋|芝士/i, visual: { kind: "foam", color: "#f5efe0", count: 1 } },
  { match: /red\s*bean|红豆|紅豆/i, visual: { kind: "pearl", color: "#6b2020", count: 12 } },
  { match: /aloe|芦荟|蘆薈/i, visual: { kind: "jelly", color: "#d8f0d0", count: 8 } },
  { match: /crystal|白玉|芋圆|芋圓/i, visual: { kind: "pearl", color: "#f0e8d8", count: 10 } },
];

const SIZE_RULES: { match: RegExp; size: CupSize }[] = [
  { match: /extra\s*large|\bxl\b|超大/i, size: "large" },
  { match: /large|\bl\b|大杯|大份/i, size: "large" },
  { match: /small|\bs\b|小杯|小份/i, size: "small" },
  { match: /regular|medium|\bm\b|中杯|标准|標準/i, size: "regular" },
];

const ICE_RULES: { match: RegExp; ice: number }[] = [
  { match: /no\s*ice|without\s*ice|去冰|无冰|無冰/i, ice: 0 },
  { match: /less\s*ice|少冰/i, ice: 0.35 },
  { match: /extra\s*ice|多冰/i, ice: 1 },
  { match: /normal|regular|标准|標準|正常/i, ice: 0.65 },
];

const SUGAR_RULES: { match: RegExp; sugar: number }[] = [
  // (?<!\d) so "50%" is not read as a bare "0%".
  { match: /no\s*sugar|sugar\s*free|无糖|無糖|(?<!\d)0\s*%/i, sugar: 0 },
  { match: /(?<!\d)30\s*%|少糖|三分/i, sugar: 0.3 },
  { match: /(?<!\d)50\s*%|半糖|一半/i, sugar: 0.5 },
  { match: /(?<!\d)70\s*%|七分/i, sugar: 0.7 },
  { match: /(?<!\d)100\s*%|full|全糖|正常糖/i, sugar: 1 },
];

const DRINK_HINT =
  /tea|latte|milk|boba|bubble|smoothie|juice|lemonade|coffee|drink|饮|飲|茶|奶|果汁|沙冰|特调|特調/i;
const DRINK_GROUP_HINT = /size|sugar|ice|topping|sweet|杯|糖|冰|加料|配料/i;

function textOf(choice: { nameEn: string; nameZh: string; id?: string }): string {
  return `${choice.id ?? ""} ${choice.nameEn} ${choice.nameZh}`;
}

function itemText(item: MenuItem): string {
  return `${item.nameEn} ${item.nameZh} ${item.descriptionEn}`;
}

function findColour(text: string): { color: string; style: DrinkStyle; opacity: number } | null {
  for (const rule of DRINK_COLOURS) {
    if (rule.match.test(text)) {
      return {
        color: rule.color,
        style: rule.style ?? "tea",
        opacity: rule.opacity ?? DEFAULT_OPACITY,
      };
    }
  }
  return null;
}

function toppingFor(text: string, override?: DrinkChoiceOverride): ToppingVisual | null {
  if (override?.topping) return override.topping;
  for (const rule of TOPPING_RULES) {
    if (rule.match.test(text)) return rule.visual;
  }
  return null;
}

function sizeFor(text: string, override?: DrinkChoiceOverride): CupSize | null {
  if (override?.size) return override.size;
  for (const rule of SIZE_RULES) {
    if (rule.match.test(text)) return rule.size;
  }
  return null;
}

function iceFor(text: string, override?: DrinkChoiceOverride): number | null {
  if (override?.ice != null) return override.ice;
  for (const rule of ICE_RULES) {
    if (rule.match.test(text)) return rule.ice;
  }
  return null;
}

function sugarFor(text: string, override?: DrinkChoiceOverride): number | null {
  if (override?.sugar != null) return override.sugar;
  for (const rule of SUGAR_RULES) {
    if (rule.match.test(text)) return rule.sugar;
  }
  // Bare percentages in the name.
  const pct = text.match(/(\d{1,3})\s*%/);
  if (pct) return Math.min(1, Math.max(0, Number(pct[1]) / 100));
  return null;
}

function groupLooksLike(group: OptionGroup, hint: RegExp): boolean {
  return hint.test(`${group.id} ${group.nameEn} ${group.nameZh}`);
}

/**
 * Whether this menu item should open the interactive cup builder.
 * Uses option-group shape (size / sugar / ice / toppings) and name hints,
 * plus optional per-item overrides.
 */
export function isDrinkBuilderItem(item: MenuItem, config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG): boolean {
  const override = config.items?.[item.id] ?? config.items?.[String(item.number)];
  if (override?.forceDrink === false) return false;
  if (override?.forceDrink) return true;
  if (override?.liquidColor || override?.style) return true;

  const groups = item.options ?? [];
  if (groups.length === 0) return DRINK_HINT.test(itemText(item));

  let drinkSignals = 0;
  for (const group of groups) {
    const g = `${group.id} ${group.nameEn} ${group.nameZh}`;
    if (/size|杯型|规格|規格/i.test(g)) drinkSignals += 1;
    if (/sugar|甜|糖/i.test(g)) drinkSignals += 1;
    if (/ice|冰/i.test(g)) drinkSignals += 1;
    if (/topping|extra|加料|配料|珍珠/i.test(g)) drinkSignals += 1;
    if (DRINK_GROUP_HINT.test(g)) drinkSignals += 0.25;
  }
  if (drinkSignals >= 2) return true;
  if (drinkSignals >= 1 && DRINK_HINT.test(itemText(item))) return true;
  return DRINK_HINT.test(itemText(item)) && groups.some((group) => group.kind === "any");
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

/**
 * Map a menu item and the customer's selected option ids into a cup visual.
 * Name-based heuristics fill gaps; `config` is the override hook for shops.
 */
export function resolveDrinkVisual(
  item: MenuItem,
  selectedIds: string[],
  config: DrinkVisualConfig = DEFAULT_DRINK_VISUAL_CONFIG,
): DrinkVisualState {
  const itemOverride = config.items?.[item.id] ?? config.items?.[String(item.number)];
  const isDrink = isDrinkBuilderItem(item, config);
  const base = findColour(itemText(item)) ?? { color: DEFAULT_LIQUID, style: "tea" as DrinkStyle, opacity: DEFAULT_OPACITY };

  let liquidColor = itemOverride?.liquidColor ?? base.color;
  let liquidOpacity = itemOverride?.liquidOpacity ?? base.opacity;
  let style = itemOverride?.style ?? base.style;
  let size: CupSize = "regular";
  let ice = 0.65;
  let sugar = 1;
  let foam = false;
  const toppings: DrinkToppingState[] = [];

  const picked = selectedChoices(item, selectedIds);
  for (const { group, choice } of picked) {
    const override = config.choices?.[choice.id];
    const text = textOf(choice);
    const groupText = `${group.id} ${group.nameEn} ${group.nameZh}`;

    if (override?.liquidColor) liquidColor = override.liquidColor;
    if (override?.liquidOpacity != null) liquidOpacity = override.liquidOpacity;
    if (override?.style) style = override.style;

    const sizeHit = sizeFor(text, override) ?? (groupLooksLike(group, /size|杯/i) ? sizeFor(text) : null);
    if (sizeHit) size = sizeHit;

    const iceHit = iceFor(text, override) ?? (groupLooksLike(group, /ice|冰/i) ? iceFor(text) : null);
    if (iceHit != null) ice = iceHit;

    const sugarHit = sugarFor(text, override) ?? (groupLooksLike(group, /sugar|糖|甜/i) ? sugarFor(text) : null);
    if (sugarHit != null) sugar = sugarHit;

    const topping = toppingFor(`${text} ${groupText}`, override);
    if (topping) {
      if (topping.kind === "foam") {
        foam = true;
        continue;
      }
      toppings.push({
        key: choice.id,
        kind: topping.kind,
        color: topping.color,
        count: topping.count,
        label: choice.nameEn || choice.nameZh || choice.id,
      });
    } else if (group.kind === "any" && /topping|extra|加料|配料/i.test(groupText)) {
      // Unknown topping in a toppings group: still show something droppable.
      toppings.push({
        key: choice.id,
        kind: "generic",
        color: "#c4a070",
        count: 8,
        label: choice.nameEn || choice.nameZh || choice.id,
      });
    }
  }

  // Milk-style drinks read creamier; fruit/tea stay clearer.
  if (style === "milk" || style === "coffee") liquidOpacity = Math.max(liquidOpacity, 0.86);
  if (style === "fruit" || style === "tea") liquidOpacity = Math.min(liquidOpacity, 0.72);

  const fillBySize = size === "small" ? 0.68 : size === "large" ? 0.86 : 0.78;
  const fill = Math.min(0.9, fillBySize + (foam ? 0.02 : 0));

  return {
    isDrink,
    liquidColor,
    liquidOpacity,
    style,
    size,
    fill,
    ice,
    sugar,
    foam,
    toppings,
  };
}

/** Whether WebGL is available in this browser. Safe to call on the client only. */
export function canUseWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl"));
  } catch {
    return false;
  }
}
