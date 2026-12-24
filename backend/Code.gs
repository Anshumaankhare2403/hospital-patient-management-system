/**
 * Clinic Queue & Doctor Assistant Management System - Google Apps Script Backend
 *
 * Deployment notes:
 * - Timezone locked strictly to Asia/Kolkata (IST).
 * - Script Properties required:
 *     CLINIC_API_KEY : Strong random secret shared with React & Flutter clients.
 *     SPREADSHEET_ID : (Optional if bound to Spreadsheet) Target Google Sheet ID.
 * - Deploy as Web App: Execute as "Me", Who has access: "Anyone".
 */

const TIMEZONE = 'Asia/Kolkata';
const LOCK_WAIT_MS = 15000;
const IDEMPOTENCY_CACHE_TTL_SEC = 21600; // 6 hours
const IDEMPOTENCY_RETENTION_DAYS = 7;

const SHEET_DOCTORS = 'Doctors';
const SHEET_AUDIT_LOG = 'AuditLog';
const SHEET_IDEMPOTENCY = '_Idempotency';

const DOCTORS_HEADERS = [
  'DoctorID',
  'Name',
  'Specialty',
  'CabinNo',
  'Status',
  'CurrentToken',
  'UpdatedAt',
];

const AUDIT_HEADERS = [
  'Timestamp',
  'ActorID',
  'Action',
  'TargetID',
  'Details',
];

const DAILY_HEADERS = [
  'AppointmentID',
  'TokenNo',
  'PatientName',
  'Phone',
  'Priority',
  'DoctorID',
  'Status',
  'CheckInTime',
  'StartTime',
  'EndTime',
  'Notes',
];

const IDEMPOTENCY_HEADERS = [
  'RequestID',
  'Date',
  'AppointmentID',
  'ResponseJSON',
  'CreatedAt',
];

const DOCTOR_STATUSES = ['FREE', 'OCCUPIED', 'ON_BREAK', 'OFFLINE'];
const DOCTOR_TOGGLE_STATUSES = ['FREE', 'ON_BREAK', 'OFFLINE'];
const APPOINTMENT_PRIORITIES = ['NORMAL', 'EMERGENCY'];
const APPOINTMENT_UPDATE_STATUSES = ['CANCELLED', 'NO_SHOW'];
const DATE_TAB_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// ============================================================================
// HTTP Entrypoints
// ============================================================================

/**
 * Handles GET requests: action=getState&apiKey=...&date=YYYY-MM-DD
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    validateApiKey_(params.apiKey);

    const action = String(params.action || 'getState').trim();
    if (action !== 'getState') {
      return errorResponse_('VALIDATION_ERROR', 'Unsupported GET action: ' + action);
    }

    const ss = getSpreadsheet_();
    ensureBaseSheets_(ss);

    const todayIST = getTodayIST_();
    ensureDailySheet_(ss, todayIST, true);

    const requestedDate = params.date ? String(params.date).trim() : todayIST;
    if (!DATE_TAB_REGEX.test(requestedDate)) {
      return errorResponse_('VALIDATION_ERROR', 'Invalid date format. Expected YYYY-MM-DD.');
    }

    const availableDates = getAvailableDates_(ss);
    const targetSheet = ss.getSheetByName(requestedDate);
    if (!targetSheet) {
      return errorResponse_('DATE_NOT_FOUND', 'No queue records found for date: ' + requestedDate);
    }

    const doctors = readDoctors_(ss);
    const appointments = readAppointments_(targetSheet);
    const summary = computeSummary_(appointments);

    return successResponse_({
      date: requestedDate,
      todayIST: todayIST,
      isToday: requestedDate === todayIST,
      doctors: doctors,
      appointments: appointments,
      summary: summary,
      spreadsheetId: ss.getId(),
      sheetGid: targetSheet.getSheetId(),
      availableDates: availableDates,
    });
  } catch (err) {
    return handleException_(err);
  }
}

/**
 * Handles POST requests using text/plain JSON payloads (CORS-safe for GAS).
 */
