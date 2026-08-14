// Shared domain types mirroring the backend API contract (spec §4 and §6).

export type Currency = "INR" | "USD";
export type AccountType = "asset" | "liability";
export type FxSource = "frankfurter" | "open.er-api" | "cached";

// Optional per-scheme detail for mutual-fund accounts imported from a CAS.
// `balance` on the account remains the source of truth for net-worth math;
// this block is display-only. Folio is masked (e.g. "****1234").
export interface MfHolding {
  amfi_code: string;
  isin?: string | null;
  folio?: string | null;
  units: number;
  nav: number;
  nav_date?: string | null;
  cost?: number | null;
  scheme_type?: string | null;
}

export interface Account {
  name: string;
  balance: number;
  currency: Currency;
  type: AccountType;
  holding?: MfHolding;
}

export interface Category {
  name: string;
  accounts: Account[];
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

export interface AllocationCategory {
  name: string;
  value: number;
  pct: number | null;
}

export interface AllocationAccount {
  category: string;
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

export interface FxRate {
  usd_to_inr: number;
  source: FxSource;
  fetched_at: string;
}
