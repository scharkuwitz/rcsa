"use client";

import { CircleHelp, X } from "lucide-react";
import { mn } from "@/lib/i18n/mn";
import type { ColumnSpec } from "@/server/cycleRules";
import type { RefData, RegisterItem } from "@/server/cycleCompanies";
import { SYSTEM_FIELDS, missingColumns, valueOf, type ItemValues } from "@/server/registerRules";
import type { LookupView } from "../status-chip";
import { dangerButton, inputClass, secondaryButton } from "../cycles/ui";
import { GradeChip, RiskMatrix } from "./grade";

const SECTIONS = ["definition", "assessment", "response", "custom"] as const;

export type ItemChange = Partial<ItemValues>;

/** The change that sets a column to a value (custom columns go into customValues). */
function changeFor(key: string, value: unknown): ItemChange {
  const field = SYSTEM_FIELDS[key];
  return field ? { [field]: value } : { customValues: { [key]: value } };
}

/**
 * Side panel with one item: the three sections plus custom fields, help tooltips from the column
 * definitions, and a live risk matrix. Every change goes to `onChange`, which autosaves it.
 */
export function ItemDrawer({
  item,
  columns,
  refData,
  sections,
  readOnly,
  saveLabel,
  problem,
  onChange,
  onClose,
  onDelete,
}: {
  item: RegisterItem;
  columns: ColumnSpec[];
  refData: RefData;
  sections: Record<string, LookupView>;
  readOnly: boolean;
  saveLabel: React.ReactNode;
  /** A failed save or a conflict, repeated here because the drawer may cover the page's banners. */
  problem: { message: string; details: string[]; reload: boolean } | null;
  onChange: (change: ItemChange) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const missing = new Set(missingColumns(item, columns).map((c) => c.key));
  const col = (key: string) => columns.find((c) => c.key === key);
  const likelihoodLabel = col("likelihood")?.label ?? "L";
  const impactLabel = col("impact")?.label ?? "I";

  return (
    <aside
      className="fixed inset-y-0 right-0 z-20 flex w-full max-w-xl flex-col border-l border-neutral-200 bg-white shadow-xl"
      aria-label={mn.register.item(item.seq)}
      data-testid="item-drawer"
    >
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3">
        <h2 className="font-semibold">{mn.register.item(item.seq)}</h2>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-600" role="status">
            {saveLabel}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={mn.register.closeDrawer}
            className="rounded p-1 hover:bg-neutral-100"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
        {problem && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            <p>{problem.message}</p>
            {problem.details.length > 0 && (
              <ul className="list-disc pl-5">
                {problem.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
            {problem.reload && (
              <button
                type="button"
                className={`${secondaryButton} w-fit`}
                onClick={() => window.location.reload()}
              >
                {mn.register.reload}
              </button>
            )}
          </div>
        )}
        {SECTIONS.map((section) => {
          const cols = columns.filter((c) => c.section === section);
          if (!cols.length) return null;
          return (
            <section key={section} className="flex flex-col gap-3">
              <h3 className="border-b border-neutral-100 pb-1 text-sm font-semibold text-neutral-700">
                {sections[section]?.label ?? section}
              </h3>
              {cols.map((c) => (
                <Field
                  key={c.key}
                  column={c}
                  item={item}
                  refData={refData}
                  readOnly={readOnly}
                  missing={missing.has(c.key)}
                  onChange={(value) => onChange(changeFor(c.key, value))}
                />
              ))}
              {section === "assessment" && (
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-neutral-700">{mn.register.matrix}</span>
                  <RiskMatrix
                    refData={refData}
                    likelihood={item.likelihood}
                    impact={item.impact}
                    likelihoodLabel={likelihoodLabel}
                    impactLabel={impactLabel}
                    onPick={readOnly ? undefined : (l, i) => onChange({ likelihood: l, impact: i })}
                  />
                </div>
              )}
            </section>
          );
        })}
        {!readOnly && onDelete && (
          <div className="border-t border-neutral-100 pt-4">
            <button type="button" className={dangerButton} onClick={onDelete}>
              {mn.register.deleteItem}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function Field({
  column: c,
  item,
  refData,
  readOnly,
  missing,
  onChange,
}: {
  column: ColumnSpec;
  item: RegisterItem;
  refData: RefData;
  readOnly: boolean;
  missing: boolean;
  onChange: (value: unknown) => void;
}) {
  const id = `field-${c.key}`;
  const value = valueOf(item, c.key);
  // The label holds only the column name (the input's accessible name); the required mark and the
  // help tooltip sit beside it.
  const text = (
    <>
      {c.label}
      {c.isRequired && (
        <span aria-hidden className="text-red-700">
          {" "}
          *
        </span>
      )}
    </>
  );
  const help = c.help ? (
    <span title={c.help} className="cursor-help text-neutral-400" data-testid={`help-${c.key}`}>
      <CircleHelp aria-hidden className="h-3.5 w-3.5" />
    </span>
  ) : null;
  const ring = missing && !readOnly ? " border-amber-400" : "";
  const cls = `${inputClass}${ring} w-full`;

  if (c.dataType === "computed") {
    return (
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1 text-sm text-neutral-700">
          {text}
          {help}
        </span>
        <span data-testid={`computed-${c.key}`}>
          {c.key === "grade" ? (
            <GradeChip refData={refData} grade={item.grade} rank={item.rank} />
          ) : (
            (item.level ?? "—")
          )}
        </span>
      </div>
    );
  }

  if (c.dataType === "boolean") {
    return (
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.checked)}
        />
        <label htmlFor={id} className="text-sm text-neutral-700">
          {text}
        </label>
        {help}
      </div>
    );
  }

  let control: React.ReactNode;
  if (c.dataType === "ref" || c.dataType === "score" || c.dataType === "select") {
    const options =
      c.dataType === "score"
        ? refData.scales
            .filter((s) => s.kind === (c.key === "likelihood" ? "probability" : "impact"))
            .map((s) => ({ value: String(s.score), label: `${s.score} – ${s.label}` }))
        : c.dataType === "select"
          ? (c.options ?? []).map((o) => ({ value: o.code, label: o.label }))
          : (c.key === "type_id" ? refData.riskTypes : refData.responseTypes).map((t) => ({
              value: t.id,
              label: t.label,
            }));
    control = (
      <select
        id={id}
        className={cls}
        value={value == null ? "" : String(value)}
        disabled={readOnly}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "" ? null : c.dataType === "score" ? Number(v) : v);
        }}
      >
        <option value="">{mn.register.choose}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else if (c.dataType === "longtext") {
    control = (
      <textarea
        id={id}
        className={cls}
        rows={3}
        value={typeof value === "string" ? value : ""}
        readOnly={readOnly}
        maxLength={4000}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  } else if (c.dataType === "number") {
    control = (
      <input
        id={id}
        type="number"
        className={cls}
        value={typeof value === "number" ? value : ""}
        readOnly={readOnly}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          onChange(Number.isFinite(n) ? n : null);
        }}
      />
    );
  } else if (c.dataType === "date") {
    control = (
      <input
        id={id}
        type="date"
        className={cls}
        value={typeof value === "string" ? value : ""}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value || null)}
      />
    );
  } else {
    control = (
      <input
        id={id}
        type="text"
        className={cls}
        value={typeof value === "string" ? value : ""}
        readOnly={readOnly}
        maxLength={c.section === "custom" ? 500 : 200}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="text-sm text-neutral-700">
          {text}
        </label>
        {help}
      </div>
      {control}
    </div>
  );
}
