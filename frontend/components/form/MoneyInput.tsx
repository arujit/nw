"use client";

import { useState } from "react";
import type { Currency } from "@/lib/types";
import { currencySymbol } from "@/lib/format";
import styles from "./MoneyInput.module.css";

interface Props {
  value: string;
  currency: Currency;
  onChange: (raw: string) => void;
  id?: string;
  invalid?: boolean;
  placeholder?: string;
  describedBy?: string;
}

// Keep only digits, a single decimal point and an optional leading minus.
export function sanitizeAmount(input: string): string {
  const negative = input.trim().startsWith("-");
  let s = input.replace(/[^\d.]/g, "");
  const firstDot = s.indexOf(".");
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, "");
  }
  return (negative ? "-" : "") + s;
}

// Add locale-aware thousands separators without losing an in-progress decimal.
function formatWithSeparators(raw: string, currency: Currency): string {
  if (raw === "" || raw === "-" || raw === ".") return raw;
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart, decPart] = unsigned.split(".");
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const intNum = intPart === "" ? 0 : Number(intPart);
  if (!Number.isFinite(intNum)) return raw;
  let formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(intNum);
  if (decPart !== undefined) formatted += `.${decPart}`;
  return `${negative ? "-" : ""}${formatted}`;
}

// Formatted, numeric-friendly balance input. The raw numeric string lives in
// the parent; grouping separators are shown only while the field is unfocused
// so the caret never jumps mid-edit.
export default function MoneyInput({
  value,
  currency,
  onChange,
  id,
  invalid,
  placeholder = "0",
  describedBy,
}: Props) {
  const [focused, setFocused] = useState(false);
  const display = focused ? value : formatWithSeparators(value, currency);

  return (
    <div
      className={`${styles.wrapper} ${invalid ? styles.invalid : ""}`.trim()}
    >
      <span className={styles.symbol} aria-hidden="true">
        {currencySymbol(currency)}
      </span>
      <input
        id={id}
        className={styles.input}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={display}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(sanitizeAmount(e.target.value))}
      />
    </div>
  );
}
