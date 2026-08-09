<p align="center">
  <img src="frontend/public/logo.svg" alt="Net Worth Tracker" width="96" height="96" />
</p>

<h1 align="center">Net Worth Tracker</h1>

<p align="center">
  A self-hosted personal net worth tracker. Own your data, track assets and
  liabilities across INR and USD, and see it grow over time.
</p>

---

Track your net worth from plain JSON files on your own machine. No accounts, no
subscriptions, no bank connections. Clone the repo, run one command, and enter
your balances. Point it at a folder and the whole database moves with a copy.

## Features

- **Assets and liabilities** grouped into user-defined categories and named accounts.
- **INR and USD** balances, with net worth shown in a base currency you choose.
- **Live FX conversion** with per-snapshot rate caching, so historical values stay
  stable even as exchange rates move later.
- **Time-series trend** and **allocation breakdown** by category and account.
- **Multiple snapshots per day**; charts use the last entry of each day.
- **Multi-user** via a folder-per-user layout (no passwords — built for trusted use).
- **File-based storage**: one JSON file per user per date, portable by copy.

## Quick start (Docker)

Requires only Docker.

```bash
git clone <your-repo-url> nw
cd nw
docker compose up
```

Open http://localhost:3000. The database is created in `./.db` at the repo root.

To stop: `Ctrl+C`, or `docker compose down`.

## Local development

Requires Python 3.11+ and Node.js 20+.

```bash
./run.sh        # or: make dev
```

This sets up a Python virtualenv, installs dependencies, and starts both the
Flask backend (http://localhost:5000) and the Next.js frontend
(http://localhost:3000). `Ctrl+C` stops both.

Run the backend test suite:

```bash
make test       # or: cd backend && python -m pytest -q
```

## Configuration

Copy `.env.example` to `.env` and adjust as needed. Both `docker compose` and
`run.sh` read `.env` if present.

| Variable | Default | Purpose |
|---|---|---|
| `NW_DB_PATH` | `./.db` | Directory holding the JSON database (resolved to the repo root regardless of where the process starts). |
| `FLASK_PORT` | `5000` | Host port for the backend. |
| `NEXT_PORT` | `3000` | Host port for the frontend. |
| `NEXT_PUBLIC_API_URL` | `http://localhost:5000` | Backend URL baked into the frontend at build time. Set to your machine's LAN address (e.g. `http://192.168.1.10:5000`) to reach the app from other devices. |

`NEXT_PUBLIC_API_URL` is inlined when the frontend is built. Changing it means
rebuilding the frontend image (`docker compose up --build`).

## Data and storage

Each user gets a directory, and each calendar date is one JSON file:

```
.db/
  alice/
    2026-01-15.json
    2026-08-09.json
  bob/
    2026-08-09.json
```

A date file holds one or more timestamped entries. Each entry nests categories,
each category holds accounts, and each account records a balance, currency, and
type. The FX rate used and the computed net-worth summary are stored alongside:

```json
{
  "user": "alice",
  "date": "2026-08-09",
  "entries": [
    {
      "entry_id": "019fe61d-31bb-713b-a0f1-6449d115e0d9",
      "timestamp": "2026-08-09T16:11:40+05:30",
      "label": "Morning snapshot",
      "fx": { "usd_to_inr": 83.72, "source": "frankfurter", "fx_cached": false },
      "categories": [
        {
          "name": "Savings",
          "accounts": [
            { "name": "HDFC", "balance": 250000, "currency": "INR", "type": "asset" },
            { "name": "Marcus HYSA", "balance": 5000, "currency": "USD", "type": "asset" }
          ]
        }
      ],
      "summary": {
        "total_assets_inr": 668600,
        "total_liabilities_inr": 0,
        "net_worth_inr": 668600,
        "net_worth_usd": 7986.13
      }
    }
  ]
}
```

**Portability.** The database is just files. Move it to another machine with a
copy: `rsync -av ./.db user@host:/path/to/nw/.db`, or point `NW_DB_PATH` at a NAS
or external drive.

**Backup.** `cp -r .db .db.bak.$(date +%Y%m%d)`. The `.db/` directory is
gitignored, so financial data is never committed.

## Currency and FX

Balances are stored in their native currency (INR or USD). Net worth is computed
in a base currency you toggle in the UI (default INR).

The USD-to-INR rate is fetched when a snapshot is created and cached inside that
snapshot. Resolution order:

1. **Frankfurter** (ECB data, keyless) — live rate, or historical for backdated snapshots.
2. **open.er-api.com** (keyless) — live-rate fallback.
3. **Last cached rate** — used when offline; the entry is flagged `fx_cached` and
   shown with an "FX estimated" marker.

Because analytics use the rate stored in each snapshot, trend charts are
reproducible: past values do not change when exchange rates move.

## API

The Flask backend serves JSON under `/api`:

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/users` | List users. |
| `POST` | `/api/users` | Create a user. |
| `GET` | `/api/users/<user>/snapshots` | List snapshot dates. |
| `GET` | `/api/users/<user>/snapshots/<date>` | Get all entries for a date. |
| `POST` | `/api/users/<user>/snapshots` | Create an entry (fetches and caches FX). |
| `PUT` | `/api/users/<user>/snapshots/<date>/<entry_id>` | Edit an entry (keeps cached FX). |
| `DELETE` | `/api/users/<user>/snapshots/<date>/<entry_id>` | Delete an entry. |
| `GET` | `/api/users/<user>/analytics/trend` | Net worth over time. |
| `GET` | `/api/users/<user>/analytics/allocation` | Allocation by category and account. |
| `GET` | `/api/users/<user>/analytics/growth` | Month-over-month, year-over-year, all-time. |
| `GET` | `/api/fx/rate` | Current USD-to-INR rate. |

Analytics endpoints accept `?currency=INR|USD`.

## Project structure

```
backend/          Flask API, JSON storage, FX service, analytics, tests
frontend/         Next.js app (App Router) + Recharts
.db/              JSON database (gitignored)
docker-compose.yml
run.sh            Local dev launcher
```

## Tech stack

- **Backend:** Python, Flask, requests
- **Frontend:** Next.js 14, TypeScript, Recharts
- **Storage:** JSON files on disk

## Troubleshooting

- **Frontend errors like `Cannot find module './755.js'` in `next dev`.** A stale
  production build in `frontend/.next` is conflicting with the dev server. Remove
  it and restart: `rm -rf frontend/.next && ./run.sh`.

## Notes and non-goals

- No authentication. Intended for personal or trusted household use, not public hosting.
- Single-writer by design — no file locking. Do not run concurrent writers against the same database.
- INR and USD only.
- No bank or brokerage syncing, budgeting, or transaction-level tracking.
