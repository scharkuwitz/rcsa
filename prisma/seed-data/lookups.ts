// Lookup rows: Mongolian labels/descriptions/icons for statuses and column sections.
// Icons are lucide icon names. See memory: workflow-statuses.
export interface LookupSeed {
  kind: "cycle_status" | "cycle_company_status" | "column_section";
  code: string;
  label: string;
  description: string;
  icon: string;
  color: string;
  order: number;
}

export const lookups: LookupSeed[] = [
  // RiskCycle.status
  {
    kind: "cycle_status",
    code: "draft",
    label: "Ноорог",
    description: "Аудитор тохируулж байна, компаниудад хараахан илгээгээгүй",
    icon: "file-pen",
    color: "gray",
    order: 1,
  },
  {
    kind: "cycle_status",
    code: "open",
    label: "Нээлттэй",
    description: "Компаниудад илгээсэн, бөглөж байна",
    icon: "circle-play",
    color: "blue",
    order: 2,
  },
  {
    kind: "cycle_status",
    code: "closed",
    label: "Хаагдсан",
    description: "Цикл хаагдсан, засах боломжгүй",
    icon: "lock",
    color: "slate",
    order: 3,
  },

  // CycleCompany.status (descriptions for open, in_progress and sent are the user's wording)
  {
    kind: "cycle_company_status",
    code: "draft",
    label: "Бэлтгэж байна",
    description: "Цикл нийтлэгдээгүй",
    icon: "file-clock",
    color: "gray",
    order: 1,
  },
  {
    kind: "cycle_company_status",
    code: "open",
    label: "Шинэ",
    description: "Компанид шинээр ирсэн, хараахан бөглөж эхлээгүй",
    icon: "sparkles",
    color: "blue",
    order: 2,
  },
  {
    kind: "cycle_company_status",
    code: "in_progress",
    label: "Бөглөж байна",
    description: "Бөглөж байна. Ноорог автоматаар хадгалагдана",
    icon: "pencil-line",
    color: "amber",
    order: 3,
  },
  {
    kind: "cycle_company_status",
    code: "sent",
    label: "Илгээсэн",
    description: "Засах боломжгүй, Дотоод Аудитын Хороонд хянуулахаар илгээсэн.",
    icon: "send",
    color: "green",
    order: 4,
  },

  // CycleColumn.section
  {
    kind: "column_section",
    code: "definition",
    label: "Эрсдэлийн тодорхойлолт",
    description: "",
    icon: "file-text",
    color: "gray",
    order: 1,
  },
  {
    kind: "column_section",
    code: "assessment",
    label: "Эрсдэлийн үнэлгээ",
    description: "",
    icon: "gauge",
    color: "gray",
    order: 2,
  },
  {
    kind: "column_section",
    code: "response",
    label: "Эрсдэлийг шийдвэрлэх арга хэмжээ",
    description: "",
    icon: "shield-check",
    color: "gray",
    order: 3,
  },
  {
    kind: "column_section",
    code: "custom",
    label: "Нэмэлт талбарууд",
    description: "",
    icon: "plus-square",
    color: "gray",
    order: 4,
  },
];
