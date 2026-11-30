"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { mn } from "@/lib/i18n/mn";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The submit handler only exists after hydration; until then a click would be a native POST.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        window.location.assign(data.redirectTo ?? "/");
        return;
      }
      setError(data.message ?? mn.login.serverError);
    } catch {
      setError(mn.login.serverError);
    }
    setPending(false);
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="lbl flex flex-col gap-1.5">
        {mn.login.email}
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className="in font-normal"
        />
      </label>
      <label className="lbl flex flex-col gap-1.5">
        {mn.login.password}
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="in font-normal"
        />
      </label>
      {error && (
        <p role="alert" className="note note-bad">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || !ready}
        className="btn btn-pri justify-center py-2.5 text-[13.5px]"
      >
        {pending ? mn.login.submitting : mn.login.submit}
      </button>
    </form>
  );
}
