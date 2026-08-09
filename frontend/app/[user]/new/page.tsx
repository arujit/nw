"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ApiError,
  getSnapshot,
  getSnapshotDates,
} from "@/lib/api";
import type { Entry } from "@/lib/types";
import SnapshotForm, {
  SnapshotFormInitial,
  LastEntrySummary,
} from "@/components/form/SnapshotForm";

function NewOrEdit({ user }: { user: string }) {
  const searchParams = useSearchParams();
  const editDate = searchParams.get("date") || undefined;
  const editEntryId = searchParams.get("entry") || undefined;
  const isEdit = Boolean(editDate && editEntryId);

  const [initial, setInitial] = useState<SnapshotFormInitial | undefined>();
  const [categorySuggestions, setCategorySuggestions] = useState<string[]>([]);
  const [accountSuggestions, setAccountSuggestions] = useState<string[]>([]);
  const [lastEntry, setLastEntry] = useState<LastEntrySummary | null>(null);
  const [loading, setLoading] = useState(isEdit);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadSuggestions() {
      try {
        const dates = await getSnapshotDates(user);
        if (dates.length === 0) return;
        const file = await getSnapshot(user, dates[0]);
        const last = file.entries[file.entries.length - 1];
        if (active && last) {
          setCategorySuggestions(
            Array.from(new Set(last.categories.map((c) => c.name))),
          );
          setAccountSuggestions(
            Array.from(
              new Set(
                last.categories.flatMap((c) => c.accounts.map((a) => a.name)),
              ),
            ),
          );
          setLastEntry({
            date: file.date,
            label: last.label,
            categories: last.categories,
          });
        }
      } catch {
        // suggestions are best-effort
      }
    }

    async function loadEdit() {
      if (!editDate || !editEntryId) return;
      setLoading(true);
      try {
        const file = await getSnapshot(user, editDate);
        const entry: Entry | undefined = file.entries.find(
          (e) => e.entry_id === editEntryId,
        );
        if (!entry) {
          if (active) setNotFound(true);
          return;
        }
        if (active) {
          setInitial({
            date: file.date,
            label: entry.label,
            categories: entry.categories,
          });
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError ? err.message : "Failed to load entry.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadSuggestions();
    if (isEdit) loadEdit();

    return () => {
      active = false;
    };
  }, [user, editDate, editEntryId, isEdit]);

  return (
    <div className="page">
      <h1 className="pageTitle">
        {isEdit ? "Edit snapshot entry" : "Add snapshot"}
      </h1>
      <p className="pageSubtitle">
        {isEdit
          ? "Update balances or label. The original date and FX rate are preserved."
          : `Record a new net worth snapshot for ${user}.`}
      </p>

      {error && <div className="errorBox">{error}</div>}
      {notFound && (
        <div className="errorBox">
          That entry could not be found. It may have been deleted.
        </div>
      )}

      {loading ? (
        <p className="muted">Loading entry…</p>
      ) : notFound ? null : (
        <SnapshotForm
          user={user}
          mode={isEdit ? "edit" : "create"}
          editDate={editDate}
          editEntryId={editEntryId}
          initial={initial}
          categorySuggestions={categorySuggestions}
          accountSuggestions={accountSuggestions}
          lastEntry={isEdit ? null : lastEntry}
        />
      )}
    </div>
  );
}

export default function NewSnapshotPage({
  params,
}: {
  params: { user: string };
}) {
  const user = decodeURIComponent(params.user);
  return (
    <Suspense
      fallback={
        <div className="page">
          <p className="muted">Loading…</p>
        </div>
      }
    >
      <NewOrEdit user={user} />
    </Suspense>
  );
}
