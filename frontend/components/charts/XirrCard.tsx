"use client";

import type { XirrResponse } from "@/lib/types";
import { assetClassLabel } from "@/lib/assetClass";
import styles from "./XirrCard.module.css";

function formatRate(rate: number | null): string {
  if (rate === null || rate === undefined) return "—";
  const pct = rate * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

function toneClass(rate: number | null): string {
  if (rate === null || rate === undefined) return styles.flat;
  return rate >= 0 ? styles.pos : styles.neg;
}

// Days between an ISO date and today (UTC), for the short-history hint.
function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return null;
  const then = Date.UTC(y, m - 1, d);
  const now = Date.now();
  return Math.round((now - then) / 86_400_000);
}

export default function XirrCard({ xirr }: { xirr: XirrResponse }) {
  const rows = xirr.by_asset_class.filter((r) => r.xirr !== null);
  const span = daysSince(xirr.from_date);
  const shortHistory = span !== null && span < 30;

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Annualized return{" "}
          <span className="muted" style={{ fontWeight: 400 }}>
            (XIRR)
          </span>
        </h3>
      </div>

      {xirr.overall === null ? (
        <div className="emptyState">
          Needs at least two snapshots to compute a return.
        </div>
      ) : (
        <>
          <div className={styles.overall}>
            <span className={styles.overallLabel}>Overall</span>
            <span className={`${styles.overallValue} ${toneClass(xirr.overall)}`}>
              {formatRate(xirr.overall)}
            </span>
            {xirr.from_date && (
              <span className="muted">since {xirr.from_date}</span>
            )}
          </div>

          {rows.length > 0 && (
            <div className={styles.list}>
              {rows.map((r) => (
                <div key={r.key} className={styles.row}>
                  <span className={styles.rowLabel}>
                    {assetClassLabel(r.key)}
                  </span>
                  <span className={`${styles.rowValue} ${toneClass(r.xirr)}`}>
                    {formatRate(r.xirr)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {shortHistory && (
            <p className={styles.hint}>
              Based on {span} day{span === 1 ? "" : "s"} of history — an
              annualized rate over such a short window swings widely. It settles
              as more snapshots accumulate.
            </p>
          )}
          <p className={styles.hint}>
            Money-weighted return; enter per-account contributions on each
            snapshot to separate deposits from market gains.
          </p>
        </>
      )}
    </div>
  );
}
