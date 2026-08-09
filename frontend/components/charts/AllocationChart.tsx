"use client";

import { useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { AllocationResponse, Currency } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { useChartColors } from "@/components/ThemeProvider";
import styles from "./AllocationChart.module.css";

interface Slice {
  name: string;
  value: number;
  // Backend-supplied allocation percentage (asset-based). When null/undefined,
  // the percentage is derived from the slice's share of `total` (drill view).
  pct?: number | null;
}

// Resolve the displayed percentage: prefer the backend value, else derive it
// from the slice's share of the current pie total.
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

export default function AllocationChart({
  allocation,
  currency,
}: {
  allocation: AllocationResponse;
  currency: Currency;
}) {
  const [drill, setDrill] = useState<string | null>(null);
  const { pie: COLORS } = useChartColors();

  // Per spec §8, allocation is asset-based. Size each category slice by its
  // ASSET total (summed from by_account, liabilities excluded) and display the
  // backend's asset-based `by_category.pct`. For asset-only categories this is
  // identical to the previous net-value sizing.
  const assetTotalByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of allocation.by_account) {
      if (a.type === "asset" && a.value > 0) {
        map.set(a.category, (map.get(a.category) ?? 0) + a.value);
      }
    }
    return map;
  }, [allocation.by_account]);

  const assetCategories = useMemo<Slice[]>(
    () =>
      allocation.by_category
        .map((c) => ({
          name: c.name,
          value: assetTotalByCategory.get(c.name) ?? 0,
          pct: c.pct,
        }))
        .filter((s) => s.value > 0),
    [allocation.by_category, assetTotalByCategory],
  );

  const drillAccounts = useMemo<Slice[]>(() => {
    if (!drill) return [];
    return allocation.by_account
      .filter((a) => a.category === drill && a.type === "asset" && a.value > 0)
      .map((a) => ({ name: a.name, value: a.value, pct: null }));
  }, [allocation.by_account, drill]);

  const slices: Slice[] = drill ? drillAccounts : assetCategories;
  const total = slices.reduce((sum, s) => sum + s.value, 0);

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Allocation{" "}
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
            ← All categories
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
                  if (!drill) setDrill(slices[index].name);
                }}
              >
                {slices.map((s, i) => (
                  <Cell
                    key={s.name}
                    fill={COLORS[i % COLORS.length]}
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
                key={s.name}
                type="button"
                className={styles.legendRow}
                onClick={() => {
                  if (!drill) setDrill(s.name);
                }}
                disabled={!!drill}
              >
                <span
                  className={styles.swatch}
                  style={{ background: COLORS[i % COLORS.length] }}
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

      <div className={styles.summaryRow}>
        <div>
          <span className="muted">Total assets </span>
          <strong>{formatMoney(allocation.total_assets, currency)}</strong>
        </div>
        <div>
          <span className="muted">Total liabilities </span>
          <strong className={styles.liability}>
            {formatMoney(allocation.total_liabilities, currency)}
          </strong>
        </div>
        <div>
          <span className="muted">Net worth </span>
          <strong>{formatMoney(allocation.net_worth, currency)}</strong>
        </div>
      </div>
      {!drill && (
        <p className={styles.hint}>Tip: click a slice to see its accounts.</p>
      )}
    </div>
  );
}
