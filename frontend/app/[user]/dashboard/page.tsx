"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ApiError,
  getAllocation,
  getAttribution,
  getGrowth,
  getTrend,
  getXirr,
} from "@/lib/api";
import type {
  AllocationResponse,
  AttributionResponse,
  GrowthResponse,
  TrendResponse,
  XirrResponse,
} from "@/lib/types";
import { useCurrency } from "@/components/CurrencyProvider";
import { formatMoney, formatPct } from "@/lib/format";
import TrendChart from "@/components/charts/TrendChart";
import AllocationChart from "@/components/charts/AllocationChart";
import AssetClassChart from "@/components/charts/AssetClassChart";
import AllocationDriftChart from "@/components/charts/AllocationDriftChart";
import XirrCard from "@/components/charts/XirrCard";
import StatTile, { type StatTileProps } from "@/components/StatTile";
import CurrencyExposure from "@/components/analytics/CurrencyExposure";
import AssetsLiabilities from "@/components/analytics/AssetsLiabilities";
import AttributionCard from "@/components/analytics/AttributionCard";
import LiquidityCard from "@/components/analytics/LiquidityCard";
import TargetAllocationCard from "@/components/analytics/TargetAllocationCard";
import Concentration from "@/components/analytics/Concentration";
import MilestoneRibbon from "@/components/analytics/MilestoneRibbon";
import { debtRatio } from "@/components/analytics/compute";
import GoalCard from "@/components/goal/GoalCard";
import styles from "./dashboard.module.css";

function growthTile(
  label: string,
  metric: { value: number; pct: number | null } | null,
  currency: "INR" | "USD",
  sub?: string,
): StatTileProps {
  if (!metric) {
    return { label, value: null, sub };
  }
  const positive = metric.value >= 0;
  return {
    label,
    value: `${positive ? "+" : ""}${formatMoney(metric.value, currency)}`,
    delta:
      metric.pct !== null
        ? { text: formatPct(metric.pct), tone: positive ? "pos" : "neg" }
        : null,
    sub,
  };
}

