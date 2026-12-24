# Production Readiness Checklist

## 1. CORS & Transport Verification

Google Apps Script Web Apps do **not** answer HTTP `OPTIONS` preflight requests and return HTTP `302` redirects pointing to `script.googleusercontent.com` after `doGet`/`doPost` executes.

- [ ] **No `OPTIONS` preflight on `POST`:** Verify in browser DevTools Network tab that every `POST` sends `Content-Type: text/plain;charset=utf-8` (never `application/json`) and does not trigger an `OPTIONS` preflight.
- [ ] **Redirect following enabled:**
  - React `fetch()` sets `redirect: 'follow'`.
  - Flutter `ApiService._sendWithRedirects` handles `301`/`302`/`303` redirects by switching `POST` -> `GET` on the `Location` header (standard GAS echo behavior).
- [ ] **Smoke test with `curl`:**
  ```bash
  # GET state check
  curl -sL "https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?action=getState&apiKey=<API_KEY>"

  # POST manageDoctor check (follows 302 echo URL)
  curl -sL -X POST \
    -H "Content-Type: text/plain;charset=utf-8" \
    -d '{"action":"manageDoctor","apiKey":"<API_KEY>","mode":"ADD","name":"Dr. Ananya Sharma","specialty":"General","cabinNo":"101","status":"FREE"}' \
    "https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec"
  ```
  Confirm HTTP status `200`, valid JSON envelope `{ success, data, error, serverTime }`, and `serverTime` ending in `+05:30`.

## 2. Security & Input Sanitization Verification

- [ ] **Fail-closed API key:** Request without `apiKey` or wrong `apiKey` returns `{ success: false, error: { code: "UNAUTHORIZED" } }`.
- [ ] **Formula injection protection:** Submit `patientName: "=1+1"` or `notes: "@SUM(A1:A2)"`. Verify stored cell values have leading `=`, `+`, `-`, `@` stripped and never evaluate as formulas in Google Sheets or Excel exports.
- [ ] **Phone validation:** Non-10-digit strings (e.g. `12345`, `+919876543210`) are rejected with `VALIDATION_ERROR`.

## 3. Concurrency & Idempotency Test Cases

- [ ] **Double-tap / Wi-Fi retry idempotency:** Send two identical `addPatient` `POST` payloads with the same `requestId` (`UUID v4`). Verify only **one** row is appended, `TokenNo` increments only once, and the second response returns `idempotentReplay: true` with the original appointment.
- [ ] **Concurrent slot completion + walk-in registration:** Simulate 2 receptionists submitting `addPatient` and 1 doctor submitting `completeSlot` simultaneously. Verify `LockService.getScriptLock().waitLock(15000)` serializes all writes via `SpreadsheetApp.flush()` with zero duplicate token numbers or overwritten doctor states.
- [ ] **Lock timeout (`429 / LOCK_TIMEOUT`):** Hold `ScriptLock` externally for >15s (or overload concurrent requests) and confirm clients receive `{ success: false, error: { code: "LOCK_TIMEOUT" } }` and surface a clear retry toast/SnackBar.
- [ ] **Client-side button lock:** Confirm UI action buttons (`Register`, `Complete & Call Next`, `No-Show`, `Cancel`) disable while `isMutating` is true.

## 4. Daily Rollover Verification (IST Midnight)

- [ ] **Timezone alignment:** Confirm both `appsscript.json` (`Asia/Kolkata`) and Google Spreadsheet Settings (`GMT+05:30 Kolkata`) are set to IST.
- [ ] **First-request tab creation:** Verify that at `00:00:05 IST` (or first morning request), `doGet` or `addPatient` automatically creates the new `YYYY-MM-DD` sheet with frozen header row, `@` plain-text formatting, and `0` number formatting on `TokenNo`.
- [ ] **Stale `OCCUPIED` doctor cleanup:** Leave a test doctor `OCCUPIED` with `UpdatedAt` from the previous day; on first request of the new IST day, verify `resetStaleDoctorsForNewDay_` resets the doctor to `FREE`, clears `CurrentToken`, and records `DAILY_ROLLOVER_RESET` in `AuditLog`.
- [ ] **Active UI rollover:** Verify open React/Flutter clients viewing "Today" automatically transition `selectedDate` to the new IST date on the next 7-second poll.

## 5. Polling, Lifecycle & Export Verification

- [ ] **Web visibility pause/resume:** Switch browser tab away for 30s; confirm zero background `getState` network requests occur while hidden, and an immediate sync fires upon tab focus.
- [ ] **Mobile lifecycle pause/resume:** Background the Flutter app (`AppLifecycleState.paused`) and observe network logs stay idle; resume app and confirm immediate refresh.
- [ ] **Exponential backoff:** Disable device Wi-Fi and verify polling slows (`7s -> 14s -> 28s -> 56s -> 60s max`) with the `Offline - Retrying` badge/banner, then snaps back to `7s` immediately on reconnect.
- [ ] **Excel export fallback:** Block popups/third-party Google cookies in the browser and verify React automatically falls back to generating `clinic-queue-YYYY-MM-DD.xlsx` via SheetJS (`xlsx`).

## 6. Backup & Archival Strategy

- [ ] **Google Sheets Version History:** Enable standard Google Drive revision history on the clinic spreadsheet for point-in-time recovery.
- [ ] **Automated Weekly Drive Backup Trigger:** Add a time-driven weekly Apps Script trigger (e.g. Sunday `02:00 AM IST`) using `DriveApp.getFileById(ss.getId()).makeCopy(...)` into a restricted `"Clinic Backups"` Drive folder.
- [ ] **Quarterly Tab Archival:** Once a quarter exceeds ~90 daily tabs (keeping total spreadsheet cells well below Google Sheets' 10M cell limit), export older monthly/quarterly tabs via `.xlsx` and archive them to a separate historical spreadsheet while retaining `Doctors` and recent `AuditLog` in the live sheet.
- [ ] **Key Rotation:** Rotate `CLINIC_API_KEY` quarterly during off-hours and update React `.env` + Flutter `--dart-define` builds simultaneously.