function doPost(e) {
  let payload;
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '';
    if (!rawBody) {
      return errorResponse_('INVALID_JSON', 'Request body is empty.');
    }
    try {
      payload = JSON.parse(rawBody);
    } catch (parseErr) {
      return errorResponse_('INVALID_JSON', 'Malformed JSON request body.');
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return errorResponse_('INVALID_JSON', 'Request body must be a JSON object.');
    }

    const queryParams = (e && e.parameter) ? e.parameter : {};
    const providedApiKey = payload.apiKey || queryParams.apiKey;
    validateApiKey_(providedApiKey);
  } catch (authOrParseErr) {
    return handleException_(authOrParseErr);
  }

  const lock = LockService.getScriptLock();
  let lockAcquired = false;
  try {
    try {
      lock.waitLock(LOCK_WAIT_MS);
      lockAcquired = true;
    } catch (lockErr) {
      return errorResponse_(
        'LOCK_TIMEOUT',
        'HTTP 429: Clinic server is busy processing another transaction. Please retry.'
      );
    }

    const ss = getSpreadsheet_();
    ensureBaseSheets_(ss);

    const action = String(payload.action || '').trim();
    let resultData;

    switch (action) {
      case 'addPatient':
        resultData = handleAddPatient_(ss, payload);
        break;
      case 'completeSlot':
        resultData = handleCompleteSlot_(ss, payload);
        break;
      case 'updateDoctorStatus':
        resultData = handleUpdateDoctorStatus_(ss, payload);
        break;
      case 'updateAppointmentStatus':
        resultData = handleUpdateAppointmentStatus_(ss, payload);
        break;
      case 'manageDoctor':
        resultData = handleManageDoctor_(ss, payload);
        break;
      default:
        return errorResponse_('VALIDATION_ERROR', 'Unsupported POST action: ' + action);
    }

    SpreadsheetApp.flush();
    return successResponse_(resultData);
  } catch (err) {
    return handleException_(err);
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

// ============================================================================
// Action Handlers
// ============================================================================

function resolveActorId_(payload) {
  return sanitizeSingleLine_(payload.actorId || 'CLINIC_STAFF').toUpperCase() || 'CLINIC_STAFF';
}

function handleAddPatient_(ss, payload) {
  const actorId = resolveActorId_(payload);
  const todayIST = getTodayIST_();
  const dailySheet = ensureDailySheet_(ss, todayIST, false);

  const requestId = sanitizeInput_(payload.requestId);
  if (requestId) {
    const cachedResult = getIdempotentResult_(ss, requestId);
    if (cachedResult) {
      cachedResult.idempotentReplay = true;
      return cachedResult;
    }
  }

  const patientName = sanitizeSingleLine_(payload.patientName);
  if (!patientName || patientName.length < 2 || patientName.length > 100) {
    throw createApiError_('VALIDATION_ERROR', 'Patient name must be between 2 and 100 valid characters.');
  }

  const rawPhone = String(payload.phone == null ? '' : payload.phone).replace(/[\s\-()]/g, '').trim();
  if (!/^\d{10}$/.test(rawPhone)) {
    throw createApiError_('VALIDATION_ERROR', 'Phone number must be exactly 10 digits.');
  }

  const priority = String(payload.priority || 'NORMAL').trim().toUpperCase();
  if (APPOINTMENT_PRIORITIES.indexOf(priority) === -1) {
    throw createApiError_('VALIDATION_ERROR', 'Priority must be NORMAL or EMERGENCY.');
  }

  const notes = sanitizeInput_(payload.notes || '');
  const preferredDoctorId = sanitizeSingleLine_(payload.preferredDoctorId || '');

  const doctors = readDoctors_(ss);
  if (preferredDoctorId) {
    const preferredExists = doctors.some(function (d) {
      return d.doctorId === preferredDoctorId;
    });
    if (!preferredExists) {
      throw createApiError_('NOT_FOUND', 'Preferred doctor not found: ' + preferredDoctorId);
    }
  }

  const existingAppointments = readAppointments_(dailySheet);
  const maxToken = existingAppointments.reduce(function (maxVal, appt) {
    return Math.max(maxVal, Number(appt.tokenNo) || 0);
  }, 0);
  const nextToken = maxToken + 1;

  const nowIST = nowIST_();
  const compactDate = todayIST.replace(/-/g, '');
  const paddedToken = String(nextToken).padStart(3, '0');
  const appointmentId = 'APT-' + compactDate + '-' + paddedToken;

  let assignedDoctor = null;
  if (preferredDoctorId) {
    assignedDoctor = doctors.find(function (d) {
      return d.doctorId === preferredDoctorId && d.status === 'FREE';
    }) || null;
  }
  if (!assignedDoctor) {
    assignedDoctor = doctors.find(function (d) {
      return d.status === 'FREE';
    }) || null;
  }

  let status = 'WAITING';
  let assignedDoctorId = '';
  let startTime = '';

  if (assignedDoctor) {
    status = 'IN_CABIN';
    assignedDoctorId = assignedDoctor.doctorId;
    startTime = nowIST;

    assignedDoctor.status = 'OCCUPIED';
    assignedDoctor.currentToken = nextToken;
    assignedDoctor.updatedAt = nowIST;
    updateDoctorRow_(ss, assignedDoctor);
  }

  const newAppointment = {
    appointmentId: appointmentId,
    tokenNo: nextToken,
    patientName: patientName,
    phone: rawPhone,
    priority: priority,
    doctorId: assignedDoctorId,
    status: status,
    checkInTime: nowIST,
    startTime: startTime,
    endTime: '',
    notes: notes,
  };

  appendAppointmentRow_(dailySheet, newAppointment);
  appendAuditLog_(
    ss,
    actorId,
    'ADD_PATIENT',
    appointmentId,
    'Token #' + nextToken + ' (' + priority + ') -> ' +
      (assignedDoctorId ? 'Assigned ' + assignedDoctorId : 'Queued WAITING')
  );

  const responsePayload = {
    appointment: newAppointment,
    doctor: assignedDoctor,
    idempotentReplay: false,
  };

  if (requestId) {
    storeIdempotentResult_(ss, requestId, todayIST, appointmentId, responsePayload);
  }

  return responsePayload;
}

function handleCompleteSlot_(ss, payload) {
  const actorId = resolveActorId_(payload);
  const doctorId = sanitizeSingleLine_(payload.doctorId);
  if (!doctorId) {
    throw createApiError_('VALIDATION_ERROR', 'doctorId is required.');
  }

  const todayIST = getTodayIST_();
  const dailySheet = ensureDailySheet_(ss, todayIST, false);

  const doctors = readDoctors_(ss);
  const doctor = doctors.find(function (d) {
    return d.doctorId === doctorId;
  });
  if (!doctor) {
    throw createApiError_('NOT_FOUND', 'Doctor not found: ' + doctorId);
  }

  if (doctor.status === 'ON_BREAK' || doctor.status === 'OFFLINE') {
    throw createApiError_(
      'CONFLICT',
      'Doctor ' + doctor.name + ' is currently ' + doctor.status + '. Switch status to FREE before calling next patient.'
    );
  }

  const appointments = readAppointments_(dailySheet);
  const nowIST = nowIST_();
  const extraNotes = sanitizeInput_(payload.notes || '');

  let completedAppointment = null;
  const activeAppointments = appointments.filter(function (a) {
    return a.doctorId === doctorId && a.status === 'IN_CABIN';
  });

  if (activeAppointments.length > 0) {
    completedAppointment = activeAppointments[0];
    completedAppointment.status = 'COMPLETED';
    completedAppointment.endTime = nowIST;
    if (extraNotes) {
      completedAppointment.notes = completedAppointment.notes
        ? completedAppointment.notes + ' | ' + extraNotes
        : extraNotes;
    }
    updateAppointmentRow_(dailySheet, completedAppointment);
  } else if (doctor.status === 'OCCUPIED') {
    doctor.currentToken = '';
  }

  const nextAppointment = assignNextWaitingPatient_(ss, dailySheet, doctor, appointments, nowIST);

  appendAuditLog_(
    ss,
    actorId,
    'COMPLETE_SLOT',
    doctorId,
    'Completed: ' + (completedAppointment ? completedAppointment.appointmentId : 'none') +
      ' | Next: ' + (nextAppointment ? nextAppointment.appointmentId : 'FREE')
  );

  return {
    completedAppointment: completedAppointment,
    nextAppointment: nextAppointment,
    doctor: doctor,
  };
}

function handleUpdateDoctorStatus_(ss, payload) {
  const actorId = resolveActorId_(payload);
  const doctorId = sanitizeSingleLine_(payload.doctorId);
  const targetStatus = String(payload.status || '').trim().toUpperCase();

  if (!doctorId) {
    throw createApiError_('VALIDATION_ERROR', 'doctorId is required.');
  }
  if (DOCTOR_TOGGLE_STATUSES.indexOf(targetStatus) === -1) {
    throw createApiError_('VALIDATION_ERROR', 'Status must be FREE, ON_BREAK, or OFFLINE.');
  }

  const todayIST = getTodayIST_();
  const dailySheet = ensureDailySheet_(ss, todayIST, false);

  const doctors = readDoctors_(ss);
  const doctor = doctors.find(function (d) {
    return d.doctorId === doctorId;
  });
  if (!doctor) {
    throw createApiError_('NOT_FOUND', 'Doctor not found: ' + doctorId);
  }

  const appointments = readAppointments_(dailySheet);
  const activeInCabin = appointments.find(function (a) {
    return a.doctorId === doctorId && a.status === 'IN_CABIN';
  });

  if (activeInCabin) {
    throw createApiError_(
      'CONFLICT',
      'Cannot change status while Token #' + activeInCabin.tokenNo + ' is IN_CABIN. Complete slot or mark No-Show first.'
    );
  }

  const nowIST = nowIST_();
  let assignedAppointment = null;

  if (targetStatus === 'FREE') {
    assignedAppointment = assignNextWaitingPatient_(ss, dailySheet, doctor, appointments, nowIST);
  } else {
    doctor.status = targetStatus;
    doctor.currentToken = '';
    doctor.updatedAt = nowIST;
    updateDoctorRow_(ss, doctor);
  }

  appendAuditLog_(
    ss,
    actorId,
    'UPDATE_DOCTOR_STATUS',
    doctorId,
    'Requested: ' + targetStatus + ' -> Resulting: ' + doctor.status +
      (assignedAppointment ? ' (Auto-assigned ' + assignedAppointment.appointmentId + ')' : '')
  );

  return {
    doctor: doctor,
    assignedAppointment: assignedAppointment,
  };
}

function handleUpdateAppointmentStatus_(ss, payload) {
  const actorId = resolveActorId_(payload);
  const appointmentId = sanitizeSingleLine_(payload.appointmentId);
  const newStatus = String(payload.status || '').trim().toUpperCase();

  if (!appointmentId) {
    throw createApiError_('VALIDATION_ERROR', 'appointmentId is required.');
  }
  if (APPOINTMENT_UPDATE_STATUSES.indexOf(newStatus) === -1) {
    throw createApiError_('VALIDATION_ERROR', 'Status must be CANCELLED or NO_SHOW.');
  }

  const todayIST = getTodayIST_();
  const targetDate = payload.date ? String(payload.date).trim() : todayIST;
  if (!DATE_TAB_REGEX.test(targetDate)) {
    throw createApiError_('VALIDATION_ERROR', 'Invalid date format. Expected YYYY-MM-DD.');
  }

  const dailySheet = targetDate === todayIST
    ? ensureDailySheet_(ss, todayIST, false)
    : ss.getSheetByName(targetDate);

  if (!dailySheet) {
    throw createApiError_('DATE_NOT_FOUND', 'No sheet found for date: ' + targetDate);
  }

  const appointments = readAppointments_(dailySheet);
  const appointment = appointments.find(function (a) {
    return a.appointmentId === appointmentId;
  });
  if (!appointment) {
    throw createApiError_('NOT_FOUND', 'Appointment not found: ' + appointmentId);
  }

  if (appointment.status !== 'WAITING' && appointment.status !== 'IN_CABIN') {
    throw createApiError_(
      'CONFLICT',
      'Cannot mark appointment ' + appointmentId + ' as ' + newStatus + ' from current status ' + appointment.status + '.'
    );
  }

  if (appointment.status === 'IN_CABIN' && newStatus === 'CANCELLED') {
    throw createApiError_(
      'CONFLICT',
      'Patient is already IN_CABIN. Use Complete Slot or mark as NO_SHOW.'
    );
  }

  const previousStatus = appointment.status;
  const nowIST = nowIST_();
  appointment.status = newStatus;
  appointment.endTime = nowIST;
  updateAppointmentRow_(dailySheet, appointment);

  let updatedDoctor = null;
  let nextAppointment = null;

  if (previousStatus === 'IN_CABIN' && appointment.doctorId && targetDate === todayIST) {
    const doctors = readDoctors_(ss);
    updatedDoctor = doctors.find(function (d) {
      return d.doctorId === appointment.doctorId;
    }) || null;

    if (updatedDoctor) {
      nextAppointment = assignNextWaitingPatient_(ss, dailySheet, updatedDoctor, appointments, nowIST);
    }
  }

  appendAuditLog_(
    ss,
    actorId,
    'UPDATE_APPOINTMENT_STATUS',
    appointmentId,
    previousStatus + ' -> ' + newStatus +
      (nextAppointment ? ' | Auto-assigned next: ' + nextAppointment.appointmentId : '')
  );

  return {
    appointment: appointment,
    doctor: updatedDoctor,
    nextAppointment: nextAppointment,
  };
}

function handleManageDoctor_(ss, payload) {
  const actorId = resolveActorId_(payload);
  const mode = String(payload.mode || '').trim().toUpperCase();
  const providedDoctorId = sanitizeSingleLine_(payload.doctorId || '');
  const name = sanitizeSingleLine_(payload.name);
  const specialty = sanitizeSingleLine_(payload.specialty);
  const cabinNo = sanitizeSingleLine_(payload.cabinNo);

  if (!name || !specialty || !cabinNo) {
    throw createApiError_('VALIDATION_ERROR', 'Doctor name, specialty, and cabinNo are all required.');
  }

  const doctors = readDoctors_(ss);
  const nowIST = nowIST_();
  const isEdit = mode === 'EDIT' || (mode !== 'ADD' && providedDoctorId && doctors.some(function (d) {
    return d.doctorId === providedDoctorId;
  }));

  if (isEdit) {
    const existing = doctors.find(function (d) {
      return d.doctorId === providedDoctorId;
    });
    if (!existing) {
      throw createApiError_('NOT_FOUND', 'Doctor not found for edit: ' + providedDoctorId);
    }

    existing.name = name;
    existing.specialty = specialty;
    existing.cabinNo = cabinNo;
    existing.updatedAt = nowIST;
    updateDoctorRow_(ss, existing);

    appendAuditLog_(
      ss,
      actorId,
      'MANAGE_DOCTOR_EDIT',
      existing.doctorId,
      name + ' | ' + specialty + ' | Cabin ' + cabinNo
    );

    return { doctor: existing, mode: 'EDIT' };
  }

  let newDoctorId = providedDoctorId;
  if (!newDoctorId) {
    const maxNum = doctors.reduce(function (acc, d) {
      const m = /^DOC-(\d+)$/i.exec(d.doctorId);
      return m ? Math.max(acc, parseInt(m[1], 10)) : acc;
    }, 0);
    newDoctorId = 'DOC-' + String(maxNum + 1).padStart(2, '0');
  } else {
    const duplicate = doctors.some(function (d) {
      return d.doctorId.toUpperCase() === newDoctorId.toUpperCase();
    });
    if (duplicate) {
      throw createApiError_('CONFLICT', 'DoctorID already exists: ' + newDoctorId);
    }
  }

  const requestedStatus = String(payload.status || 'OFFLINE').trim().toUpperCase();
  const initialStatus = DOCTOR_TOGGLE_STATUSES.indexOf(requestedStatus) !== -1 ? requestedStatus : 'OFFLINE';

  const newDoctor = {
    doctorId: newDoctorId,
    name: name,
    specialty: specialty,
    cabinNo: cabinNo,
    status: initialStatus,
    currentToken: '',
    updatedAt: nowIST,
  };

  appendDoctorRow_(ss, newDoctor);
  appendAuditLog_(
    ss,
    actorId,
    'MANAGE_DOCTOR_ADD',
    newDoctorId,
    name + ' | ' + specialty + ' | Cabin ' + cabinNo + ' | Status: ' + initialStatus
  );

  return { doctor: newDoctor, mode: 'ADD' };
}

// ============================================================================
// Queue Assignment Core Logic
// ============================================================================

/**
 * Selects the highest-priority WAITING patient (EMERGENCY before NORMAL,
 * then lowest TokenNo) and assigns them to `doctor`, or marks `doctor` FREE.
 */
function assignNextWaitingPatient_(ss, dailySheet, doctor, appointments, nowIST) {
  const waitingCandidates = appointments
    .filter(function (a) {
      return a.status === 'WAITING';
    })
    .sort(function (a, b) {
      const aEmergency = a.priority === 'EMERGENCY' ? 0 : 1;
      const bEmergency = b.priority === 'EMERGENCY' ? 0 : 1;
      if (aEmergency !== bEmergency) {
        return aEmergency - bEmergency;
      }
      return (Number(a.tokenNo) || 0) - (Number(b.tokenNo) || 0);
    });

  if (waitingCandidates.length > 0) {
    const nextPatient = waitingCandidates[0];
    nextPatient.doctorId = doctor.doctorId;
    nextPatient.status = 'IN_CABIN';
    nextPatient.startTime = nowIST;
    updateAppointmentRow_(dailySheet, nextPatient);

    doctor.status = 'OCCUPIED';
    doctor.currentToken = nextPatient.tokenNo;
    doctor.updatedAt = nowIST;
    updateDoctorRow_(ss, doctor);

    return nextPatient;
  }

  doctor.status = 'FREE';
  doctor.currentToken = '';
  doctor.updatedAt = nowIST;
  updateDoctorRow_(ss, doctor);

  return null;
}

// ============================================================================
// Sheet Initialization & Data Access
// ============================================================================

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }
  const sheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (sheetId) {
    return SpreadsheetApp.openById(sheetId.trim());
  }
  throw createApiError_(
    'SERVER_MISCONFIGURED',
    'No active spreadsheet bound and SPREADSHEET_ID script property is not set.'
  );
}

