"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, getSnapshot, getSnapshotDates } from "@/lib/api";
import type { DateFile } from "@/lib/types";
import { useCurrency } from "@/components/CurrencyProvider";
import { formatDate, formatMoney } from "@/lib/format";

interface Row {
  date: string;
  count: number;
  netWorth: number;
  fxCached: boolean;
}

export default function SnapshotsPage({
  params,
}: {
  params: { user: string };
}) {
  const user = decodeURIComponent(params.user);
  const { currency, ready } = useCurrency();

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dates = await getSnapshotDates(user);
      const files = await Promise.all(
        dates.map((d) => getSnapshot(user, d)),
      );
      const built: Row[] = files.map((file: DateFile) => {
        const last = file.entries[file.entries.length - 1];
        const nw = last
          ? currency === "INR"
            ? last.summary.net_worth_inr
            : last.summary.net_worth_usd
          : 0;
        return {
          date: file.date,
          count: file.entries.length,
          netWorth: nw,
          fxCached: last ? last.fx.fx_cached : false,
        };
      });
      setRows(built);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to load snapshots.",
      );
    } finally {
      setLoading(false);
    }
  }, [user, currency]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  return (
    <div className="page">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 className="pageTitle">Snapshots</h1>
          <p className="pageSubtitle">
            End-of-day net worth per date, in {currency}
          </p>
        </div>
        <Link href={`/${user}/new`} className="btn btnPrimary">
          + Add entry
        </Link>
      </div>

      {loading && <p className="muted">Loading…</p>}
      {error && <div className="errorBox">{error}</div>}

      {!loading && !error && rows.length === 0 && (
        <div className="card">
          <div className="emptyState">
            <p>No snapshots recorded yet.</p>
            <Link href={`/${user}/new`} className="btn btnPrimary">
              Create the first snapshot
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Entries</th>
                <th>Net worth (EOD)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.date}>
                  <td>
                    <Link href={`/${user}/snapshots/${row.date}`}>
                      {formatDate(row.date)}
                    </Link>
                  </td>
                  <td>{row.count}</td>
                  <td>
                    {formatMoney(row.netWorth, currency)}{" "}
                    {row.fxCached && (
                      <span className="badge badgeWarn">FX estimated</span>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <Link
                      href={`/${user}/snapshots/${row.date}`}
                      className="btn"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
