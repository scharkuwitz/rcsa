// Companies, roles and dummy users (see memory: sample-workbook).
// short_name equals the tab name of the sample workbook. User names are generic on purpose.
export const roles = [
  { code: "group_auditor", label: "Группийн аудитор" },
  { code: "risk_manager", label: "Эрсдэлийн менежер" },
] as const;

export interface CompanySeed {
  code: string;
  name: string;
  shortName: string;
}

export const companies: CompanySeed[] = [
  { code: "khan_altai", name: "Хан Алтай ресурс ХХК", shortName: "Хан алтай" },
  { code: "khan_urnud", name: "Хан өрнөд майнинг ХХК", shortName: "Хан өрнөд" },
  { code: "tsen_gazar", name: "Цэн газар ХХК", shortName: "Цэн газар" },
  { code: "nitrosibir", name: "Нитросибирь монголиа ХХК", shortName: "Нитросибирь" },
  { code: "top_buleg", name: "Топ бүлэг ХХК", shortName: "Топ бүлэг" },
  { code: "arj_capital", name: "Арж капитал ХХК", shortName: "Арж капитал" },
  { code: "max_road", name: "Макс рөүд ХХК", shortName: "Макс рөүд" },
  { code: "top_oil", name: "Топ ойл трейдинг ХХК", shortName: "Топ ойл" },
  { code: "max_impex", name: "Макс импекс ХХК", shortName: "Макс импекс" },
  { code: "max_urguu", name: "Макс Өргөө ХХК", shortName: "Макс өргөө" },
  { code: "master_foods", name: "Мастер Фүүдс ХХК", shortName: "Мастер фүүдс" },
  { code: "max_lodging", name: "Макс Ложинг ХХК", shortName: "Макс ложинг" },
  { code: "max_hotels", name: "Макс Хотелс ХХК", shortName: "Макс хотелс" },
  { code: "max_center", name: "Макс центр ХХК", shortName: "Макс центр" },
  { code: "max_khuns", name: "Макс Хүнс ХХК", shortName: "Макс хүнс" },
  { code: "max_exim", name: "Макс эксим ХХК", shortName: "Макс эксим" },
  { code: "suu", name: "Сүү ХК", shortName: "Сүү" },
];

// Default auditor per company (used as the default in the cycle setup wizard).
export const auditorCompanies: Record<number, string[]> = {
  1: ["khan_altai", "khan_urnud", "tsen_gazar", "nitrosibir", "suu"],
  2: ["top_buleg", "max_impex"],
  3: ["arj_capital", "max_road", "top_oil", "max_urguu"],
  4: ["master_foods", "max_lodging", "max_hotels"],
  5: ["max_center", "max_khuns", "max_exim"],
};

export const auditorEmail = (n: number) => `auditor${n}@max.test`;
export const riskManagerEmail = (companyCode: string) => `rm.${companyCode}@max.test`;

export const defaultAuditorEmailByCompany: Record<string, string> = Object.fromEntries(
  Object.entries(auditorCompanies).flatMap(([n, codes]) =>
    codes.map((code) => [code, auditorEmail(Number(n))]),
  ),
);
