import { expect, test } from "@playwright/test";

const API = "http://localhost:8000";
const OPS = { Authorization: "Bearer dev:ops@example.com" };

test("the team can choose who gets a hidden copy of every outreach email", async ({ page, request }) => {
  const extra = `follow${Date.now()}@example.com`;
  await request.put(`${API}/v1/admin/distribution/config`, { headers: OPS, data: { team_emails: ["sales@example.com"] } });
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/outreach");
  await expect(page.getByRole("heading", { name: "Connect your Gmail" })).toBeVisible(); // the page opens on whatever needs doing first
  await page.getByRole("group", { name: "Outreach sections" }).getByRole("button", { name: "Templates and settings" }).click();
  const card = page.getByRole("heading", { name: "Copies for the team" });
  await expect(card).toBeVisible();
  await expect(page.getByText(/Currently: sales@example.com/)).toBeVisible();
  await page.getByLabel(/^Other addresses to copy/).fill(extra);
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await expect.poll(async () => (await (await request.get(`${API}/v1/admin/outreach/config`, { headers: OPS })).json()).team_copies).toEqual(expect.arrayContaining(["sales@example.com", extra]));
  await page.reload();
  await page.getByRole("group", { name: "Outreach sections" }).getByRole("button", { name: "Templates and settings" }).click();
  await expect(page.getByText(new RegExp(`get a copy of every outreach email: .*${extra}`))).toBeVisible();
});
