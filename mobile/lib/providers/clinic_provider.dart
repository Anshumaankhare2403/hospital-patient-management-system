import 'dart:async';
import 'dart:math';

import 'package:flutter/widgets.dart';

import '../config/app_config.dart';
import '../models/appointment.dart';
import '../models/clinic_state.dart';
import '../models/doctor.dart';
import '../services/api_service.dart';
import '../services/secure_storage_service.dart';

enum SyncStatus {
  connected,
  syncing,
  offlineRetrying,
}

class ClinicProvider extends ChangeNotifier with WidgetsBindingObserver {
  ClinicProvider({
    ApiService? apiService,
    SecureStorageService? storageService,
  })  : _api = apiService ?? ApiService(),
        _storage = storageService ?? SecureStorageService() {
    WidgetsBinding.instance.addObserver(this);
  }

  final ApiService _api;
  final SecureStorageService _storage;

  bool _initializing = true;
  bool _isPaused = false;
  bool _isPollingInFlight = false;
  int _activeMutations = 0;
  int _consecutiveFailures = 0;
  Timer? _pollingTimer;

  AppWorkspaceMode _mode = AppWorkspaceMode.receptionist;
  String _selectedDoctorId = '';
  ClinicState? _state;
  String? _selectedDate;
  String? _lastTodayIST;
  SyncStatus _syncStatus = SyncStatus.syncing;
  String? _syncError;
  DateTime? _lastSyncedAt;
  Duration _serverClockOffset = Duration.zero;
  int _nextRetrySeconds = 0;

  bool get initializing => _initializing;
  AppWorkspaceMode get mode => _mode;
  String get selectedDoctorId => _selectedDoctorId;
  bool get isDoctorMode => _mode == AppWorkspaceMode.doctor;
  bool get isMutating => _activeMutations > 0;
  ClinicState? get state => _state;
  String? get selectedDate => _selectedDate ?? _state?.date;
  SyncStatus get syncStatus => _syncStatus;
  String? get syncError => _syncError;
  DateTime? get lastSyncedAt => _lastSyncedAt;
  Duration get serverClockOffset => _serverClockOffset;
  int get nextRetrySeconds => _nextRetrySeconds;

  String get _actorId => _mode == AppWorkspaceMode.doctor && _selectedDoctorId.isNotEmpty
      ? 'MOBILE_DOC_$_selectedDoctorId'
      : 'MOBILE_RECEPTION';

  List<Doctor> get doctors => _state?.doctors ?? const [];
  List<Appointment> get appointments => _state?.appointments ?? const [];
  ClinicSummary get summary =>
      _state?.summary ??
      const ClinicSummary(
        total: 0,
        waiting: 0,
        inCabin: 0,
        completed: 0,
        noShow: 0,
        cancelled: 0,
        avgWaitMins: 0,
      );

  Doctor? get currentDoctorProfile {
    if (_selectedDoctorId.isEmpty) {
      return doctors.isNotEmpty ? doctors.first : null;
    }
    for (final doc in doctors) {
      if (doc.doctorId == _selectedDoctorId) return doc;
    }
    return null;
  }

  Appointment? activeAppointmentForDoctor(String doctorId) {
    for (final appt in appointments) {
      if (appt.doctorId == doctorId && appt.status == AppointmentStatus.inCabin) {
        return appt;
      }
    }
    return null;
  }

  List<Appointment> get waitingQueueSorted {
    final waiting = appointments
        .where((a) => a.status == AppointmentStatus.waiting)
        .toList();
    waiting.sort((a, b) {
      final aEmerg = a.priority == AppointmentPriority.emergency ? 0 : 1;
      final bEmerg = b.priority == AppointmentPriority.emergency ? 0 : 1;
      if (aEmerg != bEmerg) return aEmerg.compareTo(bEmerg);
      return a.tokenNo.compareTo(b.tokenNo);
    });
    return waiting;
  }

  String newRequestId() => _api.generateRequestId();

  Future<void> initialize() async {
    try {
      final pref = await _storage.loadPreference();
      _mode = pref.mode;
      _selectedDoctorId = pref.doctorId;
    } finally {
      _initializing = false;
      notifyListeners();
    }

    if (AppConfig.isConfigured) {
      await refreshState();
      _scheduleNextPoll();
    } else {
      _syncStatus = SyncStatus.offlineRetrying;
      _syncError = 'Missing GAS_URL or API_KEY --dart-define configuration.';
      notifyListeners();
    }
  }

  Future<void> switchToReceptionistMode() async {
    _mode = AppWorkspaceMode.receptionist;
    await _storage.savePreference(
      const WorkspacePreference(mode: AppWorkspaceMode.receptionist),
    );
    notifyListeners();
  }

  Future<void> switchToDoctorMode(String doctorId) async {
    _mode = AppWorkspaceMode.doctor;
    _selectedDoctorId = doctorId;
    await _storage.savePreference(
      WorkspacePreference(
        mode: AppWorkspaceMode.doctor,
        doctorId: doctorId,
      ),
    );
    notifyListeners();
  }

  Future<void> selectDate(String date) async {
    _selectedDate = date;
    notifyListeners();
    await refreshState();
    _scheduleNextPoll();
  }

