"use client";

import { useChartColors } from "./ThemeProvider";
import styles from "./StatTile.module.css";

export type DeltaTone = "pos" | "neg" | "flat";

export interface StatTileProps {
  label: string;
  value: string | null;
  delta?: { text: string; tone: DeltaTone } | null;
  sub?: string;
  emphasis?: boolean;
  spark?: number[];
}

function Sparkline({ points, color }: { points: number[]; color: string }) {
  if (points.length < 2) return null;
  const w = 96;
  const h = 28;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = w / (points.length - 1);
  const path = points
    .map((p, i) => {
      const x = i * step;
      const y = h - ((p - min) / span) * h;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      className={styles.spark}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={path} fill="none" stroke={color} strokeWidth={2} />
    </svg>
  );
}

export default function StatTile({
  label,
  value,
  delta,
  sub,
  emphasis,
  spark,
}: StatTileProps) {
  const colors = useChartColors();
  const hasData = value !== null;

  return (
    <div className={emphasis ? styles.tileEmphasis : styles.tile}>
      <div className={styles.label}>{label}</div>
      {hasData ? (
        <div className={styles.value}>{value}</div>
      ) : (
        <div className={styles.noData}>Not enough data</div>
      )}
      <div className={styles.footer}>
        {delta && (
          <span
            className={
              delta.tone === "pos"
                ? styles.deltaPos
                : delta.tone === "neg"
                  ? styles.deltaNeg
                  : styles.deltaFlat
            }
          >
            {delta.text}
          </span>
        )}
        {sub && <span className={styles.sub}>{sub}</span>}
        {spark && spark.length >= 2 && (
          <Sparkline points={spark} color={colors.line} />
        )}
      </div>
    </div>
  );
}
