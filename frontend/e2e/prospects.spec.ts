import { expect, test } from "@playwright/test";

const CSV = [
  "accelerator,batch,startup,website,domain,one_liner,sector,region,country,status,email,contact_name,contact_title,contact_kind,email_source_page,mail_server_ok,directory_page",
  "Y Combinator,W24,Prospect Alpha,https://alpha-prospect.example,alpha-prospect.example,Payments for farms,Fintech,africa,Nigeria,researched,hello@alpha-prospect.example,,,general,https://alpha-prospect.example/contact,yes,https://yc.example/alpha",
  "Techstars,S23,Prospect Beta,https://beta-prospect.example,beta-prospect.example,,,uk,,researched,careers@beta-prospect.example,,,general,https://beta-prospect.example/careers,,https://techstars.example/beta",
  "Antler,,Prospect Gamma,https://gamma-prospect.example,gamma-prospect.example,,,us,,researched,,,,,,,https://antler.example/gamma",
  "Antler,,Prospect Delta,https://delta-prospect.example,delta-prospect.example,,,eu,,dead,info@delta-prospect.example,,,general,https://delta-prospect.example,,https://antler.example/delta",
].join("\n");

test("the team loads a CSV of startups, sees where each came from, and adds a contact with its source", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/prospect-outreach/contacts");
  await expect(page.getByRole("heading", { name: "Prospects" })).toBeVisible();
  await page.getByLabel("Startups CSV file").setInputFiles({ name: "startups.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await expect(page.getByRole("status").filter({ hasText: "Read 4 rows: 4 added" })).toBeVisible();
  await expect(page.getByText("1 careers/jobs/support-type addresses set aside")).toBeVisible();

  await page.getByRole("button", { name: /^All/ }).click();
  await page.getByLabel("Search prospects").fill("prospect");
  const gamma = page.locator("li").filter({ hasText: "Prospect Gamma" });
  await expect(gamma.getByText("No email")).toBeVisible();
  await expect(page.locator("li").filter({ hasText: "Prospect Delta" }).getByText("Excluded").first()).toBeVisible();

  await gamma.locator("summary").click();
  await expect(gamma.getByRole("link", { name: "Antler listing" })).toHaveAttribute("href", "https://antler.example/gamma");
  await gamma.getByLabel("Contact name").fill("Gabe Gamma");
  await gamma.getByLabel("Email (only one the company has published)").fill("gabe@gamma-prospect.example");
  await gamma.getByRole("button", { name: "Save" }).click();
  await expect(gamma.getByRole("alert")).toContainText("page"); // an address with no reference is refused
  await gamma.getByLabel("Page where it is published").fill("https://gamma-prospect.example/team");
  await gamma.getByRole("button", { name: "Save" }).click();
  await expect(gamma.getByRole("status")).toHaveText("Saved.");
  await expect(gamma.getByText("gabe@gamma-prospect.example").first()).toBeVisible();
  await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/prospects.png` : "/tmp/prospects.png", fullPage: true });
});
