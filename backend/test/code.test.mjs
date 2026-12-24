import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const CODE_GS_PATH = path.resolve(import.meta.dirname, '..', 'Code.gs');

function createGasEnvironment({ initialNowIso = '2026-12-23T10:00:00+05:30', apiKey = 'test-secret-key' } = {}) {
  let currentNowMs = new Date(initialNowIso).getTime();
  const scriptProps = new Map([['CLINIC_API_KEY', apiKey]]);
  const cacheMap = new Map();
  let forceLockTimeout = false;

  class MockRange {
    constructor(sheet, row, col, numRows, numCols) {
      this.sheet = sheet;
      this.row = row;
      this.col = col;
      this.numRows = numRows;
      this.numCols = numCols;
    }
    _ensureSize(r, c) {
      while (this.sheet._rows.length < r) this.sheet._rows.push([]);
      for (let i = 0; i < r; i++) {
        while (this.sheet._rows[i].length < c) this.sheet._rows[i].push('');
      }
    }
    setValues(values) {
      this._ensureSize(this.row - 1 + values.length, this.col - 1 + this.numCols);
      for (let r = 0; r < values.length; r++) {
        for (let c = 0; c < values[r].length; c++) {
          this.sheet._rows[this.row - 1 + r][this.col - 1 + c] = values[r][c];
        }
      }
      return this;
    }
    getValues() {
      this._ensureSize(this.row - 1 + this.numRows, this.col - 1 + this.numCols);
      const out = [];
      for (let r = 0; r < this.numRows; r++) {
        out.push(this.sheet._rows[this.row - 1 + r].slice(this.col - 1, this.col - 1 + this.numCols));
      }
      return out;
    }
    clearContent() {
      for (let r = 0; r < this.numRows; r++) {
        if (this.sheet._rows[this.row - 1 + r]) {
          for (let c = 0; c < this.numCols; c++) {
            this.sheet._rows[this.row - 1 + r][this.col - 1 + c] = '';
          }
        }
      }
      return this;
    }
    setNumberFormat() { return this; }
    setNumberFormats() { return this; }
    setFontWeight() { return this; }
    setFontColor() { return this; }
    setBackground() { return this; }
    setVerticalAlignment() { return this; }
  }

  class MockSheet {
    constructor(name, gid) {
      this.name = name;
      this.gid = gid;
      this._rows = [];
      this._hidden = false;
      this._frozenRows = 0;
    }
    getName() { return this.name; }
    getSheetId() { return this.gid; }
    getLastRow() {
      for (let i = this._rows.length - 1; i >= 0; i--) {
        if (this._rows[i].some((cell) => cell !== '' && cell !== null && cell !== undefined)) {
          return i + 1;
        }
      }
      return 0;
    }
    getMaxRows() { return Math.max(this._rows.length, 100); }
    getRange(row, col, numRows = 1, numCols = 1) {
      return new MockRange(this, row, col, numRows, numCols);
    }
    setFrozenRows(n) { this._frozenRows = n; }
    setRowHeight() {}
    setColumnWidth() {}
    hideSheet() { this._hidden = true; }
    isSheetHidden() { return this._hidden; }
  }

  let nextGid = 100;
  const mockSpreadsheet = {
    _id: 'mock_spreadsheet_id_001',
    _tz: 'Asia/Kolkata',
    _sheets: [],
    getId() { return this._id; },
    setSpreadsheetTimeZone(tz) { this._tz = tz; },
    getSheets() { return [...this._sheets]; },
    getSheetByName(name) { return this._sheets.find((s) => s.getName() === name) || null; },
    insertSheet(name, index) {
      const sheet = new MockSheet(name, nextGid++);
      if (typeof index === 'number') {
        this._sheets.splice(index, 0, sheet);
      } else {
        this._sheets.push(sheet);
      }
      return sheet;
    },
  };

  function formatInIST(dateObj, tz, pattern) {
    const istDate = new Date(dateObj.getTime() + 5.5 * 3600 * 1000);
    const yyyy = istDate.getUTCFullYear();
    const mm = String(istDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(istDate.getUTCDate()).padStart(2, '0');
    const hh = String(istDate.getUTCHours()).padStart(2, '0');
    const min = String(istDate.getUTCMinutes()).padStart(2, '0');
    const ss = String(istDate.getUTCSeconds()).padStart(2, '0');
    if (pattern === 'yyyy-MM-dd') return `${yyyy}-${mm}-${dd}`;
    return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`;
  }

  const sandbox = {
    console,
    Logger: { log: () => {} },
    Date: class extends Date {
      constructor(...args) {
        if (args.length === 0) super(currentNowMs);
        else super(...args);
      }
      static now() { return currentNowMs; }
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mockSpreadsheet,
      openById: () => mockSpreadsheet,
      flush: () => {},
      getUi: () => { throw new Error('No UI in headless test'); },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        getProperties: () => Object.fromEntries(scriptProps.entries()),
        setProperty: (k, v) => scriptProps.set(k, v),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          if (forceLockTimeout) throw new Error('Lock timeout');
        },
        releaseLock: () => {},
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheMap.has(k) ? cacheMap.get(k) : null),
        put: (k, v) => cacheMap.set(k, v),
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      formatDate: (d, tz, pattern) => formatInIST(d, tz, pattern),
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg, input) => {
        const buf = crypto.createHash('sha256').update(String(input), 'utf8').digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      },
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (text) => ({
        _text: text,
        setMimeType() { return this; },
        getContent() { return this._text; },
      }),
    },
  };

  const source = fs.readFileSync(CODE_GS_PATH, 'utf8');
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);

  const callGet = (params) =>
    JSON.parse(sandbox.doGet({ parameter: params }).getContent());

  const callPost = (bodyObj) =>
    JSON.parse(
      sandbox.doPost({
        parameter: {},
        postData: { contents: JSON.stringify(bodyObj) },
      }).getContent()
    );

  return {
    sandbox,
    mockSpreadsheet,
    setNowIso: (iso) => { currentNowMs = new Date(iso).getTime(); },
    advanceSeconds: (sec) => { currentNowMs += sec * 1000; },
    setLockTimeout: (flag) => { forceLockTimeout = flag; },
    callGet,
    callPost,
  };
}

test('API key protection, doctor management, formula sanitization, idempotency, queue priority, no-show & daily rollover', () => {
  const env = createGasEnvironment({ initialNowIso: '2026-12-23T09:00:00+05:30' });
  env.sandbox.setupClinicSpreadsheet();

  // 1. Reject invalid API key
  const badKeyRes = env.callGet({ action: 'getState', apiKey: 'wrong-key' });
  assert.equal(badKeyRes.success, false);
  assert.equal(badKeyRes.error.code, 'UNAUTHORIZED');

  // 2. Add doctor directly without login
  const addDoc1 = env.callPost({
    action: 'manageDoctor',
    apiKey: 'test-secret-key',
    actorId: 'WEB_RECEPTION',
    mode: 'ADD',
    name: 'Dr. Ananya',
    specialty: 'General',
    cabinNo: '101',
    status: 'FREE',
  });
  assert.equal(addDoc1.success, true);
  assert.equal(addDoc1.data.doctor.doctorId, 'DOC-01');
  assert.equal(addDoc1.data.doctor.status, 'FREE');
  assert.match(addDoc1.serverTime, /\+05:30$/);

  // 3. Formula injection sanitization + walk-in auto-assignment to FREE doctor
  const addP1 = env.callPost({
    action: 'addPatient',
    apiKey: 'test-secret-key',
    actorId: 'WEB_RECEPTION',
    patientName: ' =+CMD("calc")',
    phone: '9876543210',
    priority: 'NORMAL',
    notes: '@SUM(A1:B2) fever',
    requestId: 'req-uuid-1',
  });
  assert.equal(addP1.success, true);
  assert.equal(addP1.data.appointment.patientName, 'CMD("calc")');
  assert.equal(addP1.data.appointment.notes, 'SUM(A1:B2) fever');
  assert.equal(addP1.data.appointment.status, 'IN_CABIN');
  assert.equal(addP1.data.appointment.doctorId, 'DOC-01');
  assert.equal(addP1.data.appointment.tokenNo, 1);

  // 4. Idempotency replay with same requestId returns existing token without incrementing
  const addP1Replay = env.callPost({
    action: 'addPatient',
    apiKey: 'test-secret-key',
    actorId: 'WEB_RECEPTION',
    patientName: 'Duplicate Click',
    phone: '9876543210',
    priority: 'NORMAL',
    requestId: 'req-uuid-1',
  });
  assert.equal(addP1Replay.success, true);
  assert.equal(addP1Replay.data.idempotentReplay, true);
  assert.equal(addP1Replay.data.appointment.tokenNo, 1);

  // 5. Queue NORMAL (#2) then EMERGENCY (#3) while DOC-01 is OCCUPIED
  env.advanceSeconds(60);
  const addP2 = env.callPost({
    action: 'addPatient',
    apiKey: 'test-secret-key',
    actorId: 'WEB_RECEPTION',
    patientName: 'Normal Patient',
    phone: '9876543211',
    priority: 'NORMAL',
    requestId: 'req-uuid-2',
  });
  assert.equal(addP2.data.appointment.status, 'WAITING');
  assert.equal(addP2.data.appointment.tokenNo, 2);

  env.advanceSeconds(60);
  const addP3 = env.callPost({
    action: 'addPatient',
    apiKey: 'test-secret-key',
    actorId: 'WEB_RECEPTION',
    patientName: 'Emergency Patient',
    phone: '9876543212',
    priority: 'EMERGENCY',
    requestId: 'req-uuid-3',
  });
  assert.equal(addP3.data.appointment.status, 'WAITING');
  assert.equal(addP3.data.appointment.tokenNo, 3);

  // 6. Complete slot #1 -> EMERGENCY #3 jumps ahead of NORMAL #2
  env.advanceSeconds(120);
  const complete1 = env.callPost({
    action: 'completeSlot',
    apiKey: 'test-secret-key',
    actorId: 'MOBILE_DOC_DOC-01',
    doctorId: 'DOC-01',
    notes: 'Rx prescribed',
  });
  assert.equal(complete1.success, true);
  assert.equal(complete1.data.completedAppointment.tokenNo, 1);
  assert.equal(complete1.data.completedAppointment.status, 'COMPLETED');
  assert.equal(complete1.data.nextAppointment.tokenNo, 3);
  assert.equal(complete1.data.nextAppointment.status, 'IN_CABIN');

  // 7. Cannot go ON_BREAK while OCCUPIED
  const breakBlocked = env.callPost({
    action: 'updateDoctorStatus',
    apiKey: 'test-secret-key',
    actorId: 'MOBILE_DOC_DOC-01',
    doctorId: 'DOC-01',
    status: 'ON_BREAK',
  });
  assert.equal(breakBlocked.success, false);
  assert.equal(breakBlocked.error.code, 'CONFLICT');

  // 8. Marking IN_CABIN #3 as NO_SHOW frees doctor & auto-assigns #2
  const noShow3 = env.callPost({
    action: 'updateAppointmentStatus',
    apiKey: 'test-secret-key',
    actorId: 'WEB_RECEPTION',
    appointmentId: addP3.data.appointment.appointmentId,
    status: 'NO_SHOW',
  });
  assert.equal(noShow3.success, true);
  assert.equal(noShow3.data.appointment.status, 'NO_SHOW');
  assert.equal(noShow3.data.nextAppointment.tokenNo, 2);
  assert.equal(noShow3.data.doctor.status, 'OCCUPIED');

  // 9. Lock timeout produces LOCK_TIMEOUT error envelope
  env.setLockTimeout(true);
  const lockRes = env.callPost({
    action: 'completeSlot',
    apiKey: 'test-secret-key',
    doctorId: 'DOC-01',
  });
  assert.equal(lockRes.success, false);
  assert.equal(lockRes.error.code, 'LOCK_TIMEOUT');
  env.setLockTimeout(false);

  // 10. IST Midnight rollover auto-creates 2026-12-24 tab & resets stale OCCUPIED doctor
  env.setNowIso('2026-12-24T00:01:00+05:30');
  const rolloverState = env.callGet({ action: 'getState', apiKey: 'test-secret-key' });
  assert.equal(rolloverState.success, true);
  assert.equal(rolloverState.data.date, '2026-12-24');
  assert.deepEqual(rolloverState.data.availableDates, ['2026-12-24', '2026-12-23']);
  assert.equal(rolloverState.data.doctors[0].status, 'FREE');
  assert.equal(rolloverState.data.doctors[0].currentToken, '');
});
