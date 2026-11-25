"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Next keeps a page the user navigated away from mounted but hidden, and shows that snapshot again
 * on Back. Hiding runs effect cleanups and showing re-runs the effects, so this refreshes the
 * page's server data whenever it becomes visible again (not on the first mount).
 */
export function RefreshOnReturn() {
  const router = useRouter();
  const wasHidden = useRef(false);
  useEffect(() => {
    if (wasHidden.current) router.refresh();
    return () => {
      wasHidden.current = true;
    };
  }, [router]);
  return null;
}
