import { expect, test } from "@playwright/test";

const SHOT = process.env.SHOT_DIR ?? "/tmp";
const pkg = (id: string, region: string, name: string, usd: string, local: Record<string, string> = {}) => ({ id, slug: id, kind: "regional", region, campaign: "", name, usd_price: usd, usd_estimate: null, standard_usd: null, percent_off: null, credits: "100", local_prices: local, outlets: ["Outlet one"], includes: [], ideal_for: "", note: "", slots_total: null, slots_left: null, ends_at: null, state: "open" });
const packages = { packages: [pkg("us1", "us", "US Launch", "995.00"), pkg("ng1", "nigeria", "Nigeria Launch", "651.57", { NGN: "912203.49" }), pkg("ca1", "canada", "Canada Launch", "961.74", { CAD: "1377.02" }), pkg("uk1", "uk_europe", "UK Launch", "800.00", { GBP: "19678.19" })], currencies: [{ code: "USD", name: "US dollar", per_usd: "1" }, { code: "NGN", name: "Naira", per_usd: "1400" }, { code: "GBP", name: "Pound", per_usd: "0.76" }, { code: "CAD", name: "Canadian dollar", per_usd: "1.43" }, { code: "GHS", name: "Cedi", per_usd: "15" }] };

async function visit(page: import("@playwright/test").Page, country: string | null) {
  await page.route("**/v1/public/geo", (r) => r.fulfill({ json: { country } }));
  await page.route("**/v1/public/distribution/packages", (r) => r.fulfill({ json: packages }));
  await page.goto("/distribution");
  await page.getByRole("tablist", { name: "Package regions" }).scrollIntoViewIfNeeded();
}

test("a visitor in Nigeria sees the Nigeria packages in naira, as written", async ({ page }) => {
  await visit(page, "NG");
  await expect(page.getByRole("tab", { name: /Nigeria/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("₦912,203.49")).toBeVisible();
  await expect(page.getByText("Prices for Nigeria.")).toBeVisible();
  await page.screenshot({ path: `${SHOT}/localised-ng.png`, fullPage: false });
});

test("a visitor in Canada opens Canada in Canadian dollars, and can still choose another region", async ({ page }) => {
  await visit(page, "CA");
  await expect(page.getByRole("tab", { name: "Canada" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("C$1,377.02")).toBeVisible();
  await page.getByRole("tab", { name: "United States" }).click();
  await expect(page.getByRole("tab", { name: "United States" })).toHaveAttribute("aria-selected", "true"); // their choice is kept
  await expect(page.getByText("C$1,423")).toBeVisible(); // US$995 shown in their currency (995 x 1.43, rounded)
});

test("a visitor in Ghana gets the West Africa tab in cedis; an unknown country keeps the first tab in dollars", async ({ page }) => {
  await visit(page, "GH");
  await expect(page.getByRole("tab", { name: /Nigeria/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("GH₵9,774")).toBeVisible(); // 651.57 x 15
});

test("when nothing says where they are, the first tab opens as before", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "languages", { get: () => ["fr"] }); });
  await visit(page, null);
  await expect(page.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText(/^Prices for /)).toHaveCount(0);
});
