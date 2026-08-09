"use client";

import type { AllocationResponse, Currency } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { useChartColors } from "@/components/ThemeProvider";
import { currencyExposure } from "./compute";
import styles from "./analytics.module.css";

export default function CurrencyExposure({
  allocation,
  currency,
}: {
  allocation: AllocationResponse;
  currency: Currency;
}) {
  const colors = useChartColors();
  const exp = currencyExposure(allocation);

  const segments: { code: Currency; value: number; pct: number; color: string }[] =
    [
      { code: "INR", value: exp.inr, pct: exp.inrPct, color: colors.pie[0] },
      { code: "USD", value: exp.usd, pct: exp.usdPct, color: colors.pie[2] },
    ];

  return (
    <div>
      <h3 className="cardTitle" style={{ margin: "0 0 18px" }}>
        Currency exposure
      </h3>

      {exp.total <= 0 ? (
        <div className={styles.empty}>No asset data to show.</div>
      ) : (
        <div className={styles.body}>
          <div
            className={styles.splitBar}
            role="img"
            aria-label={`INR ${exp.inrPct.toFixed(0)} percent, USD ${exp.usdPct.toFixed(0)} percent`}
          >
            {segments.map((s) =>
              s.pct > 0 ? (
                <div
                  key={s.code}
                  className={styles.splitSeg}
                  style={{ width: `${s.pct}%`, background: s.color }}
                />
              ) : null,
            )}
          </div>

          <div className={styles.legend}>
            {segments.map((s) => (
              <div key={s.code} className={styles.legendRow}>
                <span
                  className={styles.swatch}
                  style={{ background: s.color }}
                />
                <span className={styles.legendName}>{s.code} assets</span>
                <span className={styles.legendVal}>
                  {formatMoney(s.value, currency)}
                </span>
                <span className={styles.legendPct}>{s.pct.toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
