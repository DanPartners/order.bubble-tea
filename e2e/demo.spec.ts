import { expect, test, type Page } from "@playwright/test";
import { cloud } from "./cloud-shop";

/**
 * The demo shops, from the cloud like any shop (DAN-110): Takoyaki Party at
 * `/demo`, Pearl Party at `/pearl-party` and Golden Dragon at
 * `/golden-dragon`, the demos a Dan cloud makes when it starts (DAN-105). The
 * site knows a shop is a demo only from the cloud's answer. Orders are real
 * orders in the demo, followed live, and the cloud moves them on by itself
 * with no dashboard open: preparing 10 seconds after they are placed, ready
 * at 30 (the cloud's src/sync.rs, checked every 5 seconds). A card is never
 * charged: the pretend wallet comes up before the order is sent, and Stripe
 * is never loaded.
 *
 * What has to run: MongoDB and a Dan cloud on :2290 with its ordering site
 * at http://localhost:3001 (DAN_ORDER_SITE), started on a database where the
 * demos were made fresh; and this site on :3001 against that cloud
 * (playwright.config.ts). The stand-in Stripe is not needed. See the README,
 * Tests.
 *
 *   DAN_E2E_CLOUD=http://localhost:2290 npx playwright test e2e/demo.spec.ts
 */
