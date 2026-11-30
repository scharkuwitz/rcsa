"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { mn } from "@/lib/i18n/mn";
import { useHydrated } from "@/lib/use-hydrated";

/** Icon button that ends the session; `onNav` styles it for the navy sidebar. */
export function LogoutButton({ onNav }: { onNav?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState(false);
  const hydrated = useHydrated(); // before hydration a click would do nothing

  async function logout() {
    setError(false);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setError(true); // still signed in: stay on the page and let the user retry
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <span className="relative flex shrink-0">
      <button
        type="button"
        onClick={logout}
        disabled={!hydrated}
        aria-label={mn.nav.logout}
        title={mn.nav.logout}
        className={`flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-60 ${
          onNav ? "text-white/70 hover:bg-white/10 hover:text-white" : "text-ink-3 hover:bg-app"
        }`}
      >
        <LogOut aria-hidden className="h-4 w-4" />
      </button>
      {error && (
        <span
          role="alert"
          className={`absolute right-0 z-30 w-48 rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-lg ${
            onNav ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          {mn.nav.logoutFailed}
        </span>
      )}
    </span>
  );
}
