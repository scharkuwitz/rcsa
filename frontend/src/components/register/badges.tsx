import { AlarmClock, Sparkles } from "lucide-react";
import { mn } from "@/lib/i18n/mn";

/** Past the due date and not yet sent (computed, not a status). */
export function OverdueBadge() {
  return (
    <span className="badge badge-red" data-testid="overdue">
      <AlarmClock aria-hidden className="h-3.5 w-3.5" />
      {mn.register.overdue}
    </span>
  );
}

/** A register that arrived and has not been started yet. */
export function NewBadge() {
  return (
    <span className="badge badge-new" data-testid="new-badge">
      <Sparkles aria-hidden className="h-3.5 w-3.5" />
      {mn.register.newBadge}
    </span>
  );
}
