import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/appointment.dart';
import '../../models/doctor.dart';
import '../../providers/clinic_provider.dart';
import '../../services/api_service.dart';
import '../../widgets/doctor_status_badge.dart';
import '../../widgets/live_elapsed_timer.dart';

class CabinsTab extends StatelessWidget {
  const CabinsTab({super.key});

  void _showSnack(BuildContext context, String msg, {bool isError = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? const Color(0xFFBE123C) : null,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _handleComplete(
    BuildContext context,
    ClinicProvider provider,
    Doctor doctor,
  ) async {
    try {
      final res = await provider.completeSlot(doctorId: doctor.doctorId);
      if (!context.mounted) return;
      final next = res['nextAppointment'];
      if (next is Map<String, dynamic>) {
        _showSnack(
          context,
          '${doctor.name}: Called #${next['tokenNo']} ${next['patientName']}',
        );
      } else {
        _showSnack(context, '${doctor.name} is now FREE.');
      }
    } on ClinicApiException catch (e) {
      if (context.mounted) _showSnack(context, e.message, isError: true);
    } catch (e) {
      if (context.mounted) _showSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _handleStatus(
    BuildContext context,
    ClinicProvider provider,
    Doctor doctor,
    String targetStatus,
  ) async {
    try {
      final res = await provider.updateDoctorStatus(
        doctorId: doctor.doctorId,
        status: targetStatus,
      );
      if (!context.mounted) return;
      final assigned = res['assignedAppointment'];
      if (assigned is Map<String, dynamic>) {
        _showSnack(
          context,
          '${doctor.name} FREE — assigned #${assigned['tokenNo']} ${assigned['patientName']}',
        );
      } else {
        _showSnack(
          context,
          '${doctor.name} set to ${targetStatus.replaceAll('_', ' ')}',
        );
      }
    } on ClinicApiException catch (e) {
      if (context.mounted) _showSnack(context, e.message, isError: true);
    } catch (e) {
      if (context.mounted) _showSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();
    final doctors = provider.doctors;
    final summary = provider.summary;
    final isToday = provider.state?.isToday ?? true;

    return RefreshIndicator(
      onRefresh: () => provider.refreshState(),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(14),
        children: [
          // Compact KPI Strip
          Row(
            children: [
              _MiniKpi(label: 'Total', value: '${summary.total}', color: const Color(0xFF1E3A8A)),
              const SizedBox(width: 8),
              _MiniKpi(label: 'Waiting', value: '${summary.waiting}', color: const Color(0xFFD97706)),
              const SizedBox(width: 8),
              _MiniKpi(label: 'In Cabin', value: '${summary.inCabin}', color: const Color(0xFF0284C7)),
              const SizedBox(width: 8),
              _MiniKpi(label: 'Done', value: '${summary.completed}', color: const Color(0xFF059669)),
            ],
          ),
          const SizedBox(height: 14),
          if (!isToday)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFFFFBEB),
                border: Border.all(color: const Color(0xFFFDE68A)),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Text(
                'Viewing historical date. Switch to Today in Reports to manage live cabins.',
                style: TextStyle(fontSize: 12, color: Color(0xFF92400E)),
              ),
            ),
          if (doctors.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Center(
                  child: Text('No doctors configured yet.'),
                ),
              ),
            )
          else
            ...doctors.map((doctor) {
              final appt = provider.activeAppointmentForDoctor(doctor.doctorId);
              final isOccupied = doctor.status == DoctorStatus.occupied;
              final isBreakOrOffline = doctor.status == DoctorStatus.onBreak ||
                  doctor.status == DoctorStatus.offline;
              final canComplete = isToday &&
                  !provider.isMutating &&
                  (isOccupied ||
                      (doctor.status == DoctorStatus.free &&
                          summary.waiting > 0));

              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(
                    color: isOccupied
                        ? const Color(0xFFFCD34D)
                        : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Cabin ${doctor.cabinNo} · ${doctor.doctorId}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFF1D4ED8),
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  doctor.name,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                Text(
                                  doctor.specialty,
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Color(0xFF64748B),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          DoctorStatusBadge(status: doctor.status),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: const Color(0xFFE2E8F0)),
                        ),
                        child: appt != null
                            ? Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 4,
                                    ),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF0F172A),
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      '#${appt.tokenNo}',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.bold,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          appt.patientName,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w600,
                                            fontSize: 14,
                                          ),
                                        ),
                                        if (appt.priority ==
                                            AppointmentPriority.emergency)
                                          const Text(
                                            'EMERGENCY PRIORITY',
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.bold,
                                              color: Color(0xFFBE123C),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                  LiveElapsedTimer(
                                    startTimeIso: appt.startTime,
                                    serverClockOffset: provider.serverClockOffset,
                                  ),
                                ],
                              )
                            : Text(
                                doctor.status == DoctorStatus.free
                                    ? (summary.waiting > 0
                                        ? 'Cabin free — ${summary.waiting} waiting'
                                        : 'Ready for next patient')
                                    : 'Doctor is ${doctor.status.displayLabel}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFF64748B),
                                ),
                              ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: canComplete
                                  ? () => _handleComplete(context, provider, doctor)
                                  : null,
                              icon: const Icon(Icons.arrow_forward_rounded, size: 17),
                              label: Text(
                                isOccupied ? 'Complete & Next' : 'Call Next',
                                style: const TextStyle(fontSize: 13),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          if (isBreakOrOffline)
                            OutlinedButton(
                              onPressed: (!isToday || provider.isMutating)
                                  ? null
                                  : () => _handleStatus(
                                        context,
                                        provider,
                                        doctor,
                                        'FREE',
                                      ),
                              child: const Text('Go Free'),
                            )
                          else
                            PopupMenuButton<String>(
                              enabled: isToday && !provider.isMutating && !isOccupied,
                              onSelected: (status) =>
                                  _handleStatus(context, provider, doctor, status),
                              itemBuilder: (_) => const [
                                PopupMenuItem(
                                  value: 'ON_BREAK',
                                  child: Text('Take Break'),
                                ),
                                PopupMenuItem(
                                  value: 'OFFLINE',
                                  child: Text('Go Offline'),
                                ),
                              ],
                              child: IgnorePointer(
                                child: OutlinedButton.icon(
                                  onPressed: isOccupied ? null : () {},
                                  icon: const Icon(Icons.more_horiz, size: 17),
                                  label: const Text('Status'),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}

class _MiniKpi extends StatelessWidget {
  const _MiniKpi({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: color,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: Color(0xFF64748B),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
