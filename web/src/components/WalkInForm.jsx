import { useRef, useState } from 'react';
import { AlertTriangle, Phone, UserPlus } from 'lucide-react';
import { generateRequestId } from '../api/clinicApi';

export default function WalkInForm({
  doctors,
  isToday,
  isMutating,
  canRegister,
  onAddPatient,
}) {
  const [patientName, setPatientName] = useState('');
  const [phone, setPhone] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [preferredDoctorId, setPreferredDoctorId] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const nameInputRef = useRef(null);
  const pendingRequestIdRef = useRef(null);

  const validate = () => {
    const errors = {};
    const cleanName = patientName.replace(/^[=+\-@\s]+/, '').trim();
    if (cleanName.length < 2) {
      errors.patientName = 'Enter valid patient name (min 2 characters).';
    }
    const cleanPhone = phone.replace(/[\s\-()]/g, '').trim();
    if (!/^\d{10}$/.test(cleanPhone)) {
      errors.phone = 'Enter a valid 10-digit mobile number.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0 ? { cleanName, cleanPhone } : null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isToday || !canRegister || isMutating) return;

    const validated = validate();
    if (!validated) return;

    if (!pendingRequestIdRef.current) {
      pendingRequestIdRef.current = generateRequestId();
    }

    try {
      await onAddPatient({
        patientName: validated.cleanName,
        phone: validated.cleanPhone,
        priority,
        preferredDoctorId,
        notes: notes.trim(),
        requestId: pendingRequestIdRef.current,
      });

      pendingRequestIdRef.current = null;
      setPatientName('');
      setPhone('');
      setPriority('NORMAL');
      setPreferredDoctorId('');
      setNotes('');
      setFieldErrors({});
      nameInputRef.current?.focus();
    } catch {
      // Keep form inputs and pendingRequestIdRef intact so retry remains idempotent
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-clinic-50 p-2 text-clinic-700 border border-clinic-100">
            <UserPlus className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Walk-in Registration</h2>
            <p className="text-xs text-slate-500">Auto-assigns free doctor or queues by priority</p>
          </div>
        </div>
      </div>

      {!isToday ? (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          You are viewing a historical date tab. Switch back to today&apos;s date to register walk-in patients.
        </div>
      ) : !canRegister ? (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Configure <code className="font-mono">VITE_GAS_URL</code> and{' '}
          <code className="font-mono">VITE_API_KEY</code> in <code className="font-mono">.env</code> to enable walk-in registration.
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        <div>
          <label htmlFor="walkin-name" className="block text-xs font-semibold text-slate-700 mb-1">
            Patient Name <span className="text-rose-500">*</span>
          </label>
          <input
            ref={nameInputRef}
            id="walkin-name"
            type="text"
            value={patientName}
            disabled={!isToday || !canRegister || isMutating}
            onChange={(e) => {
              pendingRequestIdRef.current = null;
              setPatientName(e.target.value);
              if (fieldErrors.patientName) {
                setFieldErrors((prev) => ({ ...prev, patientName: '' }));
              }
            }}
            placeholder="e.g. Rajesh Verma"
            maxLength={100}
            className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
              fieldErrors.patientName
                ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-200'
                : 'border-slate-300 focus:border-clinic-600 focus:ring-clinic-100'
            }`}
          />
          {fieldErrors.patientName && (
            <p className="mt-1 text-xs text-rose-600">{fieldErrors.patientName}</p>
          )}
        </div>

        <div>
          <label htmlFor="walkin-phone" className="block text-xs font-semibold text-slate-700 mb-1">
            Mobile Number (10 digits) <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="walkin-phone"
              type="tel"
              inputMode="numeric"
              value={phone}
              disabled={!isToday || !canRegister || isMutating}
              onChange={(e) => {
                pendingRequestIdRef.current = null;
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                setPhone(digitsOnly);
                if (fieldErrors.phone) {
                  setFieldErrors((prev) => ({ ...prev, phone: '' }));
                }
              }}
              placeholder="9876543210"
              className={`w-full rounded-lg border pl-9 pr-14 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 ${
                fieldErrors.phone
                  ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-200'
                  : 'border-slate-300 focus:border-clinic-600 focus:ring-clinic-100'
              }`}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400 tabular-nums">
              {phone.length}/10
            </span>
          </div>
          {fieldErrors.phone && (
            <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p>
          )}
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-1">Priority</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!isToday || !canRegister || isMutating}
              onClick={() => setPriority('NORMAL')}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                priority === 'NORMAL'
                  ? 'border-clinic-600 bg-clinic-50 text-clinic-800 ring-1 ring-clinic-600'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Normal Queue
            </button>
            <button
              type="button"
              disabled={!isToday || !canRegister || isMutating}
              onClick={() => setPriority('EMERGENCY')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                priority === 'EMERGENCY'
                  ? 'border-rose-600 bg-rose-50 text-rose-800 ring-1 ring-rose-600'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Emergency</span>
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="walkin-doctor" className="block text-xs font-semibold text-slate-700 mb-1">
            Preferred Doctor <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <select
            id="walkin-doctor"
            value={preferredDoctorId}
            disabled={!isToday || !canRegister || isMutating}
            onChange={(e) => setPreferredDoctorId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-clinic-600 focus:outline-none focus:ring-2 focus:ring-clinic-100"
          >
            <option value="">Auto-assign first FREE doctor</option>
            {(doctors || []).map((doc) => (
              <option key={doc.doctorId} value={doc.doctorId}>
                {doc.name} (Cabin {doc.cabinNo}) — {doc.status}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="walkin-notes" className="block text-xs font-semibold text-slate-700 mb-1">
            Symptoms / Notes <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <textarea
            id="walkin-notes"
            rows={2}
            value={notes}
            disabled={!isToday || !canRegister || isMutating}
            onChange={(e) => setNotes(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                handleSubmit(e);
              }
            }}
            maxLength={250}
            placeholder="Chief complaint or referral note (Ctrl+Enter to submit)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-clinic-600 focus:outline-none focus:ring-2 focus:ring-clinic-100 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={!isToday || !canRegister || isMutating}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed ${
            priority === 'EMERGENCY'
              ? 'bg-rose-600 hover:bg-rose-700'
              : 'bg-clinic-700 hover:bg-clinic-800'
          }`}
        >
          <UserPlus className="h-4 w-4" />
          <span>{isMutating ? 'Processing...' : 'Register Patient & Issue Token'}</span>
        </button>
      </form>
    </div>
  );
}
