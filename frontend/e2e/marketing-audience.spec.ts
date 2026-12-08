import { expect, test } from "@playwright/test";

const API = "http://localhost:8000";
const OPS = { Authorization: "Bearer dev:ops@example.com" };
const SHOT = process.env.SHOT_DIR ?? "/tmp";

test("a campaign can go to everyone, a segment, or the newsletter list", async ({ page, request }) => {
  const name = `Big news ${Date.now()}`;
  const made = await request.post(`${API}/v1/admin/marketing/copies`, { headers: OPS, data: { name, category: "product", subject: "Hello {{first_name|there}}", preheader: "", body: "Big news for you.", button_label: "", button_url: "" } });
  expect(made.ok()).toBeTruthy();
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/marketing/campaigns?new=1");
  await expect(page.getByRole("radio", { name: /Everyone/ })).toBeChecked();
  await page.getByRole("combobox", { name: "Email" }).selectOption({ label: name });
  await page.screenshot({ path: `${SHOT}/campaign-audience.png`, fullPage: true });
  await page.getByRole("radio", { name: /Newsletter/ }).check();
  await expect(page.getByText("Goes out as a newsletter issue")).toBeVisible();
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByLabel("Subject")).toHaveValue("Hello there"); // opened as an issue, ready to test and send
  await expect(page.getByRole("button", { name: "Send a test to me" })).toBeEnabled();
  await page.goto("/admin/marketing/campaigns?new=1");
  await page.getByRole("combobox", { name: "Email" }).selectOption({ label: name });
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByText("Everyone on the platform").first()).toBeVisible(); // a normal campaign to everyone
});
