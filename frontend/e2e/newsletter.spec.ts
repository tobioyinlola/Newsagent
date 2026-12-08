import { expect, test } from "@playwright/test";

const API = "http://localhost:8000";
const OPS = { Authorization: "Bearer dev:ops@example.com" };

test("a visitor subscribes from the footer with a name and an email, and the team sees them waiting to confirm", async ({ page, request }) => {
  const email = `reader${Date.now()}@example.com`;
  await page.goto("/");
  const form = page.getByRole("form", { name: "Subscribe to the newsletter" });
  await form.scrollIntoViewIfNeeded();
  await form.getByLabel("Name").fill("Ada Reader");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("I am a…").selectOption({ label: "Startup Founders" });
  await form.getByRole("button", { name: "Subscribe" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Check your inbox" })).toBeVisible();
  const list = await (await request.get(`${API}/v1/admin/newsletter/subscribers?q=${encodeURIComponent(email)}`, { headers: OPS })).json();
  expect(list.items).toHaveLength(1);
  expect(list.items[0]).toMatchObject({ name: "Ada Reader", status: "pending", source: "website", who: "founder", who_label: "Startup Founders" }); // not on the list until they confirm
});

test("the form is on every public page and rejects a bad address", async ({ page }) => {
  for (const path of ["/latest-stories", "/press-distribution", "/terms"]) {
    await page.goto(path);
    await expect(page.getByRole("form", { name: "Subscribe to the newsletter" })).toBeAttached();
  }
  await page.goto("/");
  const form = page.getByRole("form", { name: "Subscribe to the newsletter" });
  await form.getByLabel("Email").fill("not-an-email");
  await form.getByRole("button", { name: "Subscribe" }).click();
  await expect(form.getByLabel("Email")).toHaveJSProperty("validity.valid", false);
});

test("the Newsletter tab lets the team write and test an issue and see the list", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/marketing/newsletter");
  await expect(page.getByRole("heading", { name: "Newsletter", exact: true })).toBeVisible();
  await expect(page.getByLabel("Newsletter list")).toBeVisible();
  const subject = `November news ${Date.now()}`;
  await page.getByLabel("Subject", { exact: true }).fill(subject);
  await page.getByLabel(/^Message/).fill("Hello.\n\nWe launched something.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(subject);
  await expect(page.getByRole("button", { name: "Send a test to me" })).toBeEnabled();
});
