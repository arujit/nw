"use client";

import type { AttributionResponse, Currency } from "@/lib/types";
import { formatMoney, formatPct } from "@/lib/format";
import styles from "./analytics.module.css";

function signed(value: number, currency: Currency): string {
  return `${value >= 0 ? "+" : ""}${formatMoney(value, currency)}`;
}

// Splits the all-time net-worth change into money you added (contributions)
// vs. market movement (the residual). Bars are sized by absolute magnitude so
// a negative market gain still reads clearly.
export default function AttributionCard({
  attribution,
  currency,
}: {
  attribution: AttributionResponse;
  currency: Currency;
}) {
  const { net_change, contributions, market_gain, market_gain_pct } =
    attribution;

  if (
    net_change === null ||
    contributions === null ||
    market_gain === null
  ) {
    return (
      <div>
        <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
          Growth attribution
        </h3>
        <p className={styles.empty}>
          Needs at least two snapshots to attribute growth.
        </p>
      </div>
    );
  }

  const scale = Math.max(
    Math.abs(contributions),
    Math.abs(market_gain),
    Math.abs(net_change),
    1,
  );

  return (
    <div>
      <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
        Growth attribution
      </h3>

      <div className={styles.body}>
        <div className={styles.meter}>
          <div className={styles.meterHead}>
            <span className={styles.meterLabel}>Net change</span>
            <span className={styles.meterValue}>{signed(net_change, currency)}</span>
          </div>
          {attribution.from_date && (
            <span className={styles.meterCaption}>
              since {attribution.from_date}
            </span>
          )}
        </div>

        <div className={styles.compareRow}>
          <div className={styles.compareHead}>
            <span>Contributions</span>
            <span className="num amount">{signed(contributions, currency)}</span>
          </div>
          <div className={styles.track}>
            <div
              className={`${styles.fill} ${styles.fillAsset}`}
              style={{ width: `${(Math.abs(contributions) / scale) * 100}%` }}
            />
          </div>
        </div>

        <div className={styles.compareRow}>
          <div className={styles.compareHead}>
            <span>Market gain</span>
            <span className="num amount">{signed(market_gain, currency)}</span>
          </div>
          <div className={styles.track}>
            <div
              className={styles.fill}
              style={{
                width: `${(Math.abs(market_gain) / scale) * 100}%`,
                background: market_gain >= 0 ? "var(--gold)" : "var(--danger)",
              }}
            />
          </div>
          <span className={styles.meterCaption}>
            {market_gain_pct === null
              ? "Return on invested capital unavailable"
              : `${formatPct(market_gain_pct)} on invested capital`}
          </span>
        </div>
      </div>
    </div>
  );
}
