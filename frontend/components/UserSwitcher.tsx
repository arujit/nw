"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, createUser, getUsers } from "@/lib/api";
import styles from "./UserSwitcher.module.css";

export default function UserSwitcher({ current }: { current?: string }) {
  const router = useRouter();
  const [users, setUsers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadUsers() {
    try {
      const list = await getUsers();
      setUsers(list);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function onSelect(e: React.ChangeEvent<HTMLSelectElement>) {
    const value = e.target.value;
    if (value === "__new__") {
      setCreating(true);
      return;
    }
    if (value) {
      router.push(`/${value}/dashboard`);
    }
  }

  async function submitNewUser(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,40}$/.test(trimmed)) {
      setError("Use 1–40 lowercase letters, numbers, - or _");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createUser(trimmed);
      setCreating(false);
      setNewName("");
      await loadUsers();
      router.push(`/${trimmed}/dashboard`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to create user");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (creating) {
    return (
      <form className={styles.newForm} onSubmit={submitNewUser}>
        <input
          className={styles.input}
          type="text"
          placeholder="new username"
          value={newName}
          autoFocus
          onChange={(e) => setNewName(e.target.value)}
        />
        <button className={styles.primary} type="submit" disabled={submitting}>
          {submitting ? "…" : "Create"}
        </button>
        <button
          className={styles.ghost}
          type="button"
          onClick={() => {
            setCreating(false);
            setError(null);
          }}
        >
          Cancel
        </button>
        {error && <span className={styles.error}>{error}</span>}
      </form>
    );
  }

  return (
    <div className={styles.wrap}>
      <label className={styles.srOnly} htmlFor="user-select">
        Select user
      </label>
      <select
        id="user-select"
        className={styles.select}
        value={current && users.includes(current) ? current : ""}
        onChange={onSelect}
        disabled={loading}
      >
        <option value="" disabled>
          {loading ? "Loading…" : "Select user"}
        </option>
        {users.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
        <option value="__new__">+ New user…</option>
      </select>
    </div>
  );
}