  Future<void> refreshState() async {
    if (!AppConfig.isConfigured || _isPaused || _isPollingInFlight) return;
    _isPollingInFlight = true;

    if (_syncStatus != SyncStatus.offlineRetrying) {
      _syncStatus = SyncStatus.syncing;
      notifyListeners();
    }

    try {
      var nextState = await _api.getState(date: _selectedDate);

      final prevToday = _lastTodayIST;
      final serverToday = nextState.todayIST;
      _lastTodayIST = serverToday;

      if (prevToday != null &&
          serverToday.isNotEmpty &&
          prevToday != serverToday &&
          _selectedDate == prevToday) {
        _selectedDate = serverToday;
        nextState = await _api.getState(date: serverToday);
      } else if (_selectedDate == null && serverToday.isNotEmpty) {
        _selectedDate = nextState.date;
      }

      _state = nextState;
      _consecutiveFailures = 0;
      _nextRetrySeconds = 0;
      _syncError = null;
      _syncStatus = SyncStatus.connected;
      _lastSyncedAt = DateTime.now();

      final parsedServer = DateTime.tryParse(nextState.serverTime);
      if (parsedServer != null) {
        _serverClockOffset = parsedServer.difference(DateTime.now());
      }
    } on ClinicApiException catch (e) {
      _consecutiveFailures += 1;
      _syncStatus = SyncStatus.offlineRetrying;
      _syncError = e.message;
    } catch (e) {
      _consecutiveFailures += 1;
      _syncStatus = SyncStatus.offlineRetrying;
      _syncError = e.toString();
    } finally {
      _isPollingInFlight = false;
    }

    notifyListeners();
  }

  Future<Map<String, dynamic>> addPatient({
    required String patientName,
    required String phone,
    required AppointmentPriority priority,
    String notes = '',
    String preferredDoctorId = '',
    required String requestId,
  }) {
    return _runMutation(() async {
      final res = await _api.addPatient(
        actorId: _actorId,
        patientName: patientName,
        phone: phone,
        priority: priority,
        notes: notes,
        preferredDoctorId: preferredDoctorId,
        requestId: requestId,
      );
      return res.data;
    });
  }

  Future<Map<String, dynamic>> completeSlot({
    required String doctorId,
    String notes = '',
  }) {
    return _runMutation(() async {
      final res = await _api.completeSlot(
        actorId: _actorId,
        doctorId: doctorId,
        notes: notes,
      );
      return res.data;
    });
  }

  Future<Map<String, dynamic>> updateDoctorStatus({
    required String doctorId,
    required String status,
  }) {
    return _runMutation(() async {
      final res = await _api.updateDoctorStatus(
        actorId: _actorId,
        doctorId: doctorId,
        status: status,
      );
      return res.data;
    });
  }

  Future<Map<String, dynamic>> updateAppointmentStatus({
    required String appointmentId,
    required String status,
  }) {
    return _runMutation(() async {
      final res = await _api.updateAppointmentStatus(
        actorId: _actorId,
        appointmentId: appointmentId,
        status: status,
        date: selectedDate,
      );
      return res.data;
    });
  }

  Future<Map<String, dynamic>> manageDoctor({
    required String mode,
    String? doctorId,
    required String name,
    required String specialty,
    required String cabinNo,
    String? status,
  }) {
    return _runMutation(() async {
      final res = await _api.manageDoctor(
        actorId: _actorId,
        mode: mode,
        doctorId: doctorId,
        name: name,
        specialty: specialty,
        cabinNo: cabinNo,
        status: status,
      );
      return res.data;
    });
  }

  Future<T> _runMutation<T>(Future<T> Function() action) async {
    _activeMutations += 1;
    notifyListeners();
    try {
      final result = await action();
      await refreshState();
      _scheduleNextPoll();
      return result;
    } finally {
      _activeMutations = max(0, _activeMutations - 1);
      notifyListeners();
    }
  }

  void _cancelPollingTimer() {
    _pollingTimer?.cancel();
    _pollingTimer = null;
  }

  void _scheduleNextPoll() {
    _cancelPollingTimer();
    if (!AppConfig.isConfigured || _isPaused) return;

    if (_consecutiveFailures == 0) {
      _nextRetrySeconds = 0;
      notifyListeners();
      _pollingTimer = Timer.periodic(AppConfig.pollingInterval, (_) async {
        if (_isPaused) return;
        await refreshState();
        if (_consecutiveFailures > 0) {
          _scheduleNextPoll();
        }
      });
      return;
    }

    final delaySeconds = min(
      AppConfig.maxBackoff.inSeconds,
      AppConfig.pollingInterval.inSeconds *
          pow(2, _consecutiveFailures).toInt(),
    );

    _nextRetrySeconds = delaySeconds;
    notifyListeners();

    _pollingTimer = Timer(Duration(seconds: delaySeconds), () async {
      if (_isPaused) return;
      await refreshState();
      _scheduleNextPoll();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached) {
      _isPaused = true;
      _cancelPollingTimer();
    } else if (state == AppLifecycleState.resumed) {
      _isPaused = false;
      if (AppConfig.isConfigured) {
        unawaited(() async {
          await refreshState();
          _scheduleNextPoll();
        }());
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _cancelPollingTimer();
    _api.dispose();
    super.dispose();
  }
}
