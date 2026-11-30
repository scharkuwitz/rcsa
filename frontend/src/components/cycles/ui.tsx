"use client";

import { useEffect, useRef } from "react";
import { mn } from "@/lib/i18n/mn";

export const inputClass =
  "rounded border border-neutral-300 bg-white px-2 py-1.5 text-sm disabled:bg-neutral-100 disabled:text-neutral-500";
export const primaryButton =
  "rounded bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700 disabled:opacity-50";
export const secondaryButton =
  "rounded border border-neutral-300 bg-white px-3 py-2 text-sm hover:bg-neutral-50 disabled:opacity-50";
export const dangerButton =
  "rounded border border-red-300 bg-white px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50";

/** A server error: the Mongolian message plus every detail the server listed. */
export function ErrorBox({ error }: { error: { message: string; details: string[] } | null }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
    >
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

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {children}
    </p>
  );
}

/** A modal confirmation built on <dialog>, so focus and Escape behave natively. */
export function ConfirmDialog({
  open,
  text,
  confirmLabel,
  danger,
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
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
      className="m-auto max-w-md rounded-lg p-5 shadow-xl backdrop:bg-black/30"
    >
      <p className="mb-4 text-sm">{text}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel} disabled={pending}>
          {mn.common.cancel}
        </button>
        <button
          type="button"
          className={danger ? dangerButton : primaryButton}
          onClick={onConfirm}
          disabled={pending}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
