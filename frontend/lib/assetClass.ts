// Asset-class constants + a name heuristic that mirrors the backend
// (backend/app/asset_class.py). Used to pre-fill the snapshot form; the backend
// remains the source of truth for stored/derived values.

import type { AssetClass } from "./types";

export const ASSET_CLASSES: AssetClass[] = [
  "cash",
  "equity",
  "debt",
  "liability",
  "crypto",
  "real_estate",
  "commodities",
];

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  cash: "Cash",
  equity: "Equity",
  debt: "Debt",
  liability: "Liability",
  crypto: "Crypto",
  real_estate: "Real Estate",
  commodities: "Commodities",
};

export function assetClassLabel(key: string): string {
  return (ASSET_CLASS_LABELS as Record<string, string>)[key] ?? key;
}

// Stable palette slot per asset class so the same class keeps one color across
// every chart (donut, drift, trend). Pass the theme's `pie` array.
const ASSET_CLASS_SLOT: Record<AssetClass, number> = {
  cash: 0,
  equity: 1,
  debt: 2,
  real_estate: 3,
  liability: 4,
  crypto: 5,
  commodities: 6,
};

export function assetClassColor(key: string, pie: string[]): string {
  const slot = ASSET_CLASS_SLOT[key as AssetClass] ?? 0;
  return pie[slot % pie.length];
}

// Asset classes that can be sold/accessed quickly. Real estate and debt
// instruments (EPF/PPF/NPS, bonds, receivables) are treated as illiquid.
export const LIQUID_CLASSES: Set<string> = new Set([
  "cash",
  "equity",
  "crypto",
  "commodities",
]);

export function isLiquidClass(assetClass: string): boolean {
  return LIQUID_CLASSES.has(assetClass);
}

// Ordered rules; first keyword match wins. Mirrors backend _RULES.
const RULES: [AssetClass, string[]][] = [
  ["crypto", ["crypto", "bitcoin", "btc", "ether", "eth", "coin", "solana"]],
  ["real_estate", ["real estate", "property", "land", "home", "house", "rent", "flat", "apartment"]],
  ["commodities", ["gold", "silver", "commodit", "bullion"]],
  ["cash", ["bank", "saving", "cash", "checking", "wallet", "current account", "liquid"]],
  ["debt", ["debt", "epf", "nps", "ppf", "bond", "provident", "fixed deposit", "loan", "receivable", "fd"]],
  ["equity", ["equit", "stock", "mutual", "mf", "rsu", "share", "index", "etf", "fund"]],
  ["liability", ["credit card", "mortgage", "liabilit", "payable", "emi"]],
];

export function defaultAssetClass(
  categoryName: string,
  allLiability = false,
): AssetClass {
  const name = (categoryName || "").toLowerCase();
  for (const [assetClass, keywords] of RULES) {
    if (keywords.some((kw) => name.includes(kw))) return assetClass;
  }
  return allLiability ? "liability" : "equity";
}
