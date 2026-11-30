import {
  CirclePlay,
  FileClock,
  FilePen,
  Lock,
  PencilLine,
  Send,
  Sparkles,
  Tag,
  type LucideIcon,
} from "lucide-react";

/** A Lookup row as the UI needs it (label, description, icon and color all come from the DB). */
export interface LookupView {
  code: string;
  label: string;
  description: string | null;
  icon: string | null;
  color: string | null;
}

// Lucide icon names used by the seeded lookups. An unknown name falls back to a plain tag.
const ICONS: Record<string, LucideIcon> = {
  "file-pen": FilePen,
  "circle-play": CirclePlay,
  lock: Lock,
  "file-clock": FileClock,
  sparkles: Sparkles,
  "pencil-line": PencilLine,
  send: Send,
};

// Lookup color → badge class (globals.css).
const COLORS: Record<string, string> = {
  gray: "badge-gray",
  slate: "badge-slate",
  blue: "badge-blue",
  amber: "badge-amber",
  green: "badge-green",
};

/**
 * Status badge driven by a Lookup row. `code` is shown when the lookup is missing, so a status
 * without a row is still visible rather than blank. The description is the tooltip.
 */
export function StatusChip({
  lookup,
  code,
  count,
}: {
  lookup: LookupView | undefined;
  code: string;
  count?: number;
}) {
  const Icon = ICONS[lookup?.icon ?? ""] ?? Tag;
  const color = COLORS[lookup?.color ?? ""] ?? COLORS.gray;
  return (
    <span className={`badge ${color}`} title={lookup?.description ?? undefined} data-status={code}>
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {lookup?.label ?? code}
      {count !== undefined && <span className="font-semibold">{count}</span>}
    </span>
  );
}
