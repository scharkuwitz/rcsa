"use client";

import { useEffect, useRef } from "react";
import { mn } from "@/lib/i18n/mn";

export const inputClass = "in";
export const primaryButton = "btn btn-pri";
export const secondaryButton = "btn btn-ghost";
export const dangerButton = "btn btn-danger";

/** A server error as the page shows it. */
export type ApiError = { message: string; details: string[] };

/**
 * What a card offers the page's single «Хадгалах»: `valid` runs the card's own input checks before
 * anything is sent, `save` sends its unsaved changes.
 */
export interface SaveHandle {
  valid: () => boolean;
  save: () => Promise<{ ok: true } | { ok: false; error: ApiError }>;
}

/** A server error: the Mongolian message plus every detail the server listed. */
export function ErrorBox({ error }: { error: { message: string; details: string[] } | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="note note-bad">
      <p>{error.message}</p>
      {error.details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {error.details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Notice({
  children,
  tone = "warn",
}: {
  children: React.ReactNode;
  tone?: "info" | "warn" | "ok";
}) {
  return <p className={`note note-${tone}`}>{children}</p>;
}

/** A modal confirmation built on <dialog>, so focus and Escape behave natively. */
export function ConfirmDialog({
  open,
  text,
  confirmLabel,
  danger,
  pending,
  confirmDisabled,
  children,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
  confirmDisabled?: boolean;
  /** Shown above the text (e.g. a checklist). */
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    // Next may hide this page without unmounting it (Back/Forward): a modal left open would keep
    // the next page inert, so close it whenever the effect is cleaned up.
    return () => {
      if (d.open) d.close();
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault(); // Escape: closed through state, and not at all while the action runs
        if (!pending) onCancel();
      }}
      className="m-auto w-[460px] max-w-[calc(100%-2rem)] rounded-[14px] p-5 shadow-2xl backdrop:bg-[rgb(20_26_60/0.42)]"
    >
      {children}
      <p className="mb-4 text-[13px] leading-relaxed text-ink-2">{text}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel} disabled={pending}>
          {mn.common.cancel}
        </button>
        <button
          type="button"
          className={danger ? dangerButton : primaryButton}
          onClick={onConfirm}
          disabled={pending || confirmDisabled}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
