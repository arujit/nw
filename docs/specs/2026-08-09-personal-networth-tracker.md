# Personal Net Worth Tracker — Implementation Spec

**Date:** 2026-08-09
**Status:** Ready for implementation

---

## 1. Problem Statement

Personal finance tools fall into two categories: cloud-hosted SaaS (subscription fees, account setup, privacy concerns) or desktop apps (stuck on one machine, hard to share). Spreadsheets let people track net worth manually, but offer no trend visualization, no asset breakdown, and no automatic USD-to-INR conversion — a real friction point for anyone splitting assets across both currencies.

This project is a self-hosted, open-source net worth tracker. Clone it, run `docker compose up`, enter data. The key design choice is reproducibility: each snapshot stores the FX rate used that day, so historical views stay stable even as exchange rates shift later. No login system — it's built for households and individuals who trust each other, not for public hosting.

Target users: people and families with INR and USD assets who are comfortable with Docker or a terminal and want to own their financial data.

---

## 2. Goals & Non-Goals

### Goals

- Track net worth across assets and liabilities, broken down by user-defined categories and named accounts.
- Support INR and USD as account currencies; display the unified net worth in a user-chosen base currency.
- Live FX conversion with automatic caching per snapshot and offline fallback to last-known rate.
- Time-series trend chart (net worth over time) and allocation breakdown (by category, by account).
- Multiple snapshots per day (intraday tracking); charts use end-of-day (last entry) values.
- Multi-user support via a folder-per-user layout. No passwords, no sessions.
- Full edit and delete of any historical entry from the UI.
- Two fully documented setup paths: `docker compose up` (primary, zero local toolchain needed) and a local dev script.
- DB stored as plain JSON files in a gitignored `./db` folder; portability is a file-copy operation.

### Non-Goals

- Authentication or access control of any kind.
- Automatic bank or brokerage data syncing.
- Currencies other than INR and USD.
- Multi-tenant hosted SaaS deployment.
- Mobile native app.
- Budgeting, spending tracking, or transaction-level data.

---

## 3. Proposed Solution

### Architecture Overview

```
┌─────────────────────────────────┐
│          Browser (Next.js)      │
│  - Ingestion form               │
│  - Dashboard (trend + alloc)    │
│  - User switcher                │
│  - Base-currency toggle         │
└────────────┬────────────────────┘
             │ HTTP/JSON  (port 3000 → proxy → 5000)
┌────────────▼────────────────────┐
│        Flask REST API           │
│  - /api/users                   │
│  - /api/snapshots  (CRUD)       │
│  - /api/analytics               │
│  - /api/fx                      │
└────────────┬────────────────────┘
             │
     ┌───────┴──────────┐
     │   db/ (JSON)     │   ←── gitignored, user-portable
     │  └ <user>/       │
     │     └ YYYY-MM-DD │
     │       .json      │
     └──────────────────┘
             │
     ┌───────▼──────────────────────────┐
     │   FX Provider (external)         │
     │  Primary:  api.frankfurter.dev   │
     │  Fallback: open.er-api.com       │
     └──────────────────────────────────┘
```

### Request / Data Flow — Creating a Snapshot Entry

1. User fills in the ingestion form and submits.
2. Next.js calls `POST /api/users/<user>/snapshots` with a payload containing categories and accounts.
3. Flask resolves the snapshot date (defaults to today; user can backdate).
4. Flask calls the FX service layer, passing the target date.
   - If the date is today: fetch live rate from Frankfurter, cache in the entry JSON.
   - If the date is in the past: fetch historical rate from Frankfurter, cache in the entry JSON.
   - If the provider is unreachable: reuse the last successfully cached rate and set `fx_cached: true` on the entry.
5. Flask computes `net_worth_inr` and `net_worth_usd` totals by rolling up all accounts using the fetched rate.
6. Flask reads the existing date file (if any), appends the new entry, and writes the file back atomically.
7. Flask returns the created entry including its assigned `entry_id`.
8. Next.js refreshes the dashboard.

### Technology Choices

| Layer | Choice | Rationale |
|---|---|---|
| Backend | Python 3.11 + Flask | Simple, widely understood, minimal boilerplate |
| Frontend | Next.js 14 (App Router) | Optional SSR, static export works, strong ecosystem |
| Charting | Recharts | Works with React, responsive, composable |
| Storage | JSON files | No infrastructure, portable, human-readable |
| Container | Docker Compose | One command, no local Python or Node needed |

