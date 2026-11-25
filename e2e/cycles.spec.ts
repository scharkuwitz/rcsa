import "dotenv/config";
import { Client } from "pg";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Needs the seeded dev DB and SEED_PASSWORD in .env. Each test records the cycles it creates, and
// afterEach deletes exactly those (and their audit rows), even when the test failed.
const password = process.env.SEED_PASSWORD!;
const AUDITOR = "auditor1@max.test";
const MANAGER = "rm.max_impex@max.test";
const created = new Set<string>();

const info = (title: string) => ({
  year: 2099,
  title,
  startDate: "2099-01-01",
  dueDate: "2099-02-01",
  topMin: 3,
  note: null,
});

test.afterEach(async () => {
  if (!created.size) return;
  const ids = [...created];
  created.clear();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const ccs = await db.query("SELECT id FROM cycle_companies WHERE cycle_id = ANY($1)", [ids]);
    await db.query("DELETE FROM audit_logs WHERE entity_id = ANY($1)", [
      [...ids, ...ccs.rows.map((r) => r.id)],
    ]);
    await db.query("DELETE FROM risk_cycles WHERE id = ANY($1)", [ids]);
  } finally {
    await db.end();
  }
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
  created.add(id);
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
  const [createRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/cycles") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Үүсгэх" }).click(),
  ]);
  expect(createRes.status()).toBe(201);
  const id = (await createRes.json()).id as string;
  created.add(id); // recorded before anything else can fail
  await expect(page).toHaveURL(new RegExp(`/auditor/cycles/${id}$`));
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

  // Back: the create form is blank again (no accidental second create)...
  await page.goBack();
  await expect(page).toHaveURL(/\/auditor\/cycles\/new$/);
  await expect(page.locator('input[name="title"]:visible')).not.toHaveValue(title);
  await expect(page.getByRole("button", { name: "Үүсгэх" })).toBeEnabled();
  // ...and Back again restores the list, refreshed: the cycle shows as open with two new companies
  await page.goBack();
  await expect(page).toHaveURL(/\/auditor\/cycles$/);
  const row = page.getByTestId("cycle-list").getByRole("row").filter({ hasText: title });
  await expect(row.locator("[data-status=open]").first()).toHaveText("Нээлттэй");
  await expect(row).toContainText("Шинэ2");
});

test("publish refuses a draft without companies and lists the reason", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  const id = await apiCreate(page.request, `E2E хоосон ${Date.now()}`);
  const { cycle } = await (await page.request.get(`/api/cycles/${id}`)).json();
  const res = await page.request.put(`/api/cycles/${id}/companies`, {
    data: { companies: [], revision: cycle.companiesRevision },
  });
  expect(res.status()).toBe(200);
  await page.goto(`/auditor/cycles/${id}`);
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Нийтлэх" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Дор хаяж нэг компани сонгоно уу" }),
  ).toBeVisible();
  await expect(page.getByTestId("cycle-status")).toHaveText("Ноорог");
});

test("returning to a wizard with Back shows a publish made elsewhere", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  const id = await apiCreate(page.request, `E2E буцах ${Date.now()}`);
  await page.goto(`/auditor/cycles/${id}`);
  await expect(page.getByTestId("cycle-status")).toHaveText("Ноорог");
  await page.getByRole("link", { name: "Циклүүд рүү буцах" }).click();
  await expect(page).toHaveURL(/\/auditor\/cycles$/);
  // another auditor's browser publishes it meanwhile
  const { cycle } = await (await page.request.get(`/api/cycles/${id}`)).json();
  const pub = await page.request.post(`/api/cycles/${id}/publish`, {
    data: { revision: cycle.revision },
  });
  expect(pub.status()).toBe(200);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/auditor/cycles/${id}$`));
  await expect(page.getByTestId("cycle-status")).toHaveText("Нээлттэй");
  await expect(page.getByRole("button", { name: "Нийтлэх" })).toHaveCount(0);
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
  // Look inside the list only: Next keeps the previous page mounted (hidden) and its route
  // announcer may still repeat the old heading.
  await expect(
    page.getByTestId("cycle-list").or(page.getByText("Цикл үүсгээгүй байна")),
  ).toBeVisible();
  await expect(page.getByTestId("cycle-list").getByText(title)).toHaveCount(0);
  expect((await page.request.get(`/api/cycles/${id}`)).status()).toBe(404);
});

test("after publish the columns, companies and fixed fields answer 409", async ({ request }) => {
  await apiLogin(request, AUDITOR);
  const id = await apiCreate(request, `E2E freeze ${Date.now()}`);
  const { cycle } = await (await request.get(`/api/cycles/${id}`)).json();
  const infoRev = cycle.infoRevision;
  expect(
    (
      await request.post(`/api/cycles/${id}/publish`, { data: { revision: cycle.revision } })
    ).status(),
  ).toBe(200);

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
  const colRev = cycle.columnsRevision;
  const coRev = cycle.companiesRevision;
  await conflict(request.put(`/api/cycles/${id}/columns`, { data: { columns, revision: colRev } }));
  await conflict(
    request.put(`/api/cycles/${id}/companies`, {
      data: { companies: companies.slice(1), revision: coRev },
    }),
  );
  await conflict(request.patch(`/api/cycles/${id}`, { data: { title: "x", revision: infoRev } }));
  await conflict(request.patch(`/api/cycles/${id}`, { data: { topMin: 9, revision: infoRev } }));
  await conflict(request.delete(`/api/cycles/${id}`));
  await conflict(request.post(`/api/cycles/${id}/publish`, { data: { revision: cycle.revision } }));

  // still editable while open
  expect(
    (
      await request.patch(`/api/cycles/${id}`, {
        data: { dueDate: "2099-03-01", note: "n", revision: infoRev },
      })
    ).status(),
  ).toBe(200);
  const swapped = companies.map((c: { companyId: string }) => ({ ...c, auditorId: null }));
  expect(
    (
      await request.put(`/api/cycles/${id}/companies`, {
        data: { companies: swapped, revision: coRev },
      })
    ).status(),
  ).toBe(200);

  expect((await request.post(`/api/cycles/${id}/close`)).status()).toBe(200);
  await conflict(request.patch(`/api/cycles/${id}`, { data: { note: "x", revision: infoRev } }));
  const latest = (await (await request.get(`/api/cycles/${id}`)).json()).cycle;
  await conflict(
    request.put(`/api/cycles/${id}/companies`, {
      data: { companies, revision: latest.companiesRevision },
    }),
  );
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
  expect(
    (
      await request.post(`/api/cycles/${id}/publish`, { data: { revision: "r" }, headers: evil })
    ).status(),
  ).toBe(403);
  expect((await request.delete(`/api/cycles/${id}`, { headers: evil })).status()).toBe(403);
  expect((await request.get("/api/cycles/bad%00id")).status()).toBe(404);
  expect((await request.get("/api/cycles/doesnotexist")).status()).toBe(404);
});
