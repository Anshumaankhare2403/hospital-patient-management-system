import { useMemo, useState } from 'react';
import { AlertTriangle, Settings, ShieldAlert, Stethoscope } from 'lucide-react';
import * as clinicApi from '../api/clinicApi';
import ConfirmationModal from '../components/ConfirmationModal';
import ConnectionBadge from '../components/ConnectionBadge';
import DoctorCabinCard from '../components/DoctorCabinCard';
import DoctorManagementModal from '../components/DoctorManagementModal';
import ExportHistoryBar from '../components/ExportHistoryBar';
import KpiStrip from '../components/KpiStrip';
import QueueTable from '../components/QueueTable';
import WalkInForm from '../components/WalkInForm';
import { useToast } from '../context/ToastContext';
import { useClinicPolling } from '../hooks/useClinicPolling';
import { getTodayISTDateString } from '../utils/time';

export default function DashboardPage() {
  const { showToast } = useToast();
  const configured = clinicApi.isApiConfigured();

  const [confirmState, setConfirmState] = useState(null);
  const [doctorModalOpen, setDoctorModalOpen] = useState(false);

  const {
    data,
    selectedDate,
    changeDate,
    connectionStatus,
    errorMessage,
    lastSyncedAt,
    serverClockOffsetMs,
    nextRetrySeconds,
    isMutating,
    refreshNow,
    runMutation,
  } = useClinicPolling({
    enabled: configured,
  });

  const todayIST = data?.todayIST || getTodayISTDateString();
  const isToday = data ? Boolean(data.isToday) : true;
  const doctors = data?.doctors || [];
  const appointments = data?.appointments || [];
  const summary = data?.summary || { total: 0, waiting: 0, inCabin: 0, completed: 0, avgWaitMins: 0 };

  const inCabinByDoctor = useMemo(() => {
    const map = new Map();
    appointments.forEach((appt) => {
      if (appt.status === 'IN_CABIN' && appt.doctorId) {
        map.set(appt.doctorId, appt);
      }
    });
    return map;
  }, [appointments]);

  const handleAddPatient = async (formPayload) => {
    try {
      const response = await runMutation(() => clinicApi.addPatient(formPayload));

      const appt = response.data.appointment;
      const assignedDoc = response.data.doctor;
      showToast({
        type: 'success',
        title: response.data.idempotentReplay ? 'Existing Token Confirmed' : `Token #${appt.tokenNo} Issued`,
        message: assignedDoc
          ? `${appt.patientName} sent directly to ${assignedDoc.name} (Cabin ${assignedDoc.cabinNo}).`
          : `${appt.patientName} added to ${appt.priority} waiting queue.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Registration Failed',
        message: err?.message || 'Could not register patient.',
      });
      throw err;
    }
  };

  const handleCompleteSlot = async (doctorId, notes) => {
    try {
      const response = await runMutation(() =>
        clinicApi.completeSlot({
          doctorId,
          notes,
        })
      );

      const nextAppt = response.data.nextAppointment;
      const completedAppt = response.data.completedAppointment;
      showToast({
        type: 'success',
        title: completedAppt ? `Token #${completedAppt.tokenNo} Completed` : 'Slot Updated',
        message: nextAppt
          ? `Called next patient: #${nextAppt.tokenNo} ${nextAppt.patientName}.`
          : 'Queue is empty — cabin is now FREE.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Action Failed',
        message: err?.message || 'Could not complete consultation slot.',
      });
    }
  };

  const handleToggleDoctorStatus = async (doctorId, status) => {
    try {
      const response = await runMutation(() =>
        clinicApi.updateDoctorStatus({
          doctorId,
          status,
        })
      );

      const assigned = response.data.assignedAppointment;
      showToast({
        type: 'success',
        title: `Cabin Status: ${response.data.doctor.status.replace('_', ' ')}`,
        message: assigned
          ? `Auto-assigned waiting patient #${assigned.tokenNo} ${assigned.patientName}.`
          : `${response.data.doctor.name} updated successfully.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Status Update Blocked',
        message: err?.message || 'Could not update doctor status.',
      });
    }
  };

  const handleConfirmAppointmentAction = async () => {
    if (!confirmState) return;
    const { appointment, targetStatus } = confirmState;
    try {
      const response = await runMutation(() =>
        clinicApi.updateAppointmentStatus({
          appointmentId: appointment.appointmentId,
          status: targetStatus,
          date: selectedDate || todayIST,
        })
      );

      const nextAppt = response.data.nextAppointment;
      showToast({
        type: 'success',
        title: `Token #${appointment.tokenNo} Marked ${targetStatus.replace('_', ' ')}`,
        message: nextAppt
          ? `Doctor freed & auto-assigned next patient #${nextAppt.tokenNo} ${nextAppt.patientName}.`
          : `${appointment.patientName} updated.`,
      });
      setConfirmState(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: err?.message || 'Could not update appointment.',
      });
    }
  };

  const handleSaveDoctor = async (doctorPayload) => {
    try {
      const response = await runMutation(() => clinicApi.manageDoctor(doctorPayload));
      showToast({
        type: 'success',
        title: response.data.mode === 'EDIT' ? 'Doctor Updated' : 'Doctor Added',
        message: `${response.data.doctor.name} (Cabin ${response.data.doctor.cabinNo}) saved.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: err?.message || 'Could not save doctor profile.',
      });
      throw err;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/hospital-logo.png"
              alt={clinicApi.CLINIC_NAME}
              className="h-10 w-10 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {clinicApi.CLINIC_NAME}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                Queue &amp; Cabin Control · Asia/Kolkata (IST)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ConnectionBadge
              status={connectionStatus}
              lastSyncedAt={lastSyncedAt}
              nextRetrySeconds={nextRetrySeconds}
              onRefresh={() => refreshNow()}
              disabled={isMutating || !configured}
            />

            <button
              type="button"
              disabled={!configured}
              onClick={() => setDoctorModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-clinic-200 bg-clinic-50 px-3 py-1.5 text-xs font-semibold text-clinic-800 hover:bg-clinic-100 disabled:opacity-50 transition-colors"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Manage Doctors</span>
              <span className="sm:hidden">Doctors</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-6 py-5 space-y-5">
        {!configured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-900 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Environment Configuration Required</p>
              <p className="mt-0.5">
                Copy <code className="font-mono bg-amber-100 px-1 rounded">web/.env.example</code> to{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">web/.env</code> and set{' '}
                <code className="font-mono">VITE_GAS_URL</code> and{' '}
                <code className="font-mono">VITE_API_KEY</code>, then restart the Vite dev server.
              </p>
            </div>
          </div>
        )}

        {configured && connectionStatus === 'Offline - Retrying' && errorMessage && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>
                <strong>Sync interrupted:</strong> {errorMessage}
              </span>
            </div>
            <button
              type="button"
              onClick={() => refreshNow()}
              className="rounded-lg bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800 shrink-0"
            >
              Retry Now
            </button>
          </div>
        )}

        <ExportHistoryBar
          availableDates={data?.availableDates || []}
          selectedDate={selectedDate}
          todayIST={todayIST}
          spreadsheetId={data?.spreadsheetId}
          sheetGid={data?.sheetGid}
          appointments={appointments}
          doctors={doctors}
          summary={summary}
          clinicName={clinicApi.CLINIC_NAME}
          onSelectDate={changeDate}
          onNotify={showToast}
        />

        <KpiStrip summary={summary} doctors={doctors} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Doctor Cabins + Queue Table */}
          <div className="lg:col-span-8 space-y-5">
            <section>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-clinic-700" />
                  <h2 className="text-base font-bold text-slate-900">
                    Doctor Cabins ({doctors.length})
                  </h2>
                </div>
                {isMutating && (
                  <span className="text-xs font-medium text-clinic-700 animate-pulse">
                    Saving changes...
                  </span>
                )}
              </div>

              {configured && !data && connectionStatus === 'Syncing' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-52 rounded-xl border border-slate-200 bg-white p-4 animate-pulse"
                    />
                  ))}
                </div>
              ) : doctors.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                  No doctors configured in the <code className="font-mono">Doctors</code> tab yet.
                  Click &quot;Manage Doctors&quot; above to add your first doctor.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {doctors.map((doctor) => (
                    <DoctorCabinCard
                      key={doctor.doctorId}
                      doctor={doctor}
                      currentAppointment={inCabinByDoctor.get(doctor.doctorId) || null}
                      waitingCount={summary.waiting}
                      serverClockOffsetMs={serverClockOffsetMs}
                      isMutating={isMutating}
                      isToday={isToday}
                      canControl={configured}
                      onCompleteSlot={handleCompleteSlot}
                      onToggleStatus={handleToggleDoctorStatus}
                    />
                  ))}
                </div>
              )}
            </section>

            <QueueTable
              appointments={appointments}
              doctors={doctors}
              isToday={isToday}
              isMutating={isMutating}
              canManageQueue={configured}
              onRequestAction={(appointment, targetStatus) =>
                setConfirmState({ appointment, targetStatus })
              }
            />
          </div>

          {/* Right Sidebar: Walk-in Registration */}
          <div className="lg:col-span-4 lg:sticky lg:top-20">
            <WalkInForm
              doctors={doctors}
              isToday={isToday}
              isMutating={isMutating}
              canRegister={configured}
              onAddPatient={handleAddPatient}
            />
          </div>
        </div>
      </main>

      <ConfirmationModal
        isOpen={Boolean(confirmState)}
        title={
          confirmState?.targetStatus === 'NO_SHOW'
            ? `Mark Token #${confirmState?.appointment?.tokenNo} as No-Show?`
            : `Cancel Token #${confirmState?.appointment?.tokenNo}?`
        }
        description={
          confirmState?.appointment?.status === 'IN_CABIN'
            ? `${confirmState.appointment.patientName} is currently IN CABIN. Marking as No-Show will immediately free the doctor and assign the next waiting patient.`
            : `Are you sure you want to mark ${confirmState?.appointment?.patientName} as ${confirmState?.targetStatus?.replace('_', ' ')}?`
        }
        confirmLabel={
          confirmState?.targetStatus === 'NO_SHOW' ? 'Confirm No-Show' : 'Confirm Cancel'
        }
        confirmVariant={confirmState?.targetStatus === 'NO_SHOW' ? 'warning' : 'danger'}
        isProcessing={isMutating}
        onConfirm={handleConfirmAppointmentAction}
        onCancel={() => setConfirmState(null)}
      />

      <DoctorManagementModal
        isOpen={doctorModalOpen}
        doctors={doctors}
        isMutating={isMutating}
        onSaveDoctor={handleSaveDoctor}
        onClose={() => setDoctorModalOpen(false)}
      />
    </div>
  );
}
