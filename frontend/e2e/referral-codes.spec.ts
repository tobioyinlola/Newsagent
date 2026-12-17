import { expect, test } from "@playwright/test";

test("the team makes a referral code for a person and sees it listed with its link", async ({ page }) => {
  const code = `ada${Date.now().toString(36)}`.slice(0, 20);
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/referral-codes");
  await expect(page.getByRole("heading", { name: "Referral codes", exact: true })).toBeVisible();
  const form = page.getByRole("form", { name: "New referral code" });
  await form.getByLabel(/^Person or partner name/).fill("Ada Obi");
  await form.getByLabel(/^Custom code/).fill(code.toUpperCase());
  await form.getByRole("button", { name: "Create code" }).click();
  await expect(page.getByRole("status").filter({ hasText: `/signup?ref=${code}` })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`Ada Obi.*${code}`) })).toBeVisible();
  await form.getByLabel(/^Person or partner name/).fill("Someone Else");
  await form.getByLabel(/^Custom code/).fill(code);
  await form.getByRole("button", { name: "Create code" }).click();
  await expect(page.getByText("That code is already taken")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).first().click();
  await expect(page.getByRole("row", { name: new RegExp(`${code}.*paused`, "i") })).toBeVisible();
});