test.describe("the demo shops", () => {
  test.skip(!cloud, "Set DAN_E2E_CLOUD to a local Dan cloud that has made its demo shops.");
  // The cloud moves an order to ready about 30 seconds after it is placed.
  test.setTimeout(120_000);

  const cloudOrigin = () => new URL(cloud).origin;

  /** A phone number of the test's own: the cloud takes 3 orders a phone in 10 minutes. */
  const phone = () => `07700 9${String(Math.floor(Math.random() * 100_000)).padStart(5, "0")}`;

  /**
   * A demo shop's menu, with nothing kept from before. The page calls the cloud
   * as a caller of its own: the cloud takes 5 orders from one address in 10
   * minutes, and a local cloud reads the address from X-Forwarded-For.
   */
  async function fresh(page: Page, shop: "demo" | "pearl-party" | "golden-dragon", name: string) {
    const caller = `10.110.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
    await page.route(`${cloudOrigin()}/graphql**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": caller } }));
    await page.goto(`/${shop}`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByTestId("shop-hero")).toContainText(name);
    await expect(page.getByTestId("demo-ribbon")).toBeVisible();
  }

  /**
   * Every request that goes anywhere but the site and the cloud, and every one
   * to Stripe. A demo never loads Stripe.js, so neither list may have anything.
   */
  function watchRequests(page: Page, site: string) {
    const outside: string[] = [];
    const stripe: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com") || url.hostname.endsWith("stripe.network")) stripe.push(request.url());
      if (url.protocol.startsWith("http") && url.origin !== site && url.origin !== cloudOrigin()) outside.push(request.url());
    });
    return { outside, stripe };
  }

  /** Nothing went to Stripe, nothing left for anywhere else, and the page has no Stripe in it. */
  async function noStripe(page: Page, seen: { outside: string[]; stripe: string[] }) {
    expect(seen.stripe).toEqual([]);
    expect(seen.outside).toEqual([]);
    expect(await page.evaluate(() => "Stripe" in window)).toBe(false);
    await expect(page.locator('script[src*="stripe"]')).toHaveCount(0);
  }

  /** The bill: on a phone it peeks, and a tap brings it up; beside the menu it is up already. */
  async function openBill(page: Page) {
    await page.getByTestId("basket-bar").click();
    await expect(page.getByTestId("checkout-step")).toBeVisible();
  }

  /** On through the bill's steps to paying: the allergen check ticked and the details given on the way. */
  async function onToPay(page: Page, name: string, phone: string) {
    const shown = page.getByTestId("checkout-step");
    for (let pressed = 0; pressed < 8; pressed++) {
      const step = await shown.getAttribute("data-step");
      if (step === "pay") break;
      if (step === "check-allergens") await page.getByTestId("allergen-confirm").check();
      if (step === "details") {
        await page.getByLabel("Name").fill(name);
        await page.getByLabel("Phone number").fill(phone);
      }
      await page.getByTestId("checkout-next").click();
      await expect(shown).not.toHaveAttribute("data-step", step ?? "");
    }
    await expect(shown).toHaveAttribute("data-step", "pay");
  }

  /** Sends a card order on a demo: the pretend wallet comes up first, and the order goes once it is confirmed. */
  async function payWithWallet(page: Page) {
    await page.getByTestId("pay-card").check();
    await page.getByTestId("send-order").click();
    await expect(page.getByTestId("wallet-sheet")).toBeVisible();
    await page.getByTestId("wallet-confirm").click();
    await expect(stamped(page, "paid")).toBeVisible();
  }

  /** The order went through: the bill's stamp says how, and once the bill has lifted off it, the order's own page does (paid, or still to pay). */
  const stamped = (page: Page, kind: "paid" | "sent") =>
    page.locator(`[data-testid="bill-stamp"][data-kind="${kind}"], [data-testid="order-status"][data-payment="${kind === "paid" ? "paid" : "due"}"]`).first();

  test("Takoyaki Party: the wallet before sending, paid at once, and the cloud moves the order to Ready", async ({ page, baseURL }) => {
    const seen = watchRequests(page, new URL(baseURL!).origin);
    await fresh(page, "demo", "Takoyaki Party");
    // The card carries a mark; what the allergens are is on the item's sheet (DAN-114).
    await expect(page.getByTestId("allergens-1")).toHaveText("Allergens");
    // The photos are the demo's own, served by the cloud like any shop's.
    const photo = new RegExp(`^${cloudOrigin()}/shops/demo/images/[0-9a-f]{64}/thumb\\.jpg$`);
    await expect(page.getByTestId("photo-1")).toHaveAttribute("src", photo);

    // 8 pieces of the classic, two of them: £8.50 each.
    await page.getByTestId("choose-1").click();
    const sheet = page.getByTestId("dish-chooser");
    // Food has the item sheet with its photo; only a drink is built in the studio (DAN-120).
    await expect(sheet).not.toHaveAttribute("data-studio");
    await expect(sheet.getByRole("img", { name: "Original Osaka" })).toHaveAttribute("src", /\/shops\/demo\/images\/[0-9a-f]{64}\/large\.jpg$/);
    await expect(sheet.getByTestId("chooser-allergens")).toContainText("Gluten");
    await sheet.getByTestId("choice-eight").check();
    // The price is said once, on the button: for one, then for two.
    await expect(sheet.getByTestId("chooser-add-price")).toHaveText("£8.50");
    await sheet.getByRole("button", { name: "Add", exact: true }).click();
    await expect(sheet.getByTestId("chooser-qty")).toHaveText("2");
    await expect(sheet.getByTestId("chooser-add-price")).toHaveText("£17.00");
    await sheet.getByTestId("chooser-add").click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId("in-order-1")).toHaveText("2 in your order");

    await openBill(page);
    await expect(page.getByTestId("checkout-total")).toHaveText("£17.00");
    await expect(page.getByTestId("checkout-line")).toHaveCount(1);
    await onToPay(page, "Mei", phone());
    await page.getByTestId("pay-card").check();
    await expect(page.getByTestId("checkout-step")).toContainText("nothing is charged");

    // The bill's one button says what it does and for how much (DAN-114).
    await expect(page.getByTestId("send-order")).toContainText("Pay £17.00");
    // Cancelled in the wallet: it goes back down, nothing is sent, and the bill is still there to pay.
    await page.getByTestId("send-order").click();
    await expect(page.getByTestId("wallet-sheet")).toBeVisible();
    await page.getByTestId("wallet-sheet").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("wallet-sheet")).toHaveCount(0);
    await expect(page.getByTestId("send-order")).toHaveAttribute("data-state", "idle");
    await expect(page.getByTestId("bill-stamp")).toHaveCount(0);
    await expect(page.getByTestId("checkout-step")).toHaveAttribute("data-step", "pay");
    await expect(page).not.toHaveURL(/\/order\//);

    // Confirmed: sent, and paid at once.
    await payWithWallet(page);
    const status = page.getByTestId("order-status");
    await expect(status).toBeVisible({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/demo\/order\/[0-9a-f]{32}$/);
    await expect(page.getByTestId("order-number")).toHaveText(/^#\d+$/);
    const number = await page.getByTestId("order-number").textContent();
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-payment", "paid");
    // No drink the site draws is on this order: its page has no cups (DAN-120).
    await expect(page.getByTestId("order-cups")).toHaveCount(0);
    await expect(page.getByTestId("demo-note")).toContainText("moves on by itself");
    // Seen from the shop's side: the demo's board on its dashboard, as its visitor, in a new tab (DAN-111).
    const dashboard = page.getByTestId("demo-dashboard");
    await expect(dashboard).toHaveAccessibleName("Open the shop's dashboard (opens in a new tab)");
    await expect(dashboard).toHaveAttribute("href", /^https?:\/\/[^/]+\/shop\/orders\?demo=demo$/);
    await expect(dashboard).toHaveAttribute("target", "_blank");
    await expect(dashboard).toHaveAttribute("rel", "noopener noreferrer");

    // Followed live as the cloud moves it on.
    await expect(status).toHaveAttribute("data-status", "preparing", { timeout: 25_000 });
    await expect(page.getByTestId("order-stations")).toHaveAttribute("data-station", "1");
    await expect(status).toHaveAttribute("data-status", "ready", { timeout: 45_000 });
    await expect(page.getByTestId("order-stations")).toHaveAttribute("data-station", "2");
    await expect(page.getByTestId("order-ready")).toContainText(number!);
    await expect(page).toHaveTitle(new RegExp(`Ready · ${number}`));

    // The menu finds the order again.
    await page.getByRole("link", { name: /Takoyaki Party/ }).click();
    await expect(page.getByTestId("your-order")).toHaveAttribute("data-status", "ready");
    await noStripe(page, seen);
  });

  test("pays at the counter: told to go there, stamped PAID once the shop marks it paid, and starts again from the ribbon (DAN-118)", async ({ page }) => {
    await fresh(page, "demo", "Takoyaki Party");
    await page.getByTestId("choose-3").click();
    await page.getByTestId("chooser-add").click();
    await openBill(page);
    await onToPay(page, "Sam", phone());
    await expect(page.getByTestId("pay-at_shop")).toBeVisible();
    await expect(page.getByTestId("checkout-step")).toContainText("Pay at the counter");
    await page.getByTestId("pay-at_shop").check();
    await page.getByTestId("send-order").click();
    await expect(page.getByTestId("wallet-sheet")).toHaveCount(0);
    await expect(stamped(page, "sent")).toBeVisible();
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-payment", "due", { timeout: 10_000 });
    await expect(page.getByTestId("order-number")).toHaveText(/^#\d+$/);

    // Sent, and what to do now: go to the counter. Nothing says it is paid yet.
    await expect(page.getByTestId("pay-at-counter")).toBeVisible();
    await expect(page.getByTestId("counter-next")).toHaveText("Go to the counter and complete your payment.");
    await expect(page.getByTestId("order-message")).toContainText("Pay at the counter and the shop will start it.");
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-status", "new");
    await expect(page.getByTestId("bill-payment")).toHaveCount(0);
    await expect(page.getByTestId("order-payment")).toHaveCount(0);

    // With no dashboard open the demo is the shop: it marks the order paid about 10 seconds in,
    // and the page shows it as a card payment is shown: paid, with the payment on the bill.
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-payment", "paid", { timeout: 30_000 });
    await expect(page.getByTestId("pay-at-counter")).toHaveCount(0);
    await expect(page.getByTestId("bill-payment")).toContainText("Paid at the shop");
    // Paid, it leaves New at the next pass.
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-status", "preparing", { timeout: 15_000 });

    await page.getByTestId("demo-start-again").click();
    await expect(page.getByTestId("shop-hero")).toBeVisible();
    await expect(page.getByTestId("your-order")).toHaveCount(0);
    await expect(page.getByTestId("basket-bar")).toHaveCount(0);
  });

  test("on a phone the bill peeks, comes up with a tap, and goes down with the back button", async ({ page, viewport }) => {
    test.skip((viewport?.width ?? 0) >= 1024, "Beside the menu the bill is always up.");
    await fresh(page, "demo", "Takoyaki Party");
    await page.getByTestId("choose-5").click();
    await page.getByTestId("chooser-add").click();
    const bill = page.getByTestId("bill");
    await expect(bill).toHaveAttribute("data-bill-state", "peek");
    await openBill(page);
    await expect(bill).toHaveAttribute("data-bill-state", "open");
    await page.goBack();
    await expect(bill).toHaveAttribute("data-bill-state", "peek");
    // A line taken off the bill fades; the last one taken off sends the bill away.
    await openBill(page);
    await page.getByRole("button", { name: "Remove one: 5" }).click();
    await expect(bill).toHaveAttribute("data-bill-state", "away");
  });

  test("Pearl Party: a finger tips the cup in the studio, and it is put right a while after it is let go", async ({ page }) => {
    await fresh(page, "pearl-party", "Pearl Party");
    await page.getByTestId("choose-5").click();
    const sheet = page.getByTestId("dish-chooser");
    const cup = sheet.getByTestId("cup-live");
    await expect(cup).toBeVisible();
    await expect(sheet.locator(".studio__traveller")).toHaveCount(0, { timeout: 10_000 });
    // Only a cup drawn in 3D can be tipped: where a browser cannot draw one, the flat cup stands and there is nothing to try.
    const drawn = await expect(cup).toHaveAttribute("data-cup", "live", { timeout: 30_000 }).then(() => true, () => false);
    test.skip(!drawn, "This browser does not draw the cup in 3D.");
    await sheet.getByTestId("choice-pearls").check();

    const reduced = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    const box = (await cup.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.15];
    // A finger on the cup is on the live cup, not on the flat one that held its place.
    expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName, [x, y])).toBe("CANVAS");
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Far enough to tip it right over, where everything in it falls out (DAN-127).
    for (let step = 1; step <= 16; step++) await page.mouse.move(x, y + step * 20);
    if (reduced) {
      // Where motion is kept down the cup is not tipped at all.
      await expect(cup).not.toHaveAttribute("data-held");
      await page.mouse.up();
      await expect(cup).not.toHaveAttribute("data-held");
      return;
    }
    await expect(cup).toHaveAttribute("data-held", "true");
    // The drink is still the drink: tipping it changes nothing about the order.
    await expect(sheet.getByTestId("recipe-toppings")).toHaveText("Pearls");
    await expect(sheet.getByTestId("chooser-add-price")).toHaveText("£5.50");
    await page.mouse.up();
    // It rests as it was left, and three seconds on it is put right.
    await page.waitForTimeout(1500);
    await expect(cup).toHaveAttribute("data-held", "true");
    await expect(cup).not.toHaveAttribute("data-held", { timeout: 6_000 });
    await expect(sheet.getByTestId("chooser-add-price")).toHaveText("£5.50");
  });

  test("Pearl Party: the 3D cup can be turned off for the drink's photo, and the phone remembers (DAN-127)", async ({ page }) => {
    await fresh(page, "pearl-party", "Pearl Party");
    await page.getByTestId("choose-3").click();
    const sheet = page.getByTestId("dish-chooser");
    const cup = sheet.getByTestId("cup-live");
    const button = sheet.getByTestId("cup-switch");
    await expect(cup).toBeVisible();
    // The switch is only where there is something to switch between: a browser that cannot draw in 3D has the photo, and no switch.
    const drawn = await expect(cup).toHaveAttribute("data-cup", "live", { timeout: 30_000 }).then(() => true, () => false);
    if (!drawn) await expect(button).toHaveCount(0);
    test.skip(!drawn, "This browser does not draw the cup in 3D.");

    // Lit, the cup is drawn in 3D. It is a button a finger can find: 44 pixels each way at the least, and named.
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button).toHaveAccessibleName("3D cup");
    const size = (await button.boundingBox())!;
    expect(Math.round(size.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(size.height)).toBeGreaterThanOrEqual(44);

    // Turned off, nothing is drawn in 3D: the drink's photo is in the cup's place.
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(cup).toHaveAttribute("data-cup", "still");
    await expect(cup.locator("canvas")).toHaveCount(0);
    await expect(sheet.getByTestId("cup-photo")).toBeVisible();
    // The drink is built as before: the strip says what is chosen, and the price follows.
    await sheet.getByTestId("choice-large").check();
    await expect(sheet.getByTestId("recipe-size")).toHaveText("Large");
    await expect(sheet.getByTestId("chooser-add-price")).toHaveText("£5.70");

    // The phone remembers: another drink, and the page loaded again, open on the photo.
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    await expect(sheet).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("shop-hero")).toBeVisible();
    await page.getByTestId("choose-9").click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(sheet.locator(".studio__traveller")).toHaveCount(0, { timeout: 10_000 });
    await expect(cup).toHaveAttribute("data-cup", "still");
    await expect(sheet.getByTestId("cup-photo")).toHaveAttribute("src", /^\/_next\/static\/media\/matcha-red-bean-latte-720\.[^/]+\.webp$/);
    await expect(cup.locator("canvas")).toHaveCount(0);

    // And a tap brings the 3D cup back, in the photo's place.
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(cup).toHaveAttribute("data-cup", "live", { timeout: 30_000 });
  });

  test("Pearl Party: a drink's size, sugar, ice and toppings on the bill, paid with the wallet, its own order", async ({ page, baseURL }) => {
    const seen = watchRequests(page, new URL(baseURL!).origin);
    await fresh(page, "pearl-party", "Pearl Party");
    // A drink's picture is the studio photo of its cup (DAN-127), a file of the site's own: its card has no photo from the cloud.
    await expect(page.getByTestId("cup-1")).toBeVisible();
    await expect(page.getByTestId("cup-11")).toBeAttached();
    await expect(page.locator('[data-testid^="photo-"]')).toHaveCount(0);
    const taken = page.getByTestId("cup-1").locator("img");
    await expect(taken).toHaveAttribute("src", /^\/_next\/static\/media\/classic-pearl-milk-tea-360\.[^/]+\.webp$/);
    await expect(taken).toHaveAttribute("data-loaded", "true");
    await expect(page.locator(".cup-picture[data-photo]")).toHaveCount(11);
    await expect(page.getByTestId("allergens-8")).toHaveText("Allergens");

    // A Large Taro Milk Tea, half sugar, less ice, with pearls and egg pudding: £4.90 + £0.80 + £0.60 + £0.70.
    await page.getByTestId("choose-3").click();
    const sheet = page.getByTestId("dish-chooser");
    // A drink is built in the studio (DAN-120): the whole screen, its cup in view throughout.
    await expect(sheet).toHaveAttribute("data-studio", "true");
    await expect(sheet.getByTestId("cup-live")).toBeVisible();
    await expect.poll(async () => (await sheet.boundingBox())?.height).toBe(page.viewportSize()!.height);
    await expect(sheet.getByRole("img", { name: "Taro Milk Tea" })).toBeVisible();
    // The drink's photo holds the cup's place on the stage until the live cup has drawn, and for good where 3D cannot be drawn.
    await expect(sheet.getByTestId("cup-live")).toHaveAttribute("data-photo", "true");
    await expect(sheet.getByTestId("cup-photo")).toHaveAttribute("src", /^\/_next\/static\/media\/taro-milk-tea-720\.[^/]+\.webp$/);
    // The card's cup travels to the stage and the live cup takes over: nothing of it is left on the way, and the card has its cup back.
    await expect(sheet.locator(".studio__traveller")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("cup-3")).not.toHaveAttribute("data-away");
    await expect(sheet.getByTestId("chooser-allergens")).toContainText("Milk");
    // The price on the button is drawn as wide as it is: measured before the sheet was open, it was drawn 0 wide.
    const buttonPrice = sheet.getByTestId("chooser-add-price");
    await expect(buttonPrice).toHaveText("£4.90");
    await expect.poll(async () => (await buttonPrice.boundingBox())?.width ?? 0).toBeGreaterThan(20);
    await expect(sheet.getByTestId("choice-regular")).toBeChecked();
    await expect(sheet.getByTestId("choice-sugar-100")).toBeChecked();
    await expect(sheet.getByTestId("choice-ice-normal")).toBeChecked();
    await sheet.getByTestId("choice-large").check();
    await sheet.getByTestId("choice-sugar-50").check();
    await sheet.getByTestId("choice-ice-less").check();
    await sheet.getByTestId("choice-pearls").check();
    await sheet.getByTestId("choice-pudding").check();
    await expect(sheet.getByTestId("choice-allergens-pudding")).toContainText("Eggs");
    await expect(buttonPrice).toHaveText("£7.00");
    // The strip says what is in the cup so far, and the allergens are those of the drink as built.
    await expect(sheet.getByTestId("recipe-size")).toHaveText("Large");
    await expect(sheet.getByTestId("recipe-sugar")).toHaveText("50% sugar");
    await expect(sheet.getByTestId("recipe-ice")).toHaveText("Less ice");
    await expect(sheet.getByTestId("recipe-toppings")).toHaveText("2 chosen");
    await expect(sheet.getByTestId("chooser-allergens")).toContainText("Eggs · Milk");
    // The cup stays in view while the choices are scrolled.
    await sheet.getByTestId("choice-pudding").scrollIntoViewIfNeeded();
    await expect(sheet.getByTestId("cup-live")).toBeInViewport();
    await expect(sheet.getByTestId("cup-live")).toHaveAttribute("data-size", "large");
    await sheet.getByTestId("chooser-add").click();
    await expect(sheet).toBeHidden();

    // The cheese foam drink does not offer cheese foam again; as it comes, £5.20.
    await page.getByTestId("choose-10").click();
    await expect(sheet.getByTestId("choice-pearls")).toBeVisible();
    await expect(sheet.getByTestId("choice-cheese-foam")).toHaveCount(0);
    await sheet.getByTestId("chooser-add").click();
    await expect(sheet).toBeHidden();

    await openBill(page);
    await expect(page.getByTestId("checkout-total")).toHaveText("£12.20");
    const lines = page.getByTestId("checkout-line");
    await expect(lines).toHaveCount(2);
    for (const named of ["Large", "50% sugar", "Less ice", "Pearls", "Egg pudding"]) await expect(lines.first()).toContainText(named);
    // Each drink has its cup beside its line, as it was built (DAN-120): the large one, and the one as it comes.
    await expect(lines.first().getByTestId("line-cup")).toHaveAttribute("data-size", "large");
    await expect(lines.nth(1).getByTestId("line-cup")).toHaveAttribute("data-size", "regular");
    await onToPay(page, "Mei", phone());
    await payWithWallet(page);

    const status = page.getByTestId("order-status");
    await expect(status).toBeVisible({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pearl-party\/order\/[0-9a-f]{32}$/);
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-payment", "paid");
    // The order's drinks are at the head of its page (DAN-120): the first one's cup, live, as it was built, and the other beside it.
    const cups = page.getByTestId("order-cups");
    await expect(cups).toHaveAttribute("data-progress", /^(empty|made)$/);
    await expect(cups.getByTestId("cup-live")).toHaveAttribute("data-size", "large");
    await expect(cups.getByRole("img", { name: "Taro Milk Tea" })).toBeVisible();
    await expect(cups.getByTestId("order-cup-pick")).toHaveCount(2);
    await expect(status).toHaveAttribute("data-status", "preparing", { timeout: 25_000 });
    // Being made, the drink is in the cup, and its photo is what stands in for it (DAN-127); a tap on the other drink brings its cup forward.
    await expect(cups).toHaveAttribute("data-progress", "made");
    await expect(cups.getByTestId("cup-live")).toHaveAttribute("data-photo", "true");
    await cups.getByTestId("order-cup-pick").nth(1).click();
    await expect(cups.getByTestId("cup-live")).toHaveAttribute("data-size", "regular");
    await expect(cups.getByRole("img", { name: "Cheese Foam Jasmine" })).toBeVisible();

    // Takoyaki Party, in the same browser, knows nothing of Pearl Party's order.
    await page.goto("/demo");
    await expect(page.getByTestId("shop-hero")).toContainText("Takoyaki Party");
    await expect(page.getByTestId("your-order")).toHaveCount(0);
    await noStripe(page, seen);
  });

  test("Golden Dragon: a demo that takes payment in person only", async ({ page }) => {
    await fresh(page, "golden-dragon", "Golden Dragon");
    await page.getByRole("button", { name: /^Add: / }).first().click();
    await openBill(page);
    await onToPay(page, "Ana", phone());
    await expect(page.getByTestId("pay-at_shop")).toBeVisible();
    await expect(page.getByTestId("pay-card")).toHaveCount(0);
    // Nothing to pay when the order is placed, so no skipping the details (DAN-117).
    await page.getByTestId("checkout-back").click();
    await expect(page.getByTestId("checkout-step")).toHaveAttribute("data-step", "details");
    await expect(page.getByTestId("skip-details")).toHaveCount(0);
  });

  test("skipping your details: paid online only, and giving them brings paying at the shop back (DAN-117)", async ({ page }) => {
    await fresh(page, "demo", "Takoyaki Party");
    await page.getByTestId("choose-3").click();
    await page.getByTestId("chooser-add").click();
    await openBill(page);
    // On to your details.
    const shown = page.getByTestId("checkout-step");
    for (let pressed = 0; pressed < 6 && (await shown.getAttribute("data-step")) !== "details"; pressed++) {
      const step = await shown.getAttribute("data-step");
      if (step === "check-allergens") await page.getByTestId("allergen-confirm").check();
      await page.getByTestId("checkout-next").click();
      await expect(shown).not.toHaveAttribute("data-step", step ?? "");
    }
    await expect(shown).toHaveAttribute("data-step", "details");

    // Skipped: on to pay, by card only, and told why.
    await page.getByTestId("skip-details").click();
    await expect(shown).toHaveAttribute("data-step", "pay");
    await expect(page.getByTestId("skipped-details")).toContainText("You skipped your details, so pay online now.");
    await expect(page.getByTestId("pay-card")).toBeVisible();
    await expect(page.getByTestId("pay-at_shop")).toHaveCount(0);

    // Back to add them: Continue with nothing typed asks for them; given, paying at the shop is back.
    await page.getByTestId("add-details").click();
    await expect(shown).toHaveAttribute("data-step", "details");
    await page.getByTestId("checkout-next").click();
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(shown).toHaveAttribute("data-step", "details");
    await page.getByLabel("Name").fill("Kim");
    await page.getByLabel("Phone number").fill(phone());
    await page.getByTestId("checkout-next").click();
    await expect(shown).toHaveAttribute("data-step", "pay");
    await expect(page.getByTestId("pay-at_shop")).toBeVisible();
    await expect(page.getByTestId("skipped-details")).toHaveCount(0);

    // Skipped again and paid with the wallet: sent with no name or phone, and paid.
    await page.getByTestId("checkout-back").click();
    await page.getByTestId("skip-details").click();
    await expect(page.getByTestId("pay-at_shop")).toHaveCount(0);
    const sent = page.waitForRequest((request) => request.url().includes("/graphql") && (request.postData() ?? "").includes("placeOrder"));
    await payWithWallet(page);
    const input = (JSON.parse((await sent).postData()!) as { variables: { input: { customerName: string; phone: string; payWith: string } } }).variables.input;
    expect(input).toMatchObject({ customerName: "", phone: "", payWith: "card" });
    await expect(page.getByTestId("order-status")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-payment", "paid");
  });

  test("a demo table's old link still reaches Takoyaki Party", async ({ page }) => {
    await page.goto("/?table=5");
    await expect(page).toHaveURL(/\/demo$/);
    await expect(page.getByTestId("shop-hero")).toContainText("Takoyaki Party");
  });
});
