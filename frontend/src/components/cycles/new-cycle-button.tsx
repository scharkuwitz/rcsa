"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { mn } from "@/lib/i18n/mn";
import { useHydrated } from "@/lib/use-hydrated";
import { ErrorBox } from "./ui";

/**
 * «Шинэ хуваарь»: creates a draft for `year` with the sketch's defaults (September 1 to October 31,
 * 5 TOP risks, the default columns, every active company) and opens it for editing.
 */
export function NewCycleButton({ year }: { year: number }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  // Next hides this page (running effect cleanups) when it navigates away and shows it again on
  // Back. A create that finished stays locked until the page is hidden, then unlocks for the next
  // visit; one still in flight stays locked until it settles. A create that settles after the
  // auditor left does not pull them to the new cycle.
  const visible = useRef(false);
  const inFlight = useRef(false);
  useEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      if (!inFlight.current) setPending(false);
    };
  }, []);

  async function create() {
    inFlight.current = true;
    setPending(true);
    setError(null);
    const res = await api<{ id: string }>("/api/cycles", {
      method: "POST",
      body: {
        year,
        title: mn.cycles.defaultTitle(year),
        startDate: `${year}-09-01`,
        dueDate: `${year}-10-31`,
        topMin: 5,
        note: null,
      },
    });
    inFlight.current = false;
    if (!res.ok) {
      setPending(false);
      setError(res);
      return;
    }
    if (visible.current) router.push(`/auditor/cycles/${res.data.id}`);
    else setPending(false);
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        className="btn btn-pri"
        onClick={create}
        disabled={!hydrated || pending}
      >
        <Plus aria-hidden className="h-4 w-4" />
        {mn.cycles.create}
      </button>
      <ErrorBox error={error} />
    </div>
  );
}
