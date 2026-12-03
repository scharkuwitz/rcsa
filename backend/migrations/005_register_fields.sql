-- The register follows the methodology sketch: new risk fields, a monitoring section, and the
-- column template's tags (Заавал = always shown, Автомат = computed, the rest optional).
ALTER TABLE "risk_items" ADD COLUMN "scope" TEXT;
ALTER TABLE "risk_items" ADD COLUMN "consequence" TEXT NOT NULL DEFAULT '';
ALTER TABLE "risk_items" ADD COLUMN "need_action" TEXT;
ALTER TABLE "risk_items" ADD COLUMN "start_date" DATE;
ALTER TABLE "risk_items" ADD COLUMN "ogsm" TEXT;
ALTER TABLE "risk_items" ADD COLUMN "monitor_date" DATE;
ALTER TABLE "risk_items" ADD COLUMN "target_grade" TEXT;

-- The template (backend/app/data/default_columns.json) as a table.
CREATE TEMP TABLE "column_template" (
    "key" TEXT PRIMARY KEY, "label" TEXT, "section" TEXT, "data_type" TEXT, "options" JSONB,
    "is_required" BOOLEAN, "is_locked" BOOLEAN, "is_enabled" BOOLEAN, "order" INTEGER, "help" TEXT
) ON COMMIT DROP;
INSERT INTO "column_template" VALUES
  ('dept', 'Газар, хэлтэс', 'definition', 'text', NULL, false, false, true, 1, 'Тухайн эрсдэлтэй хамааралтай газар, хэлтсийн нэр'),
  ('type_id', 'Эрсдэлийн төрөл', 'definition', 'ref', NULL, true, true, true, 2, 'Лавлагааны эрсдэлийн төрлөөс сонгоно'),
  ('risk', 'Эрсдэл', 'definition', 'longtext', NULL, true, true, true, 3, 'Байгууллагын зорилгод нөлөөлөх ирээдүйн тодорхой бус, сөрөг үйл явдал'),
  ('cause', 'Эрсдэлийн эх үүсвэр, шалтгаан', 'definition', 'longtext', NULL, true, false, true, 4, 'Суурь шалтгаан. Хэдэн ч байж болно'),
  ('description', 'Эрсдэлийн тайлбар', 'definition', 'longtext', NULL, false, false, true, 5, 'Тодорхойлсон эрсдэлээ дэлгэрүүлж тайлбарлана'),
  ('scope', 'Эрсдэлийн хамрах түвшин', 'definition', 'select', '[{"code": "strategic", "label": "Стратеги буюу бизнесийн түвшин"}, {"code": "tactical", "label": "Тактик буюу газар, хэлтэс, алба, төслийн түвшин"}, {"code": "operational", "label": "Үйл ажиллагаа буюу процесс, бүтээгдэхүүний түвшин"}]'::jsonb, false, false, true, 6, 'Стратеги / Тактик / Үйл ажиллагаа (2.2.3)'),
  ('consequence', 'Нөлөөлөл (үр дагавар)', 'definition', 'longtext', NULL, false, false, true, 7, 'Эрсдэл тохиолдвол ямар үр дагавар гарах'),
  ('current_control', 'Одоогийн хяналтын арга хэмжээ', 'definition', 'longtext', NULL, false, false, true, 8, 'ОДОО хэрэгжүүлж буй ажил, арга хэмжээ'),
  ('likelihood', 'Магадлал', 'assessment', 'score', NULL, true, true, true, 9, '1–5 оноо'),
  ('impact', 'Нөлөөлөл', 'assessment', 'score', NULL, true, true, true, 10, '1–5 оноо'),
  ('level', 'Эрсдэлийн түвшин', 'assessment', 'computed', NULL, false, true, true, 11, 'Магадлал × Нөлөөлөл'),
  ('grade', 'Эрсдэлийн зэрэглэл', 'assessment', 'computed', NULL, false, true, true, 12, 'Risk matrix-аас L / M / H / C'),
  ('need_action', 'Шинээр арга хэмжээ авах шаардлагатай эсэх', 'response', 'select', '[{"code": "yes", "label": "Тийм"}, {"code": "no", "label": "Үгүй"}]'::jsonb, false, false, true, 13, 'M7–C25 зэрэглэлд заавал «Тийм» (2.4.1)'),
  ('response_type_id', 'Авах арга хэмжээний төрөл', 'response', 'ref', NULL, true, false, true, 14, 'Лавлагааны арга хэмжээний төрлөөс сонгоно'),
  ('action', 'Эрсдэлийг бууруулах арга хэмжээ ба шинээр ашиглах боломжууд', 'response', 'longtext', NULL, false, false, true, 15, 'ЦААШИД авах арга хэмжээ'),
  ('owner', 'Хариуцагч', 'response', 'text', NULL, false, false, true, 16, 'Хариуцах албан тушаалын нэр'),
  ('start_date', 'Эхлэх хугацаа', 'response', 'date', NULL, false, false, true, 17, 'Арга хэмжээ эхлэх огноо'),
  ('due_date', 'Дуусгах хугацаа', 'response', 'date', NULL, false, false, true, 18, 'Арга хэмжээ дуусах огноо'),
  ('ogsm', 'Бизнес төлөвлөгөө, OGSM-д тусгасан эсэх', 'response', 'select', '[{"code": "yes", "label": "Тийм"}, {"code": "no", "label": "Үгүй"}]'::jsonb, false, false, false, 19, 'C, H эрсдэлийн арга хэмжээг тусгана (2.6.3)'),
  ('is_top', 'ТОП эрсдэл эсэх', 'response', 'boolean', NULL, false, false, true, 20, 'Компанийн ТОП эрсдэлийг тэмдэглэнэ'),
  ('monitor_date', 'Үр дүнг хянах хугацаа', 'monitoring', 'date', NULL, false, false, true, 21, 'Хэрэгжилтийн үр дүнг хянах огноо'),
  ('target_grade', 'Эрсдэлийн зэрэглэлийг бууруулах зорилт', 'monitoring', 'select', '[{"code": "L", "label": "L"}, {"code": "M", "label": "M"}, {"code": "H", "label": "H"}, {"code": "C", "label": "C"}]'::jsonb, false, false, true, 22, 'Арга хэмжээний дараах зорилтот зэрэглэл');

