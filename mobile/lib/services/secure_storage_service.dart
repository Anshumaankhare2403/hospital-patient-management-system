import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

enum AppWorkspaceMode {
  receptionist('receptionist'),
  doctor('doctor');

  const AppWorkspaceMode(this.storageValue);
  final String storageValue;

  static AppWorkspaceMode fromString(String? value) {
    return value == 'doctor'
        ? AppWorkspaceMode.doctor
        : AppWorkspaceMode.receptionist;
  }
}

class WorkspacePreference {
  const WorkspacePreference({
    required this.mode,
    this.doctorId = '',
  });

  final AppWorkspaceMode mode;
  final String doctorId;

  Map<String, dynamic> toJson() => {
        'mode': mode.storageValue,
        'doctorId': doctorId,
      };

  factory WorkspacePreference.fromJson(Map<String, dynamic> json) {
    return WorkspacePreference(
      mode: AppWorkspaceMode.fromString(json['mode']?.toString()),
      doctorId: (json['doctorId'] ?? '').toString(),
    );
  }
}

class SecureStorageService {
  SecureStorageService({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  static const String _prefKey = 'clinic_queue_workspace_pref_v1';
  final FlutterSecureStorage _storage;

  Future<void> savePreference(WorkspacePreference pref) async {
    await _storage.write(
      key: _prefKey,
      value: jsonEncode(pref.toJson()),
    );
  }

  Future<WorkspacePreference> loadPreference() async {
    final raw = await _storage.read(key: _prefKey);
    if (raw == null || raw.trim().isEmpty) {
      return const WorkspacePreference(mode: AppWorkspaceMode.receptionist);
    }
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) {
        return const WorkspacePreference(mode: AppWorkspaceMode.receptionist);
      }
      return WorkspacePreference.fromJson(decoded);
    } catch (_) {
      return const WorkspacePreference(mode: AppWorkspaceMode.receptionist);
    }
  }
}