function ensureBaseSheets_(ss) {
  ensureHeaderSheet_(ss, SHEET_DOCTORS, DOCTORS_HEADERS, [1, 2, 3, 4, 5, 7], false);
  ensureHeaderSheet_(ss, SHEET_AUDIT_LOG, AUDIT_HEADERS, [1, 2, 3, 4, 5], false);
  ensureHeaderSheet_(ss, SHEET_IDEMPOTENCY, IDEMPOTENCY_HEADERS, [1, 2, 3, 4, 5], true);
}

function ensureHeaderSheet_(ss, sheetName, headers, textColIndexes, shouldHide) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    formatHeaderRow_(sheet, headers);
    applyTextColumnFormatting_(sheet, textColIndexes);
    if (shouldHide) {
      sheet.hideSheet();
    }
  } else if (sheet.getLastRow() === 0) {
    formatHeaderRow_(sheet, headers);
    applyTextColumnFormatting_(sheet, textColIndexes);
    if (shouldHide && !sheet.isSheetHidden()) {
      sheet.hideSheet();
    }
  }
  return sheet;
}

function ensureDailySheet_(ss, dateStr, acquireLockIfMissing) {
  let sheet = ss.getSheetByName(dateStr);
  if (sheet) {
    return sheet;
  }

  let lock = null;
  let lockAcquired = false;
  if (acquireLockIfMissing) {
    lock = LockService.getScriptLock();
    try {
      lock.waitLock(LOCK_WAIT_MS);
      lockAcquired = true;
    } catch (lockErr) {
      throw createApiError_(
        'LOCK_TIMEOUT',
        'HTTP 429: Could not acquire lock to initialize daily sheet. Please retry.'
      );
    }
  }

  try {
    sheet = ss.getSheetByName(dateStr);
    if (sheet) {
      return sheet;
    }

    const insertIndex = Math.min(2, ss.getSheets().length);
    sheet = ss.insertSheet(dateStr, insertIndex);
    formatHeaderRow_(sheet, DAILY_HEADERS);

    applyTextColumnFormatting_(sheet, [1, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    sheet.getRange(2, 2, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('0');

    sheet.setColumnWidth(1, 175); // AppointmentID
    sheet.setColumnWidth(2, 90);  // TokenNo
    sheet.setColumnWidth(3, 210); // PatientName
    sheet.setColumnWidth(4, 130); // Phone
    sheet.setColumnWidth(5, 115); // Priority
    sheet.setColumnWidth(6, 110); // DoctorID
    sheet.setColumnWidth(7, 120); // Status
    sheet.setColumnWidth(8, 195); // CheckInTime
    sheet.setColumnWidth(9, 195); // StartTime
    sheet.setColumnWidth(10, 195); // EndTime
    sheet.setColumnWidth(11, 260); // Notes

    if (dateStr === getTodayIST_()) {
      resetStaleDoctorsForNewDay_(ss, dateStr);
      pruneOldIdempotencyEntries_(ss);
    }

    SpreadsheetApp.flush();
    return sheet;
  } finally {
    if (lockAcquired && lock) {
      lock.releaseLock();
    }
  }
}

function resetStaleDoctorsForNewDay_(ss, todayIST) {
  const doctors = readDoctors_(ss);
  const nowIST = nowIST_();

  doctors.forEach(function (doc) {
    const updatedDate = String(doc.updatedAt || '').slice(0, 10);
    if (doc.status === 'OCCUPIED' && updatedDate !== todayIST) {
      doc.status = 'FREE';
      doc.currentToken = '';
      doc.updatedAt = nowIST;
      updateDoctorRow_(ss, doc);
      appendAuditLog_(
        ss,
        'SYSTEM',
        'DAILY_ROLLOVER_RESET',
        doc.doctorId,
        'Reset stale OCCUPIED status on daily rollover to ' + todayIST
      );
    }
  });
}

function formatHeaderRow_(sheet, headers) {
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);
  headerRange
    .setFontWeight('bold')
    .setFontColor('#FFFFFF')
    .setBackground('#1E3A8A')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 32);
  sheet.setFrozenRows(1);
}

function applyTextColumnFormatting_(sheet, colIndexes) {
  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);
  colIndexes.forEach(function (colIdx) {
    sheet.getRange(2, colIdx, maxRows, 1).setNumberFormat('@');
  });
}

