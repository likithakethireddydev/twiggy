import { createServer, type Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";

/** Stands in for the email service when the app is started with EMAIL_API_URL=http://127.0.0.1:4025. No real mail is sent. */
let server: Server; const mail: { to: { email: string }[]; subject: string; textContent: string }[] = [];
test.beforeAll(async () => { server = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { mail.push(JSON.parse(b)); res.writeHead(201, { "content-type": "application/json" }).end("{}"); }); }); await new Promise<void>((r) => server.once("error", () => r()).listen(4025, "0.0.0.0", () => r())); });
test.afterAll(() => { server.closeAllConnections(); server.close(); });

const GOOD = "correct horse battery";
async function signUp(page: Page) {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const res = await page.request.post("/api/auth/signup", { data: { email, password: GOOD, name: "Asha Rao" } }); expect(res.ok()).toBe(true);
  await page.request.put("/api/me", { data: { diet: "veg", city: "Bengaluru" } }); return email;
}
const logIn = async (page: Page, email: string, password: string) => { await page.goto("/login"); await page.getByLabel("Email").fill(email); await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("button", { name: "Log in" }).click(); };

test("a forgotten password can be replaced from the email @phone", async ({ page, context }) => {
  const email = await signUp(page); await context.clearCookies();
  await page.goto("/login"); await page.getByRole("link", { name: "Forgot your password?" }).click(); await expect(page).toHaveURL(/\/forgot$/);
  await page.getByRole("button", { name: "Send the link" }).click(); await expect(page.getByText("Enter your email")).toBeVisible();
  await page.getByLabel("Email").fill(email); const answer = page.waitForResponse("**/api/auth/forgot"); await page.getByRole("button", { name: "Send the link" }).click();
  if ((await answer).status() === 503) { await expect(page.getByRole("alert").filter({ hasText: "can't send email yet" })).toBeVisible(); return; } // no email service here: the page says so
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible(); await expect(page.getByRole("status")).toContainText("If " + email + " has a Twiggy account");
  await expect.poll(() => mail.filter((m) => m.to[0]!.email === email).length).toBe(1);
  const secret = /\/reset#([\w-]+)/.exec(mail.find((m) => m.to[0]!.email === email)!.textContent)![1]!, sent: string[] = []; page.on("request", (r) => sent.push(r.url() + JSON.stringify(r.headers())));
  await page.goto(`/reset#${secret}`); await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible(); await expect(page).toHaveURL(/\/reset$/); // taken out of the address bar
  const first = page.getByLabel("New password", { exact: true }), again = page.getByLabel("New password again"), save = page.getByRole("button", { name: "Save new password" });
  await first.fill("teal kettle 42"); await again.fill("teal kettle 43"); await save.click(); await expect(page.getByText("The two passwords don't match")).toBeVisible();
  await first.fill("password"); await again.fill("password"); await save.click(); await expect(first).toHaveAttribute("aria-invalid", "true");
  await first.fill("teal kettle 42"); await again.fill("teal kettle 42"); await save.click(); await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  expect(sent.join()).not.toContain(secret); // never in an address or a Referer
  await page.goto("about:blank"); await page.goto(`/reset#${secret}`); await first.fill("another kettle 9"); await again.fill("another kettle 9"); await save.click(); await expect(page.getByRole("heading", { name: "This link won't work" })).toBeVisible();
  await logIn(page, email, GOOD); await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await logIn(page, email, "teal kettle 42"); await expect(page).toHaveURL(/\/restaurants/);
});

test("the reset page without a link offers a new one", async ({ page }) => { await page.goto("/reset"); await expect(page.getByRole("heading", { name: "This link won't work" })).toBeVisible(); await page.getByRole("link", { name: "Send a new link" }).click(); await expect(page).toHaveURL(/\/forgot$/); });

test("an account is deleted only after the password and the word DELETE @phone", async ({ page }) => {
  const email = await signUp(page); await page.goto("/profile"); await page.getByRole("button", { name: "Delete account" }).click();
  const box = page.getByRole("dialog"), go = box.getByRole("button", { name: "Delete for good" }); await expect(box).toContainText("can't be undone"); await expect(go).toBeDisabled();
  await box.getByLabel("Your password").fill("wrong password"); await expect(go).toBeDisabled(); await box.getByLabel("Type DELETE to confirm").fill("DELETE"); await go.click(); await expect(box.getByText("That isn't your password, so nothing was deleted.")).toBeVisible();
  await box.getByRole("button", { name: "Keep my account" }).click(); await expect(box).toBeHidden(); expect((await page.request.get("/api/me")).status()).toBe(200);
  await page.getByRole("button", { name: "Delete account" }).click(); await expect(box.getByLabel("Your password")).toHaveValue(""); await box.getByLabel("Your password").fill(GOOD); await box.getByLabel("Type DELETE to confirm").fill("DELETE"); await go.click();
  await expect(page).toHaveURL(/\/$/); await expect(page.getByText("Your account is deleted")).toBeVisible(); expect((await page.request.get("/api/me")).status()).toBe(401);
  await logIn(page, email, GOOD); await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
});
