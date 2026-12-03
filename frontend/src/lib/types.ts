// Shapes of the backend's JSON responses (backend/app/*.py). Keep in step with the API.

export type RoleCode = "group_auditor" | "risk_manager";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleCode;
  companyId: string | null;
}

export const homePathFor = (role: RoleCode) => (role === "group_auditor" ? "/auditor" : "/company");

export interface LookupView {
  code: string;
  label: string;
  description: string | null;
  icon: string | null;
  color: string | null;
}
export type LookupMap = Record<string, LookupView>;
export type Lookups = Record<"cycle_status" | "cycle_company_status" | "column_section", LookupMap>;

// ---------- cycles ----------

export type CycleStatus = "draft" | "open" | "closed";
export type ColumnSection = "definition" | "assessment" | "response" | "monitoring" | "custom";
export const COLUMN_SECTIONS: readonly ColumnSection[] = [
  "definition",
  "assessment",
  "response",
  "monitoring",
  "custom",
];
export type ColumnDataType =
  "text" | "longtext" | "number" | "date" | "select" | "boolean" | "ref" | "score" | "computed";

/** Data types a custom column may use (ref, score and computed belong to system columns). */
export const CUSTOM_DATA_TYPES = [
  "text",
  "longtext",
  "number",
  "date",
  "select",
  "boolean",
] as const;

export interface ColumnOption {
  code: string;
  label: string;
}

export interface ColumnSpec {
  key: string;
  label: string;
  section: ColumnSection;
  dataType: ColumnDataType;
  isRequired: boolean;
  isEnabled: boolean;
  isSystem: boolean;
  isLocked: boolean;
  options: ColumnOption[] | null;
  help: string | null;
}

/** What the client sends per column; system columns only contribute the toggles. */
export interface ColumnInput {
  key: string;
  label: string;
  dataType: string;
  isRequired: boolean;
  isEnabled: boolean;
  options?: ColumnOption[] | null;
  help?: string | null;
}

export type InfoField = "year" | "title" | "startDate" | "dueDate" | "topMin" | "note";

export interface CycleListItem {
  id: string;
  year: number;
  title: string;
  status: CycleStatus;
  startDate: string;
  dueDate: string;
  sentAt: string | null;
  closedAt: string | null;
  companyCount: number;
  companiesByStatus: Record<string, number>;
  /** Items per grade code ("" for items not scored yet). */
  itemsByGrade: Record<string, number>;
}

export interface CycleDetail {
  id: string;
  year: number;
  title: string;
  status: CycleStatus;
  startDate: string;
  dueDate: string;
  topMin: number;
  note: string | null;
  refVersion: { id: string; name: string };
  sentAt: string | null;
  closedAt: string | null;
  createdAt: string;
  columns: (ColumnSpec & { id: string; order: number })[];
  infoRevision: string;
  columnsRevision: string;
  companiesRevision: string;
  revision: string;
  companies: {
    id: string;
    companyId: string;
    companyName: string;
    status: string;
    openedAt: string | null;
  }[];
}

export interface CompanyOption {
  id: string;
  code: string;
  name: string;
  shortName: string;
}

// ---------- registers ----------

export interface ItemValues {
  dept: string;
  typeId: string | null;
  risk: string;
  cause: string;
  description: string;
  currentControl: string;
  likelihood: number | null;
  impact: number | null;
  responseTypeId: string | null;
  action: string;
  owner: string;
  dueDate: string | null;
  isTop: boolean;
  scope: string | null;
  consequence: string;
  needAction: "yes" | "no" | null;
  startDate: string | null;
  ogsm: "yes" | "no" | null;
  monitorDate: string | null;
  targetGrade: string | null;
  customValues: Record<string, unknown>;
}

export interface RegisterItem extends ItemValues {
  id: string;
  seq: number;
  level: number | null;
  rank: number | null;
  grade: string | null;
  updatedAt: string;
}

export interface RefData {
  riskTypes: { id: string; code: string; label: string; description: string }[];
  responseTypes: {
    id: string;
    code: string;
    label: string;
    labelEn: string | null;
    description: string;
  }[];
  scales: {
    kind: string;
    score: number;
    label: string;
    description: string;
    frequency: string | null;
  }[];
  matrixCells: { likelihood: number; impact: number; rank: number; gradeCode: string }[];
  grades: { code: string; label: string; description: string; color: string }[];
}

export interface RegisterData {
  id: string;
  status: string;
  companyId: string;
  companyName: string;
  openedAt: string | null;
  submittedAt: string | null;
  cycle: {
    id: string;
    title: string;
    year: number;
    status: CycleStatus;
    dueDate: string;
    topMin: number;
  };
  columns: ColumnSpec[];
  items: RegisterItem[];
  ref: RefData;
  overdue: boolean;
  writable: boolean;
  revision: string;
}

export interface CompanyCycleCard {
  id: string;
  cycleId: string;
  cycleTitle: string;
  year: number;
  cycleStatus: CycleStatus;
  companyName: string;
  status: string;
  dueDate: string;
  topMin: number;
  topCount: number;
  itemCount: number;
  openedAt: string | null;
  submittedAt: string | null;
  overdue: boolean;
}

// ---------- dashboard & reference ----------

export interface DashboardRegister {
  id: string;
  companyId: string;
  companyName: string;
  shortName: string;
  status: string;
  openedAt: string | null;
  submittedAt: string | null;
  lastItemAt: string | null;
  overdue: boolean;
}

export interface DashboardItem {
  id: string;
  registerId: string;
  seq: number;
  dept: string;
  typeId: string | null;
  risk: string;
  likelihood: number | null;
  impact: number | null;
  level: number | null;
  rank: number | null;
  grade: string | null;
  responseTypeId: string | null;
  owner: string;
  isTop: boolean;
}

export interface DashboardData {
  /** Today in Ulaanbaatar (YYYY-MM-DD), from the server. */
  today: string;
  cycle: {
    id: string;
    year: number;
    title: string;
    status: CycleStatus;
    startDate: string;
    dueDate: string;
    topMin: number;
  };
  registers: DashboardRegister[];
  items: DashboardItem[];
  ref: RefData;
}

export interface Methodology {
  goal: string;
  importance: string;
  method: string;
  appetite: string;
  reporting: string;
  note: string;
  /** The risk-management process steps (the regulation's 2.1). */
  process: string[];
}

/** GET /api/reference: the current version of the methodology page. */
export interface ReferenceData extends RefData {
  id: string;
  version: string;
  updatedAt: string;
  methodology: Methodology;
  terms: { term: string; definition: string }[];
  /** Auditors only: risks recorded under each risk-type code (a used type cannot be deleted). */
  typeUsage?: Record<string, number>;
}
