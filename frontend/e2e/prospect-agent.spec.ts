import { expect, test, type Page } from "@playwright/test";

const SHOT = process.env.SHOT_DIR ?? "/tmp";
const login = (page: Page) => page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
const base = { enabled: false, pitch: "", default_pitch: "Cover Founder gets your startup's news published across more than 100 media outlets.", regions: [] as string[], extra_sites: [] as string[], daily_per_region: 25, all_regions: [{ key: "us", label: "United States" }, { key: "ca", label: "Canada" }, { key: "uk", label: "United Kingdom" }, { key: "eu", label: "Europe" }, { key: "africa", label: "Africa" }, { key: "mena", label: "Middle East" }, { key: "other", label: "Elsewhere" }], places: 27, watching: 0, found: 0, ready: 0, contacted: 0, campaigns: [] as Record<string, unknown>[], blocker: "" };
const africa = { id: "c1", name: "Autopilot · Africa", subject: "Getting {{company}} in front of more readers", followup_subject: "", followup_body: "Hi {{first_name|there}}, just following up.", followup_after_days: 4, body: "Hi {{first_name|there}},\n\n{{personal_line}}\n\nWe get startups into the news.", status: "running", sent_today: 12, waiting: 40 };
const canada = { id: "c2", name: "Autopilot · Canada", subject: "S", followup_subject: "", followup_body: "", followup_after_days: 4, body: "B {{personal_line}}", status: "running", sent_today: 3, waiting: 9 };

// A stand-in for the server, so the screens can be checked at any size with the same numbers.
async function mockAgent(page: Page, start: Partial<typeof base> = {}) {
  let state = { ...base, ...start };
  const puts: Record<string, unknown>[] = [];
  await page.route("**/v1/admin/prospect-outreach/agent", async (r) => {
    if (r.request().method() === "PUT") {
      const b = r.request().postDataJSON();
      puts.push(b);
      state = { ...state, enabled: b.enabled, pitch: b.pitch, regions: b.regions, watching: b.enabled ? 27 : 0, found: b.enabled ? 143 : 0, ready: b.enabled ? 96 : 0, contacted: b.enabled ? 31 : 0, campaigns: b.enabled ? [africa, canada] : [] };
    }
    await r.fulfill({ json: state });
  });
  await page.route("**/v1/admin/prospect-outreach/agent/emails/c1", async (r) => {
    const b = r.request().postDataJSON();
    state = { ...state, campaigns: state.campaigns.map((c) => (c.id === "c1" ? { ...c, ...b } : c)) };
    await r.fulfill({ json: state });
  });
  return puts;
}

const status = (page: Page) => page.getByRole("heading", { name: /Autopilot/ }).first();
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("autopilot: switch on with one line, read and change the emails, hand tools stay tucked away", async ({ page }) => {
  await login(page);
  const puts = await mockAgent(page);
  await page.goto("/admin/prospect-outreach");
  await expect(page).toHaveURL(/prospect-outreach\/autopilot/);
  await expect(status(page)).toContainText("Off");
  await page.getByLabel(/What do we offer/).fill("We get startups into the news.");
  await page.getByRole("switch", { name: "Switch on" }).click();
  await expect(status(page)).toContainText("Working");
  await expect(page.getByText("Working on its own. Nothing for you to do.")).toBeVisible();
  await expect(page.getByLabel("What it has done so far")).toContainText("143");
  await expect(page.getByLabel("12 of 25 sent today")).toBeVisible();
  expect(puts[0]).toMatchObject({ enabled: true, pitch: "We get startups into the news." });

  await page.getByRole("button", { name: "See the emails" }).first().click();
  await expect(page.getByText("Getting {{company}} in front of more readers")).toBeVisible();
  await page.getByRole("tab", { name: "Follow-up" }).click();
  await expect(page.getByText("After 4 days, if no reply")).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Days before the follow-up").fill("6");
  await page.getByLabel("Follow-up email").fill("Hi, a quick nudge on my last note.");
  await page.getByRole("tab", { name: "First email" }).click();
  await page.getByLabel("Subject", { exact: true }).fill("A better subject");
  await page.getByRole("button", { name: "Save emails" }).click();
  await expect(page.getByText("A better subject")).toBeVisible();
  await page.getByRole("tab", { name: "Follow-up" }).click();
  await expect(page.getByText("After 6 days, if no reply")).toBeVisible();
  await expect(page.getByText("Hi, a quick nudge on my last note.")).toBeVisible();

  await expect(page.getByRole("link", { name: "Templates" })).toHaveCount(0); // the hand tools stay out of the way
  await page.getByRole("button", { name: "Advanced" }).click();
  await expect(page.getByRole("link", { name: "Templates" })).toBeVisible();
  await page.getByRole("switch", { name: "Switch off" }).click();
  await expect(status(page)).toContainText("Off");
});

