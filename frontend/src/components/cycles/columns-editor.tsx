"use client";

import { ArrowDown, ArrowUp, Lock, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import { CUSTOM_DATA_TYPES, type ColumnInput, type CycleDetail } from "@/lib/types";
import type { LookupView } from "../status-chip";
import { ErrorBox, Notice, inputClass, primaryButton, secondaryButton } from "./ui";

interface Row {
  key: string;
  label: string;
  section: string;
  dataType: string;
  isRequired: boolean;
  isEnabled: boolean;
  isSystem: boolean;
  isLocked: boolean;
  /** Select options as stored; sent back unchanged unless the auditor edits them. */
  options: { code: string; label: string }[] | null;
  /** Select options as typed: one label per line. */
  optionsText: string;
  optionsEdited: boolean;
  help: string;
}

const toRows = (cols: CycleDetail["columns"]): Row[] =>
  cols.map((c) => ({
    key: c.key,
    label: c.label,
    section: c.section,
    dataType: c.dataType,
    isRequired: c.isRequired,
    isEnabled: c.isEnabled,
    isSystem: c.isSystem,
    isLocked: c.isLocked,
    options: c.options,
    optionsText: (c.options ?? []).map((o) => o.label).join("\n"),
    optionsEdited: false,
    help: c.help ?? "",
  }));

/**
 * Stored options go back as they are. Edited ones are rebuilt from the text, one per line, with
 * positional codes (o1, o2, ...): a draft has no stored values that refer to them.
 */
function toInput(r: Row): ColumnInput {
  const options =
    r.dataType !== "select"
      ? null
      : !r.optionsEdited && r.options
        ? r.options
        : r.optionsText
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean)
            .map((label, i) => ({ code: `o${i + 1}`, label }));
  return {
    key: r.key,
    label: r.label,
    dataType: r.dataType,
    isRequired: r.isRequired,
    isEnabled: r.isEnabled,
    options,
    help: r.help || null,
  };
}

function nextCustomKey(rows: Row[]): string {
  let n = 1;
  while (rows.some((r) => r.key === `custom_${n}`)) n++;
  return `custom_${n}`;
}

/**
 * The Багана tab: toggle, require and reorder the system columns (locked ones stay as they are),
 * and add, edit or delete custom columns. Saved as one list; editable only while draft.
 */
