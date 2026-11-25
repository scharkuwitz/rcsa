"use client";

import { RefreshCw, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { useHydrated } from "@/lib/use-hydrated";
import type { RegisterData, RegisterItem } from "@/server/cycleCompanies";
import { missingColumns } from "@/server/registerRules";
import { ConfirmDialog, ErrorBox, Notice, primaryButton, secondaryButton } from "../cycles/ui";
import { StatusChip, type LookupView } from "../status-chip";
import { applyChange, ItemAutosave, type ItemChange } from "./autosave";
import { GradeChip } from "./grade";
import { ItemDrawer } from "./item-drawer";
import { OverdueBadge } from "./badges";

type Mode = "company" | "auditor";

interface ScreenProps {
  initial: RegisterData;
  mode: Mode;
  companyStatus: Record<string, LookupView>;
  sections: Record<string, LookupView>;
  backHref: string;
  backLabel: string;
}

const hm = (iso: string) => formatDateTime(iso).slice(11);

/**
 * A company's risk register: the table, the item drawer, autosave and submit. The risk manager edits
 * it; the auditor gets the same screen read-only, refreshed every 30 s while visible. The view is
 * rebuilt from the server whenever the register's revision changes; the selected item is kept here,
 * outside it, so it survives that.
 */
export function RegisterScreen(props: ScreenProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const live = props.mode === "auditor";
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => clearInterval(t);
  }, [live, router]);
  return (
    <RegisterView
      key={props.initial.revision}
      {...props}
      selectedId={selectedId}
      onSelect={setSelectedId}
    />
  );
}

