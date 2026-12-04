"use client";

import { useImperativeHandle, useState, type Ref } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import { COLUMN_SECTIONS, type ColumnInput, type CycleDetail } from "@/lib/types";
import type { LookupView } from "../status-chip";
import { Notice, type SaveHandle } from "./ui";

type Column = CycleDetail["columns"][number];

const toInput = (c: Column): ColumnInput => ({
  key: c.key,
  label: c.label,
  dataType: c.dataType,
  isRequired: c.isRequired,
  isEnabled: c.isEnabled,
  options: c.dataType === "select" ? c.options : null,
  help: c.help,
});

function nextCustomKey(columns: Column[]): string {
  let n = 1;
  while (columns.some((c) => c.key === `custom_${n}`)) n++;
  return `custom_${n}`;
}

/**
 * The «Загвар · баганууд» card, as in the sketch: the template's columns grouped by section, each
 * shown or hidden with its checkbox and tagged Заавал (always shown), Автомат (computed) or
 * Сонголттой; below them the cycle's own text columns. Sent as one list by the page's «Хадгалах»;
 * editable only while draft.
 */
export function ColumnsEditor({
  cycle,
  sections,
  ref,
  onSaved,
  onDirtyChange,
}: {
  cycle: CycleDetail;
  sections: Record<string, LookupView>;
  ref: Ref<SaveHandle>;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const editable = cycle.status === "draft";
  const [columns, setColumnsState] = useState<Column[]>(cycle.columns);
  // The revision these columns were loaded from; the server refuses a save over newer changes.
  const [revision, setRevision] = useState(cycle.columnsRevision);
  const [newLabel, setNewLabel] = useState("");
  const t = mn.cycles.columns;

  function setColumns(next: Column[]) {
    setColumnsState(next);
    onDirtyChange(true);
  }

  function show(key: string, on: boolean) {
    setColumns(columns.map((c) => (c.key === key ? { ...c, isEnabled: on } : c)));
  }

  function addCustom() {
    const label = newLabel.trim();
    if (!label) return;
    setColumns([
      ...columns,
      {
        id: "",
        order: columns.length + 1,
        key: nextCustomKey(columns),
        label,
        section: "custom",
        dataType: "text",
        isRequired: false,
        isEnabled: true,
        isSystem: false,
        isLocked: false,
        options: null,
        help: null,
      },
    ]);
    setNewLabel("");
  }

  async function save() {
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycle.id}/columns`, {
      method: "PUT",
      body: { columns: columns.map(toInput), revision },
    });
    if (!res.ok) return { ok: false as const, error: res };
    setColumnsState(res.data.cycle.columns);
    setRevision(res.data.cycle.columnsRevision);
    onDirtyChange(false);
    onSaved(res.data.cycle);
    return { ok: true as const };
  }
  useImperativeHandle(ref, () => ({ valid: () => true, save }));

  const custom = columns.filter((c) => !c.isSystem);

  return (
    <div className="flex flex-col gap-3" data-testid="columns-editor">
      <div>
        <h2 className="sec-t mb-1">{t.title}</h2>
        <p className="text-xs leading-normal text-ink-3">{t.sub}</p>
      </div>
      {!editable && <Notice>{mn.cycles.frozen}</Notice>}
      <div>
        {COLUMN_SECTIONS.filter((s) => s !== "custom").map((section) => {
          const group = columns.filter((c) => c.isSystem && c.section === section);
          if (!group.length) return null;
          return (
            <div key={section} className="colgrp">
              <div className="colgrp-h">
                {sections[section]?.label ?? section}
                <span className="text-[11px] font-normal text-ink-3">
                  {group.filter((c) => c.isEnabled).length}/{group.length}
                </span>
              </div>
              {group.map((c) => (
                <label key={c.key} className="colrow" data-column={c.key}>
                  <input
                    type="checkbox"
                    aria-label={`${c.label}: ${t.show}`}
                    checked={c.isEnabled}
                    disabled={!editable || c.isLocked}
                    onChange={(e) => show(c.key, e.target.checked)}
                  />
                  <div>
                    <div className="cl">{c.label}</div>
                    {c.help && <div className="cd">{c.help}</div>}
                  </div>
                  {c.dataType === "computed" ? (
                    <span className="tag auto">{t.auto}</span>
                  ) : c.isLocked ? (
                    <span className="tag lock">{t.locked}</span>
                  ) : (
                    <span className="tag">{t.optional}</span>
                  )}
                </label>
              ))}
            </div>
          );
        })}
        <div className="colgrp">
          <div className="colgrp-h">{sections.custom?.label ?? "custom"}</div>
          {custom.map((c) => (
            <div key={c.key} className="colrow" data-column={c.key}>
              <span className="text-ink-3">+</span>
              <div className="cl">{c.label}</div>
              {editable ? (
                <button
                  type="button"
                  className="tag"
                  aria-label={`${c.label}: ${t.remove}`}
                  onClick={() => setColumns(columns.filter((x) => x.key !== c.key))}
                >
                  {t.remove}
                </button>
              ) : (
                <span className="tag">{t.dataTypes[c.dataType]}</span>
              )}
            </div>
          ))}
          {editable ? (
            <div className="colrow">
              <span className="text-ink-3">+</span>
              <input
                className="in"
                aria-label={t.newLabel}
                placeholder={t.newPlaceholder}
                maxLength={200}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustom();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={addCustom}
                disabled={!newLabel.trim()}
              >
                {t.add}
              </button>
            </div>
          ) : (
            custom.length === 0 && (
              <div className="colrow">
                <span />
                <span className="text-ink-3">{t.noCustom}</span>
                <span />
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
