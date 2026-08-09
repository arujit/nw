"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Currency, TrendPoint } from "@/lib/types";
import { formatCompact, formatDate, formatMoney } from "@/lib/format";
import { useChartColors } from "@/components/ThemeProvider";
import styles from "./TrendChart.module.css";

type RangeKey = "1M" | "3M" | "6M" | "1Y" | "All";

const RANGES: { key: RangeKey; days: number | null }[] = [
  { key: "1M", days: 31 },
  { key: "3M", days: 92 },
  { key: "6M", days: 183 },
  { key: "1Y", days: 366 },
  { key: "All", days: null },
];

function cutoffDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: TrendPoint;
  line?: string;
  dotBg?: string;
}

function TrendDot({ cx, cy, payload, line, dotBg }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const cached = payload.fx_cached;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4}
      fill={cached ? dotBg : line}
      stroke={line}
      strokeWidth={2}
    />
  );
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: TrendPoint }[];
  currency: Currency;
}

function TrendTooltip({ active, payload, currency }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className={styles.tooltip}>
      <div className={styles.tooltipDate}>{formatDate(point.date)}</div>
      <div className={styles.tooltipValue}>
        {formatMoney(point.net_worth, currency)}
      </div>
      {point.fx_cached && (
        <div className={styles.tooltipEstimated}>FX estimated</div>
      )}
    </div>
  );
}

export default function TrendChart({
  series,
  currency,
}: {
  series: TrendPoint[];
  currency: Currency;
}) {
  const [range, setRange] = useState<RangeKey>("6M");
  const colors = useChartColors();

  const filtered = useMemo(() => {
    const cfg = RANGES.find((r) => r.key === range);
    if (!cfg || cfg.days === null) return series;
    const cutoff = cutoffDate(cfg.days);
    return series.filter((p) => p.date >= cutoff);
  }, [series, range]);

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Net worth trend
        </h3>
        <div className={styles.ranges}>
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              className={range === r.key ? styles.rangeActive : styles.range}
              onClick={() => setRange(r.key)}
            >
              {r.key}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="emptyState">No data in this range.</div>
      ) : (
        <ResponsiveContainer width="100%" height={320}>
          <AreaChart
            data={filtered}
            margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
          >
            <defs>
              <linearGradient id="nwArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.line} stopOpacity={0.22} />
                <stop offset="100%" stopColor={colors.line} stopOpacity={0} />
              </linearGradient>
            </defs>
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
              tickFormatter={(v) => formatCompact(v as number, currency)}
              tick={{ fontSize: 12, fill: colors.axis }}
              tickLine={false}
              axisLine={false}
              width={70}
            />
            <Tooltip
              content={<TrendTooltip currency={currency} />}
              cursor={{ stroke: colors.cursor, strokeDasharray: "4 4" }}
            />
            <Area
              type="monotone"
              dataKey="net_worth"
              stroke={colors.line}
              strokeWidth={2.5}
              fill="url(#nwArea)"
              dot={<TrendDot line={colors.line} dotBg={colors.dotBg} />}
              activeDot={{
                r: 6,
                fill: colors.line,
                stroke: colors.dotBg,
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
