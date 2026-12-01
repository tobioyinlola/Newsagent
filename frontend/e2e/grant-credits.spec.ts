import { expect, test } from "@playwright/test";

const API = "http://localhost:8000";
const OPS = { Authorization: "Bearer dev:ops@example.com" };

test("the owner grants any amount of credits to a business, after confirming, and it shows in the wallet history", async ({ page, request }) => {
  const list = await (await request.get(`${API}/v1/admin/customers?limit=5`, { headers: OPS })).json();
  const first = (Array.isArray(list) ? list : list.items)[0];
  const name: string = first.company;
  const inv = { workspace_id: first.workspace_id ?? first.id };
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto(`/admin/customers/${inv.workspace_id}`);
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 20000 });
  await page.getByLabel("Credits", { exact: true }).fill("250");
  await page.getByLabel(/^Reason/).fill("Launch partner");
  await page.getByRole("button", { name: "Grant credits" }).click();
  const dialog = page.getByRole("alertdialog", { name: `Grant 250.00 credits to ${name}?` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Grant summary")).toContainText("+250.00 credits");
  await expect(dialog.getByLabel("Grant summary")).toContainText("Launch partner");
  await expect(dialog.getByLabel("Grant summary")).toContainText("Email them");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Grant credits" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Grant credits" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Granted 250.00 credits to ${name}` })).toBeVisible();
  const ledger = await (await request.get(`${API}/v1/admin/customers/${inv.workspace_id}/ledger?group=all&limit=10`, { headers: OPS })).json();
  expect(JSON.stringify(ledger)).toContain("Credits granted by ops@example.com: Launch partner"); // and it is in their wallet history
});
