import { chromium, devices } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const out = "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });

const options = {
  size: {
    id: "size",
    nameEn: "Size",
    nameZh: "杯型",
    kind: "one",
    choices: [
      { id: "regular", nameEn: "Regular", nameZh: "中杯", pricePence: 0, allergens: [], constraints: [] },
      { id: "large", nameEn: "Large", nameZh: "大杯", pricePence: 80, allergens: [], constraints: [] },
    ],
  },
  sugar: {
    id: "sugar",
    nameEn: "Sugar",
    nameZh: "糖度",
    kind: "one",
    choices: [
      { id: "sugar-100", nameEn: "100% sugar", nameZh: "全糖", pricePence: 0, allergens: [], constraints: [] },
      { id: "sugar-50", nameEn: "50% sugar", nameZh: "半糖", pricePence: 0, allergens: [], constraints: [] },
      { id: "sugar-0", nameEn: "No sugar", nameZh: "无糖", pricePence: 0, allergens: [], constraints: [] },
    ],
  },
  ice: {
    id: "ice",
    nameEn: "Ice",
    nameZh: "冰量",
    kind: "one",
    choices: [
      { id: "ice-normal", nameEn: "Normal ice", nameZh: "正常冰", pricePence: 0, allergens: [], constraints: [] },
      { id: "ice-less", nameEn: "Less ice", nameZh: "少冰", pricePence: 0, allergens: [], constraints: [] },
      { id: "ice-none", nameEn: "No ice", nameZh: "去冰", pricePence: 0, allergens: [], constraints: [] },
    ],
  },
  toppings: {
    id: "toppings",
    nameEn: "Toppings",
    nameZh: "加料",
    kind: "any",
    choices: [
      { id: "pearls", nameEn: "Pearls", nameZh: "珍珠", pricePence: 60, allergens: [], constraints: [] },
      { id: "pudding", nameEn: "Egg pudding", nameZh: "布丁", pricePence: 70, allergens: ["eggs"], constraints: [] },
      { id: "cheese-foam", nameEn: "Cheese foam", nameZh: "奶盖", pricePence: 80, allergens: ["milk"], constraints: [] },
    ],
  },
};

const drinks = [
  ["Classic Milk Tea", "经典奶茶", 450, ["milk"]],
  ["Brown Sugar Milk Tea", "黑糖奶茶", 480, ["milk"]],
  ["Taro Milk Tea", "香芋奶茶", 490, ["milk"]],
  ["Matcha Latte", "抹茶拿铁", 510, ["milk"]],
  ["Mango Fruit Tea", "芒果水果茶", 470, []],
  ["Passion Fruit Tea", "百香果茶", 470, []],
  ["Lemon Green Tea", "柠檬绿茶", 420, []],
  ["Strawberry Smoothie", "草莓昔", 520, ["milk"]],
  ["Thai Milk Tea", "泰式奶茶", 480, ["milk"]],
  ["Jasmine Cheese Foam", "茉莉奶盖", 520, ["milk"]],
  ["Oolong Tea", "乌龙茶", 390, []],
].map(([nameEn, nameZh, pricePence, allergens], index) => ({
  id: `drink-${index + 1}`,
  number: index + 1,
  categoryId: "bubble-tea",
  nameEn,
  nameZh,
  descriptionEn: "Custom cup. Choose size, sugar, ice and toppings.",
  pricePence,
  allergens,
  constraints: allergens.map((a) => `allergens/${a}`),
  soldOut: false,
  kind: "item",
  includes: [],
  photo: null,
  options: [options.size, options.sugar, options.ice, options.toppings],
}));

const shopPayload = {
  data: {
    constraintGroups: [
      {
        id: "allergens",
        nameEn: "Allergens",
        nameZh: "过敏原",
        on: true,
        confirm: true,
        promptEn: "I have checked the allergens in this order.",
        promptZh: "我已核对本单过敏原。",
        entries: [
          { id: "milk", nameEn: "Milk", nameZh: "奶", sort: 1 },
          { id: "eggs", nameEn: "Eggs", nameZh: "蛋", sort: 2 },
        ],
      },
    ],
    shop: {
      name: "Pearl Party",
      nameZh: "珍珠派对",
      address: "12 Bubble Lane",
      city: "London",
      phone: "020 7946 0958",
      theme: { preset: "custom", typeface: "plex", custom: { paper: "#f8f4ee", ink: "#1f1a16", accent: "#c45b7a", chrome: "paper" } },
      brand: { colour: "#c45b7a", logo: null },
      demo: true,
      emailBills: false,
      payments: { card: true, atShop: true },
      ordering: {
        acceptingOrders: true,
        open: true,
        table: false,
        collection: true,
        delivery: false,
        deliveryFeePence: null,
        deliveryMinimumPence: null,
        payInPerson: true,
        cashOnDelivery: false,
        card: true,
        bankTransfer: false,
        deliveryQuoted: false,
        deliveryFreeOverPence: null,
        payments: {
          table: { inPerson: true, card: true, bankTransfer: false },
          collection: { inPerson: true, card: true, bankTransfer: false },
          delivery: { inPerson: false, card: true, bankTransfer: false },
        },
      },
      stripePublishableKey: null,
      stripeAccount: null,
    },
    catalog: {
      categories: [{ id: "bubble-tea", nameEn: "Bubble tea", nameZh: "奶茶", sort: 1 }],
      items: drinks,
    },
    addons: [],
  },
};

