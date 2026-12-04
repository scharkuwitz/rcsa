"use client";

import Link from "next/link";
import { useImperativeHandle, useState, type Ref } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import type { CycleDetail } from "@/lib/types";
import { StatusChip, type LookupView } from "../status-chip";
import { Notice, secondaryButton, type SaveHandle } from "./ui";

export interface CompanyOption {
  id: string;
  name: string;
}
/** Included or not, by company id. */
type Selection = Record<string, boolean>;

function toSelection(cycle: CycleDetail): Selection {
  return Object.fromEntries(cycle.companies.map((cc) => [cc.companyId, true]));
}

/** The Компаниуд tab: which companies take part. Only a draft's set may change. */
export function CompaniesEditor({
  cycle,
  companies,
  companyStatus,
  ref,
  onSaved,
  onDirtyChange,
}: {
  cycle: CycleDetail;
  companies: CompanyOption[];
  companyStatus: Record<string, LookupView>;
  ref: Ref<SaveHandle>;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const setEditable = cycle.status === "draft";
  const t = mn.cycles.companiesTab;
  // Active companies plus any company of this cycle that has since been deactivated.
  const rows: CompanyOption[] = [
    ...companies,
    ...cycle.companies
      .filter((cc) => !companies.some((c) => c.id === cc.companyId))
      .map((cc) => ({ id: cc.companyId, name: cc.companyName })),
  ];
  const statusByCompany = new Map(cycle.companies.map((cc) => [cc.companyId, cc.status]));
  const registerByCompany = new Map(cycle.companies.map((cc) => [cc.companyId, cc.id]));
  const [sel, setSelState] = useState<Selection>(() => toSelection(cycle));
  // The revision this selection was loaded from; the server refuses a save over newer changes.
  const [revision, setRevision] = useState(cycle.companiesRevision);
  // A company that appears later (activated meanwhile) starts unselected.
  const selOf = (id: string) => sel[id] ?? false;
  const selectedCount = rows.filter((r) => selOf(r.id)).length;

  function setSel(next: Selection) {
    setSelState(next);
    onDirtyChange(true);
  }

  function setAll(included: boolean) {
    setSel(Object.fromEntries(rows.map((r) => [r.id, included])));
  }

  async function save() {
    const body = {
      revision,
      companyIds: rows.filter((r) => selOf(r.id)).map((r) => r.id),
    };
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycle.id}/companies`, {
      method: "PUT",
      body,
    });
    if (!res.ok) return { ok: false as const, error: res };
    setSelState(toSelection(res.data.cycle));
    setRevision(res.data.cycle.companiesRevision);
    onDirtyChange(false);
    onSaved(res.data.cycle);
    return { ok: true as const };
  }
  useImperativeHandle(ref, () => ({ valid: () => true, save }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="sec-t" data-testid="selected-count">
          {t.title(selectedCount)}
        </h2>
        {setEditable && (
          <div className="flex gap-1.5">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setAll(true)}
            >
              {t.selectAll}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setAll(false)}
            >
              {t.selectNone}
            </button>
          </div>
        )}
      </div>
      {cycle.status === "open" && <Notice>{mn.cycles.openEditable}</Notice>}
      {cycle.status === "closed" && <Notice>{mn.cycles.closedReadOnly}</Notice>}
      <div className="colgrp" data-testid="companies-list">
        {rows.map((r) => {
          const status = statusByCompany.get(r.id);
          const register = registerByCompany.get(r.id);
          return (
            <label key={r.id} className="colrow">
              <input
                type="checkbox"
                aria-label={`${r.name}: ${t.include}`}
                checked={selOf(r.id)}
                disabled={!setEditable}
                onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })}
              />
              <div className="cl">{r.name}</div>
              {cycle.status !== "draft" && status ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <StatusChip lookup={companyStatus[status]} code={status} />
                  {register && (
                    <Link
                      href={`/auditor/cycles/${cycle.id}/companies/${register}`}
                      className="text-xs font-medium text-pri hover:underline"
                      aria-label={`${r.name}: ${mn.register.viewRegister}`}
                    >
                      {mn.register.viewRegister}
                    </Link>
                  )}
                </div>
              ) : (
                <span />
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
