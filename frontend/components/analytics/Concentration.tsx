"use client";

import type { AllocationResponse, Currency } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { concentration } from "./compute";
import styles from "./analytics.module.css";

function diversificationCaption(pct: number, count: number): string {
  if (count <= 1) return "Single holding";
  if (pct >= 80) return "Well spread across holdings";
  if (pct >= 55) return "Reasonably diversified";
  if (pct >= 35) return "Somewhat concentrated";
  return "Highly concentrated";
}

export default function Concentration({
  allocation,
  currency,
}: {
  allocation: AllocationResponse;
  currency: Currency;
}) {
  const c = concentration(allocation);

  return (
    <div>
      <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
        Concentration
      </h3>

      {c.accountCount === 0 ? (
        <div className={styles.empty}>No asset data to show.</div>
      ) : (
        <div className={styles.body}>
          <div className={styles.stats}>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Largest holding</span>
              <span className={styles.statValue}>
                {c.largestPct.toFixed(1)}%
              </span>
              <span className={styles.statSub}>
                {c.largestName} · {formatMoney(c.largestValue, currency)}
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Top 3 share</span>
              <span className={styles.statValue}>{c.top3Pct.toFixed(1)}%</span>
              <span className={styles.statSub}>
                of {c.accountCount} account{c.accountCount === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          <div className={styles.meter}>
            <div className={styles.meterHead}>
              <span className={styles.meterLabel}>Diversification</span>
              <span className={styles.meterValue}>
                {c.effectiveN.toFixed(1)}
                <span
                  className="muted"
                  style={{ fontSize: 13, fontWeight: 600 }}
                >
                  {" "}
                  eff.
                </span>
              </span>
            </div>
            <div className={styles.track}>
              <div
                className={`${styles.fill} ${styles.fillAsset}`}
                style={{ width: `${Math.min(c.diversificationPct, 100)}%` }}
              />
            </div>
            <span className={styles.meterCaption}>
              {diversificationCaption(c.diversificationPct, c.accountCount)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
