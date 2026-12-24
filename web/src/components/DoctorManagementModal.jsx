import { useEffect, useState } from 'react';
import { Pencil, Plus, Stethoscope, X } from 'lucide-react';

export default function DoctorManagementModal({
  isOpen,
  doctors,
  isMutating,
  onSaveDoctor,
  onClose,
}) {
  const [editingDoctorId, setEditingDoctorId] = useState('');
  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [cabinNo, setCabinNo] = useState('');
  const [initialStatus, setInitialStatus] = useState('OFFLINE');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setEditingDoctorId('');
    setName('');
    setSpecialty('');
    setCabinNo('');
    setInitialStatus('OFFLINE');
    setError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const startEdit = (doc) => {
    setEditingDoctorId(doc.doctorId);
    setName(doc.name);
    setSpecialty(doc.specialty);
    setCabinNo(doc.cabinNo);
    setError('');
  };

  const resetForm = () => {
    setEditingDoctorId('');
    setName('');
    setSpecialty('');
    setCabinNo('');
    setInitialStatus('OFFLINE');
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanSpecialty = specialty.trim();
    const cleanCabin = cabinNo.trim();

    if (!cleanName || !cleanSpecialty || !cleanCabin) {
      setError('Name, specialty, and cabin number are required.');
      return;
    }

    setError('');
    await onSaveDoctor({
      mode: editingDoctorId ? 'EDIT' : 'ADD',
      doctorId: editingDoctorId || undefined,
      name: cleanName,
      specialty: cleanSpecialty,
      cabinNo: cleanCabin,
      ...(editingDoctorId ? {} : { status: initialStatus }),
    });
    resetForm();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-clinic-700" />
            <h3 className="text-base font-bold text-slate-900">Manage Clinic Doctors</h3>
          </div>
          <button
            type="button"
            disabled={isMutating}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 thin-scrollbar">
          <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-800">
                {editingDoctorId ? `Editing ${editingDoctorId}` : 'Add New Doctor'}
              </h4>
              {editingDoctorId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-clinic-700 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Doctor Name
                </label>
                <input
                  type="text"
                  value={name}
                  disabled={isMutating}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dr. Meera Patel"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-clinic-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Specialty
                </label>
                <input
                  type="text"
                  value={specialty}
                  disabled={isMutating}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="General Medicine"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-clinic-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cabin No
                </label>
                <input
                  type="text"
                  value={cabinNo}
                  disabled={isMutating}
                  onChange={(e) => setCabinNo(e.target.value)}
                  placeholder="101"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-clinic-600 focus:outline-none"
                />
              </div>
            </div>

            {!editingDoctorId && (
              <div className="flex items-center gap-3">
                <label className="text-xs font-semibold text-slate-700">Initial Status:</label>
                <select
                  value={initialStatus}
                  disabled={isMutating}
                  onChange={(e) => setInitialStatus(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="OFFLINE">OFFLINE</option>
                  <option value="FREE">FREE</option>
                  <option value="ON_BREAK">ON_BREAK</option>
                </select>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isMutating}
                className="inline-flex items-center gap-1.5 rounded-lg bg-clinic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-clinic-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{editingDoctorId ? 'Update Doctor' : 'Add Doctor'}</span>
              </button>
            </div>
          </form>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Registered Doctors ({(doctors || []).length})
            </h4>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {(doctors || []).length === 0 ? (
                <p className="p-4 text-sm text-slate-500 text-center">
                  No doctors registered yet. Add the first doctor above.
                </p>
              ) : (
                (doctors || []).map((doc) => (
                  <div
                    key={doc.doctorId}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">
                        {doc.name}{' '}
                        <span className="text-xs font-mono text-slate-400">({doc.doctorId})</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {doc.specialty} · Cabin {doc.cabinNo} · {doc.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => startEdit(doc)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
