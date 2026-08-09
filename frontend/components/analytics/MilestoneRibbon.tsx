"use client";

import type { Currency } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { nearestMilestone } from "./compute";
import styles from "./analytics.module.css";

export default function MilestoneRibbon({
  netWorth,
  currency,
}: {
  netWorth: number;
  currency: Currency;
}) {
  const m = nearestMilestone(netWorth);
  if (m.crossed === null || m.next === null) return null;

  return (
    <div className={styles.ribbon}>
      <span className={styles.ribbonMark} aria-hidden="true">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 21h8M12 17v4M6 3h12l-1.5 7.5a5 5 0 0 1-9 0z" />
        </svg>
      </span>
      <span className={styles.ribbonText}>
        Crossed <strong>{formatMoney(m.crossed, currency)}</strong> · next up{" "}
        <strong>{formatMoney(m.next, currency)}</strong>
      </span>
      <div className={styles.ribbonProgress}>
        <div className={styles.ribbonTrack}>
          <div
            className={styles.ribbonFill}
            style={{ width: `${Math.min(m.pctToNext, 100)}%` }}
          />
        </div>
        <span className={styles.ribbonPct}>{m.pctToNext.toFixed(0)}%</span>
      </div>
    </div>
  );
}
