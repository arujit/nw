"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApiError,
  deleteSnapshot,
  getSnapshot,
} from "@/lib/api";
import type { DateFile, Entry } from "@/lib/types";
import { useCurrency } from "@/components/CurrencyProvider";
import { formatDate, formatMoney, formatTimestamp } from "@/lib/format";
import Modal from "@/components/Modal";
import styles from "./page.module.css";

export default function SnapshotDatePage({
  params,
}: {
  params: { user: string; date: string };
}) {
  const user = decodeURIComponent(params.user);
  const date = params.date;
  const router = useRouter();
  const { currency, ready } = useCurrency();

  const [file, setFile] = useState<DateFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const f = await getSnapshot(user, date);
      setFile(f);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(
          err instanceof ApiError ? err.message : "Unable to load entries.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [user, date]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteSnapshot(user, date, pendingDelete.entry_id);
      const wasLast = (file?.entries.length ?? 0) <= 1;
      setPendingDelete(null);
      if (wasLast) {
        // The date file is removed server-side; go back to the list.
        router.push(`/${user}/snapshots`);
        router.refresh();
      } else {
        await load();
      }
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : "Failed to delete entry.",
      );
    } finally {
      setDeleting(false);
    }
  }

  function moneyFor(entry: Entry): number {
    return currency === "INR"
      ? entry.summary.net_worth_inr
      : entry.summary.net_worth_usd;
  }

  return (
    <div className="page">
      <Link href={`/${user}/snapshots`} className={styles.backLink}>
        ← All snapshots
      </Link>
      <h1 className="pageTitle">{formatDate(date)}</h1>
      <p className="pageSubtitle">
        {file
          ? `${file.entries.length} ${
              file.entries.length === 1 ? "entry" : "entries"
            }`
          : ""}
      </p>

      {loading && <p className="muted">Loading…</p>}
      {error && <div className="errorBox">{error}</div>}
      {notFound && (
        <div className="card">
          <div className="emptyState">
            <p>No entries found for this date.</p>
            <Link href={`/${user}/snapshots`} className="btn">
              Back to snapshots
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && file && (
        <div className="grid">
          {file.entries.map((entry) => (
            <div key={entry.entry_id} className="card">
              <div className={styles.entryHead}>
                <div>
                  <div className={styles.entryLabel}>
                    {entry.label || "Untitled entry"}
                  </div>
                  <div className={styles.entryTime}>
                    {formatTimestamp(entry.timestamp)}
                  </div>
                </div>
                <div className={styles.entryActions}>
                  <Link
                    href={`/${user}/new?date=${date}&entry=${entry.entry_id}`}
                    className="btn"
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    className="btn btnDanger"
                    onClick={() => {
                      setDeleteError(null);
                      setPendingDelete(entry);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className={styles.entryStats}>
                <div>
                  <span className="muted">Net worth </span>
                  <strong>{formatMoney(moneyFor(entry), currency)}</strong>
                </div>
                <div>
                  <span className="muted">FX rate </span>
                  <strong>1 USD = ₹{entry.fx.usd_to_inr}</strong>{" "}
                  <span className="muted">({entry.fx.source})</span>
                </div>
                {entry.fx.fx_cached && (
                  <span className="badge badgeWarn">FX estimated</span>
                )}
              </div>

              <div className={styles.categories}>
                {entry.categories.map((cat, ci) => (
                  <div key={ci} className={styles.categoryBlock}>
                    <div className={styles.categoryName}>{cat.name}</div>
                    <table className={styles.acctTable}>
                      <tbody>
                        {cat.accounts.map((acct, ai) => (
                          <tr key={ai}>
                            <td>{acct.name}</td>
                            <td className={styles.acctType}>
                              {acct.type === "liability" ? "Liability" : "Asset"}
                            </td>
                            <td className={styles.acctBalance}>
                              {formatMoney(acct.balance, acct.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {pendingDelete && (
        <Modal
          title="Delete entry?"
          onClose={() => !deleting && setPendingDelete(null)}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btnDanger"
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </>
          }
        >
          <p>
            This permanently removes the{" "}
            <strong>{pendingDelete.label || "untitled"}</strong> entry from{" "}
            {formatDate(date)}. This cannot be undone.
          </p>
          {(file?.entries.length ?? 0) <= 1 && (
            <p className="muted">
              This is the only entry for this date, so the date will be removed
              entirely.
            </p>
          )}
          {deleteError && (
            <div className="errorBox" style={{ marginTop: 12 }}>
              {deleteError}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
