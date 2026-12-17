import { expect, test } from "@playwright/test";

// A business signs up on its own: no invitation, a confirmed email, then straight to the dashboard.
test("open sign-up: business name, email, password, emailed code, dashboard", async ({ page, request }) => {
  const email = `owner${Date.now()}@newbiz.example.com`;
  await page.goto("/");
  await page.getByRole("link", { name: "Sign up now!" }).first().click();
  await expect(page.getByRole("heading", { name: "Sign up", exact: true })).toBeVisible();
  await page.getByLabel("Business name").fill("NewBiz Ltd");
  await page.getByLabel("Country").fill("Nigeri"); // pick from the list rather than typing it all
  await page.getByRole("option", { name: "Nigeria" }).click();
  await page.getByLabel("City").fill("Lago");
  await page.getByRole("option", { name: "Lagos", exact: true }).first().click();
  await page.getByLabel("Industry").selectOption("technology");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByLabel("Confirm password", { exact: true }).fill("correct horse battery");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled(); // not until the Terms and Privacy Policy are agreed to
  await page.getByLabel(/I have read and agree to the Terms of Use/).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("6-digit code")).toBeVisible();

  await page.getByLabel("6-digit code").fill("000000"); // a wrong code is refused
  await page.getByRole("button", { name: "Verify and create workspace" }).click();
  await expect(page.getByRole("alert")).toBeVisible();

  const mail = await (await request.get("http://localhost:8000/v1/dev/last-email", { params: { to: email } })).json();
  await page.getByLabel("6-digit code").fill(/\b(\d{6})\b/.exec(mail.text)![1]);
  await page.getByRole("button", { name: "Verify and create workspace" }).click();
  await expect(page.getByRole("heading", { name: "Welcome, NewBiz Ltd" })).toBeVisible({ timeout: 15_000 });
});

test("the website field in the details step takes anything, or nothing", async ({ page, request }) => {
  const email = `site${Date.now()}@newbiz.example.com`;
  await request.post("http://localhost:8000/v1/auth/signup/start", { data: { accepted_terms: true, email, business_name: "Site Biz", city: "Lagos", country: "Nigeria", industry: "technology", password: "correct horse battery" } });
  const mail = await (await request.get("http://localhost:8000/v1/dev/last-email", { params: { to: email } })).json();
  const s = await (await request.post("http://localhost:8000/v1/auth/signup/verify", { data: { email, code: /\b(\d{6})\b/.exec(mail.text)![1] } })).json();
  await page.addInitScript((t) => localStorage.setItem("newsagent.token", t), s.token);
  await page.goto("/ai-newsroom/new");
  const site = page.getByLabel("Website (optional)");
  await site.fill("mybusiness.com");
  await expect(site).toHaveJSProperty("validity.valid", true); // no browser URL check on this optional field
  await site.fill("");
  await expect(site).toHaveJSProperty("validity.valid", true);
});

test("choosing Others in the industry list opens a field for the business to say which", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByLabel("Your industry")).toHaveCount(0);
  await page.getByLabel("Industry", { exact: true }).selectOption("other");
  const own = page.getByLabel("Your industry");
  await expect(own).toBeVisible();
  await expect(own).toHaveJSProperty("required", true);
  await page.getByLabel("Industry", { exact: true }).selectOption("technology");
  await expect(page.getByLabel("Your industry")).toHaveCount(0);
});

test("sign-in keeps authentication behavior with shared navigation on desktop and mobile", async ({ page, request }) => {
  const email = `signin${Date.now()}@newbiz.example.com`;
  await request.post("http://localhost:8000/v1/auth/signup/start", { data: { accepted_terms: true, email, business_name: "Returning Biz", city: "Lagos", country: "Nigeria", industry: "technology", password: "correct horse battery" } });
  const mail = await (await request.get("http://localhost:8000/v1/dev/last-email", { params: { to: email } })).json();
  await request.post("http://localhost:8000/v1/auth/signup/verify", { data: { email, code: /\b(\d{6})\b/.exec(mail.text)![1] } });
  await page.goto("/login");
  await expect(page.getByRole("navigation", { name: "Site", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cover Founder home" })).toHaveAttribute("href", "/");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Site (mobile)", exact: true }).getByRole("link", { name: "Featured Stories" })).toHaveAttribute("href", "/latest-stories");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "/tmp/signin-mobile-refined.png", fullPage: true });
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome, Returning Biz" })).toBeVisible();
});

test("signup navigation stays usable on small screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup");
  await expect(page.getByRole("navigation", { name: "Site", exact: true })).toBeVisible();
  await expect(page.getByLabel("Business name")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "/tmp/signup-mobile-refined.png", fullPage: true });
});

test("the home page's two main buttons say what they do and go to the right place", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign up now!" }).first()).toBeVisible(); // the top menu says it is a sign-up
  await page.getByRole("link", { name: "Sign up here" }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
  await page.goto("/");
  await page.getByRole("link", { name: "Get media attention" }).click();
  await expect(page).toHaveURL(/\/press-distribution$/);
});

test("sign-up has an optional referral code field, filled from a link, and no emailed-code blurb", async ({ page }) => {
  await page.goto("/signup?ref=ada-obi");
  await expect(page.getByText("6-digit code to confirm your email before you get in")).toHaveCount(0);
  const field = page.getByLabel("Referral code (optional)");
  await expect(field).toHaveValue("ada-obi");
  let sent: { referral_code?: string } = {};
  await page.route("**/v1/auth/signup/start", (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { email_hint: "a***@x.com", expires_in_s: 600 } }); });
  await field.fill("Partner_7");
  await page.getByLabel("Business name").fill("NewBiz Ltd");
  await page.getByLabel("Country").fill("Nigeri");
  await page.getByRole("option", { name: "Nigeria" }).click();
  await page.getByLabel("City").fill("Lago");
  await page.getByRole("option", { name: "Lagos", exact: true }).first().click();
  await page.getByLabel("Industry").selectOption("technology");
  await page.getByLabel("Work email").fill("someone@newbiz.example.com");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByLabel("Confirm password", { exact: true }).fill("correct horse battery");
  await page.getByLabel(/I have read and agree to the Terms of Use/).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  expect(sent.referral_code).toBe("Partner_7");
});
