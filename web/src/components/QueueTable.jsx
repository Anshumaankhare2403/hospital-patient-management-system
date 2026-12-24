import { useMemo, useState } from 'react';
import { AlertTriangle, Ban, Search, UserX } from 'lucide-react';
import { formatISTTime } from '../utils/time';

const STATUS_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'WAITING', label: 'Waiting' },
  { id: 'IN_CABIN', label: 'In Cabin' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'CLOSED', label: 'Cancelled / No-Show' },
];

const STATUS_PILL = {
  WAITING: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_CABIN: 'bg-sky-50 text-sky-800 border-sky-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  NO_SHOW: 'bg-orange-50 text-orange-800 border-orange-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function QueueTable({
  appointments,
  doctors,
  isToday,
  isMutating,
  canManageQueue,
  onRequestAction,
}) {
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const doctorMap = useMemo(() => {
    const map = new Map();
    (doctors || []).forEach((d) => map.set(d.doctorId, d));
    return map;
  }, [doctors]);

  const counts = useMemo(() => {
    const list = appointments || [];
    return {
      ALL: list.length,
      WAITING: list.filter((a) => a.status === 'WAITING').length,
      IN_CABIN: list.filter((a) => a.status === 'IN_CABIN').length,
      COMPLETED: list.filter((a) => a.status === 'COMPLETED').length,
      CLOSED: list.filter((a) => a.status === 'NO_SHOW' || a.status === 'CANCELLED').length,
    };
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase().replace(/^#/, '');
    const list = (appointments || []).filter((appt) => {
      if (activeTab === 'CLOSED') {
        if (appt.status !== 'NO_SHOW' && appt.status !== 'CANCELLED') return false;
      } else if (activeTab !== 'ALL' && appt.status !== activeTab) {
        return false;
      }

      if (!query) return true;
      return (
        appt.patientName.toLowerCase().includes(query) ||
        appt.phone.includes(query) ||
        String(appt.tokenNo) === query ||
        appt.appointmentId.toLowerCase().includes(query)
      );
    });

    return [...list].sort((a, b) => {
      // Waiting emergencies first inside Waiting view, otherwise newest/token order
      if (activeTab === 'WAITING') {
        const aEmerg = a.priority === 'EMERGENCY' ? 0 : 1;
        const bEmerg = b.priority === 'EMERGENCY' ? 0 : 1;
        if (aEmerg !== bEmerg) return aEmerg - bEmerg;
        return a.tokenNo - b.tokenNo;
      }
      return b.tokenNo - a.tokenNo;
    });
  }, [appointments, activeTab, searchQuery]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Live Queue &amp; Visit Log</h2>
            <p className="text-xs text-slate-500">
              Filter by visit status or search by patient name, mobile number, or token #
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, token..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-clinic-600 focus:outline-none focus:ring-2 focus:ring-clinic-100"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 thin-scrollbar">
          {STATUS_TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  isSelected
                    ? 'bg-clinic-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto thin-scrollbar">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-3 px-4">Token</th>
              <th className="py-3 px-4">Patient</th>
              <th className="py-3 px-4">Doctor / Cabin</th>
              <th className="py-3 px-4">Timings (IST)</th>
              <th className="py-3 px-4">Status</th>
              {canManageQueue && isToday && <th className="py-3 px-4 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredAppointments.length === 0 ? (
              <tr>
                <td
                  colSpan={canManageQueue && isToday ? 6 : 5}
                  className="py-10 px-4 text-center text-sm text-slate-500"
                >
                  {searchQuery
                    ? 'No matching appointments found for your search.'
                    : 'No appointments in this category yet.'}
                </td>
              </tr>
            ) : (
              filteredAppointments.map((appt) => {
                const doc = doctorMap.get(appt.doctorId);
                const statusClasses = STATUS_PILL[appt.status] || STATUS_PILL.WAITING;
                const canNoShow = appt.status === 'WAITING' || appt.status === 'IN_CABIN';
                const canCancel = appt.status === 'WAITING';

                return (
                  <tr
                    key={appt.appointmentId}
                    className={`hover:bg-slate-50/70 transition-colors ${
                      appt.priority === 'EMERGENCY' && appt.status === 'WAITING'
                        ? 'bg-rose-50/40'
                        : ''
                    }`}
                  >
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center justify-center rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                          #{appt.tokenNo}
                        </span>
                        {appt.priority === 'EMERGENCY' && (
                          <span
                            title="Emergency Priority"
                            className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            URGENT
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[10px] font-mono text-slate-400">
                        {appt.appointmentId}
                      </div>
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">{appt.patientName}</div>
                      <div className="text-xs text-slate-500 tabular-nums">{appt.phone}</div>
                      {appt.notes && (
                        <div className="mt-1 text-xs text-slate-600 max-w-xs break-words">
                          {appt.notes}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      {doc ? (
                        <div>
                          <div className="font-medium text-slate-800">{doc.name}</div>
                          <div className="text-xs text-slate-500">Cabin {doc.cabinNo}</div>
                        </div>
                      ) : appt.doctorId ? (
                        <span className="text-xs text-slate-600">{appt.doctorId}</span>
                      ) : (
                        <span className="text-xs italic text-slate-400">Unassigned (Queue)</span>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs text-slate-600 space-y-0.5">
                      <div>In: {formatISTTime(appt.checkInTime)}</div>
                      {appt.startTime && <div>Cabin: {formatISTTime(appt.startTime)}</div>}
                      {appt.endTime && <div>Done: {formatISTTime(appt.endTime)}</div>}
                    </td>

                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusClasses}`}
                      >
                        {appt.status.replace('_', ' ')}
                      </span>
                    </td>

                    {canManageQueue && isToday && (
                      <td className="py-3 px-4 align-top whitespace-nowrap text-right">
                        {canNoShow || canCancel ? (
                          <div className="inline-flex items-center gap-1.5">
                            {canNoShow && (
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => onRequestAction(appt, 'NO_SHOW')}
                                className="inline-flex items-center gap-1 rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                              >
                                <UserX className="h-3.5 w-3.5" />
                                <span>No-Show</span>
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => onRequestAction(appt, 'CANCELLED')}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>Cancel</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
