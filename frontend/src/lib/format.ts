// Display formatting shared by server and client components (Mongolia time, ISO-like order).
const dateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Ulaanbaatar",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** An ISO timestamp as "YYYY-MM-DD HH:mm" in Ulaanbaatar time, or "—". */
export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTime.format(new Date(iso)) : "—";
}

/** Today's date in Ulaanbaatar as YYYY-MM-DD, shifted by `days`. */
export function ulaanbaatarDate(days = 0, now = new Date()): string {
  const d = new Date(now.getTime() + days * 86_400_000);
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ulaanbaatar" }).format(d);
}

/** An integer with thousands grouped by commas (same output on server and browser). */
export function formatInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** The date part of an ISO timestamp in Ulaanbaatar time, or "—". */
export function formatDate(iso: string | null | undefined): string {
  return iso ? formatDateTime(iso).slice(0, 10) : "—";
}
