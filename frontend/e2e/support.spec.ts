import { expect, test } from "@playwright/test";

test("a customer writes to support, the team answers from the back office, and the customer sees the reply", async ({ browser }) => {
  const subject = `My video is stuck ${Date.now()}`;
  const customer = await (await browser.newContext()).newPage();
  await customer.addInitScript(() => localStorage.setItem("newsagent.token", "dev:customer@example.com"));
  await customer.goto("/support");
  await expect(customer.getByRole("heading", { name: "Support", exact: true })).toBeVisible();
  await customer.getByLabel(/^What’s it about/).fill(subject);
  await customer.getByLabel("Describe the problem. Include what you expected to happen.").fill("It has been rendering for two hours.");
  await customer.getByRole("button", { name: "Send to support" }).click();
  await expect(customer.getByRole("heading", { name: subject })).toBeVisible();
  await expect(customer.getByText("It has been rendering for two hours.")).toBeVisible();

  const team = await (await browser.newContext()).newPage();
  await team.addInitScript(() => sessionStorage.setItem("newsagent.admin.token", "dev:ops@example.com"));
  await team.goto("/admin/support");
  await expect(team.getByRole("heading", { name: "Support", exact: true })).toBeVisible();
  await team.getByRole("button", { name: new RegExp(subject) }).click();
  await expect(team.getByText("It has been rendering for two hours.")).toBeVisible();
  await team.getByLabel("Saved replies").selectOption({ label: "Video is taking longer" });
  await team.getByRole("button", { name: "Send reply" }).click();
  await expect(team.getByText(/Sorry for the wait/)).toBeVisible();
  await expect(team.getByLabel("Write a reply to the customer…")).toHaveValue(""); // the box clears once the reply is sent
  await team.getByLabel("Write a reply to the customer…").fill("Internal: engineering is checking the render.");
  await team.getByLabel("Internal note").check();
  await team.getByRole("button", { name: "Add note" }).click();
  await expect(team.getByText("Internal note").first()).toBeVisible();

  await customer.reload();
  await expect(customer.getByText(/Sorry for the wait/)).toBeVisible();
  await expect(customer.getByText("engineering is checking")).toHaveCount(0); // a team note is never shown to the customer
  await customer.getByLabel("Write a reply…").fill("Thank you!");
  await customer.getByRole("button", { name: "Send reply" }).click();
  await expect(customer.getByText("Thank you!")).toBeVisible();
  await customer.getByRole("button", { name: "Mark as solved" }).click();
  await expect(customer.getByText("This request is marked solved.")).toBeVisible();
});

test("a visitor can send a message from the contact page, and the footer points to it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Contact support" })).toHaveAttribute("href", "/contact");
  await page.goto("/contact");
  const form = page.getByRole("form", { name: "Contact support" });
  await form.getByLabel("Your name").fill("Visitor");
  await form.getByLabel("Email").fill(`visitor${Date.now()}@example.com`);
  await form.getByLabel("Subject").fill("Before I sign up");
  await form.getByLabel("Message").fill("Do you work in Kenya?");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Message sent" })).toBeVisible();
});
