# Google Sheets & Google Apps Script Setup Guide

## 1. Create & Configure the Google Spreadsheet

1. Create a new Google Spreadsheet (e.g., `Clinic Queue Production Ledger`).
2. Set spreadsheet timezone to **Kolkata (GMT+05:30)**:
   - **File -> Settings -> General -> Time zone -> (GMT+05:30) India Standard Time - Kolkata**.
3. Open **Extensions -> Apps Script**.

## 2. Install `Code.gs` and `appsscript.json`

1. In Apps Script **Project Settings** (gear icon):
   - Check **Show "appsscript.json" manifest file in editor**.
2. Replace `appsscript.json` with [`backend/appsscript.json`](../backend/appsscript.json) (locks `timeZone` to `Asia/Kolkata` and sets `webapp` execution/access).
3. Replace `Code.gs` with the full contents of [`backend/Code.gs`](../backend/Code.gs).
4. Save (`Ctrl+S`).

## 3. Configure Script Properties

In Apps Script **Project Settings -> Script Properties -> Add script property**:

| Property Name | Required | Value / Notes |
| --- | --- | --- |
| `CLINIC_API_KEY` | Yes | Strong random secret (e.g. `openssl rand -hex 32`), shared with React (`VITE_API_KEY`) and Flutter (`--dart-define=API_KEY=...`). |
| `SPREADSHEET_ID` | Only if standalone | Leave unset if bound via *Extensions -> Apps Script*; set to the Sheet ID from `docs.google.com/spreadsheets/d/<ID>/edit` if deployed standalone. |

## 4. Initialize Sheet Structure & Doctors

1. Reload the Google Spreadsheet tab in your browser; a custom **Clinic System** menu appears in the toolbar.
2. Click **Clinic System -> 1. Initialize / Verify Sheet Tabs** (or run `setupClinicSpreadsheet` from the Apps Script Editor and authorize permissions).
   - Creates `Doctors`, `AuditLog`, hidden `_Idempotency`, and today's IST tab (`YYYY-MM-DD`) with frozen header rows and plain-text formatting (`@`) on ID, phone, and timestamp columns.
3. Add Doctors in the `Doctors` tab or directly from the **Manage Doctors** panel in the React or Flutter app:
   - Columns: `DoctorID | Name | Specialty | CabinNo | Status | CurrentToken | UpdatedAt`
   - Example row: `DOC-01 | Dr. Ananya Sharma | General Medicine | 101 | FREE | | `

## 5. Deploy as Web App

1. Click **Deploy -> New deployment**.
2. Select type: **Web app**.
3. Configure:
   - **Execute as:** `Me` (the clinic owner account)
   - **Who has access:** `Anyone` (protected by `CLINIC_API_KEY`; required because browser & mobile clients do not carry Google OAuth tokens).
4. Authorize and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
5. Whenever you update `Code.gs`, deploy via **Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy** so the existing Web App URL stays unchanged.

## 6. Configure Excel Download Access

- Both React and Flutter export daily sheets via:
  `https://docs.google.com/spreadsheets/d/{spreadsheetId}/export?format=xlsx&gid={sheetGid}`
- Receptionists clicking this link must either be signed into a Google account with **Viewer** permission on the spreadsheet, or use the built-in **Local Fallback (.xlsx)** button in the React dashboard (powered by SheetJS) when Google redirects/cookies are restricted.
