"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, createUser, getUsers } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    getUsers()
      .then((users) => {
        if (!active) return;
        if (users.length > 0) {
          router.replace(`/${users[0]}/dashboard`);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to reach the API server.",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,40}$/.test(trimmed)) {
      setError("Use 1–40 lowercase letters, numbers, - or _");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createUser(trimmed);
      router.replace(`/${trimmed}/dashboard`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create user");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="pageTitle">Welcome</h1>
      <p className="pageSubtitle">
        Create your first user to start tracking net worth.
      </p>
      {error && <div className="errorBox" style={{ marginBottom: 16 }}>{error}</div>}
      <form
        onSubmit={submit}
        style={{ display: "flex", gap: 8, maxWidth: 420 }}
      >
        <input
          className="btn"
          style={{ flex: 1, fontWeight: 400, cursor: "text" }}
          placeholder="username (e.g. alice)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <button
          className="btn btnPrimary"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Creating…" : "Create user"}
        </button>
      </form>
    </div>
  );
}
