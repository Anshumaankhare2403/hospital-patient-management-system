import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'providers/clinic_provider.dart';
import 'screens/doctor_home_screen.dart';
import 'screens/receptionist_shell_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ClinicQueueApp());
}

class ClinicQueueApp extends StatelessWidget {
  const ClinicQueueApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => ClinicProvider()..initialize(),
      child: MaterialApp(
        title: 'Clinic Queue & Assistant',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(
            seedColor: const Color(0xFF1E3A8A),
          ),
          useMaterial3: true,
        ),
        home: const _RootRouter(),
      ),
    );
  }
}

class _RootRouter extends StatelessWidget {
  const _RootRouter();

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();

    if (provider.initializing) {
      return const Scaffold(
        body: Center(
          child: CircularProgressIndicator(),
        ),
      );
    }

    if (provider.isDoctorMode) {
      return const DoctorHomeScreen();
    }

    return const ReceptionistShellScreen();
  }
}
