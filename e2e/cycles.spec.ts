import "dotenv/config";
import { Client } from "pg";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Needs the seeded dev DB and SEED_PASSWORD in .env. Every cycle made here has year 2099 and a
// title starting with "E2E ", and is removed at the end (by that pattern, so cycles left by a
// worker that was replaced after a failure are removed too).
const password = process.env.SEED_PASSWORD!;
const AUDITOR = "auditor1@max.test";
const MANAGER = "rm.max_impex@max.test";

const info = (title: string) => ({
  year: 2099,
  title,
  startDate: "2099-01-01",
  dueDate: "2099-02-01",
  topMin: 3,
  note: null,
});

test.afterAll(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const cycles = await db.query(
    "SELECT id FROM risk_cycles WHERE year = 2099 AND title LIKE 'E2E %'",
  );
  const ids = cycles.rows.map((r) => r.id);
  if (ids.length) {
    const ccs = await db.query("SELECT id FROM cycle_companies WHERE cycle_id = ANY($1)", [ids]);
    await db.query("DELETE FROM audit_logs WHERE entity_id = ANY($1)", [
      [...ids, ...ccs.rows.map((r) => r.id)],
    ]);
    await db.query("DELETE FROM risk_cycles WHERE id = ANY($1)", [ids]);
  }
  await db.end();
});

async function uiLogin(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("И-мэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Нэвтрэх" }).click();
}

async function apiLogin(request: APIRequestContext, email: string) {
  const res = await request.post("/api/auth/login", { data: { email, password } });
  expect(res.status()).toBe(200);
}

async function apiCreate(request: APIRequestContext, title: string): Promise<string> {
  const res = await request.post("/api/cycles", { data: info(title) });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  return id;
}

test("the auditor creates, configures and publishes a cycle", async ({ page }) => {
  const title = `E2E цикл ${Date.now()}`;
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  await page.getByRole("link", { name: "Циклүүд" }).first().click();
  await expect(page).toHaveURL(/\/auditor\/cycles$/);
  await page.getByRole("link", { name: "+ Шинэ цикл" }).click();

  // Үндсэн мэдээлэл
  await page.getByLabel("Он", { exact: true }).fill("2099");
  await page.getByLabel("Нэр").fill(title);
  await page.getByLabel("ТОП эрсдэлийн доод тоо").fill("4");
  await page.getByRole("button", { name: "Үүсгэх" }).click();
  await expect(page).toHaveURL(/\/auditor\/cycles\/[\w-]+$/);
  await expect(page.getByTestId("cycle-status")).toHaveText("Ноорог");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(title);

  // Багана: hide an optional column, check a locked one, add a select column
  await page.getByRole("tab", { name: "Багана" }).click();
  await expect(page.getByLabel("Эрсдэл: Идэвхтэй", { exact: true })).toBeDisabled();
  await page.getByLabel("Эрсдэлийн тайлбар: Идэвхтэй").uncheck();
  await page.getByLabel("Хэрэгжүүлэх хугацаа: Идэвхтэй").check();
  await page.getByRole("button", { name: "+ Нэмэлт багана нэмэх" }).click();
  await page.getByLabel("Нэр (custom_1)").fill("Хэлтсийн ангилал");
  await page.getByLabel("Төрөл (custom_1)").selectOption("select");
  await page.locator('[data-column="custom_1"] textarea').fill("Үндсэн\nТуслах");
  await page.getByLabel("Хэлтсийн ангилал: Заавал").check();
  await page.getByLabel("Хэлтсийн ангилал: Дээш").click();
  const columnsPanel = page.locator("#panel-columns");
  await columnsPanel.getByRole("button", { name: "Хадгалах" }).click();
  await expect(columnsPanel.getByRole("status")).toHaveText("Хадгалагдсан");
  await expect(page.locator("[data-column]").nth(14)).toHaveAttribute("data-column", "custom_1");

  // Компаниуд: two companies, another auditor for one of them
  await page.getByRole("tab", { name: "Компаниуд" }).click();
  await page.getByRole("button", { name: "Бүгдийг болих" }).click();
  await page.getByLabel("Макс импекс ХХК: Оролцох").check();
  await page.getByLabel("Сүү ХК: Оролцох").check();
  await page.getByLabel("Сүү ХК: Аудитор").selectOption({ label: "Аудитор 3" });
  const companiesPanel = page.locator("#panel-companies");
  await companiesPanel.getByRole("button", { name: "Хадгалах" }).click();
  await expect(companiesPanel.getByRole("status")).toHaveText("Хадгалагдсан");
  await expect(page.getByTestId("selected-count")).toContainText("2 / 17");

  // Нийтлэх, with confirmation
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Нийтлэх" }).click();
  await expect(page.getByTestId("cycle-status")).toHaveText("Нээлттэй");
  await expect(companiesPanel.locator("[data-status=open]")).toHaveCount(2);
  await page.getByRole("tab", { name: "Багана" }).click();
  await expect(columnsPanel.getByText("Цикл нийтлэгдсэн тул")).toBeVisible();
  await expect(columnsPanel.getByRole("button", { name: "Хадгалах" })).toHaveCount(0);

  // The list shows it open with two new companies
  await page.getByRole("link", { name: "Циклүүд рүү буцах" }).click();
  const row = page.getByTestId("cycle-list").getByRole("row").filter({ hasText: title });
  await expect(row.locator("[data-status=open]").first()).toHaveText("Нээлттэй");
  await expect(row).toContainText("Шинэ2");
});

