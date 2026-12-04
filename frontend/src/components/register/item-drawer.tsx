"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { mn } from "@/lib/i18n/mn";
import type { ColumnSpec, RefData, RegisterItem } from "@/lib/types";
import {
  ACCEPT_CODE,
  PLAN_COLUMNS,
  SYSTEM_FIELDS,
  missingColumns,
  needsPlan,
  valueOf,
} from "@/lib/register";
import type { LookupView } from "../status-chip";
import { dangerButton, primaryButton, secondaryButton } from "../cycles/ui";
import type { ItemChange } from "./item-change";
import { GradeChip } from "./grade";
import { NumberedList } from "./numbered-list";

/** The change that sets a column to a value (custom columns go into customValues). */
function changeFor(key: string, value: unknown): ItemChange {
  const field = SYSTEM_FIELDS[key];
  return field ? { [field]: value } : { customValues: { [key]: value } };
}

/** Level, rank and grade for a likelihood × impact pair, from the cycle's matrix. */
function score(ref: RefData, likelihood: number | null, impact: number | null) {
  if (likelihood == null || impact == null) return null;
  const cell = ref.matrixCells.find((c) => c.likelihood === likelihood && c.impact === impact);
  return cell ? { level: likelihood * impact, rank: cell.rank, grade: cell.gradeCode } : null;
}

// Full-width fields, as in the sketch; the rest share a row.
const WIDE = new Set([
  "risk",
  "cause",
  "description",
  "scope",
  "consequence",
  "current_control",
  "need_action",
  "response_type_id",
  "action",
  "is_top",
]);
const LISTS: Record<string, "control" | "action"> = {
  current_control: "control",
  action: "action",
};

/**
 * Side panel with one risk, laid out as the sketch's form: the definition fields, 1–5 pickers for
 * likelihood and impact with the live level and grade, the response plan (numbered lists for current
 * and planned measures), monitoring and custom fields. `item` is the saved item with the unsaved
 * draft applied; every edit goes to `onChange` and nothing is stored until «Хадгалах» (or
 * «+ Шинэ эрсдэл», which saves and opens a blank one). Mount one per item (`key`).
 */
