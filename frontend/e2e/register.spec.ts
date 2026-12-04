import { Client } from "pg";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Needs the seeded dev DB and SEED_PASSWORD in .env. Each test records the cycles it creates, and
// afterEach deletes exactly those, with the audit rows of the cycles, registers and items.
const password = process.env.SEED_PASSWORD!;
const AUDITOR = "auditor1@max.test";
const MANAGER = "rm.max_impex@max.test";
const COMPANY = "Макс импекс ХХК";
const created = new Set<string>();

test.afterEach(async () => {
  if (!created.size) return;
  const ids = [...created];
  created.clear();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const ccs = (
      await db.query("SELECT id FROM cycle_companies WHERE cycle_id = ANY($1)", [ids])
    ).rows.map((r) => r.id as string);
    const items = (
      await db.query("SELECT id FROM risk_items WHERE cycle_company_id = ANY($1)", [ccs])
    ).rows.map((r) => r.id as string);
    await db.query(
      "DELETE FROM audit_logs WHERE entity_id = ANY($1) OR (entity = 'risk_item' AND split_part(comment, ';', 1) = ANY($2))",
      [[...ids, ...ccs, ...items], ccs.map((id) => `cycle_company=${id}`)],
    );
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

/** As the auditor: a cycle with only Макс импекс, published. Returns the cycle and register ids. */
async function publishCycle(request: APIRequestContext, title: string, topMin = 5) {
  await apiLogin(request, AUDITOR);
  const res = await request.post("/api/cycles", {
    data: {
      year: 2099,
      title,
      startDate: "2099-01-01",
      dueDate: "2099-02-01",
      topMin,
      note: null,
    },
  });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  created.add(id);
  const { cycle } = await (await request.get(`/api/cycles/${id}`)).json();
  const cc = cycle.companies.find((c: { companyName: string }) => c.companyName === COMPANY);
  const put = await request.put(`/api/cycles/${id}/companies`, {
    data: {
      companyIds: [cc.companyId],
      revision: cycle.companiesRevision,
    },
  });
  expect(put.status()).toBe(200);
  const fresh = (await (await request.get(`/api/cycles/${id}`)).json()).cycle;
  const pub = await request.post(`/api/cycles/${id}/publish`, {
    data: { revision: fresh.revision },
  });
  expect(pub.status()).toBe(200);
  const ccId = (await pub.json()).cycle.companies[0].id as string;
  await request.post("/api/auth/logout");
  return { id, ccId };
}

/** As the signed-in risk manager: a fully filled item through the API. */
async function apiFilledItem(request: APIRequestContext, ccId: string, n: number) {
  const { register } = await (await request.get(`/api/cycle-companies/${ccId}`)).json();
  const created = await request.post(`/api/cycle-companies/${ccId}/items`, { data: {} });
  expect(created.status()).toBe(201);
  const { item } = await created.json();
  const res = await request.patch(`/api/items/${item.id}`, {
    data: {
      updatedAt: item.updatedAt,
      dept: "Үйлдвэр",
      typeId: register.ref.riskTypes[n % register.ref.riskTypes.length].id,
      risk: `API эрсдэл ${n}`,
      cause: "Шалтгаан",
      likelihood: 2,
      impact: n,
      responseTypeId: register.ref.responseTypes[0].id,
      action: "Арга хэмжээ",
      owner: "Хариуцагч",
      needAction: "yes",
      dueDate: "2099-12-31",
      isTop: true,
    },
  });
  expect(res.status()).toBe(200);
}

test("publish → Шинэ → add and fill items → 5 TOP → submit → read-only → the auditor sees it", async ({
  page,
  browser,
}) => {
  const title = `E2E бүртгэл ${Date.now()}`;
  const { id, ccId } = await publishCycle(page.request, title);

  // The risk manager sees the new cycle with the Шинэ badge
  await uiLogin(page, MANAGER);
  await expect(page).toHaveURL(/\/company$/);
  const card = page.locator(`[data-register="${ccId}"]`);
  await expect(card).toContainText(title);
  await expect(card.getByTestId("new-badge")).toHaveText("Шинэ");
  await expect(card.locator("[data-status=open]")).toHaveText("Шинэ");
  await expect(card.getByTestId("card-top")).toHaveText("ТОП 0/5");
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/company/cycles/${ccId}$`));
  await expect(page.getByTestId("register-status")).toHaveText("Шинэ");

  // Adding an item moves the register to in_progress and opens the drawer
  await page.getByRole("button", { name: "+ Шинэ эрсдэл нэмэх" }).click();
  await expect(page.getByTestId("register-status")).toHaveText("Бөглөж байна");
  const drawer = page.getByTestId("item-drawer");
  await expect(drawer.getByRole("heading", { level: 2 })).toHaveText("№1 эрсдэл");
  await drawer.getByLabel("Газар, хэлтэс").fill("Санхүүгийн алба");
  await drawer.getByLabel("Эрсдэлийн төрөл").selectOption({ label: "Санхүүгийн эрсдэл" });
  await drawer.getByRole("textbox", { name: "Эрсдэл", exact: true }).fill("Төлбөрийн алдаа");
  await drawer.getByLabel("Эрсдэлийн эх үүсвэр, шалтгаан").fill("Гар ажиллагаа");
  // current controls: a numbered list, one box per measure
  await drawer.getByLabel("Одоогийн хяналтын арга хэмжээ").fill("Давхар хяналт");
  await drawer.getByRole("button", { name: "+ Хяналтын арга хэмжээ нэмэх" }).click();
  await drawer.getByLabel("Одоогийн хяналтын арга хэмжээ 2").fill("Сарын тулгалт");
  // the 1–5 pickers: L4 × I3 is H (17); the level and grade show at once
  await drawer.getByRole("button", { name: /^Магадлал 4:/ }).click();
  await drawer.getByRole("button", { name: /^Нөлөөлөл 3:/ }).click();
  await expect(drawer.getByRole("button", { name: /^Магадлал 4:/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(drawer.getByTestId("computed-grade")).toHaveText("H (17)");
  await expect(drawer.getByTestId("computed-level")).toHaveText("12");
  await expect(
    drawer.getByText("Шийдвэрлэх арга хэмжээний төлөвлөгөө заавал (2.4.1)"),
  ).toBeVisible();
  // an H risk needs a plan: «Тийм» is filled in, accepting it warns
  await expect(drawer.getByLabel("Шинээр арга хэмжээ авах шаардлагатай эсэх")).toHaveValue("yes");
  const response = drawer.getByLabel("Авах арга хэмжээний төрөл");
  await response.selectOption({ label: "Эрсдэлийг хүлээн зөвшөөрөх" });
  await expect(drawer.getByText(/Журмын 2.4.1-ээр зөвхөн L1–L6/)).toBeVisible();
  await response.selectOption({ label: "Эрсдэлийг бууруулах" });
  const action = drawer.getByLabel("Эрсдэлийг бууруулах арга хэмжээ ба шинээр ашиглах боломжууд");
  await action.fill("Автоматжуулах, үе шат 1) төлөвлөх");
  await action.press("Enter");
  await drawer
    .getByLabel("Эрсдэлийг бууруулах арга хэмжээ ба шинээр ашиглах боломжууд 2")
    .fill("Сургалт");
  await drawer.getByLabel("Хариуцагч").fill("Ерөнхий нягтлан");
  await drawer.getByLabel("Дуусгах хугацаа").fill("2099-12-31");
  await drawer.getByLabel("ТОП эрсдэл эсэх").check();
  // nothing is stored until «Хадгалах»; leaving first asks, and staying keeps the draft
  await expect(drawer.getByRole("status")).toHaveText("Хадгалаагүй өөрчлөлттэй");
  expect(
    (await (await page.request.get(`/api/cycle-companies/${ccId}`)).json()).register.items[0].risk,
  ).toBe("");
  // reselecting the open risk is a no-op: no dialog, the draft stays as typed
  await page.locator('[data-item="1"]').getByRole("button", { name: "№1 эрсдэл", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(drawer.getByRole("status")).toHaveText("Хадгалаагүй өөрчлөлттэй");
  await drawer.getByRole("button", { name: "Хаах" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Болих" }).click();
  await expect(drawer.getByRole("textbox", { name: "Эрсдэл", exact: true })).toHaveValue(
    "Төлбөрийн алдаа",
  );
  await drawer.getByRole("button", { name: "Хадгалах", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  const row1 = page.locator('[data-item="1"]');
  await expect(row1.locator("[data-grade]")).toHaveText("H (17)");
  await expect(row1.locator("[data-complete]")).toHaveAttribute("data-complete", "true");
  await expect(page.getByTestId("top-count")).toHaveText("1/5");
  // the lists are stored numbered, as the workbook writes them
  const saved = (await (await page.request.get(`/api/cycle-companies/${ccId}`)).json()).register
    .items[0];
  expect(saved.currentControl).toBe("1. Давхар хяналт\n2. Сарын тулгалт");
  expect(saved.action).toBe("1. Автоматжуулах, үе шат 1) төлөвлөх\n2. Сургалт");
  expect(saved.needAction).toBe("yes");

  // The checklist before sending: too few TOP risks, so «Илгээх» stays off
  await page.getByRole("button", { name: "Илгээх" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("submit-checks")).toContainText("ТОП эрсдэл: 1 (шаардлага 5)");
  await expect(dialog.getByRole("button", { name: "Илгээх" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Болих" }).click();

  // Four more TOP items (through the API, as the same risk manager), then reload
  for (const n of [1, 2, 3, 5]) await apiFilledItem(page.request, ccId, n);
  await page.reload();
  await expect(page.getByTestId("top-count")).toHaveText("5/5");
  await expect(page.locator("[data-item]")).toHaveCount(5);
  // sorting by grade puts the highest rank first (L2 × I5 = H19)
  await page.getByRole("button", { name: /Зэрэглэл/ }).click();
  await expect(page.locator("[data-item]").first()).toHaveAttribute("data-item", "5");

  await page.getByRole("button", { name: "Илгээх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Илгээх" }).click();
  await expect(page.getByTestId("register-status")).toHaveText("Илгээсэн");
  await expect(page.getByText("Бүртгэлийг илгээсэн тул засах боломжгүй")).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Шинэ эрсдэл нэмэх" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Илгээх" })).toHaveCount(0);
  await row1.getByRole("button", { name: "№1 эрсдэл", exact: true }).click();
  await expect(drawer.getByLabel("Хариуцагч")).toHaveJSProperty("readOnly", true);
  await expect(drawer.getByRole("button", { name: "Эрсдэл устгах" })).toHaveCount(0);
  // reopened, the list has its two entries back; "1)" inside an entry is not a new one
  const measures = "Эрсдэлийг бууруулах арга хэмжээ ба шинээр ашиглах боломжууд";
  await expect(drawer.getByRole("textbox", { name: measures, exact: true })).toHaveValue(
    "Автоматжуулах, үе шат 1) төлөвлөх",
  );
  await expect(drawer.getByRole("textbox", { name: `${measures} 2`, exact: true })).toHaveValue(
    "Сургалт",
  );
  // and the API agrees
  expect(
    (await page.request.post(`/api/cycle-companies/${ccId}/items`, { data: {} })).status(),
  ).toBe(409);

  // The auditor finds it from the cycle's Компаниуд tab, read-only
  const auditorContext = await browser.newContext();
  const ap = await auditorContext.newPage();
  await uiLogin(ap, AUDITOR);
  await expect(ap).toHaveURL(/\/auditor$/);
  await ap.goto(`/auditor/cycles/${id}`);
  await ap.getByRole("link", { name: `${COMPANY}: Бүртгэл харах` }).click();
  await expect(ap).toHaveURL(new RegExp(`/auditor/cycles/${id}/companies/${ccId}$`));
  await expect(ap.getByTestId("register-status")).toHaveText("Илгээсэн");
  await expect(ap.locator("[data-item]")).toHaveCount(5);
  await expect(ap.getByText("Зөвхөн харах горим")).toBeVisible();
  await expect(ap.getByRole("button", { name: "+ Шинэ эрсдэл нэмэх" })).toHaveCount(0);
  await auditorContext.close();
});

test("an edit made elsewhere stops saving with a reload prompt", async ({ page }) => {
  const { ccId } = await publishCycle(page.request, `E2E 409 ${Date.now()}`, 1);
  await uiLogin(page, MANAGER);
  await expect(page).toHaveURL(/\/company$/);
  await page.goto(`/company/cycles/${ccId}`);
  await page.getByRole("button", { name: "+ Шинэ эрсдэл нэмэх" }).click();
  const drawer = page.getByTestId("item-drawer");
  await expect(drawer.getByRole("heading", { level: 2 })).toHaveText("№1 эрсдэл");
  // another session saves the same item
  const { register } = await (await page.request.get(`/api/cycle-companies/${ccId}`)).json();
  const item = register.items[0];
  expect(
    (
      await page.request.patch(`/api/items/${item.id}`, {
        data: { updatedAt: item.updatedAt, owner: "Өөр хүн" },
      })
    ).status(),
  ).toBe(200);
  await drawer.getByLabel("Хариуцагч").fill("Би");
  await drawer.getByRole("button", { name: "Хадгалах", exact: true }).click();
  // the drawer itself says the save failed and offers the reload (it may cover the page banner)
  await expect(drawer.getByRole("alert")).toContainText("өөр хэрэглэгч өөрчилсөн");
  await expect(drawer.getByRole("status")).toHaveText("Хадгалж чадсангүй");
  await expect(drawer.getByLabel("Хариуцагч")).toHaveJSProperty("readOnly", true);
  await drawer.getByRole("button", { name: "Дахин ачаалах" }).click();
  await page
    .locator('[data-item="1"]')
    .getByRole("button", { name: "№1 эрсдэл", exact: true })
    .click();
  await expect(page.getByTestId("item-drawer").getByLabel("Хариуцагч")).toHaveValue("Өөр хүн");
});

test("«+ Шинэ эрсдэл» saves the open risk and opens a blank one; the pickers are stacked", async ({
  page,
}) => {
  const { ccId } = await publishCycle(page.request, `E2E шинэ ${Date.now()}`, 1);
  await uiLogin(page, MANAGER);
  await expect(page).toHaveURL(/\/company$/);
  await page.goto(`/company/cycles/${ccId}`);
  await page.getByRole("button", { name: "+ Шинэ эрсдэл нэмэх" }).click();
  const drawer = page.getByTestId("item-drawer");
  await drawer.getByLabel("Хариуцагч").fill("Эхний хүн");
  // likelihood above impact, not side by side
  const l = await drawer.getByRole("group", { name: /^Магадлал/ }).boundingBox();
  const i = await drawer.getByRole("group", { name: /^Нөлөөлөл/ }).boundingBox();
  expect(i!.y).toBeGreaterThan(l!.y + l!.height - 1);
  await drawer.getByRole("button", { name: "+ Шинэ эрсдэл", exact: true }).click();
  await expect(drawer.getByRole("heading", { level: 2 })).toHaveText("№2 эрсдэл");
  await expect(drawer.getByLabel("Хариуцагч")).toHaveValue("");
  const { register } = await (await page.request.get(`/api/cycle-companies/${ccId}`)).json();
  expect(register.items.map((x: { owner: string }) => x.owner)).toEqual(["Эхний хүн", ""]);

  // an unsaved draft survives a click on the back link until the user agrees to drop it
  await drawer.getByLabel("Хариуцагч").fill("Хадгалаагүй");
  const back = page.getByRole("link", { name: /Миний бүртгэл рүү буцах/ });
  await back.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Хадгалаагүй өөрчлөлт устах болно");
  await dialog.getByRole("button", { name: "Болих" }).click();
  await expect(page).toHaveURL(new RegExp(`/company/cycles/${ccId}$`));
  await expect(drawer.getByLabel("Хариуцагч")).toHaveValue("Хадгалаагүй");
  await back.click();
  await dialog.getByRole("button", { name: "Үргэлжлүүлэх" }).click();
  await expect(page).toHaveURL(/\/company$/);
});

test("registers are closed to other companies and writes to auditors", async ({ request }) => {
  const { ccId } = await publishCycle(request, `E2E эрх ${Date.now()}`);
  // another company's risk manager
  await apiLogin(request, "rm.suu@max.test");
  expect((await request.get(`/api/cycle-companies/${ccId}`)).status()).toBe(403);
  expect((await request.post(`/api/cycle-companies/${ccId}/items`, { data: {} })).status()).toBe(
    403,
  );
  const list = await (await request.get("/api/cycle-companies")).json();
  expect(list.registers.some((r: { id: string }) => r.id === ccId)).toBe(false);
  await request.post("/api/auth/logout");
  // the auditor reads but never writes
  await apiLogin(request, AUDITOR);
  expect((await request.get(`/api/cycle-companies/${ccId}`)).status()).toBe(200);
  expect((await request.post(`/api/cycle-companies/${ccId}/items`, { data: {} })).status()).toBe(
    403,
  );
  expect((await request.post(`/api/cycle-companies/${ccId}/submit`)).status()).toBe(403);
  // writes need same-origin JSON
  await request.post("/api/auth/logout");
  await apiLogin(request, MANAGER);
  expect(
    (
      await request.post(`/api/cycle-companies/${ccId}/items`, {
        data: {},
        headers: { origin: "https://evil.example" },
      })
    ).status(),
  ).toBe(403);
  expect((await request.get("/api/cycle-companies/bad%00id")).status()).toBe(404);
});

test("the auditor's dashboard counts live registers, filters by matrix cell and drills down", async ({
  page,
}) => {
  const { id, ccId } = await publishCycle(page.request, `E2E нэгтгэл ${Date.now()}`, 1);
  await apiLogin(page.request, MANAGER);
  await apiFilledItem(page.request, ccId, 5); // L2 × I5 → H (19), level 10
  await apiFilledItem(page.request, ccId, 1); // L2 × I1 → L, level 2
  await page.request.post("/api/auth/logout");

  await uiLogin(page, AUDITOR);
  await expect(page).toHaveURL(/\/auditor$/);
  await expect(page.getByRole("link", { name: "Эрсдэлийн нэгтгэл" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.goto(`/auditor?cycle=${id}`);
  await expect(page.getByTestId("kpi-sent").locator(".v")).toHaveText(/^0\/1/);
  await expect(page.getByTestId("kpi-total").locator(".v")).toHaveText("2Нийт хэмжээ 12");
  await expect(page.getByTestId("kpi-H").locator(".v")).toHaveText("1Нийт эрсдэлийн 50%");
  await expect(page.getByTestId("dashboard-risks").locator("tbody tr")).toHaveCount(2);

  await page.getByRole("button", { name: /^Магадлал 2 × Нөлөөлөл 5:/ }).click();
  await expect(page.getByTestId("dashboard-risks").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("dashboard-risks")).toContainText("API эрсдэл 5");

  // The risk name is a real link (keyboard drill-down).
  await expect(
    page.getByTestId("dashboard-risks").getByRole("link", { name: "API эрсдэл 5" }),
  ).toHaveAttribute("href", `/auditor/cycles/${id}/companies/${ccId}`);

  await page.getByRole("button", { name: "Зөвхөн илгээсэн" }).click();
  await expect(page.getByTestId("kpi-total").locator(".v")).toHaveText("0Нийт хэмжээ 0");

  await page.getByTestId("dashboard-companies").getByRole("link", { name: COMPANY }).click();
  await expect(page).toHaveURL(new RegExp(`/auditor/cycles/${id}/companies/${ccId}$`));
  await expect(page.locator("[data-item]")).toHaveCount(2);

  // An unknown cycle in the URL is not found, never silently another cycle.
  // (The shell streams first, so the status stays 200; the not-found page replaces the content.)
  await page.goto("/auditor?cycle=nope");
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
  await expect(page.getByTestId("kpi-total")).toHaveCount(0);
});

test("both roles open the reference page from the sidebar", async ({ page }) => {
  await uiLogin(page, MANAGER);
  await expect(page).toHaveURL(/\/company$/);
  await page.getByRole("link", { name: "Аргачлал, лавлагаа" }).click();
  await expect(page).toHaveURL(/\/reference$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Аргачлал, лавлагаа");
  await expect(page.getByTestId("risk-matrix")).toBeVisible();
  await page.getByRole("link", { name: "Архив" }).click();
  await expect(page).toHaveURL(/\/company\/archive$/);
  // The former list URL still works.
  await page.goto("/company/cycles");
  await expect(page).toHaveURL(/\/company$/);
});

test("an auditor edits the reference page into a new version", async ({ page }) => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const base = (await db.query("SELECT id, name FROM ref_versions WHERE is_current")).rows[0];
  try {
    await uiLogin(page, AUDITOR);
    await expect(page).toHaveURL(/\/auditor$/);
    await page.getByRole("link", { name: "Аргачлал, лавлагаа" }).click();
    await expect(page.getByRole("heading", { name: /^Нэр томъёо · \d+$/ })).toBeVisible();
    await page.getByRole("button", { name: "Засах" }).click();
    await expect(page.getByText("Засварын горим")).toBeVisible();

    // Every problem is listed and nothing is saved.
    await page.getByLabel("Төрөл 1: нэр", { exact: true }).fill("");
    await page.getByLabel("Магадлал 1, нөлөөлөл 1: эрэмбийн оноо", { exact: true }).fill("25");
    await page.getByRole("button", { name: "Хадгалах" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Эрсдэлийн төрлийн нэр хоосон байна")).toBeVisible();
    await expect(dialog.getByText(/эрэмбийн оноо 1–25 хооронд/)).toBeVisible();
    await dialog.getByRole("button", { name: "Ойлголоо" }).click();

    await page.getByLabel("Төрөл 1: нэр", { exact: true }).fill("Стратегийн эрсдэл (e2e)");
    await page.getByLabel("Магадлал 1, нөлөөлөл 1: эрэмбийн оноо", { exact: true }).fill("1");
    await page.getByRole("button", { name: "Нэмэх", exact: true }).click();
    const terms = page.getByLabel(/^Нэр томъёо \d+$/);
    await terms.last().fill("e2e нэр томъёо");
    await page.getByRole("button", { name: "Хадгалах" }).first().click();
    await expect(page.getByRole("status")).toContainText("Лавлагаа хадгалагдлаа");
    await expect(page.getByRole("rowheader", { name: "1. Стратегийн эрсдэл (e2e)" })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "e2e нэр томъёо" })).toBeVisible();

    // Risk managers read the new version and cannot edit it.
    await page.getByRole("button", { name: "Гарах" }).first().click();
    await uiLogin(page, MANAGER);
    await expect(page).toHaveURL(/\/company$/);
    await page.goto("/reference");
    await expect(page.getByRole("rowheader", { name: "e2e нэр томъёо" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Засах" })).toHaveCount(0);
  } finally {
    // Put the dev DB's current version back.
    const cur = (await db.query("SELECT id FROM ref_versions WHERE is_current")).rows[0]?.id;
    if (cur && cur !== base.id) {
      await db.query("UPDATE risk_cycles SET ref_version_id = $1 WHERE ref_version_id = $2", [
        base.id,
        cur,
      ]);
      await db.query("UPDATE ref_versions SET is_current = false WHERE id = $1", [cur]);
      await db.query("UPDATE ref_versions SET is_current = true WHERE id = $1", [base.id]);
      await db.query("DELETE FROM audit_logs WHERE entity_id = $1", [cur]);
      await db.query("DELETE FROM ref_versions WHERE id = $1", [cur]);
    }
    await db.end();
  }
});
