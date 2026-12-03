"use client";

import { ChevronRight, Pencil, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GRADE_ORDER, RiskMatrix } from "@/components/register/grade";
import { api } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import type { Methodology, ReferenceData } from "@/lib/types";
import { useHydrated } from "@/lib/use-hydrated";

const t = mn.reference;
const METHOD_KEYS = ["goal", "importance", "method", "appetite", "reporting", "note"] as const;
const GRADES = ["L", "M", "H", "C"] as const;

/** The page while it is being edited; `key`s keep React rows stable while rows come and go. */
interface Draft {
  methodology: Methodology;
  terms: { key: string; term: string; definition: string }[];
  riskTypes: { key: string; code: string | null; label: string; description: string }[];
  scales: ReferenceData["scales"];
  grades: { code: string; label: string; description: string }[];
  responseTypes: ReferenceData["responseTypes"];
  /** Rank as typed: validated on save. */
  matrixCells: { likelihood: number; impact: number; rank: string; gradeCode: string }[];
}

let nextKey = 0;
const newKey = () => `n${++nextKey}`;

function toDraft(ref: ReferenceData): Draft {
  return structuredClone({
    methodology: ref.methodology,
    terms: ref.terms.map((x) => ({ key: newKey(), ...x })),
    riskTypes: ref.riskTypes.map((x) => ({
      key: x.code,
      code: x.code,
      label: x.label,
      description: x.description,
    })),
    scales: ref.scales,
    grades: ref.grades.map(({ code, label, description }) => ({ code, label, description })),
    responseTypes: ref.responseTypes,
    matrixCells: ref.matrixCells.map((c) => ({ ...c, rank: String(c.rank) })),
  });
}

function toBody(ref: ReferenceData, d: Draft) {
  return {
    baseVersion: ref.id,
    methodology: d.methodology,
    terms: d.terms.map(({ term, definition }) => ({ term, definition })),
    riskTypes: d.riskTypes.map(({ code, label, description }) => ({ code, label, description })),
    scales: d.scales.map(({ kind, score, label, description, frequency }) => ({
      kind,
      score,
      label,
      description,
      frequency: frequency || null,
    })),
    grades: d.grades,
    responseTypes: d.responseTypes.map(({ code, label, description }) => ({
      code,
      label,
      description,
    })),
    matrixCells: d.matrixCells.map((c) => {
      const rank = Number(c.rank);
      // A blank or broken rank becomes 0, which the server reports as out of range.
      return { ...c, rank: c.rank.trim() && Number.isInteger(rank) ? rank : 0 };
    }),
  };
}

/**
 * Аргачлал, лавлагаа: everyone reads the current version; an auditor presses «Засах» and edits
 * every pane at once (methodology, process, glossary, types, scales, matrix, grades, responses).
 * Saving makes a new version on the server.
 */
