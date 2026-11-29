import { expect, test } from "@playwright/test";

const robots = (page: import("@playwright/test").Page) => page.locator('meta[name="robots"]').getAttribute("content");

test("public pages can be found by search engines, with their own title, description and address", async ({ page }) => {
  for (const [path, title] of [["/", "Cover Founder: AI newsroom"], ["/press-distribution", "Press distribution"], ["/ai-newsroom", "AI Newsroom"]] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(new RegExp(title));
    await expect.poll(() => robots(page)).toBe("index, follow");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.{60,}/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://www.coverfounder.com${path}`);
  }
});

test("sign-in and working pages stay out of search results", async ({ page }) => {
  await page.goto("/login");
  await expect.poll(() => robots(page)).toBe("noindex, nofollow");
  await page.addInitScript(() => localStorage.setItem("newsagent.token", "dev:customer@example.com"));
  await page.goto("/dashboard");
  await expect.poll(() => robots(page)).toBe("noindex, nofollow");
});

test("robots.txt points to the sitemap and keeps private areas out", async ({ request }) => {
  const txt = await (await request.get("/robots.txt")).text();
  expect(txt).toContain("Sitemap: https://www.coverfounder.com/sitemap.xml");
  for (const p of ["/dashboard", "/admin", "/s/", "/i/", "/billing"]) expect(txt).toContain(`Disallow: ${p}`);
  expect(txt).not.toContain("Disallow: /v1/"); // the pages load their content from /v1, and Google must be able to fetch it to see them
  expect(txt).not.toMatch(/Disallow: \/\s*$/m); // never blocks the whole site
});
