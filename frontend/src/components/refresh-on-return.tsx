"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Next keeps a page the user navigated away from mounted but hidden, and shows that snapshot again
 * on Back. Hiding runs effect cleanups and showing re-runs the effects, so this refreshes the
 * page's server data whenever it becomes visible again (not on the first mount). StrictMode's
 * immediate cleanup + re-run in development is not a real hide: the timer is cancelled before it
 * fires, so it does not trigger a refresh.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  const wasHidden = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    if (wasHidden.current) {
      wasHidden.current = false;
      router.refresh();
    }
    return () => {
      timer.current = setTimeout(() => {
        wasHidden.current = true;
      }, 0);
    };
  }, [router]);
  return null;
}
