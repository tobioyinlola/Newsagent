import { expect, test } from "@playwright/test";

const API = "http://localhost:8000";
const OPS = { Authorization: "Bearer dev:ops@example.com" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+p5qgoAAAAABJRU5ErkJggg==", "base64");

test("the team writes a case study, publishes it, and the public pages and footer show it", async ({ page, request }) => {
  const title = `Acme Farms in the news ${Date.now()}`;
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/case-studies");
  await expect(page.getByRole("heading", { name: "Case studies", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New case study" }).first().click();
  await page.getByLabel("Organisation name").fill("Acme Farms");
  await page.getByLabel("Industry").fill("Agritech");
  await page.getByLabel("Country").fill("Nigeria");
  await page.getByLabel(/^Title/).fill(title);
  await page.getByLabel(/^Summary/).fill("How Acme Farms got coverage in three countries.");
  await page.getByLabel("The challenge").fill("Nobody knew the company existed.");
  await page.getByLabel(/^The solution/).fill("A ten minute AI interview and distribution.");
  await page.getByLabel(/^The results/).fill("Twelve outlets published the story.");
  await page.getByRole("button", { name: "Add a result" }).click();
  await page.getByLabel("Result 1 number").fill("12");
  await page.getByLabel("Result 1 label").fill("outlets published the story");
  await page.getByLabel("Quote", { exact: true }).fill("It felt like having a newsroom.");
  await page.getByLabel("Name", { exact: true }).fill("Ada Obi");
  await expect(page.getByText(/Still needed to publish: a cover picture/)).toBeVisible();
  await page.getByLabel(/^Cover picture/).setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Picture added. Save to keep it.")).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Published" })).toBeVisible();

  const cards = await (await request.get(`${API}/v1/public/case-studies`)).json();
  const mine = cards.find((c: { title: string }) => c.title === title);
  expect(mine).toBeTruthy();

  await page.goto("/case-studies");
  await expect(page.getByRole("heading", { name: "Announcements that made the news." })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();
  await page.getByRole("link", { name: /Acme Farms/ }).first().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Nobody knew the company existed.")).toBeVisible();
  await expect(page.getByText("It felt like having a newsroom.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Results" }).getByText("outlets published the story")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Case studies" })).toHaveAttribute("href", "/case-studies");
});

test("an unpublished or missing case study is not available to the public", async ({ page }) => {
  await page.goto("/case-studies/does-not-exist");
  await expect(page.getByRole("heading", { name: /isn’t available/ })).toBeVisible();
});

test("the team writes a blog article beside the case studies and it appears under Resources, with no case studies there", async ({ page }) => {
  const title = `How to pitch ${Date.now()}`;
  await page.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await page.goto("/admin/case-studies");
  await page.getByRole("tab", { name: "Blog content" }).click();
  await page.getByRole("button", { name: "New article" }).first().click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel(/^Short summary/).fill("A short guide to pitching.");
  await page.getByLabel("Article text").fill("## Start here\n\nKeep it short.\n\n- Be clear\n- Be kind");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Published" })).toBeVisible();

  await page.goto("/blog");
  await expect(page.getByRole("button", { name: "Case studies" })).toHaveCount(0);
  await page.getByRole("link", { name: title }).first().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start here" })).toBeVisible();
  await expect(page.getByText("Be kind")).toBeVisible();
});
