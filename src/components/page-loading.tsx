import { mn } from "@/lib/i18n/mn";

/** Shown by loading.tsx while a page waits for the session check and its data. */
export function PageLoading() {
  return (
    <p className="text-sm text-neutral-500" aria-busy="true">
      {mn.common.loading}
    </p>
  );
}
