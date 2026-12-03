"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import { useHydrated } from "@/lib/use-hydrated";
import type { CycleDetail, CycleStatus, InfoField } from "@/lib/types";
import { ErrorBox, Notice, inputClass, primaryButton } from "./ui";

export interface CycleInfo {
  year: number;
  title: string;
  startDate: string;
  dueDate: string;
  topMin: number;
  note: string | null;
}

type Draft = Record<InfoField, string>;

const toDraft = (i: CycleInfo): Draft => ({
  year: String(i.year),
  title: i.title,
  startDate: i.startDate,
  dueDate: i.dueDate,
  topMin: String(i.topMin),
  note: i.note ?? "",
});

function toBody(d: Draft): CycleInfo {
  return {
    year: Number(d.year),
    title: d.title,
    startDate: d.startDate,
    dueDate: d.dueDate,
    topMin: Number(d.topMin),
    note: d.note,
  };
}

/** Fields the auditor may change in each status (mirrors assertInfoEditable on the server). */
function editableFields(status: CycleStatus): readonly InfoField[] {
  if (status === "draft") return ["year", "title", "startDate", "dueDate", "topMin", "note"];
  return status === "open" ? ["dueDate", "note"] : [];
}

/** The Үндсэн мэдээлэл card of a cycle: sends only the fields that changed. */
export function CycleInfoForm({
  initial,
  status,
  cycleId,
  revision: initialRevision,
  onSaved,
  onDirtyChange,
  onPendingChange,
}: {
  initial: CycleInfo;
  /** The info revision `initial` was loaded at; a save over newer edits is a 409. */
  revision: string;
  status: CycleStatus;
  cycleId: string;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Told when a save starts and ends, so the page runs one save at a time. */
  onPendingChange: (pending: boolean) => void;
}) {
  const [saved, setSaved] = useState<Draft>(() => toDraft(initial));
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [revision, setRevision] = useState(initialRevision);
  // The submit handler only exists after hydration; until then a click would be a native submit.
  const hydrated = useHydrated();
  const editable = editableFields(status);
  const changed = (Object.keys(draft) as InfoField[]).filter((k) => draft[k] !== saved[k]);

  function set(field: InfoField, value: string) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    setSavedAt(false);
    onDirtyChange((Object.keys(next) as InfoField[]).some((k) => next[k] !== saved[k]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const body = toBody(draft);
    const patch = { ...Object.fromEntries(changed.map((k) => [k, body[k]])), revision };
    onPendingChange(true);
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycleId}`, {
      method: "PATCH",
      body: patch,
    });
    setPending(false);
    onPendingChange(false);
    if (!res.ok) {
      setError(res);
      return;
    }
    const next = toDraft(res.data.cycle);
    setRevision(res.data.cycle.infoRevision);
    setSaved(next);
    setDraft(next);
    setSavedAt(true);
    onDirtyChange(false);
    onSaved(res.data.cycle);
  }

  const field = (name: InfoField) => ({
    name,
    value: draft[name],
    disabled: !editable.includes(name) || pending,
    onChange: (e: { target: { value: string } }) => set(name, e.target.value),
    className: inputClass,
  });

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      {status === "open" && <Notice>{mn.cycles.openEditable}</Notice>}
      {status === "closed" && <Notice>{mn.cycles.closedReadOnly}</Notice>}
      <div className="fg">
        <label className="fld wide">
          <span className="fl">
            {mn.cycles.titleField}{" "}
            <span aria-hidden className="req">
              *
            </span>
          </span>
          <input type="text" maxLength={200} required {...field("title")} />
        </label>
        <label className="fld">
          <span className="fl">{mn.cycles.year}</span>
          <input type="number" min={2000} max={2100} required {...field("year")} />
        </label>
        <label className="fld">
          <span className="fl">{mn.cycles.topMin}</span>
          <input type="number" min={0} max={100} required {...field("topMin")} />
        </label>
        <label className="fld">
          <span className="fl">
            {mn.cycles.startDate}{" "}
            <span aria-hidden className="req">
              *
            </span>
          </span>
          <input type="date" required {...field("startDate")} />
        </label>
        <label className="fld">
          <span className="fl">
            {mn.cycles.dueDate}{" "}
            <span aria-hidden className="req">
              *
            </span>
          </span>
          <input type="date" required min={draft.startDate} {...field("dueDate")} />
        </label>
        <label className="fld wide">
          <span className="fl">{mn.cycles.note}</span>
          <textarea rows={3} maxLength={2000} {...field("note")} />
        </label>
      </div>
      <ErrorBox error={error} />
      {editable.length > 0 && (
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className={primaryButton}
            disabled={!hydrated || pending || changed.length === 0}
          >
            {pending ? mn.common.saving : mn.common.save}
          </button>
          {savedAt && (
            <span className="text-[12.5px] font-medium text-ok" role="status">
              {mn.common.saved}
            </span>
          )}
        </div>
      )}
    </form>
  );
}
