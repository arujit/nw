"use client";

import type { AllocationResponse, Currency } from "@/lib/types";
import { formatMoney, formatPct } from "@/lib/format";
import { debtRatio } from "./compute";
import styles from "./analytics.module.css";

function ratioCaption(ratio: number): string {
  if (ratio <= 0.2) return "Very low leverage";
  if (ratio <= 0.4) return "Comfortable leverage";
  if (ratio <= 0.6) return "Moderate leverage";
  if (ratio < 1) return "Elevated leverage";
  return "Liabilities exceed assets";
}

export default function AssetsLiabilities({
  allocation,
  currency,
}: {
  allocation: AllocationResponse;
  currency: Currency;
}) {
  const assets = allocation.total_assets;
  const liabilities = allocation.total_liabilities;
  const scale = Math.max(assets, liabilities, 1);
  const ratio = debtRatio(allocation);

  return (
    <div>
      <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
        Assets vs liabilities
      </h3>

      <div className={styles.body}>
        <div className={styles.compareRow}>
          <div className={styles.compareHead}>
            <span>Assets</span>
            <span className="num amount">{formatMoney(assets, currency)}</span>
          </div>
          <div className={styles.track}>
            <div
              className={`${styles.fill} ${styles.fillAsset}`}
              style={{ width: `${(assets / scale) * 100}%` }}
            />
          </div>
        </div>

        <div className={styles.compareRow}>
          <div className={styles.compareHead}>
            <span>Liabilities</span>
            <span className="num amount">
              {formatMoney(liabilities, currency)}
            </span>
          </div>
          <div className={styles.track}>
            <div
              className={`${styles.fill} ${styles.fillLiability}`}
              style={{ width: `${(liabilities / scale) * 100}%` }}
            />
          </div>
        </div>

        <div className={styles.meter}>
          <div className={styles.meterHead}>
            <span className={styles.meterLabel}>Debt-to-asset ratio</span>
            <span className={styles.meterValue}>
              {ratio === null ? "—" : formatPct(ratio * 100).replace("+", "")}
            </span>
          </div>
          <div className={styles.track}>
            <div
              className={`${styles.fill} ${styles.fillLiability}`}
              style={{ width: `${Math.min((ratio ?? 0) * 100, 100)}%` }}
            />
          </div>
          <span className={styles.meterCaption}>
            {ratio === null ? "No assets recorded yet" : ratioCaption(ratio)}
          </span>
        </div>
      </div>
    </div>
  );
}
