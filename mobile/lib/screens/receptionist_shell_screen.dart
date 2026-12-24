import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../config/app_config.dart';
import '../providers/clinic_provider.dart';
import '../widgets/connection_banner.dart';
import '../widgets/loading_overlay.dart';
import '../widgets/mode_switcher_sheet.dart';
import 'manage_doctors_screen.dart';
import 'tabs/add_patient_tab.dart';
import 'tabs/cabins_tab.dart';
import 'tabs/queue_tab.dart';
import 'tabs/reports_tab.dart';

class ReceptionistShellScreen extends StatefulWidget {
  const ReceptionistShellScreen({super.key});

  @override
  State<ReceptionistShellScreen> createState() =>
      _ReceptionistShellScreenState();
}

class _ReceptionistShellScreenState extends State<ReceptionistShellScreen> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();

    final tabs = [
      const CabinsTab(),
      const QueueTab(),
      AddPatientTab(
        onRegistered: () => setState(() => _selectedIndex = 1),
      ),
      const ReportsTab(),
    ];

    return LoadingOverlay(
      isLoading: provider.isMutating,
      child: Scaffold(
        backgroundColor: const Color(0xFFF8FAFC),
        appBar: AppBar(
          titleSpacing: 14,
          title: Row(
            children: [
              ClipOval(
                child: Image.asset(
                  'assets/images/hospital_logo.png',
                  height: 32,
                  width: 32,
                  fit: BoxFit.contain,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      AppConfig.clinicName,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                    const Text(
                      'Reception & Cabin Desk',
                      style: TextStyle(
                        fontSize: 11,
                        color: Color(0xFF64748B),
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
          actions: [
            SyncStatusChip(status: provider.syncStatus),
            IconButton(
              tooltip: 'Manage Doctors',
              icon: const Icon(Icons.medical_services_outlined),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const ManageDoctorsScreen(),
                  ),
                );
              },
            ),
            IconButton(
              tooltip: 'Switch to Doctor Mode',
              icon: const Icon(Icons.swap_horiz_rounded),
              onPressed: () => showWorkspaceModeSheet(context),
            ),
          ],
        ),
        body: Column(
          children: [
            ConnectionBanner(provider: provider),
            Expanded(
              child: IndexedStack(
                index: _selectedIndex,
                children: tabs,
              ),
            ),
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
          destinations: [
            const NavigationDestination(
              icon: Icon(Icons.meeting_room_outlined),
              selectedIcon: Icon(Icons.meeting_room_rounded),
              label: 'Cabins',
            ),
            NavigationDestination(
              icon: Badge(
                isLabelVisible: provider.summary.waiting > 0,
                label: Text('${provider.summary.waiting}'),
                child: const Icon(Icons.people_outline_rounded),
              ),
              selectedIcon: Badge(
                isLabelVisible: provider.summary.waiting > 0,
                label: Text('${provider.summary.waiting}'),
                child: const Icon(Icons.people_rounded),
              ),
              label: 'Queue',
            ),
            const NavigationDestination(
              icon: Icon(Icons.person_add_alt_1_outlined),
              selectedIcon: Icon(Icons.person_add_alt_1_rounded),
              label: 'Add Patient',
            ),
            const NavigationDestination(
              icon: Icon(Icons.assessment_outlined),
              selectedIcon: Icon(Icons.assessment_rounded),
              label: 'Reports',
            ),
          ],
        ),
      ),
    );
  }
}