function getAvailableDates_(ss) {
  return ss
    .getSheets()
    .map(function (s) {
      return s.getName();
    })
    .filter(function (name) {
      return DATE_TAB_REGEX.test(name);
    })
    .sort(function (a, b) {
      return b.localeCompare(a);
    });
}

// ============================================================================
// Doctors CRUD
// ============================================================================

function readDoctors_(ss) {
  const sheet = ss.getSheetByName(SHEET_DOCTORS);
  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, DOCTORS_HEADERS.length).getValues();
  const doctors = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const doctorId = String(r[0] || '').trim();
    if (!doctorId) continue;

    const status = String(r[4] || 'OFFLINE').trim().toUpperCase();
    const rawToken = r[5];
    doctors.push({
      rowNumber: i + 2,
      doctorId: doctorId,
      name: String(r[1] || '').trim(),
      specialty: String(r[2] || '').trim(),
      cabinNo: String(r[3] || '').trim(),
      status: DOCTOR_STATUSES.indexOf(status) !== -1 ? status : 'OFFLINE',
      currentToken: rawToken === '' || rawToken == null ? '' : Number(rawToken),
      updatedAt: cellToTimestamp_(r[6]),
    });
  }
  return doctors;
}

function appendDoctorRow_(ss, doc) {
  const sheet = ss.getSheetByName(SHEET_DOCTORS);
  const nextRow = Math.max(sheet.getLastRow() + 1, 2);
  const range = sheet.getRange(nextRow, 1, 1, DOCTORS_HEADERS.length);
  range.setNumberFormats([['@', '@', '@', '@', '@', '0', '@']]);
  range.setValues([[
    doc.doctorId,
    doc.name,
    doc.specialty,
    doc.cabinNo,
    doc.status,
    doc.currentToken === '' ? '' : Number(doc.currentToken),
    doc.updatedAt,
  ]]);
  doc.rowNumber = nextRow;
}

