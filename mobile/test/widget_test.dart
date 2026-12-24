import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:clinic_queue_mobile/models/appointment.dart';
import 'package:clinic_queue_mobile/models/clinic_state.dart';
import 'package:clinic_queue_mobile/models/doctor.dart';
import 'package:clinic_queue_mobile/providers/clinic_provider.dart';
import 'package:clinic_queue_mobile/screens/receptionist_shell_screen.dart';
import 'package:clinic_queue_mobile/services/api_service.dart';
import 'package:clinic_queue_mobile/services/secure_storage_service.dart';

class _FakeSecureStorageService extends SecureStorageService {
  @override
  Future<WorkspacePreference> loadPreference() async =>
      const WorkspacePreference(mode: AppWorkspaceMode.receptionist);

  @override
  Future<void> savePreference(WorkspacePreference pref) async {}
}

void main() {
  test('ClinicState parses doctors, appointments, summary, and Excel URL', () {
    final state = ClinicState.fromJson(
      {
        'date': '2026-12-23',
        'todayIST': '2026-12-23',
        'isToday': true,
        'spreadsheetId': 'sheet_abc_123',
        'sheetGid': 42,
        'availableDates': ['2026-12-23', '2026-12-22'],
        'doctors': [
          {
            'doctorId': 'DOC-01',
            'name': 'Dr. Ananya Sharma',
            'specialty': 'General Medicine',
            'cabinNo': '101',
            'status': 'OCCUPIED',
            'currentToken': 1,
            'updatedAt': '2026-12-23T10:00:00+05:30',
          }
        ],
        'appointments': [
          {
            'appointmentId': 'APT-20261223-001',
            'tokenNo': 1,
            'patientName': 'Ramesh Kumar',
            'phone': '9876543210',
            'priority': 'EMERGENCY',
            'doctorId': 'DOC-01',
            'status': 'IN_CABIN',
            'checkInTime': '2026-12-23T09:58:00+05:30',
            'startTime': '2026-12-23T10:00:00+05:30',
            'endTime': '',
            'notes': 'Chest discomfort',
          }
        ],
        'summary': {
          'total': 1,
          'waiting': 0,
          'inCabin': 1,
          'completed': 0,
          'noShow': 0,
          'cancelled': 0,
          'avgWaitMins': 2.0,
        },
      },
      serverTime: '2026-12-23T10:05:00+05:30',
    );

    expect(state.doctors.length, 1);
    expect(state.doctors.first.status, DoctorStatus.occupied);
    expect(state.appointments.first.priority, AppointmentPriority.emergency);
    expect(state.appointments.first.status, AppointmentStatus.inCabin);
    expect(
      state.excelExportUrl,
      'https://docs.google.com/spreadsheets/d/sheet_abc_123/export?format=xlsx&gid=42',
    );
  });

  testWidgets('App boots directly into ReceptionistShellScreen without login',
      (WidgetTester tester) async {
    final provider = ClinicProvider(
      apiService: ApiService(),
      storageService: _FakeSecureStorageService(),
    );

    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: provider,
        child: const MaterialApp(home: ReceptionistShellScreen()),
      ),
    );

    expect(find.text('Cabins'), findsOneWidget);
    expect(find.text('Queue'), findsOneWidget);
    expect(find.text('Add Patient'), findsOneWidget);
    expect(find.text('Reports'), findsOneWidget);
  });
}
