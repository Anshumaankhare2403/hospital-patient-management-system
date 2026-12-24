import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/clinic_provider.dart';
import '../services/secure_storage_service.dart';
import 'doctor_status_badge.dart';

Future<void> showWorkspaceModeSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (sheetCtx) {
      final provider = sheetCtx.watch<ClinicProvider>();
      final doctors = provider.doctors;

      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Switch Workspace Mode',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 4),
              const Text(
                'Use Receptionist mode for full clinic control or pick a Doctor cabin.',
                style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
              ),
              const SizedBox(height: 14),
              ListTile(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: BorderSide(
                    color: provider.mode == AppWorkspaceMode.receptionist
                        ? const Color(0xFF1D4ED8)
                        : const Color(0xFFE2E8F0),
                  ),
                ),
                leading: const CircleAvatar(
                  backgroundColor: Color(0xFFEFF6FF),
                  child: Icon(Icons.desktop_windows_rounded, color: Color(0xFF1D4ED8)),
                ),
                title: const Text(
                  'Receptionist Mode',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: const Text('All cabins, queue, walk-in intake & reports'),
                trailing: provider.mode == AppWorkspaceMode.receptionist
                    ? const Icon(Icons.check_circle, color: Color(0xFF1D4ED8))
                    : null,
                onTap: () async {
                  await provider.switchToReceptionistMode();
                  if (sheetCtx.mounted) Navigator.of(sheetCtx).pop();
                },
              ),
              const SizedBox(height: 14),
              const Text(
                'Doctor Mode (Select Cabin)',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF64748B),
                ),
              ),
              const SizedBox(height: 8),
              if (doctors.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'No doctors registered yet. Add doctors from Receptionist mode first.',
                    style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
                  ),
                )
              else
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 280),
                  child: ListView.builder(
                    shrinkWrap: true,
                    itemCount: doctors.length,
                    itemBuilder: (_, idx) {
                      final doc = doctors[idx];
                      final isSelected = provider.isDoctorMode &&
                          provider.selectedDoctorId == doc.doctorId;
                      return Card(
                        margin: const EdgeInsets.only(bottom: 8),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(
                            color: isSelected
                                ? const Color(0xFF1D4ED8)
                                : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: ListTile(
                          title: Text(
                            doc.name,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          subtitle: Text('Cabin ${doc.cabinNo} · ${doc.specialty}'),
                          trailing: DoctorStatusBadge(status: doc.status),
                          onTap: () async {
                            await provider.switchToDoctorMode(doc.doctorId);
                            if (sheetCtx.mounted) Navigator.of(sheetCtx).pop();
                          },
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );
}
