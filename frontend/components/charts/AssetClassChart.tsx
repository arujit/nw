"use client";

import { useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { AllocationResponse, Currency } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { assetClassColor, assetClassLabel } from "@/lib/assetClass";
import { useChartColors } from "@/components/ThemeProvider";
import styles from "./AllocationChart.module.css";

interface Slice {
  key: string; // asset_class key or account name (drill)
  name: string; // display label
  value: number;
  pct?: number | null;
}

function slicePct(slice: Slice, total: number): string {
  if (slice.pct !== null && slice.pct !== undefined) {
    return slice.pct.toFixed(1);
  }
  return total > 0 ? ((slice.value / total) * 100).toFixed(1) : "0";
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: Slice }[];
  currency: Currency;
  total: number;
}

function AllocTooltip({ active, payload, currency, total }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const slice = payload[0].payload;
  return (
    <div className={styles.tooltip}>
      <div className={styles.tooltipName}>{slice.name}</div>
      <div className={styles.tooltipValue}>
        {formatMoney(slice.value, currency)} · {slicePct(slice, total)}%
      </div>
    </div>
  );
}

// Allocation grouped by asset-class. Mirrors AllocationChart but keyed on the
// per-account `asset_class` tag; clicking a slice drills into its accounts.
export default function AssetClassChart({
  allocation,
  currency,
}: {
  allocation: AllocationResponse;
  currency: Currency;
}) {
  const [drill, setDrill] = useState<string | null>(null);
  const { pie: COLORS } = useChartColors();

  // Asset total per class (assets only, matching the backend's asset-based pct).
  const assetTotalByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of allocation.by_account) {
      if (a.type === "asset" && a.value > 0) {
        map.set(a.asset_class, (map.get(a.asset_class) ?? 0) + a.value);
      }
    }
    return map;
  }, [allocation.by_account]);

  const classSlices = useMemo<Slice[]>(
    () =>
      allocation.by_asset_class
        .map((c) => ({
          key: c.asset_class,
          name: assetClassLabel(c.asset_class),
          value: assetTotalByClass.get(c.asset_class) ?? 0,
          pct: c.pct,
        }))
        .filter((s) => s.value > 0),
    [allocation.by_asset_class, assetTotalByClass],
  );

  const drillAccounts = useMemo<Slice[]>(() => {
    if (!drill) return [];
    return allocation.by_account
      .filter((a) => a.asset_class === drill && a.type === "asset" && a.value > 0)
      .map((a) => ({ key: a.name, name: a.name, value: a.value, pct: null }));
  }, [allocation.by_account, drill]);

  const slices: Slice[] = drill ? drillAccounts : classSlices;
  const total = slices.reduce((sum, s) => sum + s.value, 0);

  // Class slices use the stable per-class color; drilled account slices are
  // positional within the class.
  const sliceColor = (s: Slice, i: number) =>
    drill ? COLORS[i % COLORS.length] : assetClassColor(s.key, COLORS);

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Asset-class allocation{" "}
          <span className="muted" style={{ fontWeight: 400 }}>
            ({allocation.date})
          </span>
        </h3>
        {drill && (
          <button
            type="button"
            className={styles.back}
            onClick={() => setDrill(null)}
          >
            ← All asset classes
          </button>
        )}
      </div>

      {slices.length === 0 ? (
        <div className="emptyState">No asset data to show.</div>
      ) : (
        <div className={styles.layout}>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={95}
                paddingAngle={2}
                onClick={(_, index) => {
                  if (!drill) setDrill(slices[index].key);
                }}
              >
                {slices.map((s, i) => (
                  <Cell
                    key={s.key}
                    fill={sliceColor(s, i)}
                    cursor={drill ? "default" : "pointer"}
                  />
                ))}
              </Pie>
              <Tooltip
                content={<AllocTooltip currency={currency} total={total} />}
              />
            </PieChart>
          </ResponsiveContainer>

          <div className={styles.legend}>
            {slices.map((s, i) => (
              <button
                key={s.key}
                type="button"
                className={styles.legendRow}
                onClick={() => {
                  if (!drill) setDrill(s.key);
                }}
                disabled={!!drill}
              >
                <span
                  className={styles.swatch}
                  style={{ background: sliceColor(s, i) }}
                />
                <span className={styles.legendName}>{s.name}</span>
                <span className={styles.legendValue}>
                  {formatMoney(s.value, currency)}
                  <span className="muted"> · {slicePct(s, total)}%</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!drill && (
        <p className={styles.hint}>Tip: click a slice to see its accounts.</p>
      )}
    </div>
  );
}
