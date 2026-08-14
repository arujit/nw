# Auto-importing an Indian mutual-fund portfolio — findings

Research behind the CAS-import feature. Captures what is and isn't possible, why, and the
recommended path so this can be picked up later.

## Goal

Pull my Indian mutual-fund holdings into the net-worth tracker and persist them locally,
ideally "auto-fetched" from a service like MF Central ("mfcenter").

## The core reality: there is no free "PAN → holdings" API

- **Holdings are consent-gated by regulation.** MF Central (mfcentral.com, the CAMS + KFintech
  joint venture) and the RTAs never return holdings from a PAN alone. Every channel requires an
  **OTP** to your registered email/mobile. This is a legal consent gate, not a technical one —
  nothing legitimate skips it.
- **The free/public APIs only expose NAV / scheme data, not what you own:**
  - AMFI daily NAV dump: `https://www.amfiindia.com/spages/NAVAll.txt` (keyless)
  - `https://api.mfapi.in/mf/<schemeCode>` — JSON, historical NAV, wraps AMFI (keyless)
- Anything advertising "holdings from PAN" is either a reverse-engineered app API (fragile,
  against ToS) or a licensed commercial pipe (see below).

## How Groww / CRED do it (and why we can't copy it directly)

They don't bypass the OTP — they own a **licensed pipe** that turns your OTP consent into a
structured API feed instead of an emailed PDF. Three channels, all still OTP-gated:

1. **RTA partner APIs** — CAMS and KFintech together service ~100% of AMCs. Registered partners
   get holdings back as JSON after your OTP. (MF Central exposes the same partner API.)
2. **Account Aggregator (AA) framework** — RBI-regulated consent rails. The app registers as an
   **FIU**; you consent via an AA (Finvu, OneMoney, CAMS Finserv, Anumati); the RTA/depository
   pushes data through the AA pipe.
3. **Depository CAS (NSDL / CDSL)** — for holdings in demat form.

The blocker for an individual is **registration**: RTA-partner and AA-FIU access require being a
regulated business (agreements, SEBI/RBI compliance, audits). No self-serve free API key exists.
Commercial resellers (Setu, Finvu, Perfios, Yodlee) will onboard developers but want a company +
KYC and are paid.

## The realistic individual-tier path: eCAS PDF + casparser

The emailed **Consolidated Account Statement (CAS)** is the individual-tier version of the exact
same RTA data Groww receives — just delivered as a password-protected PDF because we're not a
licensed partner.

1. Request an eCAS from **CAMS** (camsonline.com → Statements → Mailback Services → CAS
   (CAMS+KFintech)) or **MF Central** → it is **emailed** as a password-protected PDF.
2. Parse it with **[`casparser`](https://github.com/codereverser/casparser)** (mature,
   open-source, pure-Python) → folios, schemes, units, NAV, value across all AMCs.

### What you need besides your PAN

- **Email registered with your folios** (the CAS is delivered there — not to whoever requests it)
- **A PDF password** you set during the request
- **OTP access** to that email/mobile at request time
- A **date range** for the statement

### What cannot be automated

The **OTP tap is irreducible.** `casparser` only *parses* a PDF you already have — it has no
fetch/mailback capability. So a personal build cannot do a true zero-touch "PAN → holdings".

## Making it feel automatic anyway

Two techniques (the second is what the paid services actually sell):

1. **Import units once, refresh values daily.** The CAS is the only source of *what you own*
   (units per scheme). Once imported, re-value daily via `api.mfapi.in` using the stored AMFI
   codes — no new CAS needed until you actually buy/sell.
2. **Auto-ingest the monthly eCAS from email.** CAMS lets you *subscribe* to a monthly CAS that
   is auto-emailed. A watcher (Gmail API) pulls the attachment and feeds the import endpoint —
   hands-off after a one-time setup.

## Prior art on GitHub / the web

**Parsing (free, open-source — solved many times):**
- [`casparser`](https://github.com/codereverser/casparser) — the library this feature uses
- [`processCASpdf`](https://github.com/ukkit/processCASpdf),
  [`CAMS-PDF-Reader`](https://github.com/sh-ankar/CAMS-PDF-Reader),
  [`CAMSPdfExtractor`](https://github.com/srbharadwaj/CAMSPdfExtractor) — CAS → CSV/JSON/DataFrame

**Full tracker = import + auto NAV refresh (open-source, the reference architecture):**
- **[`folioman`](https://github.com/codereverser/folioman)** — by the casparser author. Self-hosted
  (Docker), imports the CAS PDF, auto-refreshes NAV daily from mfapi.in, tracks XIRR/gains, family
  view, AGPL, data local/encrypted. **CAS import is manual upload; only valuation is automated** —
  exactly the model recommended here. Worth reviewing (or running) as prior art.
- [`maharshi-me/investments`](https://github.com/maharshi-me/investments) — web UI, same model

**Automating the download (commercial only, still OTP-gated):**
- [casparser.in](https://casparser.in/features/), [casgenerator.in](https://casgenerator.in/) —
  API that fires the CAMS/KFintech mailback, plus **Gmail import** (OAuth, filters verified CAS
  senders) and **CDSL OTP fetch**. Their own docs confirm the PDF still lands in your email and
  OTP is still required. Paid / credit-based.

**Takeaway:** nobody bypasses the OTP; the technique everyone uses to smooth it is the
Gmail-ingest approach — which is fully buildable for free.

## Recommended end-state architecture

```
one OTP'd CAS request  ──►  eCAS PDF in Gmail  ──►  Gmail watcher pulls attachment
   (or CAMS monthly           (password-protected)        │
    auto-email subscription)                              ▼
                                              casparser parse  ──►  import endpoint
                                                                     │
                                              daily NAV refresh ◄────┘ (mfapi.in, by AMFI code)
                                              keeps values live without re-downloading
```

## What this branch already ships

A backend import endpoint (the parse + persist half of the pipeline):

- `POST /api/users/<user>/mf/import-cas` — multipart upload of the eCAS PDF + password →
  `casparser` parse → sanitized portfolio dumped to `.db/<user>/mf-cas/<date>.json` → a net-worth
  snapshot created.
- Account schema extended with an optional per-scheme `holding` (units, NAV, ISIN, AMFI code,
  masked folio); backward-compatible — accounts without it are unchanged.
- **PII discipline:** PAN / email / mobile / name / address are never persisted; folio numbers
  masked to the last 4; the PDF password is never stored or logged.

## Follow-ups (not in this branch)

- Gmail auto-ingest of the monthly eCAS.
- Daily NAV-refresh job (re-value holdings from `api.mfapi.in` by AMFI code).
- Frontend: an upload control + per-holding units/NAV display.
- Robustness: narrow `mf_service.parse_cas` exception handling and log the exception *type* (never
  the message/bytes/password) so genuine parse-integration failures are diagnosable rather than
  reported as "wrong password"; make CAS re-import for the same date consistent between the dump
  (overwrites) and the snapshot (appends).
