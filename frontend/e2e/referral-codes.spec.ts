import { expect, test } from "@playwright/test";

const API = "http://localhost:8000";

test("the team makes a referral code for a person and sees it listed with its link", async ({ page, request }) => {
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

  // a business signs up with the code: the person's breakdown lists it with its contact email
  const email = `partnered${Date.now()}@newbiz.example.com`;
  const start = await request.post(`${API}/v1/auth/signup/start`, { data: { email, business_name: "Referred Farms", city: "Lagos", country: "Nigeria", industry: "technology", password: "correct horse battery", accepted_terms: true, referral_code: code } });
  expect(start.ok()).toBeTruthy();
  const mail = await (await request.get(`${API}/v1/dev/last-email`, { params: { to: email } })).json();
  const verify = await request.post(`${API}/v1/auth/signup/verify`, { data: { email, code: /\b(\d{6})\b/.exec(mail.text)![1] } });
  expect(verify.ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("button", { name: "Ada Obi" }).first().click();
  const detail = page.getByRole("region", { name: `Code ${code}` });
  await expect(detail.getByText("Businesses referred (1)")).toBeVisible();
  await expect(detail.getByRole("row", { name: new RegExp(`Referred Farms.*${email}`) })).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).first().click();
  await expect(page.getByRole("row", { name: new RegExp(`${code}.*paused`, "i") })).toBeVisible();
});
