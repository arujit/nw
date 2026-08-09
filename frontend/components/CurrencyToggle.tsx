"use client";

import { useCurrency } from "./CurrencyProvider";
import styles from "./CurrencyToggle.module.css";

export default function CurrencyToggle() {
  const { currency, setCurrency } = useCurrency();

  return (
    <div className={styles.toggle} role="group" aria-label="Base currency">
      {(["INR", "USD"] as const).map((c) => (
        <button
          key={c}
          type="button"
          className={currency === c ? styles.active : styles.option}
          aria-pressed={currency === c}
          onClick={() => setCurrency(c)}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
