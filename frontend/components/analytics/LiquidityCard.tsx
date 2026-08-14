"use client";

import { useMemo } from "react";
import type { AllocationResponse, Currency } from "@/lib/types";
import { formatMoney, formatPct } from "@/lib/format";
import { assetClassLabel, isLiquidClass } from "@/lib/assetClass";
import styles from "./analytics.module.css";

// Liquid = readily sellable/accessible (cash, equity, crypto, commodities);
// illiquid = locked (real estate, debt instruments like EPF/PPF/NPS/bonds).
export default function LiquidityCard({
  allocation,
  currency,
}: {
  allocation: AllocationResponse;
  currency: Currency;
}) {
  const { liquid, illiquid, liquidClasses, illiquidClasses } = useMemo(() => {
    let liquid = 0;
    let illiquid = 0;
    const liquidClasses: { key: string; value: number }[] = [];
    const illiquidClasses: { key: string; value: number }[] = [];
    for (const c of allocation.by_asset_class) {
      if (c.value <= 0) continue; // assets only
      if (isLiquidClass(c.asset_class)) {
        liquid += c.value;
        liquidClasses.push({ key: c.asset_class, value: c.value });
      } else {
        illiquid += c.value;
        illiquidClasses.push({ key: c.asset_class, value: c.value });
      }
    }
    return { liquid, illiquid, liquidClasses, illiquidClasses };
  }, [allocation.by_asset_class]);

  const total = liquid + illiquid;
  const liquidPct = total > 0 ? (liquid / total) * 100 : 0;

  if (total <= 0) {
    return (
      <div>
        <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
          Liquidity
        </h3>
        <p className={styles.empty}>No asset data to show.</p>
      </div>
    );
  }

  const names = (rows: { key: string }[]) =>
    rows.map((r) => assetClassLabel(r.key)).join(", ");

  return (
    <div>
      <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
        Liquidity
      </h3>

      <div className={styles.body}>
        <div className={styles.splitBar}>
          <div
            className={styles.splitSeg}
            style={{ width: `${liquidPct}%`, background: "var(--accent)" }}
          />
          <div
            className={styles.splitSeg}
            style={{ width: `${100 - liquidPct}%`, background: "var(--gold)" }}
          />
        </div>

        <div className={styles.legend}>
          <div className={styles.legendRow}>
            <span className={styles.swatch} style={{ background: "var(--accent)" }} />
            <span className={styles.legendName}>Liquid</span>
            <span className={styles.legendVal}>{formatMoney(liquid, currency)}</span>
            <span className={styles.legendPct}>{liquidPct.toFixed(1)}%</span>
          </div>
          <div className={styles.legendRow}>
            <span className={styles.swatch} style={{ background: "var(--gold)" }} />
            <span className={styles.legendName}>Illiquid</span>
            <span className={styles.legendVal}>
              {formatMoney(illiquid, currency)}
            </span>
            <span className={styles.legendPct}>{(100 - liquidPct).toFixed(1)}%</span>
          </div>
        </div>

        <div className={styles.meter}>
          <div className={styles.meterHead}>
            <span className={styles.meterLabel}>Liquid share</span>
            <span className={styles.meterValue}>
              {formatPct(liquidPct).replace("+", "")}
            </span>
          </div>
          <span className={styles.meterCaption}>
            {liquidClasses.length > 0 && `Liquid: ${names(liquidClasses)}.`}
            {illiquidClasses.length > 0 && ` Locked: ${names(illiquidClasses)}.`}
          </span>
        </div>
      </div>
    </div>
  );
}
