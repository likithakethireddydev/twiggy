import { expect, test, type Page } from "@playwright/test";

async function join(page: Page, { diet = "Vegetarian", allergy = "Peanuts" as string | null, city = "Bengaluru" } = {}) {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Asha Rao");
  await page.getByLabel("Email").fill(`e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByText(diet, { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  if (allergy) await page.getByRole("button", { name: allergy }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("City").selectOption(city);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "₹500" }).click();
  await page.getByRole("button", { name: "Start ordering" }).click();
  await expect(page.getByRole("heading", { name: `Eating in ${city}` })).toBeVisible();
}
const tell = async (page: Page, text: string) => { await page.getByLabel("Message Genie").fill(text); await page.getByRole("button", { name: "Send" }).click(); };

test("order with Genie: ask, change, confirm, track @phone", async ({ page }) => {
  await join(page);
  await page.goto("/genie");
  await tell(page, "something spicy under 300 in 30 minutes, no peanuts");
  const slip = page.getByRole("region", { name: "Order preview" });
  await expect(slip).toBeVisible();
  await tell(page, "ok");
  await expect(page.getByText("I want to be sure before I spend your money")).toBeVisible();
  await tell(page, "yes, place the order");
  const live = page.getByRole("region", { name: /^Order TWG-/ });
  await expect(live.getByRole("heading", { name: "Placed" })).toBeVisible();
  await expect(live.getByRole("heading", { name: "Accepted" })).toBeVisible({ timeout: 30_000 }); // pushed by the simulator
  await live.getByRole("button", { name: "Cancel order" }).click();
  await expect(live.getByRole("heading", { name: "Cancelled" })).toBeVisible();
});

test("the tool trace opens, and a reload keeps the chat", async ({ page }) => {
  await join(page);
  await page.goto("/genie?q=" + encodeURIComponent("masala dosa"));
  await page.getByRole("button", { name: /Used \d+ tools/ }).click();
  await expect(page.getByText("search_restaurants", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "masala dosa", exact: true }).click();
  await expect(page.getByRole("region", { name: "Order preview" })).toBeVisible();
});

test("order from the menu: unsafe dishes can't be added, checkout, reorder @phone", async ({ page }) => {
  await join(page);
  await page.goto("/restaurants/R001");
  await expect(page.getByRole("heading", { name: "Lemon Rice" })).toHaveCount(0);
  await page.getByRole("button", { name: "Show them" }).click();
  await expect(page.getByRole("region", { name: "Lemon Rice" }).getByText("Not for you").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Add Lemon Rice/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Add Mysore Masala Dosa, ₹343", exact: true }).click();
  await page.getByRole("link", { name: /View cart/ }).click();
  await expect(page.getByText("Every dish checked: Vegetarian, no peanut.")).toBeVisible();
  await page.getByRole("button", { name: "Review order" }).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: "It's in the kitchen's hands" })).toBeVisible();
  await page.getByRole("link", { name: "Track order" }).click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("heading", { name: "Order cancelled" })).toBeVisible();
  await page.goto("/orders");
  await page.getByRole("button", { name: "Order again" }).click();
  await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
});

test("an order over budget needs a second yes at checkout", async ({ page }) => {
  await join(page);
  await page.goto("/restaurants/R001");
  await page.getByRole("button", { name: "Add Mysore Masala Dosa, ₹343", exact: true }).click();
  await page.getByRole("button", { name: "One more Mysore Masala Dosa, ₹343", exact: true }).click();
  await page.getByRole("link", { name: /View cart/ }).click();
  await page.getByRole("button", { name: "Review order" }).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: "One more check" })).toBeVisible();
  await page.getByRole("button", { name: "Yes, place it anyway" }).click();
  await expect(page.getByRole("heading", { name: "It's in the kitchen's hands" })).toBeVisible();
});

test("a friend adds a dish from a shared link", async ({ page, browser }) => {
  await join(page);
  await page.goto("/restaurants/R001");
  await page.getByRole("button", { name: "Add Mysore Masala Dosa, ₹343", exact: true }).click();
  await page.getByRole("link", { name: /View cart/ }).click();
  await page.getByRole("button", { name: "Order with friends" }).click();
  const link = await page.getByLabel("Group order link").inputValue();
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(link);
  await friend.getByLabel("Your name").fill("Ravi");
  await friend.getByRole("button", { name: "See the menu" }).click();
  await friend.getByRole("button", { name: "Add Medu Vada, ₹286", exact: true }).click();
  await expect(friend.getByText("Ravi added 1")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Ravi added 1")).toBeVisible();
});

test("log out, and protected pages send you to log in", async ({ page }) => {
  await join(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/login\?next=%2Forders/);
});

test("the landing page: filters answer in words too @phone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Vegetarian" }).click();
  await page.getByRole("button", { name: "No dairy" }).click();
  await expect(page.getByText(/4 of these seven dishes are left/)).toBeVisible();
});
