"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AllocationResponse, AssetClass, Currency } from "@/lib/types";
import { ASSET_CLASSES, assetClassLabel } from "@/lib/assetClass";
import Modal from "@/components/Modal";
import styles from "./targets.module.css";

type Targets = Partial<Record<AssetClass, number>>;

function storageKey(user: string) {
  return `nw_targets_${user}`;
}

function readTargets(user: string): Targets {
  try {
    const raw = window.localStorage.getItem(storageKey(user));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Targets = {};
    for (const ac of ASSET_CLASSES) {
      const v = parsed[ac];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) out[ac] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export default function TargetAllocationCard({
  user,
  currency: _currency,
  allocation,
}: {
  user: string;
  currency: Currency;
  allocation: AllocationResponse;
}) {
  const [targets, setTargets] = useState<Targets>({});
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    setTargets(readTargets(user));
    setReady(true);
  }, [user]);

  // Current asset-based percentage per class from the latest allocation.
  const currentPct = useMemo(() => {
    const map: Partial<Record<AssetClass, number>> = {};
    for (const c of allocation.by_asset_class) {
      if (c.pct !== null) map[c.asset_class] = c.pct;
    }
    return map;
  }, [allocation.by_asset_class]);

  const hasTargets = Object.keys(targets).length > 0;

  const rows = useMemo(() => {
    const keys = ASSET_CLASSES.filter(
      (ac) => (targets[ac] ?? 0) > 0 || (currentPct[ac] ?? 0) > 0,
    );
    return keys.map((ac) => {
      const cur = currentPct[ac] ?? 0;
      const tgt = targets[ac] ?? 0;
      return { key: ac, current: cur, target: tgt, drift: cur - tgt };
    });
  }, [targets, currentPct]);

  const targetSum = useMemo(
    () => Object.values(targets).reduce((s, v) => s + (v ?? 0), 0),
    [targets],
  );

  const openEditor = useCallback(() => {
    const d: Record<string, string> = {};
    for (const ac of ASSET_CLASSES) {
      d[ac] = targets[ac] !== undefined ? String(targets[ac]) : "";
    }
    setDraft(d);
    setEditing(true);
  }, [targets]);

  const save = useCallback(() => {
    const next: Targets = {};
    for (const ac of ASSET_CLASSES) {
      const v = parseFloat(draft[ac]);
      if (Number.isFinite(v) && v > 0) next[ac] = v;
    }
    setTargets(next);
    try {
      window.localStorage.setItem(storageKey(user), JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setEditing(false);
  }, [draft, user]);

  const clear = useCallback(() => {
    setTargets({});
    try {
      window.localStorage.removeItem(storageKey(user));
    } catch {
      /* ignore */
    }
    setEditing(false);
  }, [user]);

  const draftSum = useMemo(
    () =>
      ASSET_CLASSES.reduce((s, ac) => {
        const v = parseFloat(draft[ac]);
        return s + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0),
    [draft],
  );

  return (
    <div>
      <div className={styles.header}>
        <h3 className="cardTitle" style={{ margin: 0 }}>
          Target allocation
        </h3>
        {ready && hasTargets && (
          <button type="button" className={styles.edit} onClick={openEditor}>
            Edit
          </button>
        )}
      </div>

      {!ready ? null : !hasTargets ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>
            Set target percentages per asset class to track drift from your
            plan.
          </p>
          <button type="button" className="btn btnPrimary" onClick={openEditor}>
            Set targets
          </button>
        </div>
      ) : (
        <div className={styles.rows}>
          {rows.map((r) => {
            const overWidth = Math.min(r.current, 100);
            const marker = Math.min(r.target, 100);
            const onTarget = Math.abs(r.drift) < 1;
            return (
              <div key={r.key} className={styles.row}>
                <div className={styles.rowHead}>
                  <span className={styles.rowLabel}>
                    {assetClassLabel(r.key)}
                  </span>
                  <span className={styles.rowNums}>
                    <span className={styles.cur}>{r.current.toFixed(1)}%</span>
                    <span className="muted"> / {r.target.toFixed(0)}%</span>
                    <span
                      className={
                        onTarget
                          ? styles.driftFlat
                          : r.drift > 0
                            ? styles.driftOver
                            : styles.driftUnder
                      }
                    >
                      {onTarget
                        ? "on target"
                        : `${r.drift > 0 ? "+" : ""}${r.drift.toFixed(1)}`}
                    </span>
                  </span>
                </div>
                <div className={styles.tgtTrack}>
                  <div
                    className={styles.tgtFill}
                    style={{
                      width: `${overWidth}%`,
                      background: onTarget
                        ? "var(--accent)"
                        : r.drift > 0
                          ? "var(--gold)"
                          : "var(--danger)",
                    }}
                  />
                  {r.target > 0 && (
                    <span
                      className={styles.marker}
                      style={{ left: `${marker}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            );
          })}
          {Math.abs(targetSum - 100) > 0.5 && (
            <p className={styles.warn}>
              Targets sum to {targetSum.toFixed(0)}% (not 100%).
            </p>
          )}
        </div>
      )}

      {editing && (
        <Modal
          title="Target allocation"
          onClose={() => setEditing(false)}
          footer={
            <>
              {hasTargets && (
                <button type="button" className="btn btnDanger" onClick={clear}>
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
          <div className={styles.editGrid}>
            {ASSET_CLASSES.map((ac) => (
              <label key={ac} className={styles.editField}>
                <span className={styles.editLabel}>{assetClassLabel(ac)}</span>
                <div className={styles.editInputWrap}>
                  <input
                    className={styles.editInput}
                    type="text"
                    inputMode="decimal"
                    value={draft[ac] ?? ""}
                    placeholder="0"
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, [ac]: e.target.value }))
                    }
                  />
                  <span className={styles.pct}>%</span>
                </div>
              </label>
            ))}
          </div>
          <p
            className={
              Math.abs(draftSum - 100) > 0.5 ? styles.warn : styles.hint
            }
          >
            Total: {draftSum.toFixed(0)}%
            {Math.abs(draftSum - 100) > 0.5 ? " — aim for 100%." : " ✓"}
          </p>
          <p className={styles.hint}>Stored per user in this browser.</p>
        </Modal>
      )}
    </div>
  );
}
