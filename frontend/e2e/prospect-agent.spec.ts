import { expect, test } from "@playwright/test";

const SHOT = process.env.SHOT_DIR ?? "/tmp";
const base = { enabled: false, pitch: "", default_pitch: "Cover Founder gets your startup's news published across more than 100 media outlets.", regions: [], extra_sites: [], daily_per_region: 25, all_regions: [{ key: "us", label: "United States" }, { key: "ca", label: "Canada" }, { key: "uk", label: "United Kingdom" }, { key: "eu", label: "Europe" }, { key: "africa", label: "Africa" }, { key: "mena", label: "Middle East" }, { key: "other", label: "Elsewhere" }], places: 27, watching: 0, found: 0, ready: 0, contacted: 0, campaigns: [], blocker: "" };

test("autopilot: switch on with one line, then it reports what it is doing", async ({ page }) => {
  let state = { ...base };
  const puts: Record<string, unknown>[] = [];
  await page.route("**/v1/admin/prospect-outreach/agent", async (r) => {
    if (r.request().method() === "PUT") {
      const b = r.request().postDataJSON();
      puts.push(b);
      state = { ...state, enabled: b.enabled, pitch: b.pitch, watching: b.enabled ? 27 : 0, found: b.enabled ? 143 : 0, ready: b.enabled ? 96 : 0, contacted: b.enabled ? 31 : 0, campaigns: b.enabled ? [{ id: "c1", name: "Autopilot · Africa", subject: "Getting {{company}} in front of more readers", followup_subject: "", followup_body: "Hi {{first_name|there}}, just following up.", followup_after_days: 4, body: "Hi {{first_name|there}},\n\n{{personal_line}}\n\nWe get startups into the news.", status: "running", sent_today: 12, waiting: 40 }, { id: "c2", name: "Autopilot · Canada", subject: "S", followup_subject: "", followup_body: "", followup_after_days: 4, body: "B {{personal_line}}", status: "running", sent_today: 3, waiting: 9 }] : [] };
    }
    await r.fulfill({ json: state });
  });
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/prospect-outreach");
  await expect(page).toHaveURL(/prospect-outreach\/autopilot/);
  await expect(page.getByRole("heading", { name: /Autopilot/ })).toContainText("Off");
  await page.getByLabel(/What do we offer/).fill("We get startups into the news.");
  await page.getByRole("button", { name: "Switch on" }).click();
  await expect(page.getByRole("heading", { name: /Autopilot/ })).toContainText("Working");
  await expect(page.getByText("Working on its own. Nothing for you to do.")).toBeVisible();
  await expect(page.getByText("Startups found")).toBeVisible();
  await expect(page.getByText("12 sent today · 40 waiting")).toBeVisible();
  expect(puts[0]).toMatchObject({ enabled: true, pitch: "We get startups into the news." });
  await page.route("**/v1/admin/prospect-outreach/agent/emails/c1", async (r) => { const b = r.request().postDataJSON(); state = { ...state, campaigns: state.campaigns.map((c) => (c.id === "c1" ? { ...c, ...b } : c)) }; await r.fulfill({ json: state }); });
  await page.locator("summary", { hasText: "The emails" }).first().click();
  await expect(page.getByText("Getting {{company}} in front of more readers")).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).first().click();
  await page.getByLabel("Subject", { exact: true }).fill("A better subject");
  await page.getByLabel("Days before the follow-up").fill("6");
  await page.getByLabel("Follow-up email").fill("Hi, a quick nudge on my last note.");
  await page.getByRole("button", { name: "Save emails" }).click();
  await expect(page.getByText("A better subject")).toBeVisible();
  await expect(page.getByText("Follow-up · after 6 days, if no reply")).toBeVisible();
  await expect(page.getByText("Hi, a quick nudge on my last note.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Advanced" })).toBeVisible(); // the hand tools stay out of the way
  await expect(page.getByRole("link", { name: "Templates" })).toHaveCount(0);
  await page.getByRole("button", { name: "Advanced" }).click();
  await expect(page.getByRole("link", { name: "Templates" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: `${SHOT}/autopilot.png` });
  await page.getByRole("button", { name: "Switch off" }).click();
  await expect(page.getByRole("heading", { name: /Autopilot/ })).toContainText("Off");
});
