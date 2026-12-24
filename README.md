# Clinic Queue & Doctor Assistant Management System

Production-ready multi-platform clinic queue and cabin management system powered by **Google Sheets + Google Apps Script (IST locked)**, a **React (Vite + Tailwind CSS)** receptionist dashboard, and a **Flutter** mobile app for doctors and receptionists.

## Architecture

- [`backend/`](./backend)
  - [`Code.gs`](./backend/Code.gs) — Google Apps Script backend (`doGet` / `doPost`), API key validation, `ScriptLock` concurrency control, idempotent walk-in registration, formula injection sanitization, `Asia/Kolkata` daily rollover, and Sheet menu utilities.
  - [`appsscript.json`](./backend/appsscript.json) — Apps Script manifest locking `timeZone` to `Asia/Kolkata`.
  - [`test/code.test.mjs`](./backend/test/code.test.mjs) — Automated Node.js test suite exercising the real `Code.gs` source against a deterministic GAS runtime simulator.
- [`web/`](./web) — React 18 + Vite + Tailwind CSS receptionist dashboard launching straight into live operations (`7s` visibility-aware polling, exponential backoff, live consultation timers, SheetJS `.xlsx` fallback export).
- [`mobile/`](./mobile) — Flutter Android & iOS app (`Provider` + `WidgetsBindingObserver` lifecycle-aware polling, Receptionist Mode & Doctor Cabin Mode switcher without login gate).
- [`docs/`](./docs)
  - [`GAS_DEPLOYMENT_GUIDE.md`](./docs/GAS_DEPLOYMENT_GUIDE.md) — Google Sheets setup, Script Properties, and Web App deployment instructions.
  - [`PRODUCTION_CHECKLIST.md`](./docs/PRODUCTION_CHECKLIST.md) — CORS, concurrency, daily rollover, and backup verification checklist.

## Quick Start

### 1. Backend (Google Sheets + Apps Script)
Follow [`docs/GAS_DEPLOYMENT_GUIDE.md`](./docs/GAS_DEPLOYMENT_GUIDE.md).

Run automated backend verification locally (Node >= 20):
```bash
node --test backend/test/code.test.mjs
```

### 2. Web Dashboard (React + Vite)
```bash
cd web
cp .env.example .env
# Fill VITE_GAS_URL and VITE_API_KEY in .env
npm install
npm run dev
```

### 3. Mobile App (Flutter)
```bash
cd mobile
flutter pub get
flutter run \
  --dart-define=GAS_URL="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec" \
  --dart-define=API_KEY="YOUR_CLINIC_API_KEY"
```