function RegisterView({
  initial,
  mode,
  companyStatus,
  sections,
  backHref,
  backLabel,
  selectedId,
  onSelect,
}: ScreenProps & { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [items, setItems] = useState(initial.items);
  const [status, setStatus] = useState(initial.status);
  const [sort, setSort] = useState<"seq" | "rank">("seq");
  const [activeSaves, setActiveSaves] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<
    { kind: "submit" } | { kind: "delete"; id: string; seq: number } | null
  >(null);
  const [autosave] = useState(
    () =>
      new ItemAutosave(
        {
          delayMs: 800,
          save: (id, change, updatedAt) =>
            api<{ item: RegisterItem }>(`/api/items/${id}`, {
              method: "PATCH",
              body: { ...change, updatedAt },
            }),
          onSaved: (item, unsent) => {
            setItems((list) =>
              list.map((i) => (i.id === item.id ? (unsent ? applyChange(item, unsent) : item) : i)),
            );
            setSavedAt(new Date().toISOString());
            setError(null);
          },
          onStale: (message) => setStale(message),
          onError: setError,
          onActiveChange: setActiveSaves,
        },
        initial.items,
      ),
  );
  // Leaving the page (or Next hiding it) sends whatever is still waiting for the debounce.
  useEffect(() => () => void autosave.flushAll(), [autosave]);
  // Closing or reloading the tab cannot wait for a save: ask the browser to warn instead.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      // After a conflict nothing more can be saved; the reload button is how to recover.
      if (autosave.stale || !autosave.hasUnsaved()) return;
      void autosave.flushAll();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [autosave]);

  const readOnly = !initial.writable || status === "sent" || stale !== null;
  const editable = mode === "company" && !readOnly;
  const selected = items.find((i) => i.id === selectedId) ?? null;
  const topCount = items.filter((i) => i.isTop).length;
  const sorted = [...items].sort((a, b) =>
    sort === "rank" ? (b.rank ?? 0) - (a.rank ?? 0) || a.seq - b.seq : a.seq - b.seq,
  );
  const hasDept = initial.columns.some((c) => c.key === "dept");
  const typeLabel = new Map(initial.ref.riskTypes.map((t) => [t.id, t.label]));

  function change(id: string, c: ItemChange) {
    setItems((list) => list.map((i) => (i.id === id ? applyChange(i, c) : i)));
    autosave.change(id, c);
  }

  /** A refused write: show why, and reload when the status changed under us (sent, closed). */
  function refused(res: { status: number; message: string; details: string[] }) {
    setError(res);
    if (res.status === 409 || res.status === 404) router.refresh();
  }

  async function addItem() {
    setBusy(true);
    setError(null);
    const res = await api<{ item: RegisterItem; status: string }>(
      `/api/cycle-companies/${initial.id}/items`,
      { method: "POST", body: {} },
    );
    setBusy(false);
    if (!res.ok) return refused(res);
    autosave.track(res.data.item);
    setItems((list) => [...list, res.data.item]);
    setStatus(res.data.status);
    onSelect(res.data.item.id);
  }

  async function deleteItem(id: string) {
    setBusy(true);
    setError(null);
    await autosave.forget(id);
    const res = await api(`/api/items/${id}`, { method: "DELETE" });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return refused(res);
    setItems((list) => list.filter((i) => i.id !== id));
    onSelect(null);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    await autosave.flushAll();
    // Never submit over an edit that did not reach the server: submitting locks the register.
    if (autosave.stale || autosave.hasUnsaved()) {
      setBusy(false);
      setConfirm(null);
      if (!autosave.stale) setError({ message: mn.register.unsavedSubmit, details: [] });
      return;
    }
    const res = await api<{ register: RegisterData }>(`/api/cycle-companies/${initial.id}/submit`, {
      method: "POST",
    });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return refused(res);
    setStatus(res.data.register.status);
    router.refresh();
  }

  // A failed or refused save must never leave the last "saved" time on screen.
  const saveFailed = stale !== null || (error !== null && autosave.hasUnsaved());
  const saveLabel = saveFailed
    ? mn.register.saveFailed
    : activeSaves > 0
      ? mn.register.saving
      : savedAt
        ? mn.register.savedAt(hm(savedAt))
        : "";
  const t = mn.register.table;

  return (
    <div className={`flex flex-col gap-4 ${selected ? "xl:pr-[36rem]" : ""}`}>
      <Link href={backHref} className="w-fit text-sm text-neutral-600 hover:underline">
        ← {backLabel}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">
            {initial.cycle.title} · {initial.companyName}
          </h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-neutral-700">
            <span data-testid="register-status">
              <StatusChip lookup={companyStatus[status]} code={status} />
            </span>
            <span>
              {mn.register.dueDate}: {initial.cycle.dueDate}
            </span>
            {initial.overdue && status !== "sent" && <OverdueBadge />}
            <span data-testid="top-count">
              {mn.register.topCount(topCount, initial.cycle.topMin)}
            </span>
            {initial.submittedAt && (
              <span>
                {mn.register.submittedAt}: {formatDateTime(initial.submittedAt)}
              </span>
            )}
            {mode === "company" && (
              <span className="text-xs text-neutral-500" data-testid="save-state">
                {saveLabel}
              </span>
            )}
          </div>
          {companyStatus[status]?.description && (
            <p className="text-sm text-neutral-500">{companyStatus[status]?.description}</p>
          )}
        </div>
        <div className="flex gap-2">
          {mode === "auditor" && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => router.refresh()}
              disabled={!hydrated}
            >
              <RefreshCw aria-hidden className="mr-1 inline h-4 w-4" />
              {mn.register.refresh}
            </button>
          )}
          {editable && (
            <>
              <button
                type="button"
                className={secondaryButton}
                onClick={addItem}
                disabled={busy || !hydrated}
              >
                + {mn.register.addItem}
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => setConfirm({ kind: "submit" })}
                disabled={busy || !hydrated}
              >
                {mn.register.submit}
              </button>
            </>
          )}
        </div>
      </div>

      {mode === "auditor" && <Notice>{mn.register.readOnlyAuditor}</Notice>}
      {mode === "company" && initial.cycle.status === "closed" && (
        <Notice>{mn.register.readOnlyClosed}</Notice>
      )}
      {mode === "company" && initial.cycle.status !== "closed" && status === "sent" && (
        <Notice>{mn.register.readOnlySent}</Notice>
      )}
      {stale && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          <span>{stale}</span>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => window.location.reload()}
          >
            {mn.register.reload}
          </button>
        </div>
      )}
      <ErrorBox error={error} />

      {items.length === 0 ? (
        <p className="text-neutral-600">{mn.register.noItems}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm" data-testid="register-table">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setSort("seq")}
                    aria-pressed={sort === "seq"}
                    title={mn.register.sortBySeq}
                    className={sort === "seq" ? "font-semibold text-neutral-900" : ""}
                  >
                    {t.seq}
                  </button>
                </th>
                {hasDept && <th className="px-3 py-2">{t.dept}</th>}
                <th className="px-3 py-2">{t.type}</th>
                <th className="px-3 py-2">{t.risk}</th>
                <th className="px-3 py-2 text-center">{t.likelihood}</th>
                <th className="px-3 py-2 text-center">{t.impact}</th>
                <th className="px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setSort("rank")}
                    aria-pressed={sort === "rank"}
                    title={mn.register.sortByRank}
                    className={sort === "rank" ? "font-semibold text-neutral-900" : ""}
                  >
                    {t.grade} ↓
                  </button>
                </th>
                <th className="px-3 py-2 text-center">{t.top}</th>
                <th className="px-3 py-2 text-center">{t.done}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((item) => {
                const missing = missingColumns(item, initial.columns);
                return (
                  <tr
                    key={item.id}
                    data-item={item.seq}
                    onClick={() => onSelect(item.id)}
                    className={`cursor-pointer border-t border-neutral-100 align-top hover:bg-neutral-50 ${
                      item.id === selectedId ? "bg-blue-50" : ""
                    }`}
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        aria-label={mn.register.item(item.seq)}
                        disabled={!hydrated}
                        className="font-medium text-blue-800 hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(item.id);
                        }}
                      >
                        {item.seq}
                      </button>
                    </td>
                    {hasDept && <td className="px-3 py-2">{item.dept}</td>}
                    <td className="px-3 py-2">{typeLabel.get(item.typeId ?? "") ?? ""}</td>
                    <td className="max-w-md px-3 py-2">
                      <span className="line-clamp-2">{item.risk}</span>
                    </td>
                    <td className="px-3 py-2 text-center">{item.likelihood ?? ""}</td>
                    <td className="px-3 py-2 text-center">{item.impact ?? ""}</td>
                    <td className="px-3 py-2">
                      <GradeChip refData={initial.ref} grade={item.grade} rank={item.rank} />
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        aria-label={`${mn.register.item(item.seq)}: ${t.top}`}
                        aria-pressed={item.isTop}
                        disabled={!editable || !hydrated}
                        onClick={(e) => {
                          e.stopPropagation();
                          change(item.id, { isTop: !item.isTop });
                        }}
                        className="disabled:cursor-default"
                      >
                        <Star
                          aria-hidden
                          className={`h-4 w-4 ${item.isTop ? "fill-yellow-400 text-yellow-600" : "text-neutral-300"}`}
                        />
                      </button>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`inline-block h-2.5 w-2.5 rounded-full ${
                          missing.length ? "bg-amber-400" : "bg-green-500"
                        }`}
                        title={
                          missing.length
                            ? mn.register.missing(missing.map((c) => c.label).join(", "))
                            : mn.register.complete
                        }
                        data-complete={missing.length === 0}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <ItemDrawer
          item={selected}
          columns={initial.columns}
          refData={initial.ref}
          sections={sections}
          readOnly={!editable}
          saveLabel={mode === "company" ? saveLabel : ""}
          problem={
            stale
              ? { message: stale, details: [], reload: true }
              : error
                ? { ...error, reload: false }
                : null
          }
          onChange={(c) => change(selected.id, c)}
          onClose={() => {
            void autosave.flush(selected.id);
            onSelect(null);
          }}
          onDelete={() => setConfirm({ kind: "delete", id: selected.id, seq: selected.seq })}
        />
      )}

      <ConfirmDialog
        open={confirm !== null}
        text={
          confirm?.kind === "delete"
            ? mn.register.deleteConfirm(confirm.seq)
            : mn.register.submitConfirm
        }
        confirmLabel={confirm?.kind === "delete" ? mn.register.deleteItem : mn.register.submit}
        danger={confirm?.kind === "delete"}
        pending={busy}
        onConfirm={() => {
          if (confirm?.kind === "delete") void deleteItem(confirm.id);
          else void submit();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
