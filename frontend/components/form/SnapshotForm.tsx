"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  createSnapshot,
  getFxRate,
  updateSnapshot,
} from "@/lib/api";
import type {
  Account,
  AssetClass,
  Category,
  Currency,
  FxRate,
  SnapshotPayload,
} from "@/lib/types";
import { formatMoney, toBase, todayISO } from "@/lib/format";
import {
  ASSET_CLASSES,
  ASSET_CLASS_LABELS,
  defaultAssetClass,
} from "@/lib/assetClass";
import { useCurrency } from "@/components/CurrencyProvider";
import MoneyInput from "./MoneyInput";
import styles from "./SnapshotForm.module.css";

interface AccountDraft {
  id: string;
  name: string;
  balance: string;
  currency: Currency;
  type: "asset" | "liability";
  // Net external deposit/withdrawal since the previous snapshot (optional).
  contribution: string;
}

interface CategoryDraft {
  id: string;
  name: string;
  collapsed: boolean;
  accounts: AccountDraft[];
  assetClass: AssetClass;
  // While true, the asset-class auto-follows the category name; a manual pick
  // from the dropdown pins it (sets this false).
  assetClassAuto: boolean;
}

export interface SnapshotFormInitial {
  date?: string;
  label?: string;
  categories?: Category[];
}

// Full structure of the most recent entry, offered for carry-forward on create.
export interface LastEntrySummary {
  date: string;
  label?: string;
  categories: Category[];
}

interface Props {
  user: string;
  mode: "create" | "edit";
  editDate?: string;
  editEntryId?: string;
  initial?: SnapshotFormInitial;
  // Names from history, used for the category/account autocomplete lists.
  categorySuggestions?: string[];
  accountSuggestions?: string[];
  // The user's most recent entry, used for the carry-forward prompt.
  lastEntry?: LastEntrySummary | null;
}

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function blankAccount(): AccountDraft {
  return {
    id: nextId("acct"),
    name: "",
    balance: "",
    currency: "INR",
    type: "asset",
    contribution: "",
  };
}

function blankCategory(): CategoryDraft {
  return {
    id: nextId("cat"),
    name: "",
    collapsed: false,
    accounts: [blankAccount()],
    assetClass: "equity",
    assetClassAuto: true,
  };
}

// Build editable drafts from a set of API categories (carry-forward / edit).
function draftFromCategories(categories: Category[]): CategoryDraft[] {
  return categories.map((c) => {
    const allLiability =
      c.accounts.length > 0 && c.accounts.every((a) => a.type === "liability");
    return {
      id: nextId("cat"),
      name: c.name,
      collapsed: false,
      // Explicit tag pins the class; otherwise derive from the name and keep
      // it auto-following until the user picks.
      assetClass: c.asset_class ?? defaultAssetClass(c.name, allLiability),
      assetClassAuto: !c.asset_class,
      accounts: c.accounts.map((a) => ({
        id: nextId("acct"),
        name: a.name,
        balance: String(a.balance),
        currency: a.currency,
        type: a.type,
        contribution:
          a.contribution === undefined || a.contribution === null
            ? ""
            : String(a.contribution),
      })),
    };
  });
}

function initialDrafts(initial?: SnapshotFormInitial): CategoryDraft[] {
  if (initial?.categories && initial.categories.length > 0) {
    return draftFromCategories(initial.categories);
  }
  return [blankCategory()];
}

function convertToBase(
  balance: number,
  currency: Currency,
  base: Currency,
  rate: number,
): number | null {
  if (!Number.isFinite(balance)) return null;
  if (currency === base) return balance;
  if (!rate) return null;
  return toBase(balance, currency, base, rate);
}

