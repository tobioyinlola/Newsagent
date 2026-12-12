import { expect, test } from "@playwright/test";

const SHOT = process.env.SHOT_DIR ?? "/tmp";
const login = (page: import("@playwright/test").Page) => page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));

test("the team starts research from websites, and search is refused until it is set up", async ({ page }) => {
  await login(page);
  await page.goto("/admin/prospect-outreach/research");
  await page.getByRole("button", { name: "New research" }).click();
  await page.getByLabel("Name this research").fill(`Tech blogs ${Date.now()}`);
  await page.getByRole("radio", { name: /Websites I give/ }).check();
  await page.getByLabel("Websites (one per line)").fill("one-outlet.example\nsecond-blog.example");
  await page.getByRole("button", { name: "Start research" }).click();
  await expect(page.getByText("Waiting to start").first()).toBeVisible();

  await page.getByRole("button", { name: "New research" }).click();
  await page.getByLabel("Name this research").fill(`Coverage ${Date.now()}`);
  await page.getByLabel("Platform addresses (one per line)").fill("https://techplat.example");
  await page.getByRole("button", { name: "Start research" }).click();
  await expect(page.getByText("1 platform").first()).toBeVisible();
  await expect(page.getByText("Running on its own")).toBeVisible(); // repeating every day, adding contacts by itself
  await expect(page.getByText(/Every day · adds contacts automatically/).first()).toBeVisible();

  await page.getByRole("button", { name: "New research" }).click();
  await page.getByLabel("Name this research").fill("Searching");
  await page.getByRole("radio", { name: /Search words/ }).check();
  await page.getByRole("textbox", { name: "Search words" }).fill("technology news blogs in Kenya");
  await page.getByRole("button", { name: "Start research" }).click();
  await expect(page.getByRole("alert")).toContainText("Search is not set up");
});

test("the team reviews what research found, with where each thing came from, and approves only some", async ({ page }) => {
  const run = { id: "r1", name: "Nigerian tech blogs", mode: "sites", seeds: ["dailytech.example"], country: "Nigeria", max_sites: 25, list_name: "Nigerian tech blogs", status: "running", error: "", sites_total: 4, sites_done: 2, sites_blocked: 1, articles_read: 0, companies_found: 0, days: 30, auto: false, watch: "", created_by: "ops@example.com", pending: 3, found: 3 };
  const f = (id: string, extra: object) => ({ id, domain: "dailytech.example", outlet: "Daily Tech", website: "https://dailytech.example", country: "Nigeria", city: "Lagos", email: null, email_kind: "", contact_name: "", contact_title: "", email_source: "", name_source: "", evidence: "", note: "", status: "pending", ...extra });
  const items = [
    f("f1", { email: "ada@dailytech.example", email_kind: "person", contact_name: "Ada Okafor", contact_title: "Editor in Chief", email_source: "https://dailytech.example/about", name_source: "https://dailytech.example/about", evidence: "Ada Okafor - Editor in Chief. Reach her at ada@dailytech.example" }),
    f("f2", { email: "news@dailytech.example", email_kind: "role", email_source: "https://dailytech.example/contact-us", evidence: "Tips? Write to news@dailytech.example" }),
    f("f3", { email: "info@dailytech.example", email_kind: "general", email_source: "https://dailytech.example/contact-us", note: "Already in your list" }),
  ];
  const approved: unknown[] = [];
  await login(page);
  await page.route("**/prospect-outreach/research/readiness", (r) => r.fulfill({ json: { search_available: false } }));
  await page.route("**/prospect-outreach/research/runs", (r) => r.fulfill({ json: { items: [run] } }));
  await page.route("**/prospect-outreach/research/runs/r1/approve", async (r) => { approved.push(r.request().postDataJSON()); await r.fulfill({ json: { approved: 1, contacts_added: 1, already_had: 0, blocked: 0, list_name: "Nigerian tech blogs" } }); });
  await page.route(/prospect-outreach\/research\/runs\/r1\?/, (r) => r.fulfill({ json: { run, items, total: 3, limit: 25, offset: 0 } }));
  await page.goto("/admin/prospect-outreach/research");
  await expect(page.getByText("2 of 4 pages read")).toBeVisible();
  await page.getByRole("button", { name: "Review 3" }).click();
  await expect(page.getByRole("link", { name: "https://dailytech.example/about" }).first()).toHaveAttribute("href", "https://dailytech.example/about");
  await expect(page.getByText("Already in your list")).toBeVisible();
  await page.getByLabel("Select Ada Okafor").check();
  await page.screenshot({ path: `${SHOT}/research-review.png`, fullPage: true });
  await page.getByRole("button", { name: "Approve 1 selected" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 added to “Nigerian tech blogs”" })).toBeVisible();
  expect(approved).toEqual([{ ids: ["f1"] }]); // only what was ticked
});
