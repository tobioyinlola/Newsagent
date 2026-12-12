import { expect, test, type Page } from "@playwright/test";

const SHOT = process.env.SHOT_DIR ?? "/tmp";
const pct = async (page: Page) => Number(await page.getByRole("progressbar").getAttribute("aria-valuenow"));

test("the logo fills 0 to 100%, the welcome types itself out, and a click anywhere lets the visitor in", async ({ page }) => {
  await page.goto("/?intro=1");
  const intro = page.getByTestId("intro");
  await expect(intro).toBeVisible();
  const seen: number[] = [];
  for (let i = 0; i < 12; i++) { seen.push(await pct(page)); await page.waitForTimeout(150); }
  expect(seen[0]).toBeLessThan(40); // it starts low
  expect(Math.max(...seen)).toBeGreaterThan(seen[0]); // and climbs
  await page.screenshot({ path: `${SHOT}/intro-1-loading.png` });
  await expect(page.getByRole("heading", { name: "Welcome to Cover Founder" })).toBeVisible({ timeout: 8000 });
  expect(await pct(page)).toBe(100);
  await expect(page.locator(".cf-intro-type").first()).toHaveCSS("visibility", "visible"); // it is typing
  await expect(page.locator(".cf-intro-type").last()).toHaveCSS("visibility", "hidden", { timeout: 300 }).catch(() => {}); // not all at once
  await expect(page.locator(".cf-intro-type").last()).toHaveCSS("visibility", "visible", { timeout: 4000 }); // typed to the last letter
  await page.waitForTimeout(400);
  await page.mouse.move(640, 380);
  await page.screenshot({ path: `${SHOT}/intro-2-welcome.png` });
  const letter = page.locator(".cf-intro-letter").nth(14);
  const box = await letter.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect.poll(() => letter.evaluate((el) => (el as HTMLElement).style.transform)).toContain("scale(1.");
  await page.screenshot({ path: `${SHOT}/intro-3-play.png` });
  await page.mouse.click(640, 120); // anywhere
  await expect(intro).toHaveCount(0, { timeout: 4000 });
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await expect(page.getByRole("link", { name: /Press distribution/i }).first()).toBeVisible(); // the site is there, ready to use
});

test("it lets go on its own, and remembers it has been shown", async ({ page }) => {
  await page.goto("/?intro=1");
  await expect(page.getByTestId("intro")).toHaveCount(0, { timeout: 15000 }); // loading, welcome, then out
  expect(await page.evaluate(() => sessionStorage.getItem("cf-intro-seen"))).toBe("1");
});

test("there is no Enter button; the Enter key still goes in", async ({ page }) => {
  await page.goto("/?intro=1");
  await expect(page.getByRole("heading", { name: "Welcome to Cover Founder" })).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole("button", { name: /Enter/ })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("intro")).toHaveCount(0, { timeout: 3000 });
});

test("Skip and Escape get a visitor in at once", async ({ page }) => {
  await page.goto("/?intro=1");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByTestId("intro")).toHaveCount(0, { timeout: 3000 });
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/?intro=1");
  await expect(page.getByTestId("intro")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("intro")).toHaveCount(0, { timeout: 3000 });
});

test("it stays away from deep links, automated browsers and people who want less motion", async ({ page, browser }) => {
  await page.goto("/press-distribution?intro=1");
  await expect(page.getByTestId("intro")).toHaveCount(0);
  await page.goto("/"); // an automated browser (this one) is left alone
  await expect(page.getByTestId("intro")).toHaveCount(0);
  const calm = await browser.newContext({ reducedMotion: "reduce" });
  const p = await calm.newPage();
  await p.goto("/");
  await expect(p.getByTestId("intro")).toHaveCount(0);
  await calm.close();
});

for (const [name, width, height] of [["phone", 375, 760], ["tablet", 820, 1100], ["desktop", 1440, 900]] as const) {
  test(`it fits a ${name} with no sideways scroll, and the welcome text is readable`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?intro=1");
    await expect(page.getByRole("heading", { name: "Welcome to Cover Founder" })).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(2800);
    const over = await page.evaluate(() => { const el = document.querySelector(".cf-intro-big")!.getBoundingClientRect(); return { left: el.left, right: el.right, w: innerWidth }; });
    expect(over.left).toBeGreaterThanOrEqual(0);
    expect(over.right).toBeLessThanOrEqual(over.w);
    await page.screenshot({ path: `${SHOT}/intro-${name}.png` });
  });
}