export default function SnapshotForm({
  user,
  mode,
  editDate,
  editEntryId,
  initial,
  categorySuggestions = [],
  accountSuggestions = [],
  lastEntry = null,
}: Props) {
  const router = useRouter();
  const { currency } = useCurrency();

  const [date, setDate] = useState(initial?.date || todayISO());
  const [label, setLabel] = useState(initial?.label || "");
  const [categories, setCategories] = useState<CategoryDraft[]>(() =>
    initialDrafts(initial),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Carry-forward prompt is only relevant for a fresh create with history.
  const canCarry =
    mode === "create" && !!lastEntry && lastEntry.categories.length > 0;
  const [carryChoice, setCarryChoice] = useState<"pending" | "done">(
    canCarry ? "pending" : "done",
  );

  const [fx, setFx] = useState<FxRate | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  const catListId = useRef("cat-suggestions").current;
  const acctListId = useRef("acct-suggestions").current;

  useEffect(() => {
    let active = true;
    getFxRate()
      .then((r) => active && setFx(r))
      .catch(() => active && setFxError("Live FX rate unavailable"));
    return () => {
      active = false;
    };
  }, []);

  // ---- Live net-worth preview (client-side) ----
  const preview = useMemo(() => {
    const rate = fx?.usd_to_inr ?? 0;
    let assets = 0;
    let liabilities = 0;
    const perCat: Record<
      string,
      { assets: number; liabilities: number; net: number }
    > = {};
    const perAcct: Record<string, number | null> = {};
    for (const cat of categories) {
      let ca = 0;
      let cl = 0;
      for (const acct of cat.accounts) {
        const bal = parseFloat(acct.balance);
        const conv = convertToBase(bal, acct.currency, currency, rate);
        // Only surface an inline conversion when it differs from what's typed.
        perAcct[acct.id] = acct.currency === currency ? null : conv;
        if (conv === null) continue;
        if (acct.type === "asset") {
          assets += conv;
          ca += conv;
        } else {
          liabilities += conv;
          cl += conv;
        }
      }
      perCat[cat.id] = { assets: ca, liabilities: cl, net: ca - cl };
    }
    return { assets, liabilities, net: assets - liabilities, perCat, perAcct };
  }, [categories, fx, currency]);

  // ---- Mutations ----
  function updateCategory(id: string, patch: Partial<CategoryDraft>) {
    setCategories((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  }

  // Name edits re-derive the asset-class only while it's still auto-following.
  function onCategoryNameChange(id: string, name: string) {
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const allLiability =
          c.accounts.length > 0 &&
          c.accounts.every((a) => a.type === "liability");
        return {
          ...c,
          name,
          assetClass: c.assetClassAuto
            ? defaultAssetClass(name, allLiability)
            : c.assetClass,
        };
      }),
    );
  }

  function onAssetClassChange(id: string, assetClass: AssetClass) {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, assetClass, assetClassAuto: false } : c,
      ),
    );
  }

  function updateAccount(
    catId: string,
    acctId: string,
    patch: Partial<AccountDraft>,
  ) {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === catId
          ? {
              ...c,
              accounts: c.accounts.map((a) =>
                a.id === acctId ? { ...a, ...patch } : a,
              ),
            }
          : c,
      ),
    );
  }

  function addCategory() {
    setCategories((prev) => [...prev, blankCategory()]);
  }

  function removeCategory(id: string) {
    setCategories((prev) => prev.filter((c) => c.id !== id));
  }

  function toggleCategory(id: string) {
    setCategories((prev) =>
      prev.map((c) => (c.id === id ? { ...c, collapsed: !c.collapsed } : c)),
    );
  }

  function addAccount(catId: string) {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === catId
          ? { ...c, accounts: [...c.accounts, blankAccount()] }
          : c,
      ),
    );
  }

  function removeAccount(catId: string, acctId: string) {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === catId
          ? { ...c, accounts: c.accounts.filter((a) => a.id !== acctId) }
          : c,
      ),
    );
  }

  // ---- Carry-forward ----
  function carryForward() {
    if (lastEntry) {
      setCategories(draftFromCategories(lastEntry.categories));
      if (!label && lastEntry.label) setLabel(lastEntry.label);
    }
    setCarryChoice("done");
  }

  function startBlank() {
    setCarryChoice("done");
  }

  // ---- Validation ----
  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (categories.length === 0) {
      errs.form = "Add at least one category.";
    }
    categories.forEach((cat) => {
      if (!cat.name.trim()) {
        errs[`cat-${cat.id}`] = "Category name is required.";
      } else if (cat.name.length > 100) {
        errs[`cat-${cat.id}`] = "Category name must be ≤ 100 characters.";
      }
      if (cat.accounts.length === 0) {
        errs[`cat-${cat.id}-accts`] = "Add at least one account.";
      }
      cat.accounts.forEach((acct) => {
        if (!acct.name.trim()) {
          errs[`acct-${acct.id}-name`] = "Account name is required.";
        } else if (acct.name.length > 100) {
          errs[`acct-${acct.id}-name`] = "Name must be ≤ 100 characters.";
        }
        const bal = parseFloat(acct.balance);
        if (acct.balance.trim() === "" || !Number.isFinite(bal)) {
          errs[`acct-${acct.id}-balance`] = "Enter a number.";
        } else if (bal < 0) {
          errs[`acct-${acct.id}-balance`] =
            "Use a positive number; the 'liability' type handles the sign.";
        }
        // Contribution is optional, but if present must be a number
        // (negatives allowed for withdrawals).
        if (
          acct.contribution.trim() !== "" &&
          !Number.isFinite(parseFloat(acct.contribution))
        ) {
          errs[`acct-${acct.id}-contribution`] = "Enter a number.";
        }
      });
    });
    setErrors(errs);
    // Expand any collapsed category that now contains an error.
    if (Object.keys(errs).length > 0) {
      setCategories((prev) =>
        prev.map((c) => {
          const hasError =
            errs[`cat-${c.id}`] ||
            errs[`cat-${c.id}-accts`] ||
            c.accounts.some(
              (a) =>
                errs[`acct-${a.id}-name`] ||
                errs[`acct-${a.id}-balance`] ||
                errs[`acct-${a.id}-contribution`],
            );
          return hasError && c.collapsed ? { ...c, collapsed: false } : c;
        }),
      );
    }
    return Object.keys(errs).length === 0;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    if (!validate()) return;

    const payloadCategories: Category[] = categories.map((cat) => ({
      name: cat.name.trim(),
      asset_class: cat.assetClass,
      accounts: cat.accounts.map<Account>((acct) => {
        const account: Account = {
          name: acct.name.trim(),
          balance: parseFloat(acct.balance),
          currency: acct.currency,
          type: acct.type,
        };
        const contribution = parseFloat(acct.contribution);
        if (acct.contribution.trim() !== "" && Number.isFinite(contribution)) {
          account.contribution = contribution;
        }
        return account;
      }),
    }));

    setSubmitting(true);
    try {
      if (mode === "edit" && editDate && editEntryId) {
        await updateSnapshot(user, editDate, editEntryId, {
          label: label.trim() || undefined,
          categories: payloadCategories,
        });
        router.push(`/${user}/snapshots/${editDate}`);
      } else {
        const payload: SnapshotPayload = {
          date,
          label: label.trim() || undefined,
          categories: payloadCategories,
        };
        await createSnapshot(user, payload);
        router.push(`/${user}/dashboard`);
      }
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) {
          setSubmitError(
            `${err.message}: ${Object.entries(err.fields)
              .map(([k, v]) => `${k} — ${v}`)
              .join("; ")}`,
          );
        } else {
          setSubmitError(err.message);
        }
      } else {
        setSubmitError("Failed to save snapshot.");
      }
      setSubmitting(false);
    }
  }

  const showCarryPrompt = canCarry && carryChoice === "pending";

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <datalist id={catListId}>
        {categorySuggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id={acctListId}>
        {accountSuggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      {showCarryPrompt && lastEntry && (
        <div className={`card ${styles.carryCard}`}>
          <div className={styles.carryText}>
            <div className={styles.carryTitle}>Continue from last snapshot?</div>
            <p className={styles.carryHint}>
              Reuse the structure from your snapshot on{" "}
              <strong>{lastEntry.date}</strong> (
              {lastEntry.categories.length} categor
              {lastEntry.categories.length === 1 ? "y" : "ies"}) so you only
              update the balances that changed.
            </p>
          </div>
          <div className={styles.carryActions}>
            <button
              type="button"
              className="btn btnPrimary"
              onClick={carryForward}
            >
              Continue from last snapshot
            </button>
            <button type="button" className="btn" onClick={startBlank}>
              Start blank
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <div className={styles.metaRow}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="snap-date">
              Date
            </label>
            <input
              id="snap-date"
              className={styles.input}
              type="date"
              value={date}
              max={todayISO()}
              disabled={mode === "edit"}
              onChange={(e) => setDate(e.target.value)}
            />
            {mode === "edit" && (
              <span className={styles.hint}>
                Date and FX rate are preserved when editing.
              </span>
            )}
          </div>
          <div className={styles.field} style={{ flex: 1 }}>
            <label className={styles.label} htmlFor="snap-label">
              Label <span className="muted">(optional)</span>
            </label>
            <input
              id="snap-label"
              className={styles.input}
              type="text"
              placeholder="e.g. End of day"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
        </div>
      </div>

      {categories.map((cat) => {
        const catTotal = preview.perCat[cat.id];
        return (
          <div key={cat.id} className="card">
            <div className={styles.catHeader}>
              <button
                type="button"
                className={styles.collapseBtn}
                aria-expanded={!cat.collapsed}
                aria-label={cat.collapsed ? "Expand category" : "Collapse category"}
                onClick={() => toggleCategory(cat.id)}
              >
                <span
                  className={`${styles.chevron} ${
                    cat.collapsed ? styles.chevronCollapsed : ""
                  }`}
                  aria-hidden="true"
                >
                  ▾
                </span>
              </button>
              <div className={styles.field} style={{ flex: 1 }}>
                <label className={styles.label} htmlFor={`cat-name-${cat.id}`}>
                  Category name
                </label>
                <input
                  id={`cat-name-${cat.id}`}
                  className={styles.input}
                  type="text"
                  list={catListId}
                  autoComplete="off"
                  placeholder="e.g. Savings"
                  value={cat.name}
                  aria-invalid={errors[`cat-${cat.id}`] ? true : undefined}
                  onChange={(e) => onCategoryNameChange(cat.id, e.target.value)}
                />
                {errors[`cat-${cat.id}`] && (
                  <span className={styles.error}>{errors[`cat-${cat.id}`]}</span>
                )}
              </div>
              <div className={styles.field} style={{ minWidth: 150 }}>
                <label
                  className={styles.label}
                  htmlFor={`cat-class-${cat.id}`}
                >
                  Asset class
                </label>
                <select
                  id={`cat-class-${cat.id}`}
                  className={styles.input}
                  value={cat.assetClass}
                  onChange={(e) =>
                    onAssetClassChange(cat.id, e.target.value as AssetClass)
                  }
                >
                  {ASSET_CLASSES.map((ac) => (
                    <option key={ac} value={ac}>
                      {ASSET_CLASS_LABELS[ac]}
                    </option>
                  ))}
                </select>
              </div>
              {catTotal && (
                <div className={`num ${styles.catTotal}`}>
                  <span className={styles.catTotalLabel}>Category net</span>
                  <span className={styles.catTotalValue}>
                    {formatMoney(catTotal.net, currency)}
                  </span>
                </div>
              )}
              {categories.length > 1 && (
                <button
                  type="button"
                  className={styles.removeCat}
                  onClick={() => removeCategory(cat.id)}
                >
                  Remove
                </button>
              )}
            </div>

            {!cat.collapsed && (
              <>
                <div className={styles.accountsHead}>
                  <span>Account</span>
                  <span>Balance</span>
                  <span>Contribution</span>
                  <span>Currency</span>
                  <span>Type</span>
                  <span />
                </div>

                {cat.accounts.map((acct) => {
                  const converted = preview.perAcct[acct.id];
                  return (
                    <div key={acct.id} className={styles.accountRow}>
                      <div className={styles.acctField}>
                        <input
                          className={styles.input}
                          type="text"
                          list={acctListId}
                          autoComplete="off"
                          placeholder="Account name"
                          value={acct.name}
                          aria-label="Account name"
                          aria-invalid={
                            errors[`acct-${acct.id}-name`] ? true : undefined
                          }
                          onChange={(e) =>
                            updateAccount(cat.id, acct.id, {
                              name: e.target.value,
                            })
                          }
                        />
                        {errors[`acct-${acct.id}-name`] && (
                          <span className={styles.error}>
                            {errors[`acct-${acct.id}-name`]}
                          </span>
                        )}
                      </div>

                      <div className={styles.acctField}>
                        <MoneyInput
                          id={`bal-${acct.id}`}
                          value={acct.balance}
                          currency={acct.currency}
                          invalid={!!errors[`acct-${acct.id}-balance`]}
                          describedBy={
                            errors[`acct-${acct.id}-balance`]
                              ? `bal-err-${acct.id}`
                              : undefined
                          }
                          onChange={(raw) =>
                            updateAccount(cat.id, acct.id, { balance: raw })
                          }
                        />
                        {converted !== null && converted !== undefined && (
                          <span className={`num ${styles.convert}`}>
                            ≈ {formatMoney(converted, currency)}
                          </span>
                        )}
                        {errors[`acct-${acct.id}-balance`] && (
                          <span
                            id={`bal-err-${acct.id}`}
                            className={styles.error}
                          >
                            {errors[`acct-${acct.id}-balance`]}
                          </span>
                        )}
                      </div>

                      <div className={styles.acctField}>
                        <MoneyInput
                          id={`contrib-${acct.id}`}
                          value={acct.contribution}
                          currency={acct.currency}
                          placeholder="0"
                          invalid={!!errors[`acct-${acct.id}-contribution`]}
                          onChange={(raw) =>
                            updateAccount(cat.id, acct.id, { contribution: raw })
                          }
                        />
                        {errors[`acct-${acct.id}-contribution`] && (
                          <span className={styles.error}>
                            {errors[`acct-${acct.id}-contribution`]}
                          </span>
                        )}
                      </div>

                      <div
                        className={styles.radioGroup}
                        role="radiogroup"
                        aria-label="Currency"
                      >
                        {(["INR", "USD"] as const).map((c) => (
                          <label key={c} className={styles.radioLabel}>
                            <input
                              type="radio"
                              name={`currency-${acct.id}`}
                              checked={acct.currency === c}
                              onChange={() =>
                                updateAccount(cat.id, acct.id, { currency: c })
                              }
                            />
                            {c}
                          </label>
                        ))}
                      </div>

                      <div
                        className={styles.radioGroup}
                        role="radiogroup"
                        aria-label="Account type"
                      >
                        {(["asset", "liability"] as const).map((t) => (
                          <label key={t} className={styles.radioLabel}>
                            <input
                              type="radio"
                              name={`type-${acct.id}`}
                              checked={acct.type === t}
                              onChange={() =>
                                updateAccount(cat.id, acct.id, { type: t })
                              }
                            />
                            {t === "asset" ? "Asset" : "Liability"}
                          </label>
                        ))}
                      </div>

                      <button
                        type="button"
                        className={styles.removeAcct}
                        aria-label="Remove account"
                        disabled={cat.accounts.length <= 1}
                        onClick={() => removeAccount(cat.id, acct.id)}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}

                {errors[`cat-${cat.id}-accts`] && (
                  <span className={styles.error}>
                    {errors[`cat-${cat.id}-accts`]}
                  </span>
                )}

                <button
                  type="button"
                  className={styles.addAcct}
                  onClick={() => addAccount(cat.id)}
                >
                  + Add account
                </button>
              </>
            )}
          </div>
        );
      })}

      <div className={styles.rowActions}>
        <button type="button" className="btn" onClick={addCategory}>
          + Add category
        </button>
        {canCarry && lastEntry && (
          <button type="button" className="btn" onClick={carryForward}>
            Duplicate last snapshot
          </button>
        )}
      </div>

      <div className={`card ${styles.previewCard}`}>
        <div>
          <div className={styles.previewLabel}>
            Live net worth preview ({currency})
          </div>
          <div className={`num ${styles.previewValue}`}>
            {formatMoney(preview.net, currency)}
          </div>
        </div>
        <div className={styles.previewBreakdown}>
          <span>
            Assets{" "}
            <strong className={`num ${styles.asset}`}>
              {formatMoney(preview.assets, currency)}
            </strong>
          </span>
          <span>
            Liabilities{" "}
            <strong className={`num ${styles.liability}`}>
              {formatMoney(preview.liabilities, currency)}
            </strong>
          </span>
          {fxError ? (
            <span className="muted">{fxError}</span>
          ) : fx ? (
            <span className="muted">
              1 USD = ₹{fx.usd_to_inr} ({fx.source})
            </span>
          ) : (
            <span className="muted">Fetching FX rate…</span>
          )}
        </div>
      </div>

      {errors.form && <div className="errorBox">{errors.form}</div>}
      {submitError && <div className="errorBox">{submitError}</div>}

      <div className={styles.actions}>
        <button type="submit" className="btn btnPrimary" disabled={submitting}>
          {submitting
            ? "Saving…"
            : mode === "edit"
              ? "Save changes"
              : "Create snapshot"}
        </button>
        <button type="button" className="btn" onClick={() => router.back()}>
          Cancel
        </button>
      </div>
    </form>
  );
}
