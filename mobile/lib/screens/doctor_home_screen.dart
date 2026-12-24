import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../models/appointment.dart';
import '../models/doctor.dart';
import '../providers/clinic_provider.dart';
import '../services/api_service.dart';
import '../widgets/connection_banner.dart';
import '../widgets/doctor_status_badge.dart';
import '../widgets/live_elapsed_timer.dart';
import '../widgets/loading_overlay.dart';
import '../widgets/mode_switcher_sheet.dart';

class DoctorHomeScreen extends StatefulWidget {
  const DoctorHomeScreen({super.key});

  @override
  State<DoctorHomeScreen> createState() => _DoctorHomeScreenState();
}

class _DoctorHomeScreenState extends State<DoctorHomeScreen> {
  final _noteController = TextEditingController();

  @override
  void dispose() {
    _noteController.dispose();
    super.dispose();
  }

  void _showSnack(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? const Color(0xFFBE123C) : null,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _completeSlot(ClinicProvider provider, Doctor doctor) async {
    try {
      final result = await provider.completeSlot(
        doctorId: doctor.doctorId,
        notes: _noteController.text.trim(),
      );
      _noteController.clear();
      final next = result['nextAppointment'];
      if (next is Map<String, dynamic>) {
        _showSnack(
          'Called next patient: #${next['tokenNo']} ${next['patientName']}',
        );
      } else {
        _showSnack('Slot completed. Queue is empty — Cabin is FREE.');
      }
    } on ClinicApiException catch (e) {
      _showSnack(e.message, isError: true);
    } catch (e) {
      _showSnack(e.toString(), isError: true);
    }
  }

  Future<void> _updateStatus(
    ClinicProvider provider,
    Doctor doctor,
    String targetStatus,
  ) async {
    try {
      final result = await provider.updateDoctorStatus(
        doctorId: doctor.doctorId,
        status: targetStatus,
      );
      final assigned = result['assignedAppointment'];
      if (assigned is Map<String, dynamic>) {
        _showSnack(
          'Back online — assigned #${assigned['tokenNo']} ${assigned['patientName']}',
        );
      } else {
        _showSnack('Status changed to ${targetStatus.replaceAll('_', ' ')}');
      }
    } on ClinicApiException catch (e) {
      _showSnack(e.message, isError: true);
    } catch (e) {
      _showSnack(e.toString(), isError: true);
    }
  }

  Future<void> _markCurrentNoShow(
    ClinicProvider provider,
    Appointment appt,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Mark Token #${appt.tokenNo} as No-Show?'),
        content: Text(
          '${appt.patientName} is currently IN CABIN. This will free your cabin and assign the next waiting patient.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFD97706),
            ),
            child: const Text('Confirm No-Show'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;
    try {
      await provider.updateAppointmentStatus(
        appointmentId: appt.appointmentId,
        status: 'NO_SHOW',
      );
      _showSnack('Marked #${appt.tokenNo} as No-Show.');
    } on ClinicApiException catch (e) {
      _showSnack(e.message, isError: true);
    } catch (e) {
      _showSnack(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();
    final doctor = provider.currentDoctorProfile;
    final currentAppt =
        doctor != null ? provider.activeAppointmentForDoctor(doctor.doctorId) : null;
    final waitingQueue = provider.waitingQueueSorted;
    final isToday = provider.state?.isToday ?? true;

    final canComplete = doctor != null &&
        isToday &&
        !provider.isMutating &&
        (doctor.status == DoctorStatus.occupied ||
            (doctor.status == DoctorStatus.free && waitingQueue.isNotEmpty));

    final isOnBreakOrOffline = doctor != null &&
        (doctor.status == DoctorStatus.onBreak ||
            doctor.status == DoctorStatus.offline);

    return LoadingOverlay(
      isLoading: provider.isMutating,
      child: Scaffold(
        backgroundColor: const Color(0xFFF8FAFC),
        appBar: AppBar(
          titleSpacing: 16,
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                doctor?.name ?? AppConfig.clinicName,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
              ),
              Text(
                doctor != null
                    ? 'Cabin ${doctor.cabinNo} · ${doctor.specialty}'
                    : 'Doctor Cabin Mode',
                style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
              ),
            ],
          ),
          actions: [
            SyncStatusChip(status: provider.syncStatus),
            IconButton(
              tooltip: 'Switch Mode / Cabin',
              icon: const Icon(Icons.swap_horiz_rounded),
              onPressed: () => showWorkspaceModeSheet(context),
            ),
          ],
        ),
        body: Column(
          children: [
            ConnectionBanner(provider: provider),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => provider.refreshState(),
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (doctor == null)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            children: [
                              Text(
                                provider.state == null
                                    ? 'Loading cabin profiles...'
                                    : 'No doctor cabin selected or found.',
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: 12),
                              FilledButton.icon(
                                onPressed: () => showWorkspaceModeSheet(context),
                                icon: const Icon(Icons.swap_horiz_rounded),
                                label: const Text('Select Cabin / Switch Mode'),
                              ),
                            ],
                          ),
                        ),
                      )
                    else ...[
                      // Cabin Overview & Current Patient Card
                      Card(
                        elevation: 1,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                          side: BorderSide(
                            color: doctor.status == DoctorStatus.occupied
                                ? const Color(0xFFFCD34D)
                                : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    'CABIN ${doctor.cabinNo}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w800,
                                      color: Color(0xFF1E3A8A),
                                      letterSpacing: 0.8,
                                    ),
                                  ),
                                  DoctorStatusBadge(status: doctor.status),
                                ],
                              ),
                              const SizedBox(height: 16),
                              if (currentAppt != null) ...[
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 12,
                                        vertical: 6,
                                      ),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF0F172A),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Text(
                                        '#${currentAppt.tokenNo}',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontWeight: FontWeight.bold,
                                          fontSize: 16,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            currentAppt.patientName,
                                            style: const TextStyle(
                                              fontSize: 19,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                          Text(
                                            currentAppt.phone,
                                            style: const TextStyle(
                                              fontSize: 13,
                                              color: Color(0xFF64748B),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    if (currentAppt.priority ==
                                        AppointmentPriority.emergency)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 4,
                                        ),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFFFFE4E6),
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        child: const Text(
                                          'EMERGENCY',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                            color: Color(0xFFBE123C),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 14),
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    LiveElapsedTimer(
                                      startTimeIso: currentAppt.startTime,
                                      serverClockOffset: provider.serverClockOffset,
                                    ),
                                    TextButton.icon(
                                      onPressed: provider.isMutating
                                          ? null
                                          : () => _markCurrentNoShow(
                                                provider,
                                                currentAppt,
                                              ),
                                      icon: const Icon(
                                        Icons.person_off_outlined,
                                        size: 16,
                                      ),
                                      label: const Text('No-Show'),
                                      style: TextButton.styleFrom(
                                        foregroundColor: const Color(0xFFC2410C),
                                      ),
                                    ),
                                  ],
                                ),
                                if (currentAppt.notes.isNotEmpty) ...[
                                  const SizedBox(height: 10),
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF8FAFC),
                                      borderRadius: BorderRadius.circular(8),
                                      border: Border.all(
                                        color: const Color(0xFFE2E8F0),
                                      ),
                                    ),
                                    child: Text(
                                      'Notes: ${currentAppt.notes}',
                                      style: const TextStyle(fontSize: 13),
                                    ),
                                  ),
                                ],
                                const SizedBox(height: 12),
                                TextField(
                                  controller: _noteController,
                                  enabled: !provider.isMutating,
                                  maxLength: 200,
                                  decoration: const InputDecoration(
                                    labelText: 'Consultation Remark (Optional)',
                                    hintText: 'Saved when slot completes',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                    counterText: '',
                                  ),
                                ),
                              ] else ...[
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(16),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF1F5F9),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Column(
                                    children: [
                                      Icon(
                                        doctor.status == DoctorStatus.free
                                            ? Icons.check_circle_outline_rounded
                                            : Icons.coffee_outlined,
                                        size: 36,
                                        color: const Color(0xFF475569),
                                      ),
                                      const SizedBox(height: 8),
                                      Text(
                                        doctor.status == DoctorStatus.free
                                            ? (waitingQueue.isEmpty
                                                ? 'No patient currently in cabin.\nQueue is clear.'
                                                : 'Cabin is FREE.\n${waitingQueue.length} patient(s) waiting.')
                                            : 'You are currently ${doctor.status.displayLabel}.',
                                        textAlign: TextAlign.center,
                                        style: const TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w500,
                                          color: Color(0xFF334155),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                              const SizedBox(height: 16),
                              SizedBox(
                                width: double.infinity,
                                height: 54,
                                child: FilledButton.icon(
                                  onPressed: canComplete
                                      ? () => _completeSlot(provider, doctor)
                                      : null,
                                  icon: const Icon(Icons.arrow_forward_rounded),
                                  label: Text(
                                    doctor.status == DoctorStatus.occupied
                                        ? 'Complete & Call Next'
                                        : 'Call Next Waiting Patient',
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),

                      const SizedBox(height: 12),

                      // Break / Go Free Switch Card
                      Card(
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Column(
                          children: [
                            SwitchListTile(
                              title: const Text(
                                'Take Break / Pause Queue',
                                style: TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 14,
                                ),
                              ),
                              subtitle: Text(
                                doctor.status == DoctorStatus.occupied
                                    ? 'Complete current patient before taking a break'
                                    : (isOnBreakOrOffline
                                        ? 'Switch off to go FREE and auto-pull next patient'
                                        : 'Currently accepting patients'),
                                style: const TextStyle(fontSize: 12),
                              ),
                              value: isOnBreakOrOffline,
                              onChanged: (doctor.status == DoctorStatus.occupied ||
                                      provider.isMutating ||
                                      !isToday)
                                  ? null
                                  : (goBreak) => _updateStatus(
                                        provider,
                                        doctor,
                                        goBreak ? 'ON_BREAK' : 'FREE',
                                      ),
                            ),
                            if (doctor.status != DoctorStatus.occupied &&
                                doctor.status != DoctorStatus.offline)
                              Padding(
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                                child: Align(
                                  alignment: Alignment.centerRight,
                                  child: TextButton.icon(
                                    onPressed: provider.isMutating
                                        ? null
                                        : () => _updateStatus(
                                              provider,
                                              doctor,
                                              'OFFLINE',
                                            ),
                                    icon: const Icon(
                                      Icons.power_settings_new_rounded,
                                      size: 16,
                                    ),
                                    label: const Text('End Shift (Go Offline)'),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 16),

                      // Upcoming Queue Preview
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Upcoming Waiting Queue (${waitingQueue.length})',
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF0F172A),
                            ),
                          ),
                          const Text(
                            'Emergency prioritized first',
                            style: TextStyle(
                              fontSize: 11,
                              color: Color(0xFF64748B),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),

                      if (waitingQueue.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(20),
                            child: Center(
                              child: Text(
                                'No patients waiting in queue.',
                                style: TextStyle(color: Color(0xFF64748B)),
                              ),
                            ),
                          ),
                        )
                      else
                        ...waitingQueue.take(10).map((appt) {
                          final isEmergency =
                              appt.priority == AppointmentPriority.emergency;
                          return Card(
                            margin: const EdgeInsets.only(bottom: 8),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                              side: BorderSide(
                                color: isEmergency
                                    ? const Color(0xFFFDA4AF)
                                    : const Color(0xFFE2E8F0),
                              ),
                            ),
                            child: ListTile(
                              leading: CircleAvatar(
                                backgroundColor: isEmergency
                                    ? const Color(0xFFBE123C)
                                    : const Color(0xFF1E3A8A),
                                child: Text(
                                  '#${appt.tokenNo}',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                              title: Text(
                                appt.patientName,
                                style: const TextStyle(fontWeight: FontWeight.w600),
                              ),
                              subtitle: Text(
                                appt.notes.isNotEmpty
                                    ? appt.notes
                                    : appt.phone,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              trailing: isEmergency
                                  ? Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 3,
                                      ),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFFFE4E6),
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: const Text(
                                        'URGENT',
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                          color: Color(0xFFBE123C),
                                        ),
                                      ),
                                    )
                                  : null,
                            ),
                          );
                        }),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