/** Wait until the WebGL cup has drawn at least some opaque pixels. */
async function waitForCup(page, timeout = 15000) {
  await page.waitForFunction(
    () => {
      const builder = document.querySelector('[data-testid="drink-builder"]');
      if (!builder || builder.getAttribute("data-cup-ready") === "false") return false;
      const canvas = builder.querySelector(".drink-builder__canvas canvas");
      if (!canvas || !(canvas instanceof HTMLCanvasElement)) return builder.getAttribute("data-cup-ready") === "fallback";
      if (canvas.width < 8 || canvas.height < 8) return false;
      try {
        // WebGL canvas: read via drawImage into a 2d canvas (needs preserveDrawingBuffer).
        const probe = document.createElement("canvas");
        probe.width = Math.min(80, canvas.width);
        probe.height = Math.min(80, canvas.height);
        const pctx = probe.getContext("2d", { willReadFrequently: true });
        if (!pctx) return builder.getAttribute("data-cup-ready") === "true";
        pctx.drawImage(canvas, 0, 0, probe.width, probe.height);
        const data = pctx.getImageData(0, 0, probe.width, probe.height).data;
        let painted = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 20 && data[i] + data[i + 1] + data[i + 2] > 30) painted += 1;
        }
        return painted > 60;
      } catch {
        return builder.getAttribute("data-cup-ready") === "true";
      }
    },
    { timeout },
  );
  // One extra paint after ready.
  await page.waitForTimeout(400);
}

async function shotCup(page, builder, file) {
  await builder.evaluate((el) => {
    const scroller = el.closest(".overflow-y-auto, [class*='overflow-y']") ?? el.parentElement;
    if (scroller) scroller.scrollTop = 0;
  });
  await waitForCup(page);
  await builder.screenshot({ path: file });
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  ...devices["Pixel 7"],
  recordVideo: { dir: out, size: { width: 412, height: 915 } },
});
const page = await context.newPage();

await page.route("**/graphql**", async (route) => {
  const post = route.request().postDataJSON?.() ?? {};
  const query = String(post.query ?? "");
  if (query.includes("query Shop") || query.includes("Shop {")) {
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(shopPayload) });
  }
  return route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data: null, errors: [{ message: "Not mocked", extensions: { code: "error" } }] }),
  });
});

await page.goto("http://localhost:3001/pearl-party", { waitUntil: "networkidle" });
await page.getByTestId("shop-hero").waitFor({ state: "visible", timeout: 15000 });
await page.getByTestId("choose-3").click();
const sheet = page.getByTestId("dish-chooser");
const builder = sheet.getByTestId("drink-builder");
await builder.waitFor({ state: "visible" });
await waitForCup(page);

await sheet.screenshot({ path: path.join(out, "cup-builder-default.png") });
await shotCup(page, builder, path.join(out, "cup-builder-default-closeup.png"));

// Customise without scrolling the cup away: sticky band keeps it visible.
await sheet.getByTestId("choice-large").check();
await sheet.getByTestId("choice-sugar-50").check();
await sheet.getByTestId("choice-ice-less").check();
await sheet.getByTestId("choice-pearls").check();
await sheet.getByTestId("choice-pudding").check();
await page.waitForTimeout(900);
await shotCup(page, builder, path.join(out, "cup-builder-with-pearls.png"));

const canvas = sheet.locator(".drink-builder__canvas");
const box = await canvas.boundingBox();
if (!box) throw new Error("Cup canvas has no box");
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
await page.mouse.move(cx, cy);
await page.mouse.wheel(0, -560);
await page.waitForTimeout(700);
await waitForCup(page);
await builder.screenshot({ path: path.join(out, "cup-builder-zoomed.png") });

await page.mouse.move(cx - 40, cy);
await page.mouse.down();
await page.mouse.move(cx + 120, cy + 15, { steps: 24 });
await page.mouse.up();
await page.waitForTimeout(1100);
await waitForCup(page);
await builder.screenshot({ path: path.join(out, "cup-builder-spun.png") });

await context.close();
await browser.close();

for (const name of fs.readdirSync(out)) {
  if (name.endsWith(".webm") && name !== "cup-builder-demo.webm") {
    fs.renameSync(path.join(out, name), path.join(out, "cup-builder-demo.webm"));
  }
}

console.log(
  "Wrote artifacts:",
  fs.readdirSync(out).filter((n) => n.startsWith("cup-builder")),
);