---

## 4. Data Model & Storage Layout

### Directory Layout

```
db/
  alice/
    2026-01-15.json
    2026-02-01.json
    2026-08-09.json
  bob/
    2026-07-20.json
    2026-08-09.json
```

- `db/` is the root; path defaults to `./db` inside the repo and is gitignored.
- One subdirectory per user, named with the user's handle (lowercase, no spaces).
- One JSON file per calendar date, named `YYYY-MM-DD.json`.
- Each file contains a JSON object (not a bare array) to allow metadata to be added later.

### Date File Schema

```json
{
  "user": "alice",
  "date": "2026-08-09",
  "entries": [
    {
      "entry_id": "01926f3a-7e4b-7c2d-b1a5-9f2e4a8c1d3e",
      "timestamp": "2026-08-09T09:15:00+05:30",
      "label": "Morning snapshot",
      "fx": {
        "usd_to_inr": 83.72,
        "fetched_at": "2026-08-09T09:14:57+05:30",
        "source": "frankfurter",
        "fx_cached": false
      },
      "categories": [
        {
          "name": "Savings",
          "accounts": [
            {
              "name": "HDFC Savings",
              "balance": 250000.00,
              "currency": "INR",
              "type": "asset"
            },
            {
              "name": "Marcus HYSA",
              "balance": 5000.00,
              "currency": "USD",
              "type": "asset"
            }
          ]
        },
        {
          "name": "Equity",
          "accounts": [
            {
              "name": "Zerodha Stocks",
              "balance": 1500000.00,
              "currency": "INR",
              "type": "asset"
            },
            {
              "name": "Vanguard ETF",
              "balance": 12000.00,
              "currency": "USD",
              "type": "asset"
            }
          ]
        },
        {
          "name": "Loans",
          "accounts": [
            {
              "name": "Home Loan",
              "balance": 2200000.00,
              "currency": "INR",
              "type": "liability"
            }
          ]
        }
      ],
      "summary": {
        "total_assets_inr": 2768600.00,
        "total_liabilities_inr": 2200000.00,
        "net_worth_inr": 568600.00,
        "net_worth_usd": 6791.07
      }
    }
  ]
}
```

### Field Definitions

| Field | Type | Constraints |
|---|---|---|
| `entry_id` | string (UUID v7) | Required; assigned by server |
| `timestamp` | string (ISO 8601 with tz offset) | Required; assigned by server at write time |
| `label` | string | Optional; user-supplied description |
| `fx.usd_to_inr` | number | How many INR one USD buys at snapshot time |
| `fx.fetched_at` | string (ISO 8601) | When the rate was fetched |
| `fx.source` | `"frankfurter"` \| `"open.er-api"` \| `"cached"` | Which provider supplied the rate |
| `fx.fx_cached` | boolean | `true` when the rate is reused from a prior entry (offline/error) |
| `categories[].name` | string | Free-form; user-defined |
| `account.name` | string | Free-form; required |
| `account.balance` | number | Non-negative float; required |
| `account.currency` | `"INR"` \| `"USD"` | Enum; required |
| `account.type` | `"asset"` \| `"liability"` | Enum; required |
| `summary.*` | number | Computed server-side; stored for reproducibility |

### Rollup Logic

- `total_assets_inr`: sum of all accounts where `type == "asset"`, each converted to INR using `fx.usd_to_inr`.
- `total_liabilities_inr`: sum of all accounts where `type == "liability"`, converted to INR.
- `net_worth_inr`: `total_assets_inr - total_liabilities_inr`.
- `net_worth_usd`: `net_worth_inr / fx.usd_to_inr`.
- USD-denominated accounts: `balance * usd_to_inr` → INR equivalent.
- INR-denominated accounts: `balance` (no conversion needed).

---

## 5. FX Conversion Design

### Provider Chain

**Primary: Frankfurter** (`https://api.frankfurter.dev`)
- Keyless, backed by European Central Bank (ECB) data.
- Supports INR and USD natively.
- Live rate endpoint: `GET /latest?from=USD&to=INR`
  - Response: `{"amount":1,"base":"USD","date":"2026-08-09","rates":{"INR":83.72}}`
- Historical rate endpoint: `GET /2026-01-15?from=USD&to=INR`
  - Same response shape with the requested date.
- ECB does not publish rates on weekends or public holidays; Frankfurter returns the most recent available rate for such dates (transparent to callers).

