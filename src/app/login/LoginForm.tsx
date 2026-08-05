"use client";

import { useState } from "react";
import { safeNextPath } from "@/lib/safeNextPath";

export default function LoginForm({ showUsername }: { showUsername: boolean }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || (showUsername && !username) || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // Only same-origin relative paths; anything else falls back to home.
        window.location.href = safeNextPath(
          new URLSearchParams(window.location.search).get("next")
        );
        return;
      }
      setError(data.error ?? `Login failed (${res.status})`);
    } catch {
      setError("Login failed — network error");
    } finally {
      setSubmitting(false);
    }
  };

  const field =
    "w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-neutral-600";

  return (
    <div className="h-full flex items-center justify-center">
      <form onSubmit={submit} className="w-80 space-y-4 text-center">
        <div className="text-4xl">🦎</div>
        <h1 className="text-lg font-semibold">Image Iguana</h1>
        <p className="text-sm text-neutral-500">
          {showUsername ? "Sign in to continue." : "Enter the password to continue."}
        </p>
        {showUsername && (
          <input
            type="text"
            autoFocus
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            className={field}
          />
        )}
        <input
          type="password"
          autoFocus={!showUsername}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className={field}
        />
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={!password || (showUsername && !username) || submitting}
          className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-neutral-950 font-semibold text-sm transition-colors"
        >
          {submitting ? "…" : "Enter"}
        </button>
      </form>
    </div>
  );
}
