import * as XLSX from 'xlsx';

export function buildGoogleSheetsExportUrl(spreadsheetId, sheetGid) {
  if (!spreadsheetId || sheetGid === null || sheetGid === undefined) {
    return null;
  }
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=xlsx&gid=${encodeURIComponent(sheetGid)}`;
}

function safeCellText(value) {
  const str = String(value ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

export function downloadLocalWorkbook({ date, appointments, doctors, summary, clinicName }) {
  const doctorNameMap = new Map((doctors || []).map((d) => [d.doctorId, `${d.name} (Cabin ${d.cabinNo})`]));

  const queueRows = (appointments || []).map((a) => ({
    AppointmentID: safeCellText(a.appointmentId),
    TokenNo: Number(a.tokenNo) || 0,
    PatientName: safeCellText(a.patientName),
    Phone: safeCellText(a.phone),
    Priority: safeCellText(a.priority),
    DoctorID: safeCellText(a.doctorId),
    DoctorName: safeCellText(doctorNameMap.get(a.doctorId) || ''),
    Status: safeCellText(a.status),
    CheckInTime: safeCellText(a.checkInTime),
    StartTime: safeCellText(a.startTime),
    EndTime: safeCellText(a.endTime),
    Notes: safeCellText(a.notes),
  }));

  const queueSheet = XLSX.utils.json_to_sheet(queueRows, {
    header: [
      'AppointmentID',
      'TokenNo',
      'PatientName',
      'Phone',
      'Priority',
      'DoctorID',
      'DoctorName',
      'Status',
      'CheckInTime',
      'StartTime',
      'EndTime',
      'Notes',
    ],
  });

  queueSheet['!cols'] = [
    { wch: 20 },
    { wch: 10 },
    { wch: 24 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 24 },
    { wch: 14 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 30 },
  ];

  const summaryRows = [
    { Metric: 'Clinic', Value: clinicName || 'Clinic Queue' },
    { Metric: 'Date (IST)', Value: date },
    { Metric: 'Total Appointments', Value: summary?.total ?? 0 },
    { Metric: 'Waiting', Value: summary?.waiting ?? 0 },
    { Metric: 'In Cabin', Value: summary?.inCabin ?? 0 },
    { Metric: 'Completed', Value: summary?.completed ?? 0 },
    { Metric: 'No-Show', Value: summary?.noShow ?? 0 },
    { Metric: 'Cancelled', Value: summary?.cancelled ?? 0 },
    { Metric: 'Average Wait (mins)', Value: summary?.avgWaitMins ?? 0 },
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 24 }, { wch: 34 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, queueSheet, date || 'Queue');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');

  const safeDate = (date || 'report').replace(/[^0-9-]/g, '');
  XLSX.writeFile(workbook, `clinic-queue-${safeDate}.xlsx`);
}
