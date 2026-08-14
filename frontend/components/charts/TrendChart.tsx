"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  Currency,
  GroupBy,
  GroupedTrendPoint,
  GroupedTrendResponse,
  TrendPoint,
} from "@/lib/types";
import { getGroupedTrend } from "@/lib/api";
import { formatCompact, formatDate, formatMoney } from "@/lib/format";
import { assetClassColor, assetClassLabel } from "@/lib/assetClass";
import { useChartColors } from "@/components/ThemeProvider";
import styles from "./TrendChart.module.css";

type RangeKey = "1M" | "3M" | "6M" | "1Y" | "All";
type Breakdown = "none" | GroupBy;

const RANGES: { key: RangeKey; days: number | null }[] = [
  { key: "1M", days: 31 },
  { key: "3M", days: 92 },
  { key: "6M", days: 183 },
  { key: "1Y", days: 366 },
  { key: "All", days: null },
];

const BREAKDOWNS: { key: Breakdown; label: string }[] = [
  { key: "none", label: "Total" },
  { key: "asset_class", label: "Asset class" },
  { key: "category", label: "Category" },
];

function cutoffDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function keyLabel(key: string, breakdown: Breakdown): string {
  return breakdown === "asset_class" ? assetClassLabel(key) : key;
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

interface GroupedTooltipProps {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
  currency: Currency;
  breakdown: Breakdown;
}

function GroupedTooltip({
  active,
  payload,
  label,
  currency,
  breakdown,
}: GroupedTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const sorted = [...payload].sort((a, b) => b.value - a.value);
  return (
    <div className={styles.tooltip}>
      <div className={styles.tooltipDate}>{label ? formatDate(label) : ""}</div>
      {sorted.map((p) => (
        <div key={p.name} className={styles.groupedRow}>
          <span className={styles.groupedSwatch} style={{ background: p.color }} />
          <span className={styles.groupedName}>
            {keyLabel(p.name, breakdown)}
          </span>
          <span className={styles.groupedValue}>
            {formatMoney(p.value, currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function TrendChart({
  series,
  currency,
  user,
}: {
  series: TrendPoint[];
  currency: Currency;
  user: string;
}) {
  const [range, setRange] = useState<RangeKey>("6M");
  const [breakdown, setBreakdown] = useState<Breakdown>("none");
  const [grouped, setGrouped] = useState<GroupedTrendResponse | null>(null);
  const [groupedLoading, setGroupedLoading] = useState(false);
  const [groupedError, setGroupedError] = useState(false);
  const colors = useChartColors();

  useEffect(() => {
    if (breakdown === "none") return;
    let active = true;
    setGroupedLoading(true);
    setGroupedError(false);
    getGroupedTrend(user, { currency, group_by: breakdown })
      .then((r) => {
        if (active) setGrouped(r);
      })
      .catch(() => {
        if (active) {
          setGrouped(null);
          setGroupedError(true);
        }
      })
      .finally(() => {
        if (active) setGroupedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [breakdown, user, currency]);

  const cutoff = useMemo(() => {
    const cfg = RANGES.find((r) => r.key === range);
    return cfg && cfg.days !== null ? cutoffDate(cfg.days) : null;
  }, [range]);

  const filtered = useMemo(() => {
    if (!cutoff) return series;
    return series.filter((p) => p.date >= cutoff);
  }, [series, cutoff]);

  const groupedFiltered = useMemo<GroupedTrendPoint[]>(() => {
    if (!grouped) return [];
    if (!cutoff) return grouped.series;
    return grouped.series.filter((p) => String(p.date) >= cutoff);
  }, [grouped, cutoff]);

  const showGrouped = breakdown !== "none";
  const groupedReady =
    showGrouped && grouped && grouped.keys.length > 0 && groupedFiltered.length > 0;

  // Stable per-class color in asset-class mode; positional for categories.
  const groupColor = (key: string, i: number) =>
    breakdown === "asset_class"
      ? assetClassColor(key, colors.pie)
      : colors.pie[i % colors.pie.length];

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Net worth trend
        </h3>
        <div className={styles.controls}>
          <div className={styles.ranges}>
            {BREAKDOWNS.map((b) => (
              <button
                key={b.key}
                type="button"
                className={breakdown === b.key ? styles.rangeActive : styles.range}
                onClick={() => setBreakdown(b.key)}
              >
                {b.label}
              </button>
            ))}
          </div>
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
      </div>

      {!showGrouped &&
        (filtered.length === 0 ? (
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
        ))}

      {showGrouped &&
        (groupedLoading && !grouped ? (
          <div className="emptyState">Loading breakdown…</div>
        ) : groupedError ? (
          <div className="emptyState">Unable to load breakdown.</div>
        ) : !groupedReady ? (
          <div className="emptyState">No data in this range.</div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart
                data={groupedFiltered}
                margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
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
                  tickFormatter={(v) => formatCompact(v as number, currency)}
                  tick={{ fontSize: 12, fill: colors.axis }}
                  tickLine={false}
                  axisLine={false}
                  width={70}
                />
                <Tooltip
                  content={
                    <GroupedTooltip currency={currency} breakdown={breakdown} />
                  }
                  cursor={{ stroke: colors.cursor, strokeDasharray: "4 4" }}
                />
                {grouped!.keys.map((key, i) => (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    name={key}
                    stroke={groupColor(key, i)}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
            <div className={styles.groupedLegend}>
              {grouped!.keys.map((key, i) => (
                <span key={key} className={styles.legendItem}>
                  <span
                    className={styles.groupedSwatch}
                    style={{ background: groupColor(key, i) }}
                  />
                  {keyLabel(key, breakdown)}
                </span>
              ))}
            </div>
          </>
        ))}
    </div>
  );
}
