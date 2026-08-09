// Client-side analytics derived from a single allocation snapshot. Everything
// here works with just one snapshot (the common case) — no history required.

import type { AllocationResponse } from "@/lib/types";

export interface CurrencyExposure {
  inr: number;
  usd: number;
  total: number;
  inrPct: number;
  usdPct: number;
}

// Split of asset value by the account's original currency. `value` is already
// in the selected base currency; we group it by where it actually lives.
export function currencyExposure(a: AllocationResponse): CurrencyExposure {
  let inr = 0;
  let usd = 0;
  for (const acc of a.by_account) {
    if (acc.type !== "asset" || acc.value <= 0) continue;
    if (acc.currency_original === "INR") inr += acc.value;
    else usd += acc.value;
  }
  const total = inr + usd;
  return {
    inr,
    usd,
    total,
    inrPct: total > 0 ? (inr / total) * 100 : 0,
    usdPct: total > 0 ? (usd / total) * 100 : 0,
  };
}

// Debt-to-asset ratio (0..1+). Null when there are no assets to divide by.
export function debtRatio(a: AllocationResponse): number | null {
  if (a.total_assets <= 0) return null;
  return a.total_liabilities / a.total_assets;
}

export interface Concentration {
  accountCount: number;
  largestName: string | null;
  largestValue: number;
  largestPct: number;
  top3Pct: number;
  hhi: number; // Herfindahl index, 0..1
  effectiveN: number; // effective number of holdings (1 / HHI)
  diversificationPct: number; // 0..100, higher = more evenly spread
}

export function concentration(a: AllocationResponse): Concentration {
  const assets = a.by_account
    .filter((x) => x.type === "asset" && x.value > 0)
    .sort((p, q) => q.value - p.value);

  const total = assets.reduce((s, x) => s + x.value, 0);
  const count = assets.length;
  const largest = assets[0] ?? null;
  const top3 = assets.slice(0, 3).reduce((s, x) => s + x.value, 0);
  const hhi =
    total > 0
      ? assets.reduce((s, x) => s + Math.pow(x.value / total, 2), 0)
      : 0;
  const effectiveN = hhi > 0 ? 1 / hhi : 0;
  // Effective holdings relative to actual holdings: 100% means perfectly even.
  const diversificationPct = count > 0 ? (effectiveN / count) * 100 : 0;

  return {
    accountCount: count,
    largestName: largest ? largest.name : null,
    largestValue: largest ? largest.value : 0,
    largestPct: total > 0 && largest ? (largest.value / total) * 100 : 0,
    top3Pct: total > 0 ? (top3 / total) * 100 : 0,
    hhi,
    effectiveN,
    diversificationPct,
  };
}

export interface Milestone {
  crossed: number | null;
  next: number | null;
  pctToNext: number;
}

// Nearest crossed "round" number below net worth and the next one above.
export function nearestMilestone(netWorth: number): Milestone {
  if (netWorth <= 0) return { crossed: null, next: null, pctToNext: 0 };
  const mag = Math.pow(10, Math.floor(Math.log10(netWorth)));
  const crossed = Math.floor(netWorth / mag) * mag;
  const next = crossed + mag;
  const span = next - crossed;
  const pctToNext = span > 0 ? ((netWorth - crossed) / span) * 100 : 0;
  return { crossed, next, pctToNext };
}