**Fallback: open.er-api.com** (`https://open.er-api.com`)
- Also keyless; free tier with daily-refresh data.
- Live endpoint: `GET /v6/latest/USD`
  - Response: `{"base_code":"USD","rates":{"INR":83.72,...}}`
- No historical endpoint in the free tier; use for live-rate fallback only.

### Rate Resolution Logic

```
function get_fx_rate(target_date):
  if target_date == today:
    try:
      rate = frankfurter.latest(USD→INR)
      return {rate, source="frankfurter", fx_cached=false}
    except:
      try:
        rate = open_er.latest(USD→INR)
        return {rate, source="open.er-api", fx_cached=false}
      except:
        rate = last_cached_rate_from_db()
        return {rate, source="cached", fx_cached=true}
  else:  # backdated snapshot
    try:
      rate = frankfurter.historical(target_date, USD→INR)
      return {rate, source="frankfurter", fx_cached=false}
    except:
      rate = last_cached_rate_from_db()
      return {rate, source="cached", fx_cached=true}
      # Note: open.er-api free tier has no historical endpoint
```

### Last Cached Rate Lookup

Flask scans all date files (newest first) and finds the most recent entry where `fx.fx_cached == false`. That's the last verified rate. On a first-ever entry with no network access, the service returns HTTP 503 instead of guessing.

### Offline Indicator

Entries with `fx.fx_cached == true` show an "FX estimated" badge (muted) on the snapshot detail and on chart tooltips.

---

## 6. API Surface

All endpoints are prefixed `/api`. Requests and responses are `application/json`. Errors return `{"error": "<message>"}` with an appropriate HTTP status.

### Users

#### `GET /api/users`
List all users (directories under `db/`).

Response `200`:
```json
["alice", "bob"]
```

#### `POST /api/users`
Create a new user (creates the `db/<user>` directory).

Request:
```json
{"username": "charlie"}
```

Response `201`:
```json
{"username": "charlie"}
```

Validation: username must match `^[a-z0-9_-]+$`, 1–40 chars, must not already exist.

---

### Snapshots

#### `GET /api/users/<user>/snapshots`
List all dates for which snapshot files exist, newest first.

Response `200`:
```json
["2026-08-09", "2026-08-01", "2026-07-20"]
```

Query params:
- `from=YYYY-MM-DD` — filter dates on or after
- `to=YYYY-MM-DD` — filter dates on or before

#### `GET /api/users/<user>/snapshots/<date>`
Fetch all entries for a given date.

Response `200`: the full date file object (as shown in §4).

Response `404` if the date file does not exist.

#### `POST /api/users/<user>/snapshots`
Create a new entry. The server assigns `entry_id` and `timestamp` and fetches/caches the FX rate.

Request:
```json
{
  "date": "2026-08-09",
  "label": "End of day",
  "categories": [
    {
      "name": "Savings",
      "accounts": [
        {"name": "HDFC", "balance": 250000, "currency": "INR", "type": "asset"}
      ]
    }
  ]
}
```

- `date` defaults to today if omitted.
- `categories` must be a non-empty array; each must have at least one account.

Response `201`: the newly created entry object (full schema including `fx` and `summary`).

Response `503` with `{"error": "FX rate unavailable and no cached rate found"}` if offline on first-ever entry.

#### `PUT /api/users/<user>/snapshots/<date>/<entry_id>`
Replace an existing entry's categories/label. The server recomputes `summary` using the entry's existing cached FX rate (not re-fetched), preserving reproducibility.

Request: same shape as POST (excluding `date`).

Response `200`: updated entry object.

Response `404` if entry not found.

#### `DELETE /api/users/<user>/snapshots/<date>/<entry_id>`
Delete a single entry. If it is the last entry in the file, the date file is deleted. Returns `204 No Content`.

---

### Analytics

All analytics endpoints accept a `currency` query param (`INR` or `USD`, default `INR`) controlling the display base currency.

#### `GET /api/users/<user>/analytics/trend`
Net worth over time, using the last entry of each day.

Query params:
- `from=YYYY-MM-DD`
- `to=YYYY-MM-DD`
- `currency=INR|USD`

Response `200`:
```json
{
  "currency": "INR",
  "series": [
    {"date": "2026-07-01", "net_worth": 520000.00, "fx_cached": false},
    {"date": "2026-08-01", "net_worth": 545000.00, "fx_cached": false},
    {"date": "2026-08-09", "net_worth": 568600.00, "fx_cached": false}
  ]
}
```

