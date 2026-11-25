"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import type { CycleDetail } from "@/server/cycles";
import { StatusChip, type LookupView } from "../status-chip";
import { CompaniesEditor, type AuditorOption, type CompanyOption } from "./companies-editor";
import { ColumnsEditor } from "./columns-editor";
import { CycleInfoForm } from "./cycle-info-form";
import { ConfirmDialog, ErrorBox, dangerButton, primaryButton, secondaryButton } from "./ui";

const TABS = ["info", "columns", "companies"] as const;
type Tab = (typeof TABS)[number];
type Action = "publish" | "close" | "delete";

/**
 * Cycle setup: the three tabs (Үндсэн мэдээлэл, Багана, Компаниуд) and the lifecycle actions.
 * Each tab saves on its own; publishing waits until no tab has unsaved changes.
 */
export function CycleWizard({
  initial,
  companies,
  auditors,
  cycleStatus,
  companyStatus,
  sections,
}: {
  initial: CycleDetail;
  companies: CompanyOption[];
  auditors: AuditorOption[];
  cycleStatus: Record<string, LookupView>;
  companyStatus: Record<string, LookupView>;
  sections: Record<string, LookupView>;
}) {
  const router = useRouter();
  const [cycle, setCycle] = useState(initial);
  const [tab, setTab] = useState<Tab>("info");
  const [dirty, setDirty] = useState<Record<Tab, boolean>>({
    info: false,
    columns: false,
    companies: false,
  });
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  // Per-tab mount keys: bumping one remounts that tab from the latest `cycle`.
  const [keys, setKeys] = useState<Record<Tab, number>>({ info: 0, columns: 0, companies: 0 });
  const anyDirty = Object.values(dirty).some(Boolean);
  const t = mn.cycles;

  const markDirty = (k: Tab) => (d: boolean) => setDirty((prev) => ({ ...prev, [k]: d }));
  // A tab save answers with the whole cycle, which may include other auditors' changes. The saving
  // tab keeps its own state; the other tabs are reloaded from it unless they hold unsaved edits.
  const onSaved = (from: Tab) => (c: CycleDetail) => {
    setCycle(c);
    setError(null);
    setKeys((prev) => {
      const next = { ...prev };
      for (const k of TABS) if (k !== from && !dirty[k]) next[k] += 1;
      return next;
    });
  };

  async function run(action: Action) {
    setPending(true);
    setError(null);
    const url =
      action === "delete" ? `/api/cycles/${cycle.id}` : `/api/cycles/${cycle.id}/${action}`;
    const res = await api<{ cycle: CycleDetail }>(url, {
      method: action === "delete" ? "DELETE" : "POST",
      // Publish names the configuration the auditor confirmed (409 if it changed meanwhile).
      body: action === "publish" ? { revision: cycle.revision } : undefined,
    });
    setPending(false);
    setConfirm(null);
    if (!res.ok) {
      setError(res);
      return;
    }
    if (action === "delete") {
      router.replace("/auditor/cycles");
      return;
    }
    setCycle(res.data.cycle);
    setDirty({ info: false, columns: false, companies: false });
    setKeys((prev) => ({
      info: prev.info + 1,
      columns: prev.columns + 1,
      companies: prev.companies + 1,
    }));
  }

  const confirmText = {
    publish: t.actions.publishConfirm,
    close: t.actions.closeConfirm,
    delete: t.actions.deleteConfirm,
  };
  const confirmLabel = {
    publish: t.actions.publish,
    close: t.actions.close,
    delete: t.actions.delete,
  };

  return (
    <div className="flex flex-col gap-5">
      <Link href="/auditor/cycles" className="text-sm text-neutral-600 hover:underline">
        ← {t.back}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold">
              {cycle.year} · {cycle.title}
            </h1>
            <span data-testid="cycle-status">
              <StatusChip lookup={cycleStatus[cycle.status]} code={cycle.status} />
            </span>
          </div>
          <p className="text-sm text-neutral-600">
            {t.startDate}: {cycle.startDate} · {t.dueDate}: {cycle.dueDate} · {t.companyCount}:{" "}
            {cycle.companies.length} · v{cycle.refVersion.name.replace(/^v/, "")}
            {cycle.sentAt && ` · ${t.sentAt}: ${formatDateTime(cycle.sentAt)}`}
            {cycle.closedAt && ` · ${t.closedAt}: ${formatDateTime(cycle.closedAt)}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {cycle.status === "draft" && (
            <>
              <button
                type="button"
                className={dangerButton}
                onClick={() => setConfirm("delete")}
                disabled={pending}
              >
                {t.actions.delete}
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => setConfirm("publish")}
                disabled={pending || anyDirty}
                title={anyDirty ? mn.cycles.unsaved : undefined}
              >
                {t.actions.publish}
              </button>
            </>
          )}
          {cycle.status === "open" && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setConfirm("close")}
              disabled={pending || anyDirty}
              title={anyDirty ? mn.cycles.unsavedClose : undefined}
            >
              {t.actions.close}
            </button>
          )}
        </div>
      </header>
      {anyDirty && cycle.status !== "closed" && (
        <p className="text-sm text-amber-800">
          {cycle.status === "draft" ? mn.cycles.unsaved : mn.cycles.unsavedClose}
        </p>
      )}
      <ErrorBox error={error} />

      <div role="tablist" className="flex gap-1 border-b border-neutral-200">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`panel-${k}`}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${
              tab === k
                ? "border-neutral-900 font-semibold"
                : "border-transparent text-neutral-600 hover:text-neutral-900"
            }`}
          >
            {t.tabs[k]}
            {dirty[k] && <span className="ml-1 text-amber-600">●</span>}
          </button>
        ))}
      </div>

      {/* All panels stay mounted, so unsaved edits survive switching tabs. */}
      <div>
        <section role="tabpanel" id="panel-info" aria-labelledby="tab-info" hidden={tab !== "info"}>
          <div className="max-w-2xl">
            <CycleInfoForm
              key={keys.info}
              mode="edit"
              cycleId={cycle.id}
              status={cycle.status}
              initial={cycle}
              revision={cycle.infoRevision}
              onSaved={onSaved("info")}
              onDirtyChange={markDirty("info")}
            />
          </div>
        </section>
        <section
          role="tabpanel"
          id="panel-columns"
          aria-labelledby="tab-columns"
          hidden={tab !== "columns"}
        >
          <ColumnsEditor
            key={keys.columns}
            cycle={cycle}
            sections={sections}
            onSaved={onSaved("columns")}
            onDirtyChange={markDirty("columns")}
          />
        </section>
        <section
          role="tabpanel"
          id="panel-companies"
          aria-labelledby="tab-companies"
          hidden={tab !== "companies"}
        >
          <CompaniesEditor
            key={keys.companies}
            cycle={cycle}
            companies={companies}
            auditors={auditors}
            companyStatus={companyStatus}
            onSaved={onSaved("companies")}
            onDirtyChange={markDirty("companies")}
          />
        </section>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        text={confirm ? confirmText[confirm] : ""}
        confirmLabel={confirm ? confirmLabel[confirm] : ""}
        danger={confirm === "delete"}
        pending={pending}
        onConfirm={() => confirm && run(confirm)}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
