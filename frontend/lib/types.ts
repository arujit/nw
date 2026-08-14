// Shared domain types mirroring the backend API contract (spec §4 and §6).

export type Currency = "INR" | "USD";
export type AccountType = "asset" | "liability";
export type FxSource = "frankfurter" | "open.er-api" | "cached";

export type AssetClass =
  | "cash"
  | "equity"
  | "debt"
  | "liability"
  | "crypto"
  | "real_estate"
  | "commodities";

export interface Account {
  name: string;
  balance: number;
  currency: Currency;
  type: AccountType;
  // Net external cash flow since the previous snapshot (for XIRR). Optional.
  contribution?: number;
}

export interface Category {
  name: string;
  accounts: Account[];
  // Asset-class tag; may be absent on older snapshots (backend derives one).
  asset_class?: AssetClass;
}

export interface Fx {
  usd_to_inr: number;
  fetched_at: string;
  source: FxSource;
  fx_cached: boolean;
}

export interface Summary {
  total_assets_inr: number;
  total_liabilities_inr: number;
  net_worth_inr: number;
  net_worth_usd: number;
}

export interface Entry {
  entry_id: string;
  timestamp: string;
  label?: string;
  fx: Fx;
  categories: Category[];
  summary: Summary;
}

export interface DateFile {
  user: string;
  date: string;
  entries: Entry[];
}

// Request payload for POST / PUT snapshots.
export interface SnapshotPayload {
  date?: string;
  label?: string;
  categories: Category[];
}

export interface TrendPoint {
  date: string;
  net_worth: number;
  fx_cached: boolean;
}

export interface TrendResponse {
  currency: Currency;
  series: TrendPoint[];
}

export type GroupBy = "asset_class" | "category";

// A row of the grouped trend: date + fx_cached + one numeric value per key.
export type GroupedTrendPoint = {
  date: string;
  fx_cached: boolean;
} & Record<string, number | string | boolean>;

export interface GroupedTrendResponse {
  currency: Currency;
  group_by: GroupBy;
  keys: string[];
  series: GroupedTrendPoint[];
}

export interface AllocationCategory {
  name: string;
  value: number;
  pct: number | null;
}

export interface AllocationAssetClass {
  asset_class: AssetClass;
  value: number;
  pct: number | null;
}

export interface AllocationAccount {
  category: string;
  asset_class: AssetClass;
  name: string;
  value: number;
  currency_original: Currency;
  type: AccountType;
}

export interface AllocationResponse {
  currency: Currency;
  date: string;
  net_worth: number;
  total_assets: number;
  total_liabilities: number;
  by_category: AllocationCategory[];
  by_asset_class: AllocationAssetClass[];
  by_account: AllocationAccount[];
}

export interface GrowthMetric {
  value: number;
  pct: number | null;
}

export interface AllTimeMetric extends GrowthMetric {
  from_date: string;
}

export interface GrowthResponse {
  currency: Currency;
  current: number;
  mom: GrowthMetric | null;
  yoy: GrowthMetric | null;
  all_time: AllTimeMetric | null;
}

export interface XirrItem {
  key: string;
  xirr: number | null;
  from_date: string;
}

export interface XirrResponse {
  currency: Currency;
  overall: number | null;
  from_date: string | null;
  by_asset_class: XirrItem[];
  by_category: XirrItem[];
}

export interface AttributionResponse {
  currency: Currency;
  from_date: string | null;
  start_net_worth: number | null;
  end_net_worth: number | null;
  net_change: number | null;
  contributions: number | null;
  market_gain: number | null;
  market_gain_pct: number | null;
}

export interface FxRate {
  usd_to_inr: number;
  source: FxSource;
  fetched_at: string;
}