-- Existing system columns take the template's wording, tags and position; custom columns follow.
UPDATE "cycle_columns" cc SET "label" = t."label", "section" = t."section", "help" = t."help",
    "is_locked" = t."is_locked", "order" = t."order"
  FROM "column_template" t WHERE cc."key" = t."key" AND cc."is_system";
UPDATE "cycle_columns" SET "order" = 100 + "order" WHERE NOT "is_system";

-- New system columns join every cycle: as the template has them in drafts, hidden once published.
INSERT INTO "cycle_columns" ("id", "cycle_id", "key", "label", "section", "is_required", "is_enabled",
    "order", "data_type", "options", "is_system", "is_locked", "help")
SELECT 'c' || substr(md5(c."id" || t."key"), 1, 24), c."id", t."key", t."label", t."section",
    t."is_required" AND t."is_enabled" AND c."status" = 'draft', t."is_enabled" AND c."status" = 'draft',
    t."order", t."data_type", t."options", true, t."is_locked", t."help"
  FROM "risk_cycles" c CROSS JOIN "column_template" t
 WHERE NOT EXISTS (SELECT 1 FROM "cycle_columns" x WHERE x."cycle_id" = c."id" AND x."key" = t."key");

-- Drafts: locked columns are always shown; "required" is the template's, for shown columns.
UPDATE "cycle_columns" cc SET "is_enabled" = cc."is_enabled" OR t."is_locked",
    "is_required" = t."is_required" AND (cc."is_enabled" OR t."is_locked")
  FROM "column_template" t, "risk_cycles" c
 WHERE cc."key" = t."key" AND cc."is_system" AND c."id" = cc."cycle_id" AND c."status" = 'draft';

