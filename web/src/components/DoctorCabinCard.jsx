import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Coffee,
  Play,
  Power,
  Stethoscope,
  Timer,
  UserCheck,
} from 'lucide-react';
import { formatElapsedDuration, formatISTTime } from '../utils/time';

const STATUS_BADGE = {
  FREE: {
    label: 'FREE',
    classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  OCCUPIED: {
    label: 'OCCUPIED',
    classes: 'bg-amber-100 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
  },
  ON_BREAK: {
    label: 'ON BREAK',
    classes: 'bg-slate-200 text-slate-700 border-slate-300',
    dot: 'bg-slate-500',
  },
  OFFLINE: {
    label: 'OFFLINE',
    classes: 'bg-zinc-100 text-zinc-500 border-zinc-200',
    dot: 'bg-zinc-400',
  },
};

export default function DoctorCabinCard({
  doctor,
  currentAppointment,
  waitingCount,
  serverClockOffsetMs,
  isMutating,
  isToday,
  canControl,
  onCompleteSlot,
  onToggleStatus,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [slotNotes, setSlotNotes] = useState('');

  const isOccupied = doctor.status === 'OCCUPIED';
  const isOnBreak = doctor.status === 'ON_BREAK';
  const isOffline = doctor.status === 'OFFLINE';
  const badge = STATUS_BADGE[doctor.status] || STATUS_BADGE.OFFLINE;

  useEffect(() => {
    if (!isOccupied || !currentAppointment?.startTime) return undefined;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isOccupied, currentAppointment?.startTime]);

  const handleComplete = async () => {
    const trimmedNotes = slotNotes.trim();
    await onCompleteSlot(doctor.doctorId, trimmedNotes);
    setSlotNotes('');
    setShowNoteInput(false);
  };

  const canCompleteOrCallNext =
    isToday &&
    canControl &&
    !isMutating &&
    (isOccupied || (doctor.status === 'FREE' && waitingCount > 0));

  return (
    <div
      className={`rounded-xl border bg-white p-4 shadow-sm flex flex-col justify-between transition-all ${
        isOccupied
          ? 'border-amber-300 ring-1 ring-amber-100'
          : doctor.status === 'FREE'
            ? 'border-emerald-200'
            : 'border-slate-200 opacity-90'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-clinic-50 px-2 py-0.5 text-xs font-bold text-clinic-800 border border-clinic-100">
                Cabin {doctor.cabinNo}
              </span>
              <span className="text-xs font-mono text-slate-400">{doctor.doctorId}</span>
            </div>
            <h3 className="mt-1.5 text-base font-bold text-slate-900 truncate">
              {doctor.name}
            </h3>
            <p className="text-xs text-slate-500 flex items-center gap-1 truncate">
              <Stethoscope className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>{doctor.specialty}</span>
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold shrink-0 ${badge.classes}`}
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
            {badge.label}
          </span>
        </div>

        {/* Active patient or availability box */}
        <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-3 min-h-[96px] flex flex-col justify-center">
          {isOccupied && currentAppointment ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                    #{currentAppointment.tokenNo}
                  </span>
                  <span className="font-semibold text-sm text-slate-900 truncate">
                    {currentAppointment.patientName}
                  </span>
                </div>
                {currentAppointment.priority === 'EMERGENCY' && (
                  <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 shrink-0">
                    <AlertTriangle className="h-3 w-3" />
                    EMERGENCY
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Started: {formatISTTime(currentAppointment.startTime)}</span>
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                  <Timer className="h-3.5 w-3.5" />
                  {formatElapsedDuration(currentAppointment.startTime, serverClockOffsetMs, nowMs)}
                </span>
              </div>

              {currentAppointment.notes && (
                <p className="text-xs text-slate-600 line-clamp-1">
                  Note: {currentAppointment.notes}
                </p>
              )}
            </div>
          ) : isOccupied && doctor.currentToken ? (
            <div className="flex items-center justify-between text-sm text-amber-800">
              <span className="font-medium">In Consultation</span>
              <span className="font-bold">Token #{doctor.currentToken}</span>
            </div>
          ) : doctor.status === 'FREE' ? (
            <div className="flex items-center gap-2 text-xs text-emerald-700">
              <UserCheck className="h-4 w-4 shrink-0" />
              <span>
                {waitingCount > 0
                  ? `Cabin free — ${waitingCount} patient(s) waiting in queue.`
                  : 'Cabin ready for next walk-in patient.'}
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {isOnBreak
                ? 'Doctor is on break. Resume to auto-pull next waiting patient.'
                : 'Doctor is offline for this session.'}
            </p>
          )}
        </div>

        {showNoteInput && isOccupied && (
          <div className="mt-2">
            <input
              type="text"
              value={slotNotes}
              onChange={(e) => setSlotNotes(e.target.value)}
              placeholder="Optional consultation remark..."
              maxLength={200}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-clinic-600 focus:outline-none focus:ring-1 focus:ring-clinic-600"
            />
          </div>
        )}
      </div>

      {/* Controls */}
      {canControl && (
        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canCompleteOrCallNext}
              onClick={handleComplete}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-clinic-700 px-3 py-2 text-xs font-semibold text-white hover:bg-clinic-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
            >
              <span>{isOccupied ? 'Complete & Call Next' : 'Call Next Patient'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            {isOccupied && isToday && (
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setShowNoteInput((v) => !v)}
                className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                title="Add completion note"
              >
                + Note
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isOnBreak || isOffline ? (
              <button
                type="button"
                disabled={!isToday || isMutating}
                onClick={() => onToggleStatus(doctor.doctorId, 'FREE')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Resume / Go Free</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!isToday || isMutating || isOccupied}
                  onClick={() => onToggleStatus(doctor.doctorId, 'ON_BREAK')}
                  title={isOccupied ? 'Complete current patient before taking a break' : 'Put doctor on break'}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  <span>Take Break</span>
                </button>
                <button
                  type="button"
                  disabled={!isToday || isMutating || isOccupied}
                  onClick={() => onToggleStatus(doctor.doctorId, 'OFFLINE')}
                  title={isOccupied ? 'Complete current patient before going offline' : 'Mark doctor offline'}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>Offline</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
