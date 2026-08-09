import type { Currency } from "./types";

// Convert an account balance into the chosen base currency using a USD->INR rate.
export function toBase(
  balance: number,
  currency: Currency,
  base: Currency,
  usdToInr: number,
): number {
  if (currency === base) return balance;
  if (currency === "USD" && base === "INR") return balance * usdToInr;
  if (currency === "INR" && base === "USD") return balance / usdToInr;
  return balance;
}

export function currencySymbol(currency: Currency): string {
  return currency === "INR" ? "₹" : "$";
}

// Compact-ish money formatting with the currency symbol.
export function formatMoney(value: number, currency: Currency): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}${currencySymbol(currency)}${formatted}`;
}

// Shorter axis labels: 1.2M, 45.0K, etc.
export function formatCompact(value: number, currency: Currency): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const sym = currencySymbol(currency);
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${sym}${abs.toFixed(0)}`;
}

export function formatPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return "—";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(2)}%`;
}

export function formatDate(iso: string): string {
  // iso is YYYY-MM-DD
  const [y, m, d] = iso.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return iso;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
