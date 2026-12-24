import { Calendar, Download, FileSpreadsheet } from 'lucide-react';
import { buildGoogleSheetsExportUrl, downloadLocalWorkbook } from '../utils/exportExcel';

export default function ExportHistoryBar({
  availableDates,
  selectedDate,
  todayIST,
  spreadsheetId,
  sheetGid,
  appointments,
  doctors,
  summary,
  clinicName,
  onSelectDate,
  onNotify,
}) {
  const dateOptions = availableDates?.length
    ? availableDates
    : [selectedDate || todayIST].filter(Boolean);

  const handlePrimaryExport = () => {
    const directUrl = buildGoogleSheetsExportUrl(spreadsheetId, sheetGid);
    if (!directUrl) {
      downloadLocalWorkbook({
        date: selectedDate,
        appointments,
        doctors,
        summary,
        clinicName,
      });
      onNotify?.({
        type: 'info',
        title: 'Local Excel Downloaded',
        message: 'Google Sheet ID unavailable — generated workbook locally via SheetJS.',
      });
      return;
    }

    const win = window.open(directUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      downloadLocalWorkbook({
        date: selectedDate,
        appointments,
        doctors,
        summary,
        clinicName,
      });
      onNotify?.({
        type: 'warning',
        title: 'Popup Blocked — Used Fallback',
        message: `Downloaded ${selectedDate}.xlsx locally via SheetJS.`,
      });
    } else {
      onNotify?.({
        type: 'success',
        title: 'Google Sheets Export Started',
        message: `Exporting ${selectedDate} as Excel (.xlsx).`,
      });
    }
  };

  const handleFallbackLocalExport = () => {
    downloadLocalWorkbook({
      date: selectedDate,
      appointments,
      doctors,
      summary,
      clinicName,
    });
    onNotify?.({
      type: 'success',
      title: 'Local Excel Export Ready',
      message: `Downloaded clinic-queue-${selectedDate}.xlsx with summary sheet.`,
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-center gap-2">
        <Calendar className="h-4 w-4 text-clinic-700" />
        <label htmlFor="history-date-select" className="text-xs font-semibold text-slate-600">
          Queue Date (IST):
        </label>
        <select
          id="history-date-select"
          value={selectedDate || ''}
          onChange={(e) => onSelectDate(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-clinic-600 focus:outline-none"
        >
          {dateOptions.map((d) => (
            <option key={d} value={d}>
              {d === todayIST ? `${d} (Today)` : d}
            </option>
          ))}
        </select>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handlePrimaryExport}
          disabled={!selectedDate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download Excel (.xlsx)</span>
        </button>

        <button
          type="button"
          onClick={handleFallbackLocalExport}
          disabled={!selectedDate}
          title="Generate .xlsx directly in browser via SheetJS (works even if Google Sheets redirects are blocked)"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
          <span>Local Fallback (.xlsx)</span>
        </button>
      </div>
    </div>
  );
}
