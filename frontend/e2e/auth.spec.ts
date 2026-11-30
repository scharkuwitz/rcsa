import { SignJWT } from "jose";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Needs the seeded dev DB (`npm run db:reset`) and SEED_PASSWORD in .env.
const password = process.env.SEED_PASSWORD!;
const AUDITOR = "auditor1@max.test";
const MANAGER = "rm.max_impex@max.test";
const BASE = "http://localhost:8080";

async function uiLogin(page: Page, email: string, pass = password) {
  await page.goto("/login");
  await page.getByLabel("И-мэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(pass);
  await page.getByRole("button", { name: "Нэвтрэх" }).click();
}

async function apiLogin(request: APIRequestContext, email: string) {
  const res = await request.post("/api/auth/login", { data: { email, password } });
  expect(res.status()).toBe(200);
  return (await res.json()).user as { id: string; companyId: string | null };
}

test("auditor lands on the auditor home and can log out", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  await expect(page.getByTestId("user-menu")).toContainText("Аудитор 1");
  await page.getByRole("button", { name: "Гарах" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/auditor");
  await expect(page).toHaveURL(/\/login$/);
});

test("risk manager lands on the company home and cannot open auditor pages", async ({ page }) => {
  await uiLogin(page, MANAGER);
  await expect(page).toHaveURL(/\/company$/);
  await page.goto("/auditor");
  await expect(page).toHaveURL(/\/company$/);
});

test("an auditor cannot open company pages", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  await page.goto("/company");
  await expect(page).toHaveURL(/\/auditor$/);
});

test("a wrong password shows a Mongolian error and stays on /login", async ({ page }) => {
  // An unknown email gives the same message and does not use up a real account's attempts.
  await uiLogin(page, `wrong-${Date.now()}@max.test`, "wrong-password");
  await expect(page.locator("form [role=alert]")).toHaveText("И-мэйл эсвэл нууц үг буруу байна");
  await expect(page).toHaveURL(/\/login$/);
});

test("an unknown email gets the same error as a wrong password", async ({ request }) => {
  const someAuditor = `auditor${1 + Math.floor(Math.random() * 5)}@max.test`; // spread the failures
  const a = await request.post("/api/auth/login", {
    data: { email: "nobody@max.test", password },
  });
  const b = await request.post("/api/auth/login", {
    data: { email: someAuditor, password: "nope" },
  });
  expect(a.status()).toBe(401);
  expect(b.status()).toBe(401);
  expect(await a.json()).toEqual(await b.json());
});

test("login rejects malformed input with 400", async ({ request }) => {
  expect((await request.post("/api/auth/login", { data: { email: "" } })).status()).toBe(400);
  expect((await request.post("/api/auth/login", { data: "not json" })).status()).toBe(400);
});

test("the session cookie is httpOnly, SameSite=Lax and lasts about 8h", async ({ request }) => {
  const res = await request.post("/api/auth/login", { data: { email: AUDITOR, password } });
  const setCookie = res.headers()["set-cookie"];
  expect(setCookie).toMatch(/rcsa_session=/);
  expect(setCookie).toMatch(/HttpOnly/i);
  expect(setCookie).toMatch(/SameSite=lax/i);
  expect(setCookie).toMatch(/Max-Age=28800/i);
});

test("APIs without a session give 401", async ({ request }) => {
  expect((await request.get("/api/me")).status()).toBe(401);
  expect((await request.get("/api/auditor/companies")).status()).toBe(401);
});

test("a forged cookie is not accepted", async ({ request }) => {
  const res = await request.get("/api/me", { headers: { cookie: "rcsa_session=abc.def.ghi" } });
  expect(res.status()).toBe(401);
});

test("GET /api/me returns the signed-in user, and logout clears the session", async ({
  request,
}) => {
  await apiLogin(request, AUDITOR);
  const me = await request.get("/api/me");
  expect(me.status()).toBe(200);
  const body = await me.json();
  expect(body.user).toMatchObject({ email: AUDITOR, role: "group_auditor", companyId: null });
  expect(JSON.stringify(body)).not.toContain("passwordHash");
  expect((await request.post("/api/auth/logout")).status()).toBe(200);
  expect((await request.get("/api/me")).status()).toBe(401);
});

test("a risk manager gets 403 on auditor APIs", async ({ request }) => {
  await apiLogin(request, MANAGER);
  expect((await request.get("/api/auditor/companies")).status()).toBe(403);
});

test("an auditor can list companies", async ({ request }) => {
  await apiLogin(request, AUDITOR);
  const res = await request.get("/api/auditor/companies");
  expect(res.status()).toBe(200);
  expect((await res.json()).companies).toHaveLength(17);
});

test("login refuses a form-encoded (cross-site style) POST and a foreign Origin", async ({
  request,
}) => {
  const form = await request.post("/api/auth/login", {
    form: { email: AUDITOR, password },
  });
  expect(form.status()).toBe(400);
  expect(form.headers()["set-cookie"]).toBeUndefined();

  const foreign = await request.post("/api/auth/login", {
    data: { email: AUDITOR, password },
    headers: { origin: "https://evil.example" },
  });
  expect(foreign.status()).toBe(403);
  expect(foreign.headers()["set-cookie"]).toBeUndefined();
});

test("a password longer than 72 bytes is rejected, not truncated", async ({ request }) => {
  const res = await request.post("/api/auth/login", {
    data: { email: AUDITOR, password: password.padEnd(80, "x") },
  });
  expect(res.status()).toBe(400);
});

test("repeated wrong passwords are throttled with 429, other accounts are unaffected", async ({
  request,
}) => {
  // A fresh unknown email each run, so a rerun within the 15 minute window starts clean.
  const victim = `throttle-${Date.now()}@max.test`;
  const attempt = (email: string, pass: string) =>
    request.post("/api/auth/login", { data: { email, password: pass } });
  for (let i = 0; i < 10; i++) expect((await attempt(victim, "bad")).status()).toBe(401);
  const blocked = await attempt(victim, password);
  expect(blocked.status()).toBe(429);
  expect(Number(blocked.headers()["retry-after"])).toBeGreaterThan(0);
  expect((await attempt("auditor2@max.test", password)).status()).toBe(200);
});

test("logout refuses a foreign Origin", async ({ request }) => {
  const res = await request.post("/api/auth/logout", {
    headers: { origin: "https://evil.example" },
  });
  expect(res.status()).toBe(403);
});

test("a same-origin login (Origin equals Host) is accepted", async ({ request }) => {
  const res = await request.post("/api/auth/login", {
    data: { email: AUDITOR, password },
    headers: { origin: BASE },
  });
  expect(res.status()).toBe(200);
});

test("authenticated and error responses are not cacheable", async ({ request }) => {
  expect((await request.get("/api/me")).headers()["cache-control"]).toBe("private, no-store");
  await apiLogin(request, AUDITOR);
  expect((await request.get("/api/me")).headers()["cache-control"]).toBe("private, no-store");
});

test("the login form posts, so credentials never fall back into the URL", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("form")).toHaveAttribute("method", "post");
});

test("a signed-in user visiting / is sent home", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/auditor$/);
});

test("a valid token for a user that no longer exists lands on /login without a redirect loop", async ({
  page,
  context,
}) => {
  const token = await new SignJWT({ role: "group_auditor", companyId: null })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("deleted-user-id")
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.JWT_SECRET!));
  await context.addCookies([{ name: "rcsa_session", value: token, url: BASE }]);
  await page.goto("/auditor");
  await expect(page).toHaveURL(/\/login\?expired=1$/);
  await expect(page.getByRole("button", { name: "Нэвтрэх" })).toBeVisible();
});

test("an email with a NUL character or spaces is a 400, not a server error", async ({
  request,
}) => {
  for (const email of ["a\u0000b@max.test", "a b@max.test", "no-at-sign", "a@b@c"]) {
    const res = await request.post("/api/auth/login", { data: { email, password } });
    expect(res.status(), email).toBe(400);
  }
});
