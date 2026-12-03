"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import type { CycleDetail } from "@/lib/types";
import { StatusChip, type LookupView } from "../status-chip";
import { CompaniesEditor, type CompanyOption } from "./companies-editor";
import { ColumnsEditor } from "./columns-editor";
import { CycleInfoForm } from "./cycle-info-form";
import {
  ConfirmDialog,
  ErrorBox,
  Notice,
  dangerButton,
  primaryButton,
  secondaryButton,
} from "./ui";

const TABS = ["info", "columns", "companies"] as const;
type Tab = (typeof TABS)[number];
type Action = "publish" | "close" | "delete";
const STEP = { draft: 0, open: 1, closed: 2 } as const;

/**
 * Cycle setup on one page, as in the sketch: Үндсэн мэдээлэл and Хамрах компани on the left, the
 * column template on the right, and the lifecycle actions. Each card ("tab" below) saves on its own;
 * publishing waits until no card has unsaved changes.
 */
export function CycleWizard({
  initial,
  companies,
  cycleStatus,
  companyStatus,
  sections,
}: {
  initial: CycleDetail;
  companies: CompanyOption[];
  cycleStatus: Record<string, LookupView>;
  companyStatus: Record<string, LookupView>;
  sections: Record<string, LookupView>;
}) {
  const router = useRouter();
  const [cycle, setCycle] = useState(initial);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [pending, setPending] = useState(false);
  // The card whose save is in flight: the other cards and the lifecycle actions wait for it, so
  // responses cannot arrive out of order and an older snapshot can never replace a newer one.
  const [saving, setSaving] = useState<Tab | null>(null);
  const busy = pending || saving !== null;
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The revision the open publish confirmation was shown for; publish sends exactly this one.
  const [confirmRevision, setConfirmRevision] = useState<string | null>(null);
  // Bumped whenever a save or action starts, so a refresh that began before it is discarded.
  const epoch = useRef(0);
  // Access lost while the page was hidden: stop showing the cached cycle.
  const [revoked, setRevoked] = useState(false);
  const t = mn.cycles;

  // Per tab: unsaved edits, the cycle revision its displayed data was loaded from, and a mount key
  // (bumping it reloads the tab from the latest cycle). The refs mirror the state so callbacks that
  // finish later (a save response) act on the current values, not those from when they started.
  const clean = { info: false, columns: false, companies: false };
  const [dirty, setDirtyState] = useState<Record<Tab, boolean>>(clean);
  const dirtyRef = useRef(dirty);
  const [loaded, setLoadedState] = useState<Record<Tab, string>>(() => ({
    info: initial.revision,
    columns: initial.revision,
    companies: initial.revision,
  }));
  const loadedRef = useRef(loaded);
  const [keys, setKeys] = useState<Record<Tab, number>>({ info: 0, columns: 0, companies: 0 });
  const cycleRef = useRef(initial);
  const anyDirty = Object.values(dirty).some(Boolean);
  // Publish only what every tab shows: a tab still showing older data blocks it.
  const stale = TABS.some((k) => loaded[k] !== cycle.revision);

  function setDirty(next: Record<Tab, boolean>) {
    dirtyRef.current = next;
    setDirtyState(next);
  }
  function setLoaded(next: Record<Tab, string>) {
    loadedRef.current = next;
    setLoadedState(next);
  }
  /** Reloads the given tabs from the latest cycle. */
  function reload(tabs: readonly Tab[]) {
    if (!tabs.length) return;
    const rev = cycleRef.current.revision;
    setLoaded({ ...loadedRef.current, ...Object.fromEntries(tabs.map((k) => [k, rev])) });
    setKeys((prev) => {
      const next = { ...prev };
      for (const k of tabs) next[k] += 1;
      return next;
    });
  }

  // A tab that becomes clean (saved, or its edits undone) while showing older data is reloaded.
  function markDirty(k: Tab, d: boolean) {
    setDirty({ ...dirtyRef.current, [k]: d });
    if (!d && loadedRef.current[k] !== cycleRef.current.revision) reload([k]);
  }

  // A tab save answers with the whole cycle, which may include other auditors' changes. The saving
  // tab already shows its saved state; the others reload unless they hold unsaved edits.
  function onSaved(from: Tab, c: CycleDetail) {
    epoch.current += 1; // a refresh still in flight read older data
    setError(null);
    if (c.status !== cycleRef.current.status) {
      adopt(c); // published or closed elsewhere: every tab reloads, as on return
      return;
    }
    cycleRef.current = c;
    setCycle(c);
    setLoaded({ ...loadedRef.current, [from]: c.revision });
    reload(TABS.filter((k) => k !== from && !dirtyRef.current[k]));
  }

  /**
   * Takes in a cycle snapshot loaded from elsewhere (returning to this page, or a save response
   * that shows the cycle was published or closed meanwhile). A status change
   * (published or closed meanwhile) reloads every tab and drops unsaved edits, which no longer
   * apply; otherwise clean tabs reload and tabs with unsaved edits keep them.
   */
  function adopt(c: CycleDetail) {
    const prev = cycleRef.current;
    if (c.revision === prev.revision && c.status === prev.status) return;
    cycleRef.current = c;
    setCycle(c);
    // A publish confirmation was for the old data: withdraw it.
    setConfirm(null);
    setConfirmRevision(null);
    if (c.status !== prev.status) {
      setDirty(clean);
      setNotice(t.changedElsewhere);
      reload(TABS);
    } else {
      reload(TABS.filter((k) => !dirtyRef.current[k]));
    }
  }

  // Next keeps this page mounted but hidden after navigating away and shows it again on Back.
  // Hiding runs the cleanup and showing re-runs the effect: reload the cycle each time it returns.
  const wasHidden = useRef(false);
  useEffect(() => {
    if (wasHidden.current) {
      const started = epoch.current;
      void api<{ cycle: CycleDetail }>(`/api/cycles/${initial.id}`).then((res) => {
        if (epoch.current !== started) return; // a save or action since then has newer data
        if (res.ok) adopt(res.data.cycle);
        else if (res.status === 404)
          router.replace("/auditor/cycles"); // deleted meanwhile
        else if (res.status === 401 || res.status === 403) {
          setRevoked(true); // hide the cached details, then let the page guard redirect
          router.refresh();
        }
      });
    }
    return () => {
      wasHidden.current = true;
      epoch.current += 1; // a refresh still in flight belongs to the previous visit
    };
    // Runs on show/hide only; adopt reads the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onPendingChange(from: Tab, p: boolean) {
    if (p) epoch.current += 1;
    setSaving(p ? from : null);
  }

  async function run(action: Action) {
    epoch.current += 1;
    setPending(true);
    setError(null);
    const url =
      action === "delete" ? `/api/cycles/${cycle.id}` : `/api/cycles/${cycle.id}/${action}`;
    const res = await api<{ cycle: CycleDetail }>(url, {
      method: action === "delete" ? "DELETE" : "POST",
      // Publish names the configuration the auditor confirmed (409 if it changed meanwhile).
      body: action === "publish" ? { revision: confirmRevision } : undefined,
    });
    epoch.current += 1; // applied below: a refresh that started meanwhile read older data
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
    cycleRef.current = res.data.cycle;
    setCycle(res.data.cycle);
    setDirty(clean);
    reload(TABS);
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

  if (revoked) return null;

  const card = (k: Tab, children: React.ReactNode) => (
    <section className="card card-body" data-testid={`card-${k}`}>
      {/* Another card's save in flight locks this one (see `saving`). */}
      <fieldset disabled={saving !== null && saving !== k} className="min-w-0">
        {children}
      </fieldset>
    </section>
  );

  return (
    <div className="flex flex-col gap-5">
      <header className="page-head">
        <div className="flex flex-col gap-1">
          <Link href="/auditor/cycles" className="crumb-link w-fit">
            ← {t.back}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1>{cycle.title}</h1>
            <span data-testid="cycle-status">
              <StatusChip lookup={cycleStatus[cycle.status]} code={cycle.status} />
            </span>
          </div>
          <p>
            {t.lead[cycle.status]} {cycle.year} · {t.companyCount}: {cycle.companies.length} · v
            {cycle.refVersion.name.replace(/^v/, "")}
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
                disabled={busy}
              >
                {t.actions.delete}
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => {
                  setConfirmRevision(cycle.revision);
                  setConfirm("publish");
                }}
                disabled={busy || anyDirty || stale}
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
              disabled={busy || anyDirty}
              title={anyDirty ? mn.cycles.unsavedClose : undefined}
            >
              {t.actions.close}
            </button>
          )}
        </div>
      </header>
      <div className="stepper" aria-label={mn.cycles.status}>
        {t.steps.map((label, i) => (
          <span
            key={label}
            className={i === STEP[cycle.status] ? "on" : i < STEP[cycle.status] ? "done" : ""}
            aria-current={i === STEP[cycle.status] ? "step" : undefined}
          >
            {label}
          </span>
        ))}
      </div>
      {anyDirty && cycle.status !== "closed" && (
        <p className="text-[12.5px] text-warn">
          {cycle.status === "draft" ? mn.cycles.unsaved : mn.cycles.unsavedClose}
        </p>
      )}
      <ErrorBox error={error} />
      {notice && <Notice>{notice}</Notice>}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {card(
            "info",
            <>
              <h2 className="sec-t mb-3">{t.infoCard}</h2>
              <CycleInfoForm
                key={keys.info}
                cycleId={cycle.id}
                status={cycle.status}
                initial={cycle}
                revision={cycle.infoRevision}
                onSaved={(c) => onSaved("info", c)}
                onDirtyChange={(d) => markDirty("info", d)}
                onPendingChange={(p) => onPendingChange("info", p)}
              />
            </>,
          )}
          {card(
            "companies",
            <CompaniesEditor
              key={keys.companies}
              cycle={cycle}
              companies={companies}
              companyStatus={companyStatus}
              onSaved={(c) => onSaved("companies", c)}
              onDirtyChange={(d) => markDirty("companies", d)}
              onPendingChange={(p) => onPendingChange("companies", p)}
            />,
          )}
        </div>
        {card(
          "columns",
          <ColumnsEditor
            key={keys.columns}
            cycle={cycle}
            sections={sections}
            onSaved={(c) => onSaved("columns", c)}
            onDirtyChange={(d) => markDirty("columns", d)}
            onPendingChange={(p) => onPendingChange("columns", p)}
          />,
        )}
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
