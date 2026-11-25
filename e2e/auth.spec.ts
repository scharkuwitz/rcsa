import "dotenv/config";
import {
  expect,
  request as pwRequest,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

// Needs the seeded dev DB (`npm run db:reset`) and SEED_PASSWORD in .env.
const password = process.env.SEED_PASSWORD!;
const AUDITOR = "auditor1@max.test";
const MANAGER = "rm.max_impex@max.test";
const BASE = "http://localhost:3000";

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

test("a signed-in user visiting /login or / is sent home", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/auditor$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/auditor$/);
});

test("a wrong password shows a Mongolian error and stays on /login", async ({ page }) => {
  await uiLogin(page, AUDITOR, "wrong-password");
  await expect(page.locator("form [role=alert]")).toHaveText("И-мэйл эсвэл нууц үг буруу байна");
  await expect(page).toHaveURL(/\/login$/);
});

test("an unknown email gets the same error as a wrong password", async ({ request }) => {
  const a = await request.post("/api/auth/login", { data: { email: "nobody@max.test", password } });
  const b = await request.post("/api/auth/login", { data: { email: AUDITOR, password: "nope" } });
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

test("a risk manager reads their own company but gets 403 on another's", async ({ request }) => {
  const auditorCtx = await pwRequest.newContext({ baseURL: BASE });
  await apiLogin(auditorCtx, AUDITOR);
  const companies = (await (await auditorCtx.get("/api/auditor/companies")).json()).companies as {
    id: string;
  }[];
  await auditorCtx.dispose();

  const rm = await apiLogin(request, MANAGER);
  const own = await request.get(`/api/companies/${rm.companyId}`);
  expect(own.status()).toBe(200);
  expect((await own.json()).company.id).toBe(rm.companyId);

  const other = companies.find((c) => c.id !== rm.companyId)!;
  expect((await request.get(`/api/companies/${other.id}`)).status()).toBe(403);
});

test("an auditor can read any company; an unknown id is 404", async ({ request }) => {
  await apiLogin(request, AUDITOR);
  const companies = (await (await request.get("/api/auditor/companies")).json()).companies as {
    id: string;
  }[];
  expect((await request.get(`/api/companies/${companies[3].id}`)).status()).toBe(200);
  expect((await request.get("/api/companies/does-not-exist")).status()).toBe(404);
});