function updateDoctorRow_(ss, doc) {
  const sheet = ss.getSheetByName(SHEET_DOCTORS);
  const range = sheet.getRange(doc.rowNumber, 1, 1, DOCTORS_HEADERS.length);
  range.setNumberFormats([['@', '@', '@', '@', '@', '0', '@']]);
  range.setValues([[
    doc.doctorId,
    doc.name,
    doc.specialty,
    doc.cabinNo,
    doc.status,
    doc.currentToken === '' ? '' : Number(doc.currentToken),
    doc.updatedAt,
  ]]);
}

// ============================================================================
// Appointments CRUD & Summary
// ============================================================================

function readAppointments_(dailySheet) {
  if (!dailySheet || dailySheet.getLastRow() < 2) {
    return [];
  }
  const rows = dailySheet
    .getRange(2, 1, dailySheet.getLastRow() - 1, DAILY_HEADERS.length)
    .getValues();

  const appointments = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const appointmentId = String(r[0] || '').trim();
    if (!appointmentId) continue;

    appointments.push({
      rowNumber: i + 2,
      appointmentId: appointmentId,
      tokenNo: Number(r[1]) || 0,
      patientName: String(r[2] || '').trim(),
      phone: String(r[3] || '').trim(),
      priority: String(r[4] || 'NORMAL').trim().toUpperCase(),
      doctorId: String(r[5] || '').trim(),
      status: String(r[6] || 'WAITING').trim().toUpperCase(),
      checkInTime: cellToTimestamp_(r[7]),
      startTime: cellToTimestamp_(r[8]),
      endTime: cellToTimestamp_(r[9]),
      notes: String(r[10] || '').trim(),
    });
  }
  return appointments;
}

