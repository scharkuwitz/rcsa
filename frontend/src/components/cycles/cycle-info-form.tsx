"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import type { CycleDetail, CycleStatus, InfoField } from "@/lib/types";
import { Notice, inputClass, type SaveHandle } from "./ui";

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

/** The Үндсэн мэдээлэл card of a cycle: the page's «Хадгалах» sends only the fields that changed. */
export function CycleInfoForm({
  initial,
  status,
  cycleId,
  revision: initialRevision,
  ref,
  onSaved,
  onDirtyChange,
}: {
  initial: CycleInfo;
  /** The info revision `initial` was loaded at; a save over newer edits is a 409. */
  revision: string;
  status: CycleStatus;
  cycleId: string;
  ref: Ref<SaveHandle>;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [saved, setSaved] = useState<Draft>(() => toDraft(initial));
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [revision, setRevision] = useState(initialRevision);
  const formRef = useRef<HTMLFormElement>(null);
  const editable = editableFields(status);
  const changed = (Object.keys(draft) as InfoField[]).filter((k) => draft[k] !== saved[k]);

  function set(field: InfoField, value: string) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    onDirtyChange((Object.keys(next) as InfoField[]).some((k) => next[k] !== saved[k]));
  }

  async function save() {
    const body = toBody(draft);
    const patch = { ...Object.fromEntries(changed.map((k) => [k, body[k]])), revision };
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycleId}`, {
      method: "PATCH",
      body: patch,
    });
    if (!res.ok) return { ok: false as const, error: res };
    const next = toDraft(res.data.cycle);
    setRevision(res.data.cycle.infoRevision);
    setSaved(next);
    setDraft(next);
    onDirtyChange(false);
    onSaved(res.data.cycle);
    return { ok: true as const };
  }
  // The browser's own checks (required, min/max, dates) run before anything is sent.
  useImperativeHandle(ref, () => ({
    valid: () => formRef.current?.reportValidity() ?? true,
    save,
  }));

  const field = (name: InfoField) => ({
    name,
    value: draft[name],
    disabled: !editable.includes(name),
    onChange: (e: { target: { value: string } }) => set(name, e.target.value),
    className: inputClass,
  });

  return (
    <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-4">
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
    </form>
  );
}
