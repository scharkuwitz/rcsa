import { AlarmClock, Sparkles } from "lucide-react";
import { mn } from "@/lib/i18n/mn";

/** Past the due date and not yet sent (computed, not a status). */
export function OverdueBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 ring-1 ring-red-300"
      data-testid="overdue"
    >
      <AlarmClock aria-hidden className="h-3.5 w-3.5" />
      {mn.register.overdue}
    </span>
  );
}

/** A register that arrived and has not been started yet. */
export function NewBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white"
      data-testid="new-badge"
    >
      <Sparkles aria-hidden className="h-3.5 w-3.5" />
      {mn.register.newBadge}
    </span>
  );
}