function appendAppointmentRow_(dailySheet, appt) {
  const nextRow = Math.max(dailySheet.getLastRow() + 1, 2);
  const range = dailySheet.getRange(nextRow, 1, 1, DAILY_HEADERS.length);
  range.setNumberFormats([['@', '0', '@', '@', '@', '@', '@', '@', '@', '@', '@']]);
  range.setValues([[
    appt.appointmentId,
    Number(appt.tokenNo),
    appt.patientName,
    appt.phone,
    appt.priority,
    appt.doctorId,
    appt.status,
    appt.checkInTime,
    appt.startTime,
    appt.endTime,
    appt.notes,
  ]]);
  appt.rowNumber = nextRow;
}

function updateAppointmentRow_(dailySheet, appt) {
  const range = dailySheet.getRange(appt.rowNumber, 1, 1, DAILY_HEADERS.length);
  range.setNumberFormats([['@', '0', '@', '@', '@', '@', '@', '@', '@', '@', '@']]);
  range.setValues([[
    appt.appointmentId,
    Number(appt.tokenNo),
    appt.patientName,
    appt.phone,
    appt.priority,
    appt.doctorId,
    appt.status,
    appt.checkInTime,
    appt.startTime,
    appt.endTime,
    appt.notes,
  ]]);
}

