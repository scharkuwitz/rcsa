"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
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
  revision: initialRevision = "",
  onSaved,
  onDirtyChange,
  onPendingChange,
}: {
  mode: "create" | "edit";
  initial: CycleInfo;
  /** Edit mode: the info revision `initial` was loaded at; a save over newer edits is a 409. */
  revision?: string;
  status?: CycleStatus;
  cycleId?: string;
  onSaved?: (cycle: CycleDetail) => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Edit mode: told when a save starts and ends, so the wizard runs one save at a time. */
  onPendingChange?: (pending: boolean) => void;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<Draft>(() => toDraft(initial));
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [revision, setRevision] = useState(initialRevision);
  // The submit handler only exists after hydration; until then a click would be a native submit.
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  // Next keeps a page it navigated away from mounted but hidden (and shows it again on Back);
  // hiding runs effect cleanups. After a create that finished and navigated away, the hidden form
  // is unlocked for a later visit; a create still in flight keeps it locked until it settles.
  const visible = useRef(false);
  const createdAndLeft = useRef(false);
  useEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      if (createdAndLeft.current) {
        createdAndLeft.current = false;
        setPending(false);
      }
    };
  }, []);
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
        // Leave a blank form behind for Back, not the submitted one (it could be created twice).
        setDraft(toDraft(initial));
        if (visible.current) {
          createdAndLeft.current = true; // unlocked once this page is hidden
          router.push(`/auditor/cycles/${res.data.id}`);
        } else {
          setPending(false); // the auditor already left: do not pull them to the new cycle
        }
        return;
      }
      setError(res);
      setPending(false);
      return;
    }
    const body = toBody(draft);
    const patch = { ...Object.fromEntries(changed.map((k) => [k, body[k]])), revision };
    onPendingChange?.(true);
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycleId}`, {
      method: "PATCH",
      body: patch,
    });
    setPending(false);
    onPendingChange?.(false);
    if (!res.ok) {
      setError(res);
      return;
    }
    const next = toDraft(res.data.cycle);
    setRevision(res.data.cycle.infoRevision);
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
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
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
            disabled={!hydrated || pending || (mode === "edit" && changed.length === 0)}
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
