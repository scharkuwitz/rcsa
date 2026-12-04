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
  await page.getByRole("link", { name: "Хуваарь ба загвар" }).first().click();
  await expect(page).toHaveURL(/\/auditor\/cycles$/);
  // «Шинэ хуваарь» creates a draft at once and opens it, as in the sketch
  const [createRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/cycles") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Шинэ хуваарь" }).click(),
  ]);
  expect(createRes.status()).toBe(201);
  const id = (await createRes.json()).id as string;
  created.add(id); // recorded before anything else can fail
  await expect(page).toHaveURL(new RegExp(`/auditor/cycles/${id}$`));
  await expect(page.getByTestId("cycle-status")).toHaveText("Ноорог");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "оны эрсдэлийн бүртгэл, үнэлгээ",
  );
  // one page, no tabs: info, companies and columns side by side
  await expect(page.getByRole("tab")).toHaveCount(0);

  // Үндсэн мэдээлэл
  const infoCard = page.getByTestId("card-info");
  await infoCard.getByLabel("Он", { exact: true }).fill("2099");
  await infoCard.getByLabel("Нэр").fill(title);
  await infoCard.getByLabel("ТОП эрсдэлийн доод тоо").fill("4");
  // no card has a save of its own: the one «Хадгалах» by «Нийтлэх» stays off until something changed
  await expect(page.getByRole("button", { name: "Хадгалах" })).toHaveCount(1);
  await expect(infoCard.getByRole("button", { name: "Хадгалах" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Нийтлэх" })).toBeDisabled();

  // Загвар · баганууд: tags, hide an optional column, show a hidden one, add a text column
  const columnsCard = page.getByTestId("card-columns");
  await expect(columnsCard.locator('[data-column="risk"] .tag')).toHaveText("Заавал");
  await expect(columnsCard.locator('[data-column="grade"] .tag')).toHaveText("Автомат");
  await expect(columnsCard.locator('[data-column="dept"] .tag')).toHaveText("Сонголттой");
  await expect(columnsCard.getByLabel("Эрсдэл: харуулах", { exact: true })).toBeDisabled();
  await expect(columnsCard.getByText("Үр дүнгийн хяналт")).toBeVisible();
  await columnsCard.getByLabel("Эрсдэлийн тайлбар: харуулах").uncheck();
  await columnsCard.getByLabel("Бизнес төлөвлөгөө, OGSM-д тусгасан эсэх: харуулах").check();
  await columnsCard.getByLabel("Шинэ баганын нэр").fill("Хохирлын дүн (₮)");
  await columnsCard.getByRole("button", { name: "Нэмэх" }).click();
  await expect(columnsCard.locator('[data-column="custom_1"]')).toContainText("Хохирлын дүн (₮)");

  // Хамрах компани: two companies (no per-company auditor: every auditor sees every cycle)
  const companiesCard = page.getByTestId("card-companies");
  await companiesCard.getByRole("button", { name: "Цэвэрлэх" }).click();
  await companiesCard.getByLabel("Макс импекс ХХК: Оролцох").check();
  await companiesCard.getByLabel("Сүү ХК: Оролцох").check();

  // nothing is stored until the single save, which sends all three cards
  const before = (await (await page.request.get(`/api/cycles/${id}`)).json()).cycle;
  expect(before.title).not.toBe(title);
  expect(before.companies).not.toHaveLength(2); // a new draft starts with every company
  await expect(page.getByRole("button", { name: "Нийтлэх" })).toBeDisabled();
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByRole("status")).toHaveText("Хадгалагдсан");
  await expect(page.getByRole("button", { name: "Хадгалах" })).toBeDisabled();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
  const saved = (await (await page.request.get(`/api/cycles/${id}`)).json()).cycle;
  const col = (key: string) => saved.columns.find((c: { key: string }) => c.key === key);
  expect(col("description").isEnabled).toBe(false);
  expect(col("ogsm").isEnabled).toBe(true);
  expect(col("custom_1")).toMatchObject({ label: "Хохирлын дүн (₮)", dataType: "text" });
  expect(saved).toMatchObject({ year: 2099, title, topMin: 4 });
  expect(saved.companies).toHaveLength(2);
  await expect(page.getByTestId("selected-count")).toHaveText("Хамрах компани · 2");

  // Нийтлэх, with confirmation
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Нийтлэх" }).click();
  await expect(page.getByTestId("cycle-status")).toHaveText("Нээлттэй");
  await expect(companiesCard.locator("[data-status=open]")).toHaveCount(2);
  await expect(columnsCard.getByText("Цикл нийтлэгдсэн тул")).toBeVisible();
  // frozen for good: an unlocked checkbox that could be toggled would leave an unsavable change
  await expect(columnsCard.getByLabel("Эрсдэлийн тайлбар: харуулах")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Хадгалах" })).toBeDisabled();

  // Back restores the list, refreshed: the cycle shows as open with two new companies
  await page.goBack();
  await expect(page).toHaveURL(/\/auditor\/cycles$/);
  const row = page.getByTestId("cycle-list").locator("[data-cycle]").filter({ hasText: title });
  await expect(row.locator("[data-status=open]").first()).toHaveText("Нээлттэй");
  await expect(row).toContainText("Шинэ2");
  // ...and «Шинэ хуваарь» works again (it locked itself while creating)
  await expect(page.getByRole("button", { name: "Шинэ хуваарь" })).toBeEnabled();
});

test("publish refuses a draft without companies and lists the reason", async ({ page }) => {
  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  const id = await apiCreate(page.request, `E2E хоосон ${Date.now()}`);
  const { cycle } = await (await page.request.get(`/api/cycles/${id}`)).json();
  const res = await page.request.put(`/api/cycles/${id}/companies`, {
    data: { companyIds: [], revision: cycle.companiesRevision },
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
  await page.getByRole("link", { name: "Хуваарь ба загвар руу буцах" }).click();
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
  const companyIds = cycle.companies.map((c: { companyId: string }) => c.companyId);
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
      data: { companyIds: companyIds.slice(1), revision: coRev },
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
  expect((await request.post(`/api/cycles/${id}/close`)).status()).toBe(200);
  await conflict(request.patch(`/api/cycles/${id}`, { data: { note: "x", revision: infoRev } }));
  const latest = (await (await request.get(`/api/cycles/${id}`)).json()).cycle;
  await conflict(
    request.put(`/api/cycles/${id}/companies`, {
      data: { companyIds, revision: latest.companiesRevision },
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
