import { test, expect, type Page } from "@playwright/test";

const PASSWORD = process.env.DEMO_PASSWORD ?? "Pacrotek!Demo2026";
async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("rejects a wrong password", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("md@demo.pacrotek.local");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page.getByText(/invalid email or password/i)).toBeVisible();
});

test("API requires a session and rejects cross-site writes", async ({ request, playwright }) => {
  expect((await request.get("/api/invoices")).status()).toBe(401);
  const ctx = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  await ctx.post("/api/auth/login", { data: { email: "finance@demo.pacrotek.local", password: PASSWORD }, headers: { Origin: test.info().project.use.baseURL! } });
  const res = await ctx.post("/api/customers", { data: { name: "Evil Co" }, headers: { Origin: "https://evil.example" } });
  expect(res.status()).toBe(403);
  await ctx.dispose();
});

test("managing director: dashboard from live data and every navigation link works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "md@demo.pacrotek.local");
  await expect(page.getByRole("heading", { name: "Executive dashboard" })).toBeVisible();
  await expect(page.getByText("Outstanding receivables")).toBeVisible();
  const links = await page.locator("aside nav a").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  expect(new Set(links).size).toBe(24);
  for (const href of links) {
    const res = await page.goto(href);
    expect(res?.status(), href).toBe(200);
    await expect(page.locator("h1").first(), href).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("field technician: no financial access in UI or API", async ({ page }) => {
  await login(page, "tech@demo.pacrotek.local");
  const links = await page.locator("aside nav a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(links).not.toContain("/invoices");
  expect(links).not.toContain("/finance");
  for (const api of ["/api/invoices", "/api/payments", "/api/purchase-orders", "/api/users"]) {
    expect((await page.request.get(api)).status(), api).toBe(403);
  }
  await page.goto("/invoices");
  await expect(page).toHaveURL(/\/forbidden/);
  const wos = await (await page.request.get("/api/work-orders")).json();
  expect(wos.data.length).toBeGreaterThan(0);
  expect(wos.data.every((w: { agreedRate: unknown }) => w.agreedRate === null)).toBe(true);
});

test("finance officer can record a customer through the UI", async ({ page }) => {
  await login(page, "finance@demo.pacrotek.local");
  await page.goto("/customers/new");
  const name = `E2E Customer ${Date.now()} (DEMO)`;
  await page.getByLabel(/Company name/).fill(name);
  await page.getByRole("button", { name: /save|create/i }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
});