export function ReferenceScreen({
  initial,
  canEdit,
}: {
  initial: ReferenceData;
  canEdit: boolean;
}) {
  const hydrated = useHydrated();
  const [ref, setRef] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const ed = canEdit && draft !== null;

  function edit() {
    setSaved(null);
    setDraft(toDraft(ref));
  }
  async function save() {
    if (!draft || pending) return;
    setPending(true);
    const res = await api<{ reference: ReferenceData }>("/api/reference", {
      method: "PUT",
      body: toBody(ref, draft),
    });
    setPending(false);
    if (!res.ok) {
      setError({ message: res.message, details: res.details });
      return;
    }
    setRef(res.data.reference);
    setDraft(null);
    setSaved(t.saved(res.data.reference.version));
  }
  /** Immutable update of the draft. */
  const up = (f: (d: Draft) => void) =>
    setDraft((d) => {
      if (!d) return d;
      const next = structuredClone(d);
      f(next);
      return next;
    });

  const actions = !canEdit ? null : ed ? (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => setDraft(null)}
        disabled={pending}
      >
        {mn.common.cancel}
      </button>
      <button type="button" className="btn btn-pri" onClick={save} disabled={pending}>
        {pending ? t.saving : t.save}
      </button>
    </>
  ) : (
    <button type="button" className="btn btn-ghost" onClick={edit} disabled={!hydrated}>
      <Pencil aria-hidden className="h-3.5 w-3.5" />
      {t.edit}
    </button>
  );

  const m = ed ? draft.methodology : ref.methodology;
  const terms = ed ? draft.terms : ref.terms;
  const typeCount = ed ? draft.riskTypes.length : ref.riskTypes.length;
  const usage = ref.typeUsage ?? {};

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.title}</h1>
          <p>
            {t.sub(ref.version, formatDate(ref.updatedAt))}
            {ed && (
              <>
                {" · "}
                <b className="text-warn">{t.editMode}</b>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {saved && (
            <span className="text-[12.5px] font-medium text-ok" role="status">
              {saved}
            </span>
          )}
          {actions}
        </div>
      </div>

      {ed && <p className="note note-info">{t.editNote}</p>}

      {/* Аргачлал */}
      <section className="card" aria-labelledby="ref-method">
        <div className="card-head">
          <h2 id="ref-method">{t.methodology}</h2>
        </div>
        {ed ? (
          <div className="card-body grid gap-3">
            {METHOD_KEYS.map((k) => (
              <label key={k} className="grid gap-1">
                <span className="lbl">
                  {k === "appetite" || k === "reporting" ? t.fieldsEdit[k] : t.fields[k]}
                </span>
                <textarea
                  className="in"
                  rows={k === "goal" || k === "method" || k === "appetite" ? 2 : 3}
                  value={m[k]}
                  onChange={(e) => up((d) => void (d.methodology[k] = e.target.value))}
                />
              </label>
            ))}
          </div>
        ) : (
          <table className="tbl ref-t">
            <tbody>
              {METHOD_KEYS.map((k) => (
                <tr key={k}>
                  <th scope="row" className="w-[220px]">
                    {t.fields[k]}
                  </th>
                  <td>{m[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Эрсдэлийн удирдлагын процесс */}
      <section className="card" aria-labelledby="ref-process">
        <div className="card-head">
          <div>
            <h2 id="ref-process">{t.process}</h2>
            <div className="sub">{t.processSub}</div>
          </div>
        </div>
        <div className="card-body">
          {ed ? (
            <ol className="grid gap-2 lg:grid-cols-2">
              {m.process.map((step, k) => (
                <li key={k} className="flex items-center gap-2">
                  <b className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-3">
                    {k + 1}
                  </b>
                  <input
                    className="in"
                    aria-label={t.step(k + 1)}
                    value={step}
                    onChange={(e) => up((d) => void (d.methodology.process[k] = e.target.value))}
                  />
                </li>
              ))}
            </ol>
          ) : (
            <ol className="flex flex-wrap items-center gap-1.5">
              {m.process.map((step, k) => (
                <li key={k} className="flex items-center gap-1.5">
                  {k > 0 && <ChevronRight aria-hidden className="h-3.5 w-3.5 text-ink-3" />}
                  <span className="step">
                    <b>{k + 1}</b>
                    {step}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {/* Нэр томъёо */}
      <section className="card" aria-labelledby="ref-terms">
        <div className="card-head">
          <h2 id="ref-terms">
            {t.terms} · {terms.length}
          </h2>
          {ed && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                up((d) => void d.terms.push({ key: newKey(), term: "", definition: "" }))
              }
            >
              <Plus aria-hidden className="h-3.5 w-3.5" />
              {t.add}
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="tbl ref-t">
            <tbody>
              {ed
                ? draft.terms.map((x, k) => (
                    <tr key={x.key}>
                      <td className="w-[30%] min-w-[200px]">
                        <input
                          className="in"
                          aria-label={`${t.term} ${k + 1}`}
                          value={x.term}
                          onChange={(e) => up((d) => void (d.terms[k].term = e.target.value))}
                        />
                      </td>
                      <td>
                        <textarea
                          className="in"
                          rows={2}
                          aria-label={`${t.definition} ${k + 1}`}
                          value={x.definition}
                          onChange={(e) => up((d) => void (d.terms[k].definition = e.target.value))}
                        />
                      </td>
                      <td className="w-10">
                        <button
                          type="button"
                          className="icon-btn"
                          title={t.remove}
                          aria-label={`${t.remove}: ${x.term || k + 1}`}
                          onClick={() => up((d) => void d.terms.splice(k, 1))}
                        >
                          <X aria-hidden className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                : ref.terms.map((x, k) => (
                    <tr key={k}>
                      <th scope="row" className="w-[30%] min-w-[200px]">
                        {x.term}
                      </th>
                      <td>{x.definition}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 1. Эрсдэлийн төрөл */}
      <section className="card" aria-labelledby="ref-types">
        <div className="card-head">
          <h2 id="ref-types">
            {t.types} · {typeCount}
          </h2>
          {ed && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                // New types go before the last one («Бусад»).
                up((d) =>
                  d.riskTypes.splice(Math.max(d.riskTypes.length - 1, 0), 0, {
                    key: newKey(),
                    code: null,
                    label: "",
                    description: "",
                  }),
                )
              }
            >
              <Plus aria-hidden className="h-3.5 w-3.5" />
              {t.addType}
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="tbl ref-t">
            <tbody>
              {ed
                ? draft.riskTypes.map((x, k) => {
                    const used = x.code ? (usage[x.code] ?? 0) : 0;
                    return (
                      <tr key={x.key} data-type-row>
                        <td className="w-[30%] min-w-[220px]">
                          <div className="flex items-center gap-2">
                            <b className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-3">
                              {k + 1}
                            </b>
                            <input
                              className="in"
                              aria-label={t.typeName(k + 1)}
                              value={x.label}
                              onChange={(e) =>
                                up((d) => void (d.riskTypes[k].label = e.target.value))
                              }
                            />
                          </div>
                          {used > 0 && (
                            <div className="mt-1 pl-7 text-[11px] text-ink-3">{t.usedBy(used)}</div>
                          )}
                        </td>
                        <td>
                          <textarea
                            className="in"
                            rows={2}
                            aria-label={`${t.description} ${k + 1}`}
                            value={x.description}
                            onChange={(e) =>
                              up((d) => void (d.riskTypes[k].description = e.target.value))
                            }
                          />
                        </td>
                        <td className="w-10">
                          <button
                            type="button"
                            className="icon-btn disabled:cursor-not-allowed disabled:opacity-30"
                            disabled={used > 0}
                            title={used > 0 ? t.usedType : t.remove}
                            aria-label={`${t.remove}: ${x.label || k + 1}`}
                            onClick={() => up((d) => void d.riskTypes.splice(k, 1))}
                          >
                            <X aria-hidden className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                : ref.riskTypes.map((x, k) => (
                    <tr key={x.id}>
                      <th scope="row" className="w-[30%] min-w-[200px]">
                        {k + 1}. {x.label}
                      </th>
                      <td>{x.description}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2a. Магадлал, 2b. Нөлөөлөл */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {(["probability", "impact"] as const).map((kind) => {
          const rows = (ed ? draft.scales : ref.scales)
            .map((s, index) => ({ s, index }))
            .filter(({ s }) => s.kind === kind);
          // Probability has a frequency column: always while editing, when filled in otherwise.
          const withFreq = kind === "probability" && (ed || rows.some(({ s }) => s.frequency));
          return (
            <section key={kind} className="card" aria-labelledby={`ref-${kind}`}>
              <div className="card-head">
                <h2 id={`ref-${kind}`}>
                  {kind === "probability" ? t.likelihoodHead : t.impactHead}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="tbl ref-t">
                  <thead>
                    <tr>
                      <th>{t.score}</th>
                      {withFreq && <th>{t.frequency}</th>}
                      <th>{t.description}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ s, index }) =>
                      ed ? (
                        <tr key={s.score}>
                          <td className="w-[150px]">
                            <div className="flex items-center gap-2">
                              <b className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-3">
                                {s.score}
                              </b>
                              <input
                                className="in"
                                aria-label={`${kind === "probability" ? t.likelihood : t.impact} ${s.score}: ${t.name}`}
                                value={s.label}
                                onChange={(e) =>
                                  up((d) => void (d.scales[index].label = e.target.value))
                                }
                              />
                            </div>
                          </td>
                          {withFreq && (
                            <td className="w-[140px]">
                              <input
                                className="in"
                                aria-label={`${t.likelihood} ${s.score}: ${t.frequency}`}
                                value={s.frequency ?? ""}
                                onChange={(e) =>
                                  up((d) => void (d.scales[index].frequency = e.target.value))
                                }
                              />
                            </td>
                          )}
                          <td>
                            <textarea
                              className="in"
                              rows={3}
                              aria-label={`${kind === "probability" ? t.likelihood : t.impact} ${s.score}: ${t.description}`}
                              value={s.description}
                              onChange={(e) =>
                                up((d) => void (d.scales[index].description = e.target.value))
                              }
                            />
                          </td>
                        </tr>
                      ) : (
                        <tr key={s.score}>
                          <th scope="row" className="whitespace-nowrap">
                            {s.score} ({s.label})
                          </th>
                          {withFreq && <td className="min-w-[110px] font-medium">{s.frequency}</td>}
                          <td>{s.description}</td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* 3. Матриц; Зэрэглэл ба 4. Арга хэмжээ */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="ref-matrix">
          <div className="card-head">
            <div>
              <h2 id="ref-matrix">{t.matrix}</h2>
              <div className="sub">{t.matrixSub}</div>
            </div>
          </div>
          <div className="card-body">
            {ed ? (
              <MatrixEditor draft={draft} up={up} />
            ) : (
              <RiskMatrix
                refData={ref}
                likelihood={null}
                impact={null}
                likelihoodLabel={t.likelihood}
                impactLabel={t.impact}
              />
            )}
          </div>
        </section>

        <section className="card" aria-labelledby="ref-grades">
          <div className="card-head">
            <h2 id="ref-grades">{t.grades}</h2>
          </div>
          <table className="tbl ref-t">
            <tbody>
              {GRADE_ORDER.map((code) => {
                if (ed) {
                  const k = draft.grades.findIndex((g) => g.code === code);
                  const g = draft.grades[k];
                  if (!g) return null;
                  return (
                    <tr key={code}>
                      <td className="w-[46%]">
                        <div className="flex items-center gap-2">
                          <span className={`gr tint-${code} min-w-[30px]`}>{code}</span>
                          <input
                            className="in"
                            aria-label={`${t.grades} ${code}: ${t.name}`}
                            value={g.label}
                            onChange={(e) => up((d) => void (d.grades[k].label = e.target.value))}
                          />
                        </div>
                      </td>
                      <td>
                        <textarea
                          className="in"
                          rows={2}
                          aria-label={`${t.grades} ${code}: ${t.description}`}
                          value={g.description}
                          onChange={(e) =>
                            up((d) => void (d.grades[k].description = e.target.value))
                          }
                        />
                      </td>
                    </tr>
                  );
                }
                const g = ref.grades.find((x) => x.code === code);
                if (!g) return null;
                const ranks = ref.matrixCells
                  .filter((c) => c.gradeCode === code)
                  .map((c) => c.rank);
                return (
                  <tr key={code}>
                    <th scope="row" className="w-[42%]">
                      <span className={`gr tint-${code} mr-2`}>{code}</span>
                      {g.label}
                    </th>
                    <td>{g.description}</td>
                    <td className="num whitespace-nowrap text-ink-3">
                      {ranks.length ? `${Math.min(...ranks)}–${Math.max(...ranks)}` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="card-head border-t border-line-2">
            <h2 id="ref-responses">{t.responses}</h2>
          </div>
          <table className="tbl ref-t" aria-labelledby="ref-responses">
            <tbody>
              {(ed ? draft.responseTypes : ref.responseTypes).map((x, k) =>
                ed ? (
                  <tr key={x.code}>
                    <td className="w-[46%]">
                      <div className="flex items-center gap-2">
                        <b className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-3">
                          {k + 1}
                        </b>
                        <input
                          className="in"
                          aria-label={`${t.responses} ${k + 1}: ${t.name}`}
                          value={x.label}
                          onChange={(e) =>
                            up((d) => void (d.responseTypes[k].label = e.target.value))
                          }
                        />
                      </div>
                    </td>
                    <td>
                      <textarea
                        className="in"
                        rows={2}
                        aria-label={`${t.responses} ${k + 1}: ${t.description}`}
                        value={x.description}
                        onChange={(e) =>
                          up((d) => void (d.responseTypes[k].description = e.target.value))
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  <tr key={x.code}>
                    <th scope="row" className="w-[42%]">
                      {k + 1}. {x.label}
                      {x.labelEn && (
                        <div className="text-[11px] font-normal text-ink-3">{x.labelEn}</div>
                      )}
                    </th>
                    <td>{x.description}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </section>
      </div>

      {ed && <div className="flex justify-end gap-2">{actions}</div>}

      <ErrorDialog error={error} onClose={() => setError(null)} />
    </>
  );
}

/** The 5×5 matrix with a grade picker and a rank field in every cell (likelihood 5 on top). */
function MatrixEditor({ draft, up }: { draft: Draft; up: (f: (d: Draft) => void) => void }) {
  const label = (kind: string, score: number) =>
    draft.scales.find((s) => s.kind === kind && s.score === score)?.label ?? "";
  return (
    <div className="flex flex-col gap-1" data-testid="matrix-editor">
      <div className="hm">
        <div />
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="ax">
            {i}
            <br />
            {label("impact", i)}
          </div>
        ))}
        {[5, 4, 3, 2, 1].map((l) => (
          <div key={l} className="contents">
            <div className="ax y">
              {l} · {label("probability", l)}
            </div>
            {[1, 2, 3, 4, 5].map((i) => {
              const k = draft.matrixCells.findIndex((c) => c.likelihood === l && c.impact === i);
              const c = draft.matrixCells[k];
              if (!c) return <div key={i} />;
              return (
                <div key={i} className={`cell mxe tint-${c.gradeCode}`}>
                  <select
                    aria-label={t.cellGrade(l, i)}
                    value={c.gradeCode}
                    onChange={(e) => up((d) => void (d.matrixCells[k].gradeCode = e.target.value))}
                  >
                    {GRADES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    aria-label={t.cellRank(l, i)}
                    value={c.rank}
                    onChange={(e) => up((d) => void (d.matrixCells[k].rank = e.target.value))}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-[10.5px] text-ink-3">{t.matrixCap}</p>
    </div>
  );
}

/** «Хадгалах боломжгүй»: every problem the server listed, on a modal <dialog>. */
function ErrorDialog({
  error,
  onClose,
}: {
  error: { message: string; details: string[] } | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (error && !d.open) d.showModal();
    if (!error && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [error]);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="ref-error-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[480px] max-w-[calc(100%-2rem)] rounded-[14px] p-5 shadow-2xl backdrop:bg-[rgb(20_26_60/0.42)]"
    >
      <h2 id="ref-error-title" className="text-[15px] font-semibold">
        {t.saveFailed}
      </h2>
      {error && error.details.length === 0 && (
        <p className="mt-2 text-[13px] leading-relaxed text-ink-2" role="alert">
          {error.message}
        </p>
      )}
      {error && error.details.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5" role="alert">
          {error.details.map((x) => (
            <li key={x} className="flex items-start gap-2 text-[13px] text-ink-2">
              <span className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-bad-soft text-[11px] font-bold text-bad">
                !
              </span>
              {x}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end">
        <button type="button" className="btn btn-pri" onClick={onClose}>
          {t.understood}
        </button>
      </div>
    </dialog>
  );
}
