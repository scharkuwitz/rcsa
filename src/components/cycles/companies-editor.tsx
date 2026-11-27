"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import type { CycleDetail } from "@/server/cycles";
import { StatusChip, type LookupView } from "../status-chip";
import { ErrorBox, Notice, primaryButton, secondaryButton } from "./ui";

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
  onSaved,
  onDirtyChange,
  onPendingChange,
}: {
  cycle: CycleDetail;
  companies: CompanyOption[];
  companyStatus: Record<string, LookupView>;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Told when a save starts and ends, so the wizard runs one save at a time. */
  onPendingChange: (pending: boolean) => void;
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
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  // A company that appears later (activated meanwhile) starts unselected.
  const selOf = (id: string) => sel[id] ?? false;
  const selectedCount = rows.filter((r) => selOf(r.id)).length;

  function setSel(next: Selection) {
    setSelState(next);
    setSaved(false);
    setDirty(true);
    onDirtyChange(true);
  }

  function setAll(included: boolean) {
    setSel(Object.fromEntries(rows.map((r) => [r.id, included])));
  }

  async function save() {
    setPending(true);
    onPendingChange(true);
    setError(null);
    const body = {
      revision,
      companyIds: rows.filter((r) => selOf(r.id)).map((r) => r.id),
    };
    const res = await api<{ cycle: CycleDetail }>(`/api/cycles/${cycle.id}/companies`, {
      method: "PUT",
      body,
    });
    setPending(false);
    onPendingChange(false);
    if (!res.ok) {
      setError(res);
      return;
    }
    setSelState(toSelection(res.data.cycle));
    setRevision(res.data.cycle.companiesRevision);
    setSaved(true);
    setDirty(false);
    onDirtyChange(false);
    onSaved(res.data.cycle);
  }

  return (
    <div className="flex flex-col gap-4">
      {cycle.status === "open" && <Notice>{mn.cycles.openEditable}</Notice>}
      {cycle.status === "closed" && <Notice>{mn.cycles.closedReadOnly}</Notice>}
      <div className="flex items-center gap-3 text-sm">
        <span data-testid="selected-count">
          {t.selected}: {selectedCount} / {rows.length}
        </span>
        {setEditable && (
          <>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setAll(true)}
              disabled={pending}
            >
              {t.selectAll}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setAll(false)}
              disabled={pending}
            >
              {t.selectNone}
            </button>
          </>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm" data-testid="companies-table">
          <thead className="bg-neutral-50 text-neutral-600">
            <tr>
              <th className="px-3 py-2">{t.include}</th>
              <th className="px-3 py-2">{t.company}</th>
              <th className="px-3 py-2">{mn.cycles.status}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const status = statusByCompany.get(r.id);
              return (
                <tr key={r.id} className="border-t border-neutral-100">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`${r.name}: ${t.include}`}
                      checked={selOf(r.id)}
                      disabled={!setEditable || pending}
                      onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })}
                    />
                  </td>
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {status && <StatusChip lookup={companyStatus[status]} code={status} />}
                      {cycle.status !== "draft" && registerByCompany.has(r.id) && (
                        <Link
                          href={`/auditor/cycles/${cycle.id}/companies/${registerByCompany.get(r.id)}`}
                          className="text-xs text-blue-800 hover:underline"
                          aria-label={`${r.name}: ${mn.register.viewRegister}`}
                        >
                          {mn.register.viewRegister}
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ErrorBox error={error} />
      {setEditable && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={primaryButton}
            onClick={save}
            disabled={pending || !dirty}
          >
            {pending ? mn.common.saving : mn.common.save}
          </button>
          {saved && (
            <span className="text-sm text-green-700" role="status">
              {mn.common.saved}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
