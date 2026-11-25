"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import type { CycleStatus, InfoField } from "@/server/cycleRules";
import type { CycleDetail } from "@/server/cycles";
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
function editableFields(status: CycleStatus | "new"): readonly InfoField[] {
  if (status === "new" || status === "draft") {
    return ["year", "title", "startDate", "dueDate", "topMin", "note"];
  }
  return status === "open" ? ["dueDate", "note"] : [];
}

/**
 * The Үндсэн мэдээлэл form. In "create" mode it creates the draft and opens it; in "edit" mode it
 * sends only the fields that changed.
 */
export function CycleInfoForm({
  mode,
  initial,
  status = "draft",
  cycleId,
  onSaved,
  onDirtyChange,
}: {
  mode: "create" | "edit";
  initial: CycleInfo;
  status?: CycleStatus;
  cycleId?: string;
  onSaved?: (cycle: CycleDetail) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<Draft>(() => toDraft(initial));
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  // Next keeps a page it navigated away from mounted but hidden (and shows it again on Back).
  // Hiding runs effect cleanups, so a create that navigated away leaves an idle form behind
  // instead of one stuck on "saving".
  useEffect(() => () => setPending(false), []);
  const editable = editableFields(mode === "create" ? "new" : status);
  const changed = (Object.keys(draft) as InfoField[]).filter((k) => draft[k] !== saved[k]);

  function set(field: InfoField, value: string) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    setSavedAt(false);
    onDirtyChange?.((Object.keys(next) as InfoField[]).some((k) => next[k] !== saved[k]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    if (mode === "create") {
      const res = await api<{ id: string }>("/api/cycles", { method: "POST", body: toBody(draft) });
      if (res.ok) {
        // Next keeps this page mounted for Back: leave a blank form there, not the submitted one
        // (which could be created a second time). `pending` stays set until the page is hidden.
        setDraft(toDraft(initial));
        router.push(`/auditor/cycles/${res.data.id}`);
        return;
      }
      setError(res);
      setPending(false);
      return;
    }
    const body = toBody(draft);
    const patch = Object.fromEntries(changed.map((k) => [k, body[k]]));
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycleId}`, {
      method: "PATCH",
      body: patch,
    });
    setPending(false);
    if (!res.ok) {
      setError(res);
      return;
    }
    const next = toDraft(res.data.cycle);
    setSaved(next);
    setDraft(next);
    setSavedAt(true);
    onDirtyChange?.(false);
    onSaved?.(res.data.cycle);
  }

  const field = (name: InfoField) => ({
    name,
    value: draft[name],
    disabled: !editable.includes(name) || pending,
    onChange: (e: { target: { value: string } }) => set(name, e.target.value),
    className: inputClass,
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {mode === "edit" && status === "open" && <Notice>{mn.cycles.openEditable}</Notice>}
      {mode === "edit" && status === "closed" && <Notice>{mn.cycles.closedReadOnly}</Notice>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[8rem_1fr]">
        <label className="flex flex-col gap-1 text-sm">
          {mn.cycles.year}
          <input type="number" min={2000} max={2100} required {...field("year")} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {mn.cycles.titleField}
          <input type="text" maxLength={200} required {...field("title")} />
        </label>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          {mn.cycles.startDate}
          <input type="date" required {...field("startDate")} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {mn.cycles.dueDate}
          <input type="date" required min={draft.startDate} {...field("dueDate")} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {mn.cycles.topMin}
          <input type="number" min={0} max={100} required {...field("topMin")} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {mn.cycles.note}
        <textarea rows={3} maxLength={2000} {...field("note")} />
      </label>
      <ErrorBox error={error} />
      {editable.length > 0 && (
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className={primaryButton}
            disabled={pending || (mode === "edit" && changed.length === 0)}
          >
            {pending
              ? mn.common.saving
              : mode === "create"
                ? mn.cycles.createSubmit
                : mn.common.save}
          </button>
          {savedAt && (
            <span className="text-sm text-green-700" role="status">
              {mn.common.saved}
            </span>
          )}
        </div>
      )}
    </form>
  );
}