export function ItemDrawer({
  item,
  columns,
  refData: ref,
  sections,
  subtitle,
  topMin,
  readOnly,
  saveLabel,
  busy,
  problem,
  onChange,
  onClose,
  onSave,
  onSaveNew,
  onDelete,
}: {
  item: RegisterItem;
  columns: ColumnSpec[];
  refData: RefData;
  sections: Record<string, LookupView>;
  subtitle: string;
  topMin: number;
  readOnly: boolean;
  saveLabel: React.ReactNode;
  /** A request is running: the buttons wait. */
  busy: boolean;
  /** A failed save or a conflict, repeated here because the drawer may cover the page's banners. */
  problem: { message: string; details: string[]; reload: boolean } | null;
  onChange: (change: ItemChange) => void;
  onClose: () => void;
  onSave: () => void;
  onSaveNew: () => void;
  onDelete: () => void;
}) {
  // As in the sketch, «шаардлагатай эсэх» follows the grade until the risk manager picks it.
  const [needTouched, setNeedTouched] = useState(item.needAction !== null);
  const scored = score(ref, item.likelihood, item.impact);
  const grade = scored?.grade ?? null;
  const plan = needsPlan(grade);
  const missing = new Set(missingColumns({ ...item, grade }, columns).map((c) => c.key));
  const shown = (key: string) => columns.find((c) => c.key === key);
  const f = mn.register.form;

  function pick(kind: "likelihood" | "impact", n: number) {
    const next = { likelihood: item.likelihood, impact: item.impact, [kind]: n };
    const change: ItemChange = { [kind]: n };
    const s = score(ref, next.likelihood, next.impact);
    if (s && !needTouched && shown("need_action"))
      change.needAction = s.grade === "L" ? "no" : "yes";
    onChange(change);
  }

  function field(c: ColumnSpec) {
    const id = `field-${c.key}`;
    const value = valueOf(item, c.key);
    const required = c.isRequired || (plan && PLAN_COLUMNS.includes(c.key));
    const err = missing.has(c.key) && !readOnly ? " err" : "";
    const set = (v: unknown) => onChange(changeFor(c.key, v));
    let hint: React.ReactNode = null;
    let control: React.ReactNode;

    if (c.key === "is_top") {
      return (
        <label
          key={c.key}
          className="fld wide flex-row! items-center gap-2.5! rounded-[9px] border border-line px-3 py-2.5"
        >
          <input
            id={id}
            type="checkbox"
            className="h-[17px] w-[17px] accent-[#d0a21a]"
            checked={item.isTop}
            disabled={readOnly}
            onChange={(e) => set(e.target.checked)}
            aria-label={c.label}
          />
          <span aria-hidden className="text-[#d0a21a]">
            ★
          </span>
          <span className="text-[12.5px] font-semibold">{f.top}</span>
          <span className="text-[11.5px] text-ink-3">{f.topMin(topMin)}</span>
        </label>
      );
    }

    if (LISTS[c.key]) {
      const kind = LISTS[c.key];
      control = (
        <NumberedList
          id={id}
          label={c.label}
          value={typeof value === "string" ? value : ""}
          placeholder={kind === "control" ? f.controlPlaceholder : f.actionPlaceholder}
          addLabel={kind === "control" ? f.controlAdd : f.actionAdd}
          readOnly={readOnly}
          invalid={!!err}
          onChange={set}
        />
      );
    } else if (c.dataType === "ref" || c.dataType === "select") {
      const options =
        c.key === "type_id"
          ? ref.riskTypes.map((t) => ({ value: t.id, label: t.label }))
          : c.key === "response_type_id"
            ? ref.responseTypes.map((t) => ({ value: t.id, label: t.label }))
            : c.key === "target_grade"
              ? ref.grades.map((g) => ({ value: g.code, label: `${g.code} · ${g.label}` }))
              : (c.options ?? []).map((o) => ({ value: o.code, label: o.label }));
      control = (
        <select
          id={id}
          className={`in${err}`}
          value={value == null ? "" : String(value)}
          disabled={readOnly}
          onChange={(e) => {
            if (c.key === "need_action") setNeedTouched(true);
            set(e.target.value === "" ? null : e.target.value);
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
      if (c.key === "type_id") {
        hint = ref.riskTypes.find((t) => t.id === item.typeId)?.description || f.typeHint;
      } else if (c.key === "response_type_id") {
        const r = ref.responseTypes.find((t) => t.id === item.responseTypeId);
        const warn = !!r && r.code === ACCEPT_CODE && plan;
        hint = (
          <span className={warn ? "text-warn" : undefined}>
            {r?.description || f.responseHint}
            {warn && f.acceptWarning(grade ?? "")}
          </span>
        );
      } else if (c.key === "need_action" || c.key === "target_grade") {
        hint = c.help;
      }
    } else if (c.dataType === "longtext") {
      const placeholder =
        c.key === "risk"
          ? f.riskPlaceholder
          : c.key === "cause"
            ? f.causePlaceholder
            : c.key === "consequence"
              ? f.consequencePlaceholder
              : undefined;
      control = (
        <textarea
          id={id}
          className={`in${err}`}
          rows={3}
          placeholder={placeholder}
          value={typeof value === "string" ? value : ""}
          readOnly={readOnly}
          maxLength={4000}
          onChange={(e) => set(e.target.value)}
        />
      );
      if (c.key === "risk") hint = f.riskHint;
    } else if (c.dataType === "boolean") {
      control = (
        <input
          id={id}
          type="checkbox"
          className="h-4 w-4 self-start"
          checked={value === true}
          disabled={readOnly}
          onChange={(e) => set(e.target.checked)}
        />
      );
    } else if (c.dataType === "number") {
      control = (
        <input
          id={id}
          type="number"
          className={`in${err}`}
          value={typeof value === "number" ? value : ""}
          readOnly={readOnly}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            set(Number.isFinite(n) ? n : null);
          }}
        />
      );
    } else if (c.dataType === "date") {
      control = (
        <input
          id={id}
          type="date"
          className={`in${err}`}
          value={typeof value === "string" ? value : ""}
          readOnly={readOnly}
          onChange={(e) => set(e.target.value || null)}
        />
      );
    } else {
      control = (
        <input
          id={id}
          type="text"
          className={`in${err}`}
          value={typeof value === "string" ? value : ""}
          readOnly={readOnly}
          maxLength={c.section === "custom" ? 500 : 200}
          onChange={(e) => set(e.target.value)}
        />
      );
      if (c.key === "owner") hint = f.ownerHint;
    }

    return (
      <div
        key={c.key}
        className={`fld ${WIDE.has(c.key) || c.dataType === "longtext" ? "wide" : ""}`}
      >
        <label htmlFor={id} title={c.help ?? undefined}>
          {c.label}
          {required && (
            <span aria-hidden className="req">
              {" "}
              *
            </span>
          )}
        </label>
        {control}
        {hint && <div className="hint">{hint}</div>}
      </div>
    );
  }

  const g = grade ? ref.grades.find((x) => x.code === grade) : null;
  const evalBox = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-4">
        {(["likelihood", "impact"] as const).map((kind) => {
          const c = shown(kind);
          if (!c) return null;
          const scale = ref.scales
            .filter((s) => s.kind === (kind === "likelihood" ? "probability" : "impact"))
            .sort((a, b) => a.score - b.score);
          const value = item[kind];
          const picked = scale.find((s) => s.score === value);
          return (
            <div key={kind} className="fld">
              <span className="fl" id={`label-${kind}`}>
                {c.label}
                <span aria-hidden className="req">
                  {" "}
                  *
                </span>
              </span>
              <div
                role="group"
                aria-labelledby={`label-${kind}`}
                className={`pi${missing.has(kind) && !readOnly ? " err" : ""}`}
              >
                {scale.map((s) => (
                  <button
                    key={s.score}
                    type="button"
                    aria-pressed={value === s.score}
                    aria-label={`${c.label} ${s.score}: ${s.label}`}
                    title={`${s.frequency ? `${s.frequency} · ` : ""}${s.description}`}
                    disabled={readOnly}
                    onClick={() => pick(kind, s.score)}
                  >
                    <b>{s.score}</b>
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
              <div className="pi-d" data-testid={`pick-${kind}`}>
                {picked ? (
                  <>
                    {picked.frequency && (
                      <b className="text-ink-2">
                        {f.frequency}: {picked.frequency}.{" "}
                      </b>
                    )}
                    {picked.description}
                  </>
                ) : (
                  f.pick
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="res">
        {scored && g ? (
          <>
            <div>
              <div className="lbl2">{f.level}</div>
              <div className="big" data-testid="computed-level">
                {scored.level}
              </div>
            </div>
            <div>
              <div className="lbl2">{f.grade}</div>
              <div className="mt-1" data-testid="computed-grade">
                <GradeChip refData={ref} grade={scored.grade} rank={scored.rank} />
              </div>
            </div>
            <div className="min-w-[180px] flex-1 text-xs text-ink-2">
              <b>{g.label}</b>
              <br />
              {g.description}
              <br />
              <span className={`font-semibold ${plan ? "text-bad" : "text-ok"}`}>
                {plan ? f.planRequired : f.acceptable}
              </span>
            </div>
          </>
        ) : (
          <span className="text-xs text-ink-3">{f.noScore}</span>
        )}
      </div>
    </div>
  );

  const section = (key: string, body: React.ReactNode) => (
    <section key={key} className="flex flex-col gap-3">
      <h3 className="dsec-h">{sections[key]?.label ?? key}</h3>
      {body}
    </section>
  );
  const inSection = (s: string) => columns.filter((c) => c.section === s && c.isEnabled);
  // The sketch lists the type before the department.
  const definition = inSection("definition").sort(
    (a, b) => Number(b.key === "type_id") - Number(a.key === "type_id"),
  );

  return (
    <aside
      className="drawer fixed inset-y-0 right-0 z-20 flex w-full max-w-xl flex-col border-l border-line bg-card shadow-[-10px_0_40px_rgb(20_26_60/0.18)]"
      aria-label={mn.register.item(item.seq)}
      data-testid="item-drawer"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <div className="text-[11.5px] text-ink-3">{subtitle}</div>
          <h2 className="text-[15px] font-bold">{mn.register.item(item.seq)}</h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-ink-3" role="status">
            {saveLabel}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={mn.register.closeDrawer}
            className="icon-btn"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
      </div>
      {/* Disabled while a request runs: an edit made then would be lost when the save clears the draft. */}
      <fieldset
        disabled={busy}
        className="m-0 flex min-w-0 flex-1 flex-col gap-6 overflow-y-auto border-0 px-5 py-[18px]"
      >
        {problem && (
          <div role="alert" className="note note-warn flex flex-col gap-2">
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
        {definition.length > 0 &&
          section("definition", <div className="fg">{definition.map(field)}</div>)}
        {(shown("likelihood") || shown("impact")) && section("assessment", evalBox)}
        {(["response", "monitoring", "custom"] as const).map((s) => {
          const cols = inSection(s);
          return cols.length ? section(s, <div className="fg">{cols.map(field)}</div>) : null;
        })}
      </fieldset>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <button type="button" className={primaryButton} onClick={onSave} disabled={busy}>
            {mn.register.save}
          </button>
          <button type="button" className={secondaryButton} onClick={onSaveNew} disabled={busy}>
            + {mn.register.newRisk}
          </button>
          <button
            type="button"
            className={`${dangerButton} ml-auto`}
            onClick={onDelete}
            disabled={busy}
          >
            {mn.register.deleteItem}
          </button>
        </div>
      )}
    </aside>
  );
}