#### `GET /api/users/<user>/analytics/allocation`
Allocation breakdown by category and by account for the latest snapshot (or a specified date's last entry).

Query params:
- `date=YYYY-MM-DD` (defaults to latest date with data)
- `currency=INR|USD`

Response `200`:
```json
{
  "currency": "INR",
  "date": "2026-08-09",
  "net_worth": 568600.00,
  "total_assets": 2768600.00,
  "total_liabilities": 2200000.00,
  "by_category": [
    {"name": "Savings", "value": 668600.00, "pct": 24.1},
    {"name": "Equity", "value": 2100000.00, "pct": 75.9},
    {"name": "Loans", "value": -2200000.00, "pct": null}
  ],
  "by_account": [
    {"category": "Savings", "name": "HDFC Savings", "value": 250000.00, "currency_original": "INR", "type": "asset"},
    {"category": "Savings", "name": "Marcus HYSA", "value": 418600.00, "currency_original": "USD", "type": "asset"},
    {"category": "Loans", "name": "Home Loan", "value": -2200000.00, "currency_original": "INR", "type": "liability"}
  ]
}
```

#### `GET /api/users/<user>/analytics/growth`
Period-over-period growth metrics.

Query params:
- `currency=INR|USD`

Response `200`:
```json
{
  "currency": "INR",
  "current": 568600.00,
  "mom": {"value": 23600.00, "pct": 4.33},
  "yoy": {"value": 98000.00, "pct": 20.8},
  "all_time": {"from_date": "2026-01-01", "value": 150000.00, "pct": 35.8}
}
```

`null` fields indicate insufficient data (e.g., no data 1 month ago).

---

### FX

#### `GET /api/fx/rate`
Fetch the current live USD→INR rate (convenience endpoint for the frontend).

Response `200`:
```json
{"usd_to_inr": 83.72, "source": "frankfurter", "fetched_at": "2026-08-09T10:00:00Z"}
```

Response `503` if both providers are unreachable and no cache exists.

---

## 7. Frontend & UX

### Page Structure (App Router)

```
app/
  layout.tsx          ← global shell: user switcher + base-currency toggle
  page.tsx            ← redirects to /[user]/dashboard
  [user]/
    dashboard/
      page.tsx        ← trend chart + allocation chart + growth cards
    snapshots/
      page.tsx        ← list of dates with entry counts
      [date]/
        page.tsx      ← entries for a date; edit/delete per entry
    new/
      page.tsx        ← ingestion form
```

### User Switcher

- Rendered in the global layout header.
- Fetches `GET /api/users` on load.
- Selecting a user navigates to `/[user]/dashboard`.
- A "New user" option opens a small inline form.

### Base-Currency Toggle

- A toggle (INR / USD) in the header, stored in `localStorage` as `base_currency`.
- All monetary displays re-render when toggled; this is a client-side re-fetch of analytics endpoints with `?currency=INR|USD`.

### Ingestion Form (`/[user]/new`)

Fields:
1. Date picker (defaults to today; supports backdating).
2. Optional label (text input).
3. Category builder: repeating sections, each with:
   - Category name (text input with autocomplete from the latest snapshot).
   - Account rows: name, balance (number), currency (INR/USD radio), type (asset/liability radio).
   - "Add account" button.
4. "Add category" button.
5. Live net-worth preview, computed client-side using the FX rate from `GET /api/fx/rate` on load.
6. Submit button.

On submit, POST to `/api/users/<user>/snapshots`. On success, redirect to dashboard.

### Dashboard (`/[user]/dashboard`)

Two primary charts:

**Trend Chart (Recharts `LineChart`)**
- X-axis: date; Y-axis: net worth in base currency.
- Data from `GET /api/users/<user>/analytics/trend?currency=<base>`.
- Date range selector: 1M, 3M, 6M, 1Y, All.
- Data points with `fx_cached: true` shown as hollow dots; tooltip says "FX estimated".

**Allocation Chart (Recharts `PieChart` or `TreeMap`)**
- Shows asset allocation by category. Liabilities appear separately as a total (excluded from the pie).
- Click a category slice to expand and see individual accounts.
- Data from `GET /api/users/<user>/analytics/allocation?currency=<base>`.

**Growth Cards**
- Three cards: MoM, YoY, all-time (each shows value + % badge in green or red).
- Data from `GET /api/users/<user>/analytics/growth?currency=<base>`.

### Snapshot List & Edit (`/[user]/snapshots`)

- Table of dates, entry count, and net worth (last entry of day).
- Click a date to view that day's entries.
- Each entry shows: timestamp, label, net worth, FX rate used.
- Edit button: opens the ingestion form pre-filled with that entry; submits via `PUT`.
- Delete button: confirmation modal, then sends `DELETE` request.

---

## 8. Analytics Definitions

### Net Worth (at a point in time)

```
net_worth(entry, base_currency) =
  Σ (account.balance × to_base(account.currency, base_currency, entry.fx.usd_to_inr))
  where type == "asset"
  −
  Σ (account.balance × to_base(account.currency, base_currency, entry.fx.usd_to_inr))
  where type == "liability"

to_base("INR", "INR", rate) = 1.0
to_base("USD", "INR", rate) = rate
to_base("INR", "USD", rate) = 1.0 / rate
to_base("USD", "USD", rate) = 1.0
```

### End-of-Day Value

For all time-series purposes, a day's net worth is taken from the last entry by timestamp within that day's file. Intraday entries are stored and accessible but not plotted on trend charts.

### Month-over-Month (MoM)

```
date_current = most recent date with data
date_prior   = latest date in [date_current − 31d, date_current − 28d]
               (nearest available date in that window)

mom_delta = net_worth(date_current) − net_worth(date_prior)
mom_pct   = mom_delta / net_worth(date_prior) × 100
```

Returns `null` if no data exists in the prior window.

### Year-over-Year (YoY)

Same logic with a window of `[date_current − 366d, date_current − 364d]`.

### All-Time Growth

```
all_time_delta = net_worth(latest) − net_worth(earliest_ever)
all_time_pct   = all_time_delta / net_worth(earliest_ever) × 100
```

### Allocation Percentage

```
category_pct(cat) = category_total_assets(cat) / total_assets_all_categories × 100
```

Liabilities are excluded from the percentage calculation but shown as an absolute total separately.

### Currency Conversion Throughout

All analytics computations use the FX rate cached in each snapshot entry. Trend charts are fully reproducible from stored data alone — displayed values never change later because exchange rates move.

---

## 9. Setup & Deployment

### Docker Compose (Recommended)

`docker-compose.yml` at the repo root defines two services:

```yaml
services:
  backend:
    build: ./backend
    ports:
      - "5000:5000"
    volumes:
      - "${NW_DB_PATH:-./db}:/app/db"
    environment:
      - FLASK_ENV=production

  frontend:
    build: ./frontend
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_API_URL=http://localhost:5000
    depends_on:
      - backend
```

The backend `Dockerfile` uses a slim Python image; the frontend `Dockerfile` runs `next build` and `next start`. To start:

```bash
git clone https://github.com/<owner>/nw
cd nw
docker compose up
# open http://localhost:3000
```

No local Python, Node, or npm needed.

### Local Dev Script (Alternative)

`./run.sh` (executable, also available as `make dev`):

```bash
#!/usr/bin/env bash
set -e

# Backend
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
flask run --port=5000 &
BACKEND_PID=$!
cd ..

# Frontend
cd frontend
npm install
npm run dev &
FRONTEND_PID=$!
cd ..

echo "Backend: http://localhost:5000"
echo "Frontend: http://localhost:3000"
echo "Press Ctrl+C to stop both."
wait
```

Both processes exit on Ctrl+C via a `trap` on `SIGINT`.

### Database Portability

- `./db` is in `.gitignore`; financial data never gets committed.
- To migrate to another machine: `rsync -av ./db user@newhost:/path/to/nw/db` or copy the folder.
- Optional env override: `NW_DB_PATH=/mnt/nas/finances docker compose up` to point at a NAS or external drive.
- No migrations needed; JSON files are append-only by design.

### Configuration

`.env.example` at the repo root documents all environment variables:

```
# Path to the JSON database directory (default: ./db)
NW_DB_PATH=./db

# Flask port (default: 5000)
FLASK_PORT=5000

# Next.js port (default: 3000)
NEXT_PORT=3000
```

`.env` is gitignored. Both `docker-compose.yml` and `run.sh` read `.env` if it exists.

---

## 10. Testing & Validation Strategy

### Input Validation (Backend)

All inbound data is validated in `validators.py` before any file I/O or FX calls:

| Field | Rule |
|---|---|
| `username` | Matches `^[a-z0-9_-]+$`, 1–40 chars |
| `date` | Valid ISO date, not in the future |
| `categories` | Non-empty list |
| `account.balance` | Finite float, >= 0 |
| `account.currency` | Enum: `INR`, `USD` |
| `account.type` | Enum: `asset`, `liability` |
| `account.name` | Non-empty string, <= 100 chars |
| `category.name` | Non-empty string, <= 100 chars |

Validation failures return 400 with a structured error:
```json
{"error": "Validation failed", "fields": {"account.balance": "must be a non-negative number"}}
```

### Error Handling

| Scenario | Behavior |
|---|---|
| FX provider unreachable (primary + fallback) | Reuse last cached rate, set `fx_cached=true`, log warning |
| First-ever entry, fully offline | Return 503 "FX rate unavailable" |
| Date file corrupt or bad JSON | Return 500 with error, log exception, don't crash |
| `entry_id` not found on PUT/DELETE | Return 404 |
| File write failure (permissions, disk full) | Return 500, no partial file (write to `.tmp`, then `os.replace`) |

All writes use atomic operations: write to `<date>.json.tmp` first, then `os.replace()` to the final path. This prevents partial or corrupt files if the process dies mid-write.

### Unit Tests

Tests live in `backend/tests/` and run with `pytest`. FX provider is mocked; no external network calls.

**`test_fx.py`**
- `test_usd_account_converts_to_inr_correctly`: `balance=100, currency=USD, usd_to_inr=83.72` → 8372.00
- `test_inr_account_no_conversion`: `balance=50000, currency=INR` → 50000.00
- `test_liability_subtracts_from_net_worth`: asset 100 INR + liability 30 INR = net worth 70 INR
- `test_net_worth_usd_conversion`: `net_worth_inr / usd_to_inr` with 2 decimal places
- `test_fx_cached_fallback_uses_last_known_rate`: provider fails → use last cached rate, `fx_cached=true`
- `test_fx_offline_first_entry_raises_503`: no prior entries + offline → 503

**`test_rollup.py`**
- `test_multi_currency_category_rollup`: INR + USD account in same category → combined INR total
- `test_multiple_categories_sum`: three categories aggregate correctly
- `test_empty_category_excluded`: zero-account category rejected at validation
- `test_all_liabilities`: negative net worth case

**`test_analytics.py`**
- `test_end_of_day_selection`: entries at 09:00, 12:00, 18:00 → trend uses 18:00
- `test_mom_nearest_date_window`: MoM finds nearest date in 28–31 day window, not strictly 30 days ago
- `test_mom_null_when_no_prior_data`: single date → MoM returns `null`

**`test_api.py`** (Flask test client, mocked file I/O and FX)
- `test_post_snapshot_creates_file`: valid POST → 201 with entry
- `test_put_snapshot_preserves_cached_fx`: edit doesn't re-fetch FX
- `test_delete_last_entry_removes_file`: delete only entry → file deleted
- `test_invalid_balance_returns_400`: `balance: "abc"` → 400 with field error

### Frontend Validation

Client-side: balance fields restrict to numeric input and show inline errors before submission. Server-side validation is the authoritative gate.

---

## 11. Alternatives Considered

### Storage: JSON per snapshot vs CSV vs SQLite

**CSV**
- Pros: queryable with tools like `awk`, Excel, pandas; compact.
- Cons: no schema enforcement, nested data (categories → accounts) requires multiple files or messy flattening, atomic updates are hard, not readable for structured data.
- Why not: the two-level nesting maps to JSON objects naturally, not CSV rows.

**SQLite**
- Pros: ACID, SQL queries, efficient range scans, established tools.
- Cons: binary format (not human-readable, hard to diff), needs a client to inspect, backup requires care with WAL files, more setup.
- Why not: portability is central to the project. JSON wins on readability and copy-a-folder simplicity. Personal net worth tracking involves dozens to hundreds of files; SQLite performance gains are irrelevant at that scale.

**JSON files (chosen)**
- Pros: human-readable, copy-portable, git-friendly, no library needed to read, one file per day is straightforward.
- Cons: no cross-file transactions, no indexing (full scan for analytics), concurrent writes are risky (mitigated by atomic replace + single-writer Flask process).

---

### FX: Live rates vs manual entry vs cached-only

**Manual entry (user types the rate)**
- Pros: no external dependency, works offline.
- Cons: friction, error-prone, inconsistent.
- Why not: one of this project's main goals is removing that friction.

**Cached-only (fetch once, reuse forever)**
- Pros: fully offline after first run, reproducible forever.
- Cons: stale rates distort absolute values over months; "current net worth in USD" becomes useless.
- Why not: real-time conversion is too valuable to sacrifice.

**Live rates with per-entry caching (chosen)**
- Pros: accurate at snapshot time, reproducible forever (cached rate is immutable in JSON), supports historical backdating via Frankfurter.
- Cons: needs internet for new entries, depends on a third-party free service.
- Mitigation: offline fallback to last cached rate with a visible indicator.

---

### Backend: Flask vs FastAPI

**FastAPI**
- Pros: async, auto-generated OpenAPI docs, Pydantic validation.
- Cons: more dependencies, async is overkill for file I/O, Pydantic adds complexity.
- Why not: Flask is easier for contributors, simpler without async, and OpenAPI docs aren't needed. Hand-rolled validation is fine for this scope.

**Flask (chosen)**
- Pros: minimal, widely known, synchronous model fits file I/O, easy single-process setup.
- Cons: no async, no auto-docs.

---

### Frontend: Next.js vs plain HTML/JS

**Plain HTML + vanilla JS (or Jinja templates served by Flask)**
- Pros: no Node.js, simpler model, fewer pieces.
- Cons: interactive charts and dynamic forms require heavy JavaScript, the net-worth preview and responsive dashboard would need extensive DOM manipulation.
- Why not: React + Recharts for the form (dynamic rows) and dashboard makes development much easier.

**Next.js (chosen)**
- Pros: React ecosystem, Recharts works well, App Router handles routing, can export static.
- Cons: adds Node.js (mitigated entirely by Docker).

---

## 12. Implementation Phases

### Phase 1 — Project Scaffold & Data Layer

Scope: repo structure, Docker Compose, Flask skeleton, file I/O, validation.

Steps:
1. Initialize repo: `backend/`, `frontend/`, `db/` (gitignored), `.env.example`, `.gitignore`, `docker-compose.yml`, `Makefile`, `run.sh`.
2. Backend: Flask app factory, `db_io.py` (read/write date files with atomic replace), `validators.py` (all field rules).
3. Backend: `GET /api/users`, `POST /api/users`, `GET /api/snapshots`, `POST /api/snapshots` (FX stubbed with a hardcoded rate).
4. Backend: Unit tests for `validators.py` and `db_io.py` (no FX, no analytics).

Verification: `pytest backend/tests/` passes; `POST /api/users/alice/snapshots` with valid payload creates `db/alice/<today>.json`; `GET /api/users/alice/snapshots/<date>` returns the file.

---

### Phase 2 — FX Service

Scope: Frankfurter integration, fallback, caching, offline path.

Steps:
1. `fx_service.py`: implement `get_rate(date)` with Frankfurter primary, open.er-api fallback, last-cached fallback.
2. Wire `fx_service` into `POST /api/snapshots` and `GET /api/fx/rate`.
3. `PUT /api/snapshots/<date>/<entry_id>`: recompute summary using the entry's existing cached FX rate.
4. Unit tests: mock HTTP calls, verify all three fallback paths and `fx_cached` flag.

Verification: `pytest backend/tests/test_fx.py` passes with all provider paths exercised via mocks. Manual test: disconnect network, create a snapshot → response shows `fx_cached: true`.

---

### Phase 3 — Full CRUD & Analytics Endpoints

Scope: DELETE endpoint, analytics rollup, growth metrics.

Steps:
1. `DELETE /api/snapshots/<date>/<entry_id>`: remove entry; delete file if last entry.
2. `analytics.py`: `net_worth_series()`, `allocation_breakdown()`, `growth_metrics()` — pure functions over lists of entry dicts.
3. Wire analytics into `GET /api/analytics/trend`, `/allocation`, `/growth`.
4. Unit tests: `test_rollup.py`, `test_analytics.py` covering all definitions from §8.

Verification: `pytest backend/tests/` fully green. Seed `db/` with 6 months of fixture data; verify trend, allocation, and growth API responses are correct by hand.

---

### Phase 4 — Frontend Skeleton & Ingestion Form

Scope: Next.js app, user switcher, base-currency toggle, ingestion form.

Steps:
1. `create-next-app` in `frontend/`; install Recharts.
2. Global layout: user switcher (fetches `/api/users`), INR/USD toggle (localStorage).
3. Ingestion form: dynamic category/account rows, client-side validation, FX preview from `/api/fx/rate`, submit to `/api/snapshots`.
4. Frontend `Dockerfile` and Compose wiring.

Verification: `docker compose up` from a clean checkout works; form is accessible at `http://localhost:3000/<user>/new`; valid entries create the JSON file; invalid balance shows inline error before network call.

---

### Phase 5 — Dashboard & Snapshot Management UI

Scope: trend chart, allocation chart, growth cards, snapshot list, edit/delete.

Steps:
1. Dashboard page: trend `LineChart` with date-range selector, allocation `PieChart` with category drill-down, three growth cards.
2. Snapshot list page: table of dates with entry list per date.
3. Edit flow: pre-fill ingestion form from existing entry, submit via `PUT`.
4. Delete flow: confirmation modal, `DELETE` request, redirect.
5. `fx_cached` indicator on chart data points and entry rows.

Verification: seed `db/` with fixture data for 12 months, multiple users, INR+USD accounts, one cached-FX entry. Check: trend chart plots correct values; base currency toggle re-renders with correct totals; deleting the last entry on a date removes it from the list; edit preserves the original FX rate in JSON.

---

### Phase 6 — Polish, Docs & Release

Scope: README, setup docs, error handling UX, edge cases.

Steps:
1. `README.md`: one-command Docker setup, local dev instructions, DB portability, screenshot.
2. Frontend: 404/error states for missing users, empty-state messaging on first run.
3. Backend: catch all unhandled exceptions and return structured 500 responses (not HTML tracebacks).
4. End-to-end test: fresh `git clone` → `docker compose up` → create user → add snapshot → dashboard renders.
5. Tag `v0.1.0`.

Verification: someone with only Docker can follow README and reach a working dashboard with no prior codebase knowledge.

---

## 13. Rollback Plan

This is a self-hosted tool with no external production environment, so rollback happens at two levels:

### Data Safety

- All writes are atomic (`os.replace` from a `.tmp` file), so a crash mid-write cannot corrupt existing files.
- The frontend shows a confirmation modal before any delete (entry or user). There's no undo except through backup.
- Back up `db/` regularly: `cp -r db db.bak.$(date +%Y%m%d)` (documented in README).

### Version Rollback (Application)

If a new version breaks the JSON schema or API:

1. `docker compose down` stops containers.
2. `git checkout <previous-tag>` restores the prior version.
3. `docker compose up --build` rebuilds from that tag.
4. The JSON schema is additive (new fields optional, existing fields never renamed in minor releases), so old versions can read files written by new ones.

Any breaking schema change must include migration notes in release documentation and a `migrate.py` script.

### FX Provider Outage

If Frankfurter stops working:
- `open.er-api.com` fallback activates automatically.
- If both fail, entries use the last cached rate and `fx_cached: true`.
- To change the primary provider, set the `FX_PRIMARY_URL` environment variable (no code change).

---

## 14. Open Questions

1. **Account reuse / templates**: Pre-fill the ingestion form with the previous snapshot's structure (categories and account names) so users only change balances? Reduces daily friction but complicates form state. Deferred to post-v0.1.

2. **Category renaming across history**: If a user renames "Stocks" to "Equity", old entries keep the old name. Should we add a bulk-rename tool, or accept that historical categories stay as-is? Current design: leave history unchanged. No decision yet.

3. **Concurrent multi-user writes**: Atomic replace works for one writer. If two users submit on the same date simultaneously, there's a race on that file. File locks (`fcntl.flock`) would fix it. Defer unless concurrent writes become a real problem.

4. **Frankfurter rate availability**: ECB doesn't publish rates on weekends or EU holidays. Frankfurter returns the most recent prior rate — correct behavior, but document it so users aren't confused by a date mismatch between `fx.fetched_at` and the snapshot date.

5. **Negative balance handling**: Users might enter `-2200000` for a liability instead of `2200000` with `type: liability`. The spec requires `balance >= 0`; validation errors should be clear: "Enter the balance as a positive number; the 'liability' type handles the sign."

6. **Export / import**: CSV or PDF export is out of scope for v0.1. Personal finance tools ask for this often; track for later.

7. **open.er-api.com rate freshness**: The free tier refreshes rates once per day. For a "live" rate display, that's acceptable, but document that rates can be 24 hours old when Frankfurter is down. Show `source == "open.er-api"` in the UI to signal this.
