"use client";

import type { Currency, GrowthResponse } from "@/lib/types";
import { formatMoney, formatPct } from "@/lib/format";
import styles from "./GrowthCards.module.css";

interface CardData {
  label: string;
  value: number | null;
  pct: number | null;
  sub?: string;
}

export default function GrowthCards({
  growth,
  currency,
}: {
  growth: GrowthResponse;
  currency: Currency;
}) {
  const cards: CardData[] = [
    {
      label: "Month over month",
      value: growth.mom?.value ?? null,
      pct: growth.mom?.pct ?? null,
    },
    {
      label: "Year over year",
      value: growth.yoy?.value ?? null,
      pct: growth.yoy?.pct ?? null,
    },
    {
      label: "All time",
      value: growth.all_time?.value ?? null,
      pct: growth.all_time?.pct ?? null,
      sub: growth.all_time?.from_date
        ? `since ${growth.all_time.from_date}`
        : undefined,
    },
  ];

  return (
    <div className={styles.row}>
      {cards.map((c) => {
        const hasData = c.value !== null;
        const positive = (c.value ?? 0) >= 0;
        return (
          <div key={c.label} className="card">
            <div className={styles.label}>{c.label}</div>
            {hasData ? (
              <>
                <div
                  className={positive ? styles.valuePos : styles.valueNeg}
                >
                  {positive ? "+" : ""}
                  {formatMoney(c.value as number, currency)}
                </div>
                <div
                  className={
                    positive ? styles.badgePos : styles.badgeNeg
                  }
                >
                  {formatPct(c.pct)}
                </div>
              </>
            ) : (
              <div className={styles.noData}>Not enough data</div>
            )}
            {c.sub && <div className={styles.sub}>{c.sub}</div>}
          </div>
        );
      })}
    </div>
  );
}