export function ColumnsEditor({
  cycle,
  sections,
  onSaved,
  onDirtyChange,
  onPendingChange,
}: {
  cycle: CycleDetail;
  sections: Record<string, LookupView>;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Told when a save starts and ends, so the wizard runs one save at a time. */
  onPendingChange: (pending: boolean) => void;
}) {
  const editable = cycle.status === "draft";
  const [rows, setRowsState] = useState<Row[]>(() => toRows(cycle.columns));
  // The revision these rows were loaded from; the server refuses a save over newer changes.
  const [revision, setRevision] = useState(cycle.columnsRevision);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  // Controls are locked while a save is in flight, so no edit can be lost when its result lands.
  const canEdit = editable && !pending;
  const t = mn.cycles.columns;

  function setRows(next: Row[]) {
    setRowsState(next);
    setSaved(false);
    setDirty(true);
    onDirtyChange(true);
  }

  function update(i: number, patch: Partial<Row>) {
    setRows(
      rows.map((r, j) => {
        if (j !== i) return r;
        const n = { ...r, ...patch };
        if (!n.isEnabled) n.isRequired = false; // a hidden column cannot be required
        return n;
      }),
    );
  }

  function move(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  }

  function addCustom() {
    setRows([
      ...rows,
      {
        key: nextCustomKey(rows),
        label: "",
        section: "custom",
        dataType: "text",
        isRequired: false,
        isEnabled: true,
        isSystem: false,
        isLocked: false,
        options: null,
        optionsText: "",
        optionsEdited: true,
        help: "",
      },
    ]);
  }

  async function save() {
    setPending(true);
    onPendingChange(true);
    setError(null);
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycle.id}/columns`, {
      method: "PUT",
      body: { columns: rows.map(toInput), revision },
    });
    setPending(false);
    onPendingChange(false);
    if (!res.ok) {
      setError(res);
      return;
    }
    setRowsState(toRows(res.data.cycle.columns));
    setRevision(res.data.cycle.columnsRevision);
    setSaved(true);
    setDirty(false);
    onDirtyChange(false);
    onSaved(res.data.cycle);
  }

  return (
    <div className="flex flex-col gap-4">
      {!editable && <Notice>{mn.cycles.frozen}</Notice>}
      <div className="card overflow-x-auto">
        <table className="tbl" data-testid="columns-table">
          <thead>
            <tr>
              <th>{t.order}</th>
              <th>{t.label}</th>
              <th>{t.section}</th>
              <th>{t.dataType}</th>
              <th className="text-center">{t.enabled}</th>
              <th className="text-center">{t.required}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const computed = r.dataType === "computed";
              return (
                <tr
                  key={r.key}
                  className={`align-top ${r.isEnabled ? "" : "text-ink-3"}`}
                  data-column={r.key}
                >
                  <td className="whitespace-nowrap">
                    <span className="mr-1 inline-block w-5 text-right text-ink-3">{i + 1}</span>
                    <button
                      type="button"
                      aria-label={`${r.label || r.key}: ${mn.common.moveUp}`}
                      disabled={!canEdit || i === 0}
                      onClick={() => move(i, -1)}
                      className="rounded p-1 hover:bg-app disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${r.label || r.key}: ${mn.common.moveDown}`}
                      disabled={!canEdit || i === rows.length - 1}
                      onClick={() => move(i, 1)}
                      className="rounded p-1 hover:bg-app disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </td>
                  <td>
                    {r.isSystem ? (
                      <span className="inline-flex items-center gap-1" title={r.help || undefined}>
                        {r.label}
                        {r.isLocked && (
                          <Lock aria-label={t.locked} className="h-3.5 w-3.5 text-ink-3" />
                        )}
                      </span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        <input
                          aria-label={`${t.label} (${r.key})`}
                          value={r.label}
                          maxLength={200}
                          disabled={!canEdit}
                          onChange={(e) => update(i, { label: e.target.value })}
                          className={inputClass}
                        />
                        {r.dataType === "select" && (
                          <label className="flex flex-col gap-1 text-xs text-ink-2">
                            {t.options} ({t.optionsHint})
                            <textarea
                              rows={3}
                              value={r.optionsText}
                              disabled={!canEdit}
                              onChange={(e) =>
                                update(i, { optionsText: e.target.value, optionsEdited: true })
                              }
                              className={inputClass}
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="text-ink-2">{sections[r.section]?.label ?? r.section}</td>
                  <td>
                    {r.isSystem ? (
                      <span className="text-ink-2">
                        {computed
                          ? t.computed
                          : t.dataTypes[r.dataType as keyof typeof t.dataTypes]}
                      </span>
                    ) : (
                      <select
                        aria-label={`${t.dataType} (${r.key})`}
                        value={r.dataType}
                        disabled={!canEdit}
                        onChange={(e) => update(i, { dataType: e.target.value })}
                        className={inputClass}
                      >
                        {CUSTOM_DATA_TYPES.map((d) => (
                          <option key={d} value={d}>
                            {t.dataTypes[d]}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      aria-label={`${r.label || r.key}: ${t.enabled}`}
                      checked={r.isEnabled}
                      disabled={!canEdit || r.isLocked}
                      onChange={(e) => update(i, { isEnabled: e.target.checked })}
                    />
                  </td>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      aria-label={`${r.label || r.key}: ${t.required}`}
                      checked={r.isRequired}
                      disabled={!canEdit || r.isLocked || computed || !r.isEnabled}
                      onChange={(e) => update(i, { isRequired: e.target.checked })}
                    />
                  </td>
                  <td>
                    {!r.isSystem && editable && (
                      <button
                        type="button"
                        aria-label={`${r.label || r.key}: ${mn.common.delete}`}
                        disabled={pending}
                        onClick={() => setRows(rows.filter((_, j) => j !== i))}
                        className="rounded p-1 text-bad hover:bg-bad-soft"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ErrorBox error={error} />
      {editable && (
        <div className="flex items-center gap-3">
          <button type="button" className={secondaryButton} onClick={addCustom} disabled={pending}>
            + {t.addCustom}
          </button>
          <button
            type="button"
            className={primaryButton}
            onClick={save}
            disabled={pending || !dirty}
          >
            {pending ? mn.common.saving : mn.common.save}
          </button>
          {saved && (
            <span className="text-[12.5px] font-medium text-ok" role="status">
              {mn.common.saved}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
