import { columnHelp } from "./columnHelp";

// Default column template. Copied into CycleColumn when a cycle is created (see memory:
// ui-dashboard-excel). "Locked" columns cannot be disabled or made optional. The № column is the
// item's `seq` and is not a configurable column.

export type ColumnSection = "definition" | "assessment" | "response" | "custom";
export type ColumnDataType =
  "text" | "longtext" | "number" | "date" | "select" | "boolean" | "ref" | "score" | "computed";

export interface DefaultColumn {
  key: string;
  label: string;
  section: ColumnSection;
  dataType: ColumnDataType;
  isRequired: boolean;
  isEnabled: boolean;
  isSystem: boolean;
  isLocked: boolean;
  order: number;
  help: string | null;
}

type Spec = [
  key: string,
  label: string,
  section: ColumnSection,
  dataType: ColumnDataType,
  flags: { required?: boolean; locked?: boolean; enabled?: boolean },
];

const specs: Spec[] = [
  ["dept", "Газар, хэлтэс", "definition", "text", { required: true }],
  ["type_id", "Эрсдэлийн төрөл", "definition", "ref", { required: true, locked: true }],
  ["risk", "Эрсдэл", "definition", "longtext", { required: true, locked: true }],
  ["cause", "Эрсдэлийн эх үүсвэр, шалтгаан", "definition", "longtext", { required: true }],
  ["description", "Эрсдэлийн тайлбар", "definition", "longtext", {}],
  ["current_control", "Одоогийн хяналтын арга хэмжээ", "definition", "longtext", {}],
  ["likelihood", "Магадлал", "assessment", "score", { required: true, locked: true }],
  ["impact", "Нөлөөлөл", "assessment", "score", { required: true, locked: true }],
  ["level", "Эрсдэлийн түвшин", "assessment", "computed", {}],
  ["grade", "Эрсдэлийн зэрэглэл", "assessment", "computed", {}],
  ["response_type_id", "Шийдвэрлэх арга хэмжээний төрөл", "response", "ref", { required: true }],
  ["action", "Шийдвэрлэх арга хэмжээ", "response", "longtext", { required: true }],
  ["owner", "Хариуцагч", "response", "text", { required: true }],
  ["due_date", "Хэрэгжүүлэх хугацаа", "response", "date", { enabled: false }],
  // Always on, never required: it is only a flag the risk manager sets on the item.
  ["is_top", "ТОП эрсдэл", "response", "boolean", { locked: true }],
];

export const defaultColumns: readonly DefaultColumn[] = specs.map(
  ([key, label, section, dataType, flags], i) => ({
    key,
    label,
    section,
    dataType,
    isRequired: flags.required ?? false,
    isEnabled: flags.enabled ?? true,
    isSystem: true,
    isLocked: flags.locked ?? false,
    order: i + 1,
    help: columnHelp[key] ?? null,
  }),
);
