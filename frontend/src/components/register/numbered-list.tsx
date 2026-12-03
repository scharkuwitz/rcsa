"use client";

import { useRef, useState } from "react";
import { mn } from "@/lib/i18n/mn";

/** The server's limit for the stored text (numbering and line breaks included). */
export const MAX_LENGTH = 4000;

const MARKER = /^\d{1,2}[.)]\s+/;

/**
 * Splits stored text ("1. a\n2. b") back into its entries. Only a marker at the start of a line
 * begins an entry (other lines continue the one before), and only text `joinList` could have
 * numbered (starting with a marker, two or more entries) is split; anything else is one entry, so
 * `parseList(joinList(lines))` keeps every entry as typed.
 */
export function parseList(text: string): string[] {
  const s = text.trim();
  if (!s) return [""];
  const lines = s.split("\n");
  if (!MARKER.test(lines[0]) || lines.filter((l) => MARKER.test(l)).length < 2) return [s];
  const entries: string[] = [];
  for (const line of lines) {
    if (MARKER.test(line)) entries.push(line.replace(MARKER, ""));
    else entries[entries.length - 1] += `\n${line}`;
  }
  return entries.map((x) => x.trim());
}

/** One line stays plain; several become "1. a\n2. b", as the workbook writes them. */
export function joinList(lines: string[]): string {
  const items = lines.map((x) => x.trim()).filter(Boolean);
  return items.length > 1 ? items.map((x, n) => `${n + 1}. ${x}`).join("\n") : (items[0] ?? "");
}

/**
 * A numbered list of measures, as in the sketch: one box per line, «+ … нэмэх» below, Enter adds a
 * line after the current one, Backspace in an empty line removes it. Stored as one text value.
 */
export function NumberedList({
  id,
  label,
  value,
  placeholder,
  addLabel,
  readOnly,
  invalid,
  onChange,
}: {
  /** The first box's id, so the field's <label> names it. */
  id: string;
  label: string;
  value: string;
  placeholder: string;
  addLabel: string;
  readOnly: boolean;
  invalid: boolean;
  onChange: (text: string) => void;
}) {
  // The lines as typed (empty ones included); the stored text is derived from them.
  const [lines, setLinesState] = useState(() => parseList(value));
  const boxes = useRef<(HTMLTextAreaElement | null)[]>([]);
  const focusLater = (n: number) => requestAnimationFrame(() => boxes.current[n]?.focus());

  function setLines(next: string[]) {
    const before = joinList(lines);
    const text = joinList(next);
    // Refuse an edit that would make the stored text too long to save (shortening is always fine).
    if (text.length > MAX_LENGTH && text.length > before.length) return;
    setLinesState(next);
    if (text !== before) onChange(text);
  }

  function add(at: number) {
    setLines([...lines.slice(0, at), "", ...lines.slice(at)]);
    focusLater(at);
  }

  function remove(n: number) {
    const next = lines.filter((_, i) => i !== n);
    setLines(next.length ? next : [""]);
  }

  return (
    <div className="nl">
      {lines.map((line, n) => (
        <div key={n} className="nl-row">
          <span className="nl-n" aria-hidden>
            {n + 1}.
          </span>
          <textarea
            ref={(el) => {
              boxes.current[n] = el;
            }}
            id={n === 0 ? id : undefined}
            aria-label={n === 0 ? undefined : `${label} ${n + 1}`}
            className={`in${invalid ? " err" : ""}`}
            rows={1}
            placeholder={n === 0 ? placeholder : undefined}
            value={line}
            readOnly={readOnly}
            maxLength={MAX_LENGTH}
            onChange={(e) => setLines(lines.map((x, i) => (i === n ? e.target.value : x)))}
            onKeyDown={(e) => {
              if (readOnly) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                add(n + 1);
              } else if (e.key === "Backspace" && !line && lines.length > 1) {
                e.preventDefault();
                remove(n);
                focusLater(Math.max(0, n - 1));
              }
            }}
          />
          {!readOnly && lines.length > 1 ? (
            <button
              type="button"
              className="nl-x"
              aria-label={mn.register.form.removeLine(n + 1)}
              onClick={() => remove(n)}
            >
              ×
            </button>
          ) : (
            <span className="nl-x" />
          )}
        </div>
      ))}
      {!readOnly && (
        <button type="button" className="nl-add" onClick={() => add(lines.length)}>
          + {addLabel}
        </button>
      )}
    </div>
  );
}
