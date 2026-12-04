"use client";

import { RefreshCw, Send, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { useHydrated } from "@/lib/use-hydrated";
import type { RegisterData, RegisterItem } from "@/lib/types";
import { itemProblems, needsPlan } from "@/lib/register";
import { ConfirmDialog, ErrorBox, Notice, primaryButton, secondaryButton } from "../cycles/ui";
import { StatusChip, type LookupView } from "../status-chip";
import { applyChange, mergeChange, type ItemChange } from "./item-change";
import { GRADE_ORDER, GradeChip, GradeDot } from "./grade";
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
 * A company's risk register: the table, the item drawer (saved by its button, never behind the
 * user's back) and submit. The risk manager edits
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
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  // What the user typed into the open risk and has not saved yet.
  const [draft, setDraft] = useState<{ id: string; change: ItemChange } | null>(null);
  const [confirm, setConfirm] = useState<
    | { kind: "submit" }
    | { kind: "delete"; id: string; seq: number }
    | { kind: "discard"; then: () => void }
    | null
  >(null);
  const dirty = draft !== null;
  // Leaving with a draft would lose it. Closing or reloading the tab: the browser warns. In-app links
  // (back link, sidebar) navigate without any such event, so their clicks are caught and confirmed.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!a || (a.getAttribute("target") ?? "_self") !== "_self" || a.hasAttribute("download"))
        return;
      const url = new URL((a as HTMLAnchorElement).href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setConfirm({ kind: "discard", then: () => router.push(url.pathname + url.search + url.hash) });
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, router]);

  const readOnly = !initial.writable || status === "sent" || stale !== null;
  const editable = mode === "company" && !readOnly;
  const saved = items.find((i) => i.id === selectedId) ?? null;
  const selected = saved && draft?.id === saved.id ? applyChange(saved, draft.change) : saved;
  const topCount = items.filter((i) => i.isTop).length;
  const sorted = [...items].sort((a, b) =>
    sort === "rank" ? (b.rank ?? 0) - (a.rank ?? 0) || a.seq - b.seq : a.seq - b.seq,
  );
  const shown = (key: string) => initial.columns.some((c) => c.key === key);
  const byGrade: Record<string, number> = {};
  for (const i of items) if (i.grade) byGrade[i.grade] = (byGrade[i.grade] ?? 0) + 1;
  const typeLabel = new Map(initial.ref.riskTypes.map((t) => [t.id, t.label]));
  const responseLabel = new Map(initial.ref.responseTypes.map((t) => [t.id, t.label]));
  const problems = new Map(
    items.map((i) => [i.id, itemProblems(i, initial.columns, initial.ref, mn.register.rules)]),
  );
  // The sketch's pre-submit checklist; the server checks the same rules again.
  const incomplete = items.filter((i) => problems.get(i.id)!.length).length;
  const topOk = !shown("is_top") || topCount >= initial.cycle.topMin;
  const checks: [boolean, string][] = [
    [items.length > 0, mn.register.checks.items(items.length)],
    [
      incomplete === 0,
      incomplete ? mn.register.checks.incomplete(incomplete) : mn.register.checks.complete,
    ],
    [incomplete === 0, mn.register.checks.plans(items.filter((i) => needsPlan(i.grade)).length)],
    ...(shown("is_top")
      ? [
          [topOk && items.length > 0, mn.register.checks.top(topCount, initial.cycle.topMin)] as [
            boolean,
            string,
          ],
        ]
      : []),
  ];
  const ready = checks.every(([ok]) => ok);

  function edit(id: string, c: ItemChange) {
    setDraft((d) => ({ id, change: mergeChange(d?.id === id ? d.change : {}, c) }));
  }

  /** Runs `action` now, or after the user agrees to drop the unsaved draft. */
  function leave(action: () => void) {
    if (dirty) setConfirm({ kind: "discard", then: action });
    else action();
  }

  /** Opens a risk; reselecting the open one changes nothing, so its draft and the drawer stay in step. */
  function open(id: string) {
    if (id !== selectedId) leave(() => onSelect(id));
  }

  /** A refused write: show why, and reload when the status changed under us (sent, closed). */
  function refused(res: { status: number; message: string; details: string[] }) {
    setError(res);
    if (res.status === 409 || res.status === 404) router.refresh();
  }

  /** Sends the changed fields with the `updatedAt` last seen; false (with the reason shown) if refused. */
  async function saveItem(id: string, change: ItemChange): Promise<boolean> {
    const current = items.find((i) => i.id === id);
    if (!current) return false;
    setBusy(true);
    setError(null);
    const res = await api<{ item: RegisterItem }>(`/api/items/${id}`, {
      method: "PATCH",
      body: { ...change, updatedAt: current.updatedAt },
    });
    setBusy(false);
    if (!res.ok) {
      // Someone else changed or deleted it: nothing more can be saved until the screen reloads.
      if (res.status === 409 || res.status === 404) setStale(res.message);
      else setError(res);
      return false;
    }
    setItems((list) => list.map((i) => (i.id === id ? res.data.item : i)));
    setSavedAt(new Date().toISOString());
    return true;
  }

  /** «Хадгалах» in the drawer: saves the draft, then `next` (close, or open a blank risk). */
  async function saveDraft(next: "close" | "new") {
    if (draft && !(await saveItem(draft.id, draft.change))) return;
    setDraft(null);
    if (next === "new") await addItem();
    else onSelect(null);
  }

  async function toggleTop(item: RegisterItem) {
    if (!(await saveItem(item.id, { isTop: !item.isTop }))) return;
    // The star is saved at once: a draft of the same risk must not undo it later.
    setDraft((d) => {
      if (d?.id !== item.id || !("isTop" in d.change)) return d;
      const rest = { ...d.change };
      delete rest.isTop;
      return Object.keys(rest).length ? { id: d.id, change: rest } : null;
    });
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
    setItems((list) => [...list, res.data.item]);
    setStatus(res.data.status);
    onSelect(res.data.item.id);
  }

  async function deleteItem(id: string) {
    setBusy(true);
    setError(null);
    const res = await api(`/api/items/${id}`, { method: "DELETE" });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return refused(res);
    setItems((list) => list.filter((i) => i.id !== id));
    setDraft(null);
    onSelect(null);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await api<{ register: RegisterData }>(`/api/cycle-companies/${initial.id}/submit`, {
      method: "POST",
    });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return refused(res);
    setStatus(res.data.register.status);
    router.refresh();
  }

  // What the header says about the open risk: conflict, unsaved edits, or when it was last saved.
  const saveLabel =
    stale !== null
      ? mn.register.saveFailed
      : dirty
        ? mn.register.unsaved
        : savedAt
          ? mn.register.savedAt(hm(savedAt))
          : "";
  const t = mn.register.table;

  return (
    <div className={`flex flex-col gap-4 ${selected ? "xl:pr-[36rem]" : ""}`}>
      <div className="page-head">
        <div className="flex flex-col gap-1">
          <Link href={backHref} className="crumb-link w-fit">
            ← {backLabel}
          </Link>
          <h1>{initial.cycle.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
            <span className="font-medium text-ink-2">{initial.companyName}</span>
            <span data-testid="register-status">
              <StatusChip lookup={companyStatus[status]} code={status} />
            </span>
            {initial.overdue && status !== "sent" && <OverdueBadge />}
            <span>
              {mn.register.dueDate}: <span className="font-mono">{initial.cycle.dueDate}</span>
            </span>
            {initial.submittedAt && (
              <span>
                {mn.register.submittedAt}:{" "}
                <span className="font-mono">{formatDateTime(initial.submittedAt)}</span>
              </span>
            )}
            {mode === "company" && (
              <span className="text-xs" data-testid="save-state">
                {saveLabel}
              </span>
            )}
          </div>
          {companyStatus[status]?.description && (
            <p className="mt-0!">{companyStatus[status]?.description}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "auditor" && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => router.refresh()}
              disabled={!hydrated}
            >
              <RefreshCw aria-hidden className="h-4 w-4" />
              {mn.register.refresh}
            </button>
          )}
          {editable && (
            <>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => leave(() => void addItem())}
                disabled={busy || !hydrated}
              >
                + {mn.register.addItem}
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() =>
                  dirty
                    ? setError({ message: mn.register.unsavedSubmit, details: [] })
                    : setConfirm({ kind: "submit" })
                }
                disabled={busy || !hydrated}
              >
                <Send aria-hidden className="h-4 w-4" />
                {mn.register.submit}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className="k">{mn.dashboard.kpi.total}</div>
          <div className="v">{items.length}</div>
        </div>
        {GRADE_ORDER.map((g) => (
          <div key={g} className="kpi">
            <div className="k">
              <GradeDot refData={initial.ref} code={g} />
              {g}
            </div>
            <div className="v">{byGrade[g] ?? 0}</div>
          </div>
        ))}
        <div className="kpi">
          <div className="k">{mn.dashboard.kpi.top}</div>
          <div
            className={`v ${topCount >= initial.cycle.topMin ? "text-ok" : "text-warn"}`}
            data-testid="top-count"
          >
            {topCount}
            <small>/{initial.cycle.topMin}</small>
          </div>
        </div>
      </div>

      {mode === "auditor" && <Notice tone="info">{mn.register.readOnlyAuditor}</Notice>}
      {mode === "company" && initial.cycle.status === "closed" && (
        <Notice tone="info">{mn.register.readOnlyClosed}</Notice>
      )}
      {mode === "company" && initial.cycle.status !== "closed" && status === "sent" && (
        <Notice tone="ok">{mn.register.readOnlySent}</Notice>
      )}
      {stale && (
        <div role="alert" className="note note-warn flex flex-wrap items-center gap-3">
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
        <div className="card empty">{mn.register.noItems}</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="tbl" data-testid="register-table">
            <thead>
              <tr>
                <th>
                  <button
                    type="button"
                    onClick={() => setSort("seq")}
                    aria-pressed={sort === "seq"}
                    title={mn.register.sortBySeq}
                    className={`uppercase ${sort === "seq" ? "text-ink" : ""}`}
                  >
                    {t.seq}
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    onClick={() => setSort("rank")}
                    aria-pressed={sort === "rank"}
                    title={mn.register.sortByRank}
                    className={`uppercase ${sort === "rank" ? "text-ink" : ""}`}
                  >
                    {t.grade} ↓
                  </button>
                </th>
                <th>{t.risk}</th>
                <th>{t.type}</th>
                <th className="text-center" title={t.likelihoodTitle}>
                  {t.likelihood}
                </th>
                <th className="text-center" title={t.impactTitle}>
                  {t.impact}
                </th>
                <th className="text-center">{t.level}</th>
                {shown("response_type_id") && <th>{t.response}</th>}
                {shown("owner") && <th>{t.owner}</th>}
                {shown("is_top") && <th className="text-center">{t.top}</th>}
              </tr>
            </thead>
            <tbody>
              {sorted.map((item) => {
                const missing = problems.get(item.id)!;
                return (
                  <tr
                    key={item.id}
                    data-item={item.seq}
                    onClick={() => open(item.id)}
                    className={`cursor-pointer ${item.id === selectedId ? "bg-pri-soft!" : ""}`}
                  >
                    <td>
                      <button
                        type="button"
                        aria-label={mn.register.item(item.seq)}
                        disabled={!hydrated}
                        className="font-mono font-semibold text-pri hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          open(item.id);
                        }}
                      >
                        {item.seq}
                      </button>
                    </td>
                    <td>
                      <GradeChip refData={initial.ref} grade={item.grade} rank={item.rank} />
                    </td>
                    <td
                      className="max-w-md min-w-56 font-medium"
                      data-complete={missing.length === 0}
                    >
                      <span className="line-clamp-2">
                        {item.risk || <span className="text-ink-3">{t.empty}</span>}
                      </span>
                      {missing.length > 0 && (
                        <span
                          className="badge badge-red mt-1 px-[7px]! py-px! text-[10px]!"
                          title={mn.register.missing(missing.join(", "))}
                        >
                          {t.incomplete(missing.length)}
                        </span>
                      )}
                      {shown("dept") && item.dept && (
                        <div className="text-[11.5px] font-normal text-ink-3">{item.dept}</div>
                      )}
                    </td>
                    <td className="min-w-32 text-[11.5px] text-ink-2">
                      {typeLabel.get(item.typeId ?? "") ?? ""}
                    </td>
                    <td className="text-center font-mono">{item.likelihood ?? "—"}</td>
                    <td className="text-center font-mono">{item.impact ?? "—"}</td>
                    <td className="text-center font-mono font-bold">{item.level ?? "—"}</td>
                    {shown("response_type_id") && (
                      <td className="min-w-36 text-[11.5px] text-ink-2">
                        {responseLabel.get(item.responseTypeId ?? "") ?? "—"}
                      </td>
                    )}
                    {shown("owner") && (
                      <td className="min-w-28 text-[11.5px] text-ink-2">{item.owner || "—"}</td>
                    )}
                    {shown("is_top") && (
                      <td className="text-center">
                        <button
                          type="button"
                          aria-label={`${mn.register.item(item.seq)}: ${t.top}`}
                          aria-pressed={item.isTop}
                          disabled={!editable || !hydrated || busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleTop(item);
                          }}
                          className="disabled:cursor-default"
                        >
                          <Star
                            aria-hidden
                            className={`h-4 w-4 ${item.isTop ? "fill-[#d0a21a] text-[#d0a21a]" : "text-line"}`}
                          />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <ItemDrawer
          key={selected.id}
          item={selected}
          subtitle={`${initial.companyName} · ${initial.cycle.year}`}
          topMin={initial.cycle.topMin}
          columns={initial.columns}
          refData={initial.ref}
          sections={sections}
          readOnly={!editable}
          saveLabel={mode === "company" ? saveLabel : ""}
          busy={busy}
          problem={
            stale
              ? { message: stale, details: [], reload: true }
              : error
                ? { ...error, reload: false }
                : null
          }
          onChange={(c) => edit(selected.id, c)}
          onClose={() => leave(() => onSelect(null))}
          onSave={() => void saveDraft("close")}
          onSaveNew={() => void saveDraft("new")}
          onDelete={() => setConfirm({ kind: "delete", id: selected.id, seq: selected.seq })}
        />
      )}

      <ConfirmDialog
        open={confirm !== null}
        text={
          confirm?.kind === "delete"
            ? mn.register.deleteConfirm(confirm.seq)
            : confirm?.kind === "discard"
              ? mn.register.discardConfirm
              : ready
                ? mn.register.checks.ready
                : mn.register.checks.notReady
        }
        confirmDisabled={confirm?.kind === "submit" && !ready}
        confirmLabel={
          confirm?.kind === "delete"
            ? mn.register.deleteItem
            : confirm?.kind === "discard"
              ? mn.register.discard
              : mn.register.submit
        }
        danger={confirm?.kind === "delete" || confirm?.kind === "discard"}
        pending={busy}
        onConfirm={() => {
          if (confirm?.kind === "delete") void deleteItem(confirm.id);
          else if (confirm?.kind === "discard") {
            const { then } = confirm;
            setConfirm(null);
            setDraft(null);
            then();
          } else void submit();
        }}
        onCancel={() => setConfirm(null)}
      >
        {confirm?.kind === "submit" && (
          <div className="mb-4 flex flex-col gap-2" data-testid="submit-checks">
            {checks.map(([ok, text]) => (
              <div key={text} className="chk">
                <span className={`ic ${ok ? "ok" : "bad"}`} aria-hidden>
                  {ok ? "✓" : "!"}
                </span>
                {text}
              </div>
            ))}
            {initial.overdue && <div className="note note-bad">{mn.register.checks.late}</div>}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
