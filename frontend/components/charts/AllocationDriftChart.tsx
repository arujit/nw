"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Currency, GroupedTrendResponse } from "@/lib/types";
import { getGroupedTrend } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { assetClassColor, assetClassLabel } from "@/lib/assetClass";
import { useChartColors } from "@/components/ThemeProvider";
import styles from "./TrendChart.module.css";

interface Row {
  date: string;
  [key: string]: number | string;
}

// Normalize each snapshot's asset-class net values into percentages of that
// day's asset total (negatives clamped to 0), yielding a 100%-stacked series.
function toPercentRows(grouped: GroupedTrendResponse): Row[] {
  return grouped.series.map((p) => {
    const positives: Record<string, number> = {};
    let total = 0;
    for (const k of grouped.keys) {
      const v = Math.max(0, Number(p[k] ?? 0));
      positives[k] = v;
      total += v;
    }
    const row: Row = { date: String(p.date) };
    for (const k of grouped.keys) {
      row[k] = total > 0 ? (positives[k] / total) * 100 : 0;
    }
    return row;
  });
}

interface TooltipProps {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}

function DriftTooltip({ active, payload, label }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const sorted = [...payload].sort((a, b) => b.value - a.value);
  return (
    <div className={styles.tooltip}>
      <div className={styles.tooltipDate}>{label ? formatDate(label) : ""}</div>
      {sorted.map((p) => (
        <div key={p.name} className={styles.groupedRow}>
          <span className={styles.groupedSwatch} style={{ background: p.color }} />
          <span className={styles.groupedName}>{assetClassLabel(p.name)}</span>
          <span className={styles.groupedValue}>{p.value.toFixed(1)}%</span>
        </div>
      ))}
    </div>
  );
}

export default function AllocationDriftChart({
  user,
  currency,
}: {
  user: string;
  currency: Currency;
}) {
  const [grouped, setGrouped] = useState<GroupedTrendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const colors = useChartColors();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    getGroupedTrend(user, { currency, group_by: "asset_class" })
      .then((r) => active && setGrouped(r))
      .catch(() => active && setError(true))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [user, currency]);

  const rows = useMemo(() => (grouped ? toPercentRows(grouped) : []), [grouped]);

  // Keep only classes that hold a positive share on some day (drops e.g. an
  // always-negative "liability" class that clamps to 0).
  const keys = useMemo(() => {
    if (!grouped) return [];
    return grouped.keys.filter((k) =>
      rows.some((r) => Number(r[k] ?? 0) > 0),
    );
  }, [grouped, rows]);

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Allocation drift{" "}
          <span className="muted" style={{ fontWeight: 400 }}>
            asset-class mix over time
          </span>
        </h3>
      </div>

      {loading ? (
        <div className="emptyState">Loading…</div>
      ) : error ? (
        <div className="emptyState">Unable to load allocation drift.</div>
      ) : !grouped || rows.length < 2 ? (
        <div className="emptyState">
          Needs at least two snapshots to show drift.
        </div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart
              data={rows}
              margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
              stackOffset="none"
            >
              <CartesianGrid
                strokeDasharray="2 5"
                stroke={colors.grid}
                vertical={false}
              />
              <XAxis
                dataKey="date"
                tickFormatter={formatDate}
                tick={{ fontSize: 12, fill: colors.axis }}
                tickLine={false}
                axisLine={{ stroke: colors.grid }}
                minTickGap={32}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 12, fill: colors.axis }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip content={<DriftTooltip />} />
              {keys.map((key) => (
                <Area
                  key={key}
                  type="monotone"
                  dataKey={key}
                  name={key}
                  stackId="alloc"
                  stroke={assetClassColor(key, colors.pie)}
                  fill={assetClassColor(key, colors.pie)}
                  fillOpacity={0.75}
                  strokeWidth={1}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
          <div className={styles.groupedLegend}>
            {keys.map((key) => (
              <span key={key} className={styles.legendItem}>
                <span
                  className={styles.groupedSwatch}
                  style={{ background: assetClassColor(key, colors.pie) }}
                />
                {assetClassLabel(key)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
