"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Currency, TrendPoint } from "@/lib/types";
import { getFxRate } from "@/lib/api";
import {
  currencySymbol,
  formatMoney,
  toBase,
} from "@/lib/format";
import Modal from "@/components/Modal";
import styles from "./GoalCard.module.css";

interface StoredGoal {
  amount: number;
  currency: Currency;
}

function storageKey(user: string) {
  return `nw_goal_${user}`;
}

function readGoal(user: string): StoredGoal | null {
  try {
    const raw = window.localStorage.getItem(storageKey(user));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGoal>;
    if (
      typeof parsed.amount === "number" &&
      (parsed.currency === "INR" || parsed.currency === "USD")
    ) {
      return { amount: parsed.amount, currency: parsed.currency };
    }
  } catch {
    // ignore malformed / unavailable storage
  }
  return null;
}

type Projection =
  | { kind: "insufficient" }
  | { kind: "reached" }
  | { kind: "stalled" }
  | { kind: "projected"; date: Date; perMonth: number };

function project(
  series: TrendPoint[],
  goalBase: number,
  current: number,
): Projection {
  if (current >= goalBase) return { kind: "reached" };
  if (series.length < 2) return { kind: "insufficient" };
  const first = series[0];
  const last = series[series.length - 1];
  const days = (Date.parse(last.date) - Date.parse(first.date)) / 86_400_000;
  if (!(days > 0)) return { kind: "insufficient" };
  const perDay = (last.net_worth - first.net_worth) / days;
  if (perDay <= 0) return { kind: "stalled" };
  const daysNeeded = (goalBase - current) / perDay;
  const date = new Date(Date.now() + daysNeeded * 86_400_000);
  return { kind: "projected", date, perMonth: perDay * 30 };
}

const RING_SIZE = 148;
const RING_R = 60;
const RING_C = 2 * Math.PI * RING_R;

export default function GoalCard({
  user,
  currency,
  netWorth,
  series,
}: {
  user: string;
  currency: Currency;
  netWorth: number;
  series: TrendPoint[];
}) {
  const [goal, setGoal] = useState<StoredGoal | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [usdToInr, setUsdToInr] = useState<number | null>(null);

  useEffect(() => {
    setGoal(readGoal(user));
    setReady(true);
  }, [user]);

  // Only need FX when the goal was set in a different currency than the view.
  useEffect(() => {
    if (goal && goal.currency !== currency && usdToInr === null) {
      let cancelled = false;
      getFxRate()
        .then((r) => {
          if (!cancelled) setUsdToInr(r.usd_to_inr);
        })
        .catch(() => {
          /* fall back to raw amount */
        });
      return () => {
        cancelled = true;
      };
    }
  }, [goal, currency, usdToInr]);

  const goalBase = useMemo(() => {
    if (!goal) return null;
    if (goal.currency === currency) return goal.amount;
    if (usdToInr === null) return goal.amount; // pre-conversion fallback
    return toBase(goal.amount, goal.currency, currency, usdToInr);
  }, [goal, currency, usdToInr]);

  const openEditor = useCallback(() => {
    setDraft(goal ? String(goal.amount) : "");
    setEditing(true);
  }, [goal]);

  const save = useCallback(() => {
    const amount = parseFloat(draft.replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) return;
    const next: StoredGoal = { amount, currency };
    setGoal(next);
    try {
      window.localStorage.setItem(storageKey(user), JSON.stringify(next));
    } catch {
      /* ignore persistence failure */
    }
    setEditing(false);
  }, [draft, currency, user]);

  const clear = useCallback(() => {
    setGoal(null);
    try {
      window.localStorage.removeItem(storageKey(user));
    } catch {
      /* ignore */
    }
    setEditing(false);
  }, [user]);

  const pct =
    goalBase && goalBase > 0
      ? Math.min(Math.max(netWorth / goalBase, 0), 1)
      : 0;
  const remaining = goalBase ? Math.max(goalBase - netWorth, 0) : 0;
  const projection =
    goalBase && goalBase > 0 ? project(series, goalBase, netWorth) : null;

  const projectionText = useMemo(() => {
    if (!projection) return null;
    switch (projection.kind) {
      case "reached":
        return "Goal reached — set a new target.";
      case "insufficient":
        return "Add more snapshots to project a date.";
      case "stalled":
        return "Recent trend is flat or down — no date yet.";
      case "projected": {
        const when = projection.date.toLocaleDateString("en-US", {
          month: "short",
          year: "numeric",
        });
        return `On pace to reach it by ~${when}.`;
      }
    }
  }, [projection]);

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Net-worth goal
        </h3>
        {ready && goal && (
          <button type="button" className={styles.edit} onClick={openEditor}>
            Edit
          </button>
        )}
      </div>

      {!ready ? null : !goal ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>
            Set a target to track progress and project a hit-date.
          </p>
          <button
            type="button"
            className="btn btnPrimary"
            onClick={openEditor}
          >
            Set a goal
          </button>
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.ringWrap}>
            <svg
              className={styles.ring}
              width={RING_SIZE}
              height={RING_SIZE}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              role="img"
              aria-label={`${(pct * 100).toFixed(0)} percent of goal`}
            >
              <circle
                className={styles.ringTrack}
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_R}
                fill="none"
                strokeWidth={12}
              />
              <circle
                className={styles.ringFg}
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_R}
                fill="none"
                strokeWidth={12}
                strokeLinecap="round"
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - pct)}
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
              />
            </svg>
            <div className={styles.ringLabel}>
              <span className={styles.ringPct}>{(pct * 100).toFixed(0)}%</span>
              <span className={styles.ringSub}>of goal</span>
            </div>
          </div>

          <div className={styles.details}>
            <div className={styles.detailRow}>
              <span className="muted">Target</span>
              <span className={styles.detailVal}>
                {goalBase !== null ? formatMoney(goalBase, currency) : "—"}
              </span>
            </div>
            <div className={styles.detailRow}>
              <span className="muted">Remaining</span>
              <span className={styles.detailVal}>
                {formatMoney(remaining, currency)}
              </span>
            </div>
            {projectionText && (
              <p className={styles.projection}>{projectionText}</p>
            )}
          </div>
        </div>
      )}

      {editing && (
        <Modal
          title="Net-worth goal"
          onClose={() => setEditing(false)}
          footer={
            <>
              {goal && (
                <button
                  type="button"
                  className="btn btnDanger"
                  onClick={clear}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn btnPrimary" onClick={save}>
                Save
              </button>
            </>
          }
        >
          <label className={styles.field}>
            <span className={styles.fieldLabel}>
              Target amount ({currency})
            </span>
            <div className={styles.inputWrap}>
              <span className={styles.prefix}>{currencySymbol(currency)}</span>
              <input
                className={styles.input}
                type="text"
                inputMode="decimal"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="1000000"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") save();
                }}
              />
            </div>
          </label>
          <p className={styles.hint}>
            Stored per user in this browser. Progress is measured against your
            current net worth.
          </p>
        </Modal>
      )}
    </div>
  );
}