export default function DashboardPage({
  params,
}: {
  params: { user: string };
}) {
  const user = decodeURIComponent(params.user);
  const { currency, ready } = useCurrency();

  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [allocation, setAllocation] = useState<AllocationResponse | null>(null);
  const [growth, setGrowth] = useState<GrowthResponse | null>(null);
  const [xirr, setXirr] = useState<XirrResponse | null>(null);
  const [attribution, setAttribution] = useState<AttributionResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setEmpty(false);
    try {
      const [trendRes, growthRes, xirrRes, attributionRes] = await Promise.all([
        getTrend(user, { currency }),
        getGrowth(user, { currency }),
        getXirr(user, { currency }),
        getAttribution(user, { currency }),
      ]);
      setTrend(trendRes);
      setGrowth(growthRes);
      setXirr(xirrRes);
      setAttribution(attributionRes);

      if (!trendRes.series || trendRes.series.length === 0) {
        setEmpty(true);
        setAllocation(null);
      } else {
        // allocation defaults to the latest date with data
        const allocRes = await getAllocation(user, { currency });
        setAllocation(allocRes);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load dashboard data.",
      );
    } finally {
      setLoading(false);
    }
  }, [user, currency]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const ratio = allocation ? debtRatio(allocation) : null;
  const spark = trend?.series.map((p) => p.net_worth) ?? [];

  const kpiTiles: StatTileProps[] = allocation
    ? [
        {
          label: `Net worth · ${currency}`,
          value: formatMoney(allocation.net_worth, currency),
          emphasis: true,
          spark: spark.length >= 2 ? spark : undefined,
          delta:
            growth?.all_time && growth.all_time.pct !== null
              ? {
                  text: formatPct(growth.all_time.pct),
                  tone: growth.all_time.value >= 0 ? "pos" : "neg",
                }
              : null,
        },
        {
          label: "Assets",
          value: formatMoney(allocation.total_assets, currency),
        },
        {
          label: "Liabilities",
          value: formatMoney(allocation.total_liabilities, currency),
        },
        {
          label: "Debt ratio",
          value: ratio === null ? null : formatPct(ratio * 100).replace("+", ""),
          delta:
            ratio === null
              ? null
              : {
                  text: ratio < 0.4 ? "healthy" : ratio < 1 ? "watch" : "high",
                  tone: ratio < 0.4 ? "pos" : ratio < 1 ? "flat" : "neg",
                },
        },
        growthTile("Month over month", growth?.mom ?? null, currency),
        growthTile("Year over year", growth?.yoy ?? null, currency),
        growthTile(
          "All time",
          growth?.all_time ?? null,
          currency,
          growth?.all_time?.from_date
            ? `since ${growth.all_time.from_date}`
            : undefined,
        ),
        {
          label: "Annualized (XIRR)",
          value:
            xirr && xirr.overall !== null
              ? formatPct(xirr.overall * 100)
              : null,
          sub: xirr?.from_date ? `since ${xirr.from_date}` : undefined,
        },
      ]
    : [];

  return (
    <div className="page">
      <div className={styles.headerRow}>
        <div>
          <h1 className="pageTitle">{user}&rsquo;s dashboard</h1>
          <p className="pageSubtitle" style={{ margin: 0 }}>
            Net worth in {currency}
          </p>
        </div>
        <Link href={`/${user}/new`} className="btn btnPrimary">
          + Add entry
        </Link>
      </div>

      {loading && <p className="muted">Loading…</p>}
      {error && <div className="errorBox">{error}</div>}

      {!loading && !error && empty && (
        <div className="card" style={{ marginTop: 20 }}>
          <div className="emptyState">
            <p>No snapshots yet for {user}.</p>
            <Link href={`/${user}/new`} className="btn btnPrimary">
              Create the first snapshot
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && !empty && (
        <>
          {allocation && (
            <div style={{ marginTop: 20 }}>
              <div className="hero">
                <p className="heroLabel">Total net worth · {currency}</p>
                <div className="heroValue">
                  {formatMoney(allocation.net_worth, currency)}
                </div>
                <div className="heroMeta">
                  <span>as of {allocation.date}</span>
                  {growth?.all_time && (
                    <span className="heroDelta">
                      {growth.all_time.value >= 0 ? "▲" : "▼"}{" "}
                      {formatMoney(growth.all_time.value, currency)} ·{" "}
                      {formatPct(growth.all_time.pct)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {allocation && (
            <div className={styles.ribbonWrap}>
              <MilestoneRibbon
                netWorth={allocation.net_worth}
                currency={currency}
              />
            </div>
          )}

          {allocation && (
            <div className={styles.kpiStrip}>
              {kpiTiles.map((t) => (
                <StatTile key={t.label} {...t} />
              ))}
            </div>
          )}

          <div className="sectionLabel">
            Composition <span>trend &amp; allocation</span>
          </div>
          <div className={styles.bento}>
            {trend && (
              <div className={`card ${styles.spanTrend}`}>
                <TrendChart
                  series={trend.series}
                  currency={currency}
                  user={user}
                />
              </div>
            )}
            {allocation && (
              <div className={`card ${styles.spanAlloc}`}>
                <AllocationChart allocation={allocation} currency={currency} />
              </div>
            )}
          </div>

          <div className="sectionLabel">
            Asset class <span>allocation &amp; returns</span>
          </div>
          <div className={styles.bento}>
            {allocation && (
              <div className={`card ${styles.spanAlloc}`}>
                <AssetClassChart allocation={allocation} currency={currency} />
              </div>
            )}
            {xirr && (
              <div className={`card ${styles.spanTrend}`}>
                <XirrCard xirr={xirr} />
              </div>
            )}
          </div>

          <div className="sectionLabel">
            Allocation over time <span>drift &amp; targets</span>
          </div>
          <div className={styles.bento}>
            <div className={`card ${styles.spanTrend}`}>
              <AllocationDriftChart user={user} currency={currency} />
            </div>
            {allocation && (
              <div className={`card ${styles.spanAlloc}`}>
                <TargetAllocationCard
                  user={user}
                  currency={currency}
                  allocation={allocation}
                />
              </div>
            )}
          </div>

          <div className="sectionLabel">
            Insights <span>single-snapshot analytics</span>
          </div>
          <div className={styles.insights}>
            {allocation && (
              <div className="card">
                <AssetsLiabilities
                  allocation={allocation}
                  currency={currency}
                />
              </div>
            )}
            {allocation && (
              <div className="card">
                <CurrencyExposure
                  allocation={allocation}
                  currency={currency}
                />
              </div>
            )}
            {allocation && (
              <div className="card">
                <Concentration allocation={allocation} currency={currency} />
              </div>
            )}
            {allocation && (
              <div className="card">
                <LiquidityCard allocation={allocation} currency={currency} />
              </div>
            )}
            {attribution && (
              <div className="card">
                <AttributionCard
                  attribution={attribution}
                  currency={currency}
                />
              </div>
            )}
            {allocation && (
              <div className="card">
                <GoalCard
                  user={user}
                  currency={currency}
                  netWorth={allocation.net_worth}
                  series={trend?.series ?? []}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