test("publish refuses a draft without companies and lists the reason", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  const id = await apiCreate(page.request, `E2E хоосон ${Date.now()}`);
  const res = await page.request.put(`/api/cycles/${id}/companies`, { data: { companies: [] } });
  expect(res.status()).toBe(200);
  await page.goto(`/auditor/cycles/${id}`);
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Нийтлэх" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Дор хаяж нэг компани сонгоно уу" }),
  ).toBeVisible();
  await expect(page.getByTestId("cycle-status")).toHaveText("Ноорог");
});

test("the auditor deletes a draft from the wizard", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  const title = `E2E устгах ${Date.now()}`;
  const id = await apiCreate(page.request, title);
  await page.goto(`/auditor/cycles/${id}`);
  await page.getByRole("button", { name: "Ноорог устгах" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ноорог устгах" }).click();
  await expect(page).toHaveURL(/\/auditor\/cycles$/);
  // Next keeps the previous page mounted but hidden, so check visibility rather than presence.
  await expect(page.getByText(title)).toBeHidden();
  expect((await page.request.get(`/api/cycles/${id}`)).status()).toBe(404);
});

test("after publish the columns, companies and fixed fields answer 409", async ({ request }) => {
  await apiLogin(request, AUDITOR);
  const id = await apiCreate(request, `E2E freeze ${Date.now()}`);
  const { cycle } = await (await request.get(`/api/cycles/${id}`)).json();
  expect((await request.post(`/api/cycles/${id}/publish`)).status()).toBe(200);

  const columns = cycle.columns.map((c: Record<string, unknown>) => ({
    key: c.key,
    label: c.label,
    dataType: c.dataType,
    isRequired: c.isRequired,
    isEnabled: c.isEnabled,
  }));
  const companies = cycle.companies.map((c: { companyId: string; auditorId: string | null }) => ({
    companyId: c.companyId,
    auditorId: c.auditorId,
  }));
  const conflict = async (p: Promise<{ status(): number; json(): Promise<unknown> }>) => {
    const res = await p;
    expect(res.status()).toBe(409);
    expect(((await res.json()) as { message: string }).message).toBeTruthy();
  };
  await conflict(request.put(`/api/cycles/${id}/columns`, { data: { columns } }));
  await conflict(
    request.put(`/api/cycles/${id}/companies`, { data: { companies: companies.slice(1) } }),
  );
  await conflict(request.patch(`/api/cycles/${id}`, { data: { title: "x" } }));
  await conflict(request.patch(`/api/cycles/${id}`, { data: { topMin: 9 } }));
  await conflict(request.delete(`/api/cycles/${id}`));
  await conflict(request.post(`/api/cycles/${id}/publish`));

  // still editable while open
  expect(
    (
      await request.patch(`/api/cycles/${id}`, { data: { dueDate: "2099-03-01", note: "n" } })
    ).status(),
  ).toBe(200);
  const swapped = companies.map((c: { companyId: string }) => ({ ...c, auditorId: null }));
  expect(
    (await request.put(`/api/cycles/${id}/companies`, { data: { companies: swapped } })).status(),
  ).toBe(200);

  expect((await request.post(`/api/cycles/${id}/close`)).status()).toBe(200);
  await conflict(request.patch(`/api/cycles/${id}`, { data: { note: "x" } }));
  await conflict(request.put(`/api/cycles/${id}/companies`, { data: { companies } }));
  await conflict(request.post(`/api/cycles/${id}/close`));
  const after = (await (await request.get(`/api/cycles/${id}`)).json()).cycle;
  expect(after.status).toBe("closed");
  expect(after.closedAt).toBeTruthy();
});

test("a risk manager cannot see or change cycles", async ({ request }) => {
  expect((await request.get("/api/cycles")).status()).toBe(401);
  await apiLogin(request, MANAGER);
  expect((await request.get("/api/cycles")).status()).toBe(403);
  expect((await request.post("/api/cycles", { data: info("x") })).status()).toBe(403);
  expect((await request.post("/api/cycles/some-id/publish")).status()).toBe(403);
  expect((await request.delete("/api/cycles/some-id")).status()).toBe(403);
});

test("a risk manager is sent away from the cycle pages", async ({ page }) => {
  await uiLogin(page, MANAGER);
  await expect(page).toHaveURL(/\/company$/);
  await page.goto("/auditor/cycles");
  await expect(page).toHaveURL(/\/company$/);
});

test("cycle writes need same-origin JSON and valid input", async ({ request }) => {
  await apiLogin(request, AUDITOR);
  const evil = { origin: "https://evil.example" };
  expect((await request.post("/api/cycles", { data: info("x"), headers: evil })).status()).toBe(
    403,
  );
  expect(
    (
      await request.post("/api/cycles", {
        data: JSON.stringify(info("x")),
        headers: { "content-type": "text/plain" },
      })
    ).status(),
  ).toBe(400);
  const bad = await request.post("/api/cycles", {
    data: { ...info("x"), dueDate: "2098-01-01" },
  });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).message).toContain("Дуусах огноо");
  expect(
    (
      await request.post("/api/cycles", { data: { ...info("x"), startDate: "2099-02-30" } })
    ).status(),
  ).toBe(400);
  const id = await apiCreate(request, `E2E origin ${Date.now()}`);
  expect((await request.post(`/api/cycles/${id}/publish`, { headers: evil })).status()).toBe(403);
  expect((await request.delete(`/api/cycles/${id}`, { headers: evil })).status()).toBe(403);
  expect((await request.get("/api/cycles/bad%00id")).status()).toBe(404);
  expect((await request.get("/api/cycles/doesnotexist")).status()).toBe(404);
});
