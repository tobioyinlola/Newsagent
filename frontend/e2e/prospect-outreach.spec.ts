import { expect, test } from "@playwright/test";

const SHOT = process.env.SHOT_DIR ?? "/tmp";
const CSV = "Full Name,E-mail,Company Name,Job title,Location\nJo Bell,jo.bell@cedar-outreach.example,Cedar,CEO,Accra\nBen Ray,ben.ray@cedar-outreach.example,Cedar,CTO,Accra\n";

test("the team adds contacts, writes a template with the agent, and sets up a campaign", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/prospect-outreach/contacts");
  await expect(page.getByRole("heading", { name: "Add contacts" })).toBeVisible();

  const stamp = Date.now();
  await page.getByLabel("List name").fill(`Tech editors ${stamp}`);
  await page.getByLabel("Name", { exact: true }).fill("Ada Okafor");
  await page.getByLabel("Email", { exact: true }).fill(`ada.${stamp}@lagos-news.example`);
  await page.getByLabel("Company", { exact: true }).fill("Lagos News");
  await page.getByLabel("Notes about them").fill("Runs a daily tech newsletter in Lagos");
  await page.getByRole("button", { name: "Add contact" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 added" })).toBeVisible();

  const csv = CSV.replaceAll("cedar-outreach", `cedar-${stamp}`);
  await page.getByLabel("Contacts CSV file").setInputFiles({ name: "contacts.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByRole("status").filter({ hasText: "2 added" })).toBeVisible();
  await page.screenshot({ path: `${SHOT}/outreach-contacts.png`, fullPage: true });

  await page.getByRole("button", { name: "Advanced" }).click(); // the hand tools
  await page.getByRole("link", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "New template" }).click();
  await page.getByLabel("Let the agent write the first version").fill("Founders of African startups; we turn launch news into a news video and publish it on news sites; ask for a short call.");
  await page.getByRole("button", { name: "Write it for me" }).click();
  await expect(page.getByLabel("Subject")).not.toHaveValue("");
  await page.getByLabel("Template name").fill(`Intro ${stamp}`);
  await page.getByRole("button", { name: "{{personal_line}}" }).click(); // where each person's own line goes
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByLabel("Preview")).toContainText("Preview with example details");
  await page.screenshot({ path: `${SHOT}/outreach-template.png`, fullPage: true });
  await page.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByText(`Intro ${stamp}`)).toBeVisible();

  await page.getByRole("link", { name: "Activity", exact: true }).click();
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill(`First send ${stamp}`);
  await page.getByLabel("Email to send").selectOption({ label: `Intro ${stamp}` });
  await page.getByLabel("Send to").selectOption({ label: `Tech editors ${stamp} (3 ready)` });
  await page.getByLabel(/Personalise each email/).check();
  await page.getByLabel("The angle").fill("we turn launch news into a news video");
  await page.getByRole("button", { name: "Try it on a contact" }).click();
  await expect(page.getByRole("status").filter({ hasText: "newsletter" })).toBeVisible(); // a line built only from the notes we typed
  await page.screenshot({ path: `${SHOT}/outreach-personalise.png`, fullPage: true });
  await page.getByRole("button", { name: "Create campaign" }).click();
  await expect(page.getByText("Personalised", { exact: true })).toBeVisible();
  await expect(page.getByText(`First send ${stamp}`)).toBeVisible();
  await page.getByRole("button", { name: "Start sending" }).click();
  await expect(page.getByText(/Connect the Gmail|switched off|postal address/).first()).toBeVisible(); // nothing starts until a mailbox is connected
  await page.screenshot({ path: `${SHOT}/outreach-campaign.png`, fullPage: true });
});