function computeSummary_(appointments) {
  let waiting = 0;
  let inCabin = 0;
  let completed = 0;
  let noShow = 0;
  let cancelled = 0;
  let waitTotalMins = 0;
  let waitSamples = 0;

  appointments.forEach(function (a) {
    switch (a.status) {
      case 'WAITING':
        waiting++;
        break;
      case 'IN_CABIN':
        inCabin++;
        break;
      case 'COMPLETED':
        completed++;
        break;
      case 'NO_SHOW':
        noShow++;
        break;
      case 'CANCELLED':
        cancelled++;
        break;
      default:
        break;
    }

    if (a.checkInTime && a.startTime) {
      const checkInMs = new Date(a.checkInTime).getTime();
      const startMs = new Date(a.startTime).getTime();
      if (!isNaN(checkInMs) && !isNaN(startMs) && startMs >= checkInMs) {
        waitTotalMins += (startMs - checkInMs) / 60000;
        waitSamples++;
      }
    }
  });

  const avgWaitMins = waitSamples > 0
    ? Math.round((waitTotalMins / waitSamples) * 10) / 10
    : 0;

  return {
    total: appointments.length,
    waiting: waiting,
    inCabin: inCabin,
    completed: completed,
    noShow: noShow,
    cancelled: cancelled,
    avgWaitMins: avgWaitMins,
  };
}

// ============================================================================
// AuditLog and Idempotency
// ============================================================================

function appendAuditLog_(ss, actorId, action, targetId, details) {
  const sheet = ss.getSheetByName(SHEET_AUDIT_LOG);
  if (!sheet) return;
  const nextRow = Math.max(sheet.getLastRow() + 1, 2);
  const range = sheet.getRange(nextRow, 1, 1, AUDIT_HEADERS.length);
  range.setNumberFormats([['@', '@', '@', '@', '@']]);
  range.setValues([[
    nowIST_(),
    sanitizeSingleLine_(actorId || 'SYSTEM'),
    sanitizeSingleLine_(action || ''),
    sanitizeSingleLine_(targetId || ''),
    sanitizeSingleLine_(details || ''),
  ]]);
}

function getIdempotentResult_(ss, requestId) {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'idem_' + sha256Hex_(requestId).slice(0, 48);
  const cachedJson = cache.get(cacheKey);
  if (cachedJson) {
    try {
      return JSON.parse(cachedJson);
    } catch (e) {
      // Fallback to durable sheet lookup below
    }
  }

  const sheet = ss.getSheetByName(SHEET_IDEMPOTENCY);
  if (!sheet || sheet.getLastRow() < 2) {
    return null;
  }

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, IDEMPOTENCY_HEADERS.length).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0] || '').trim() === requestId) {
      try {
        const parsed = JSON.parse(String(rows[i][3] || '{}'));
        cache.put(cacheKey, JSON.stringify(parsed), IDEMPOTENCY_CACHE_TTL_SEC);
        return parsed;
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

function storeIdempotentResult_(ss, requestId, dateStr, appointmentId, responsePayload) {
  const serialized = JSON.stringify(responsePayload);
  const cache = CacheService.getScriptCache();
  const cacheKey = 'idem_' + sha256Hex_(requestId).slice(0, 48);
  cache.put(cacheKey, serialized, IDEMPOTENCY_CACHE_TTL_SEC);

  const sheet = ss.getSheetByName(SHEET_IDEMPOTENCY);
  if (!sheet) return;
  const nextRow = Math.max(sheet.getLastRow() + 1, 2);
  const range = sheet.getRange(nextRow, 1, 1, IDEMPOTENCY_HEADERS.length);
  range.setNumberFormats([['@', '@', '@', '@', '@']]);
  range.setValues([[
    requestId,
    dateStr,
    appointmentId,
    serialized,
    nowIST_(),
  ]]);
}

function pruneOldIdempotencyEntries_(ss) {
  const sheet = ss.getSheetByName(SHEET_IDEMPOTENCY);
  if (!sheet || sheet.getLastRow() < 2) return;

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - IDEMPOTENCY_RETENTION_DAYS);
  const cutoffStr = Utilities.formatDate(cutoffDate, TIMEZONE, 'yyyy-MM-dd');

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, IDEMPOTENCY_HEADERS.length).getValues();
  const retained = rows.filter(function (r) {
    const rowDate = String(r[1] || '').trim();
    return rowDate && rowDate >= cutoffStr;
  });

  if (retained.length !== rows.length) {
    sheet.getRange(2, 1, rows.length, IDEMPOTENCY_HEADERS.length).clearContent();
    if (retained.length > 0) {
      const targetRange = sheet.getRange(2, 1, retained.length, IDEMPOTENCY_HEADERS.length);
      targetRange.setNumberFormat('@');
      targetRange.setValues(retained);
    }
  }
}

// ============================================================================
// Security & Sanitization
// ============================================================================