test("autopilot waits for mail to be connected, and says so", async ({ page }) => {
  await login(page);
  await mockAgent(page, { enabled: true, watching: 27, found: 10, blocker: "Connect the Gmail mailbox first (outreach settings), so there is somewhere to send from." });
  await page.route("**/v1/admin/prospect-outreach/readiness", (r) => r.fulfill({ json: { mailbox: "", mailbox_ready: false, outreach_on: true, postal_address_set: false, paused: false, daily_limit: 150, sent_today: 0, blocker: "Connect the Gmail mailbox first (outreach settings), so there is somewhere to send from.", sender_name: "", sender_title: "", tags: [] } }));
  await page.goto("/admin/prospect-outreach/autopilot");
  await expect(page.getByText(/Researching, but not writing yet/)).toBeVisible();
  await expect(page.getByText(/Connect the Gmail mailbox first/)).toBeVisible(); // the page-wide notice says what to do
  await expect(page.getByRole("link", { name: "Open outreach settings" })).toBeVisible();
});

for (const [name, width, height] of [["phone", 375, 780], ["tablet", 820, 1100], ["laptop", 1280, 900], ["wide desktop", 1680, 1000]] as const) {
  test(`autopilot looks right and never scrolls sideways on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await login(page);
    await mockAgent(page, { enabled: true, watching: 27, found: 143, ready: 96, contacted: 31, regions: ["africa", "ca"], campaigns: [africa, canada] });
    await page.goto("/admin/prospect-outreach/autopilot");
    await expect(status(page)).toContainText("Working");
    await expect(page.getByRole("switch")).toBeVisible();
    await expect(page.getByLabel(/What do we offer/)).toBeVisible();
    await page.getByRole("button", { name: "See the emails" }).first().click();
    await page.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    for (const box of [page.getByRole("switch"), page.getByRole("button", { name: "Save emails" })]) { // easy to hit with a thumb
      const b = await box.boundingBox();
      expect(b && b.height).toBeGreaterThanOrEqual(40);
    }
    await page.screenshot({ path: `${SHOT}/autopilot-${name.replace(" ", "-")}.png`, fullPage: true });
  });
}

// Nothing mocked: the real server, switched on and off from the screen, and still on after a reload.
test("autopilot against the real server: switch on, set the brief, survive a reload, switch off", async ({ page }) => {
  await login(page);
  await page.goto("/admin/prospect-outreach/autopilot");
  await expect(status(page)).toContainText("Off");
  await page.getByLabel(/What do we offer/).fill(`We put startups in the news ${Date.now()}`);
  await page.getByRole("button", { name: "Africa" }).click();
  await page.getByRole("switch", { name: "Switch on" }).click();
  await expect(status(page)).toContainText("Working");
  await expect(page.getByLabel("What it has done so far")).toContainText("Watching");
  const watching = await page.getByLabel("What it has done so far").locator("li").first().innerText();
  expect(Number(watching.match(/\n(\d+)\n/)?.[1])).toBeGreaterThan(20); // every outlet we publish to
  await expect(page.getByText(/Researching, but not writing yet/)).toBeVisible(); // no Gmail in a fresh system: it researches, it does not write
  await page.reload();
  await expect(status(page)).toContainText("Working");
  await expect(page.getByRole("button", { name: "Africa" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("switch", { name: "Switch off" }).click();
  await expect(status(page)).toContainText("Off");
  await page.reload();
  await expect(status(page)).toContainText("Off");
});
