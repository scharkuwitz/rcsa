"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import type { CycleDetail } from "@/server/cycles";
import { StatusChip, type LookupView } from "../status-chip";
import { ErrorBox, Notice, inputClass, primaryButton, secondaryButton } from "./ui";

export interface CompanyOption {
  id: string;
  name: string;
}
export interface AuditorOption {
  id: string;
  fullName: string;
}

type Selection = Record<string, { included: boolean; auditorId: string | null }>;

function toSelection(cycle: CycleDetail, companies: CompanyOption[]): Selection {
  const sel: Selection = {};
  for (const c of companies) sel[c.id] = { included: false, auditorId: null };
  for (const cc of cycle.companies) sel[cc.companyId] = { included: true, auditorId: cc.auditorId };
  return sel;
}

/**
 * The Компаниуд tab: which companies take part and who audits each. While draft both may change;
 * once open only the auditors; once closed nothing.
 */
export function CompaniesEditor({
  cycle,
  companies,
  auditors,
  companyStatus,
  onSaved,
  onDirtyChange,
  onPendingChange,
}: {
  cycle: CycleDetail;
  companies: CompanyOption[];
  auditors: AuditorOption[];
  companyStatus: Record<string, LookupView>;
  onSaved: (cycle: CycleDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Told when a save starts and ends, so the wizard runs one save at a time. */
  onPendingChange: (pending: boolean) => void;
}) {
  const setEditable = cycle.status === "draft";
  const auditorEditable = cycle.status !== "closed";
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
  // An assigned auditor who is not among the choices (deactivated, or added after this page was
  // loaded) is still shown by name, so the assignment never looks empty.
  const optionIds = new Set(auditors.map((a) => a.id));
  const assigned = new Map(
    cycle.companies
      .filter((cc) => cc.auditorId && !optionIds.has(cc.auditorId))
      .map((cc) => [
        cc.auditorId!,
        cc.auditorActive ? (cc.auditorName ?? cc.auditorId!) : `${cc.auditorName} (${t.inactive})`,
      ]),
  );
  const [sel, setSelState] = useState<Selection>(() => toSelection(cycle, rows));
  // The revision this selection was loaded from; the server refuses a save over newer changes.
  const [revision, setRevision] = useState(cycle.companiesRevision);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  // A company that appears later (activated meanwhile) starts unselected.
  const selOf = (id: string) => sel[id] ?? { included: false, auditorId: null };
  const selectedCount = rows.filter((r) => selOf(r.id).included).length;

  function setSel(next: Selection) {
    setSelState(next);
    setSaved(false);
    setDirty(true);
    onDirtyChange(true);
  }

  function patch(id: string, p: Partial<Selection[string]>) {
    setSel({ ...sel, [id]: { ...selOf(id), ...p } });
  }

  function setAll(included: boolean) {
    setSel(Object.fromEntries(rows.map((r) => [r.id, { ...selOf(r.id), included }])));
  }

  async function save() {
    setPending(true);
    onPendingChange(true);
    setError(null);
    const body = {
      revision,
      companies: rows
        .filter((r) => selOf(r.id).included)
        .map((r) => ({ companyId: r.id, auditorId: selOf(r.id).auditorId })),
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
    setSelState(toSelection(res.data.cycle, rows));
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
              <th className="px-3 py-2">{t.auditor}</th>
              <th className="px-3 py-2">{mn.cycles.status}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const s = selOf(r.id);
              const status = statusByCompany.get(r.id);
              return (
                <tr key={r.id} className="border-t border-neutral-100">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`${r.name}: ${t.include}`}
                      checked={s.included}
                      disabled={!setEditable || pending}
                      onChange={(e) => patch(r.id, { included: e.target.checked })}
                    />
                  </td>
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`${r.name}: ${t.auditor}`}
                      value={s.auditorId ?? ""}
                      disabled={!auditorEditable || !s.included || pending}
                      onChange={(e) => patch(r.id, { auditorId: e.target.value || null })}
                      className={inputClass}
                    >
                      <option value="">{t.noAuditor}</option>
                      {auditors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.fullName}
                        </option>
                      ))}
                      {s.auditorId && assigned.has(s.auditorId) && (
                        <option value={s.auditorId}>{assigned.get(s.auditorId)}</option>
                      )}
                    </select>
                  </td>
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
      {auditorEditable && (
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