function validateApiKey_(providedKey) {
  const configuredKey = PropertiesService.getScriptProperties().getProperty('CLINIC_API_KEY');
  if (!configuredKey) {
    throw createApiError_(
      'SERVER_MISCONFIGURED',
      'CLINIC_API_KEY is not configured in Script Properties.'
    );
  }
  const provided = String(providedKey || '').trim();
  if (!provided || !safeEquals_(provided, configuredKey.trim())) {
    throw createApiError_('UNAUTHORIZED', 'Invalid or missing API key.');
  }
}

function sha256Hex_(input) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input),
    Utilities.Charset.UTF_8
  );
  return digest
    .map(function (byteVal) {
      const unsigned = byteVal < 0 ? byteVal + 256 : byteVal;
      return unsigned.toString(16).padStart(2, '0');
    })
    .join('');
}

function safeEquals_(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const maxLen = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < strA.length ? strA.charCodeAt(i) : 0;
    const codeB = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/**
 * Prevents Google Sheets / Excel Formula Injection by stripping leading
 * '=', '+', '-', '@', tab, and carriage return characters (even after spaces).
 */
function sanitizeInput_(value) {
  let cleaned = String(value == null ? '' : value)
    .replace(/\u0000/g, '')
    .trim();
  while (/^[=+\-@\t\r]/.test(cleaned)) {
    cleaned = cleaned.slice(1).trimStart();
  }
  return cleaned;
}

function sanitizeSingleLine_(value) {
  return sanitizeInput_(String(value == null ? '' : value).replace(/[\r\n]+/g, ' '));
}

// ============================================================================
// Timezone & Cell Serialization Helpers
// ============================================================================

function getTodayIST_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function formatIST_(dateObj) {
  return Utilities.formatDate(dateObj, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss") + '+05:30';
}

function nowIST_() {
  return formatIST_(new Date());
}

function cellToTimestamp_(val) {
  if (val === '' || val === null || val === undefined) {
    return '';
  }
  if (val instanceof Date) {
    return formatIST_(val);
  }
  return String(val).trim();
}

// ============================================================================
// Response Envelope & Error Utilities
// ============================================================================

function createApiError_(code, message) {
  const err = new Error(message);
  err.apiCode = code;
  return err;
}

function handleException_(err) {
  const code = err && err.apiCode ? err.apiCode : 'INTERNAL_ERROR';
  const message = err && err.message ? err.message : 'An unexpected server error occurred.';
  if (code === 'INTERNAL_ERROR') {
    console.error(err);
  }
  return errorResponse_(code, message);
}

function successResponse_(data) {
  return buildJsonResponse_({
    success: true,
    data: data == null ? null : data,
    error: null,
    serverTime: nowIST_(),
  });
}

function errorResponse_(code, message) {
  return buildJsonResponse_({
    success: false,
    data: null,
    error: {
      code: String(code || 'INTERNAL_ERROR'),
      message: String(message || 'Unknown error'),
    },
    serverTime: nowIST_(),
  });
}

function buildJsonResponse_(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// Admin Setup Utilities (Apps Script Editor & Sheet Menu)
// ============================================================================

/**
 * Adds a custom "Clinic System" menu to the bound Google Spreadsheet.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Clinic System')
    .addItem('1. Initialize / Verify Sheet Tabs', 'setupClinicSpreadsheet')
    .addItem('2. Check Script Properties Status', 'checkScriptPropertiesStatus')
    .addToUi();
}

/**
 * Initializes Doctors, AuditLog, _Idempotency, and today's IST tab.
 * Safe to run multiple times without overwriting existing records.
 */
function setupClinicSpreadsheet() {
  const ss = getSpreadsheet_();
  ss.setSpreadsheetTimeZone(TIMEZONE);
  ensureBaseSheets_(ss);
  const todayIST = getTodayIST_();
  ensureDailySheet_(ss, todayIST, false);
  SpreadsheetApp.flush();

  Logger.log('Clinic spreadsheet initialized for timezone %s and date %s', TIMEZONE, todayIST);
  try {
    SpreadsheetApp.getUi().alert(
      'Setup Complete',
      'Initialized Doctors, AuditLog, and today\'s tab (' + todayIST + ') in Asia/Kolkata timezone.',
      SpreadsheetApp.getUi().ButtonSet.OK
    );
  } catch (e) {
    // Ignore when executed headlessly from Apps Script Editor
  }
}

function checkScriptPropertiesStatus() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const hasApiKey = Boolean(props.CLINIC_API_KEY && props.CLINIC_API_KEY.trim());
  const hasSpreadsheetId = Boolean(props.SPREADSHEET_ID && props.SPREADSHEET_ID.trim());
  const isBound = Boolean(SpreadsheetApp.getActiveSpreadsheet());

  const message =
    'CLINIC_API_KEY: ' + (hasApiKey ? 'CONFIGURED' : 'MISSING (REQUIRED)') + '\n' +
    'Spreadsheet Link: ' + (isBound ? 'Container-bound' : (hasSpreadsheetId ? 'SPREADSHEET_ID set' : 'MISSING')) + '\n' +
    'Timezone: ' + TIMEZONE + ' (Current IST date: ' + getTodayIST_() + ')';

  Logger.log(message);
  try {
    SpreadsheetApp.getUi().alert('Script Properties Checklist', message, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // Ignore when executed from Script Editor
  }
}
