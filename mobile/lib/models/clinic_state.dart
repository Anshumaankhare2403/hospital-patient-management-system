import 'appointment.dart';
import 'doctor.dart';

class ClinicSummary {
  const ClinicSummary({
    required this.total,
    required this.waiting,
    required this.inCabin,
    required this.completed,
    required this.noShow,
    required this.cancelled,
    required this.avgWaitMins,
  });

  final int total;
  final int waiting;
  final int inCabin;
  final int completed;
  final int noShow;
  final int cancelled;
  final double avgWaitMins;

  factory ClinicSummary.fromJson(Map<String, dynamic> json) {
    return ClinicSummary(
      total: (json['total'] as num?)?.toInt() ?? 0,
      waiting: (json['waiting'] as num?)?.toInt() ?? 0,
      inCabin: (json['inCabin'] as num?)?.toInt() ?? 0,
      completed: (json['completed'] as num?)?.toInt() ?? 0,
      noShow: (json['noShow'] as num?)?.toInt() ?? 0,
      cancelled: (json['cancelled'] as num?)?.toInt() ?? 0,
      avgWaitMins: (json['avgWaitMins'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class ClinicState {
  const ClinicState({
    required this.date,
    required this.todayIST,
    required this.isToday,
    required this.doctors,
    required this.appointments,
    required this.summary,
    required this.spreadsheetId,
    required this.sheetGid,
    required this.availableDates,
    required this.serverTime,
  });

  final String date;
  final String todayIST;
  final bool isToday;
  final List<Doctor> doctors;
  final List<Appointment> appointments;
  final ClinicSummary summary;
  final String spreadsheetId;
  final int? sheetGid;
  final List<String> availableDates;
  final String serverTime;

  String? get excelExportUrl {
    if (spreadsheetId.isEmpty || sheetGid == null) return null;
    return 'https://docs.google.com/spreadsheets/d/'
        '${Uri.encodeComponent(spreadsheetId)}/export?format=xlsx&gid=$sheetGid';
  }

  factory ClinicState.fromJson(
    Map<String, dynamic> json, {
    required String serverTime,
  }) {
    final rawDoctors = (json['doctors'] as List<dynamic>?) ?? const [];
    final rawAppointments = (json['appointments'] as List<dynamic>?) ?? const [];
    final rawDates = (json['availableDates'] as List<dynamic>?) ?? const [];
    final summaryMap = (json['summary'] as Map<String, dynamic>?) ?? const {};

    return ClinicState(
      date: (json['date'] ?? '').toString(),
      todayIST: (json['todayIST'] ?? json['date'] ?? '').toString(),
      isToday: json['isToday'] == true,
      doctors: rawDoctors
          .whereType<Map<String, dynamic>>()
          .map(Doctor.fromJson)
          .toList(),
      appointments: rawAppointments
          .whereType<Map<String, dynamic>>()
          .map(Appointment.fromJson)
          .toList(),
      summary: ClinicSummary.fromJson(summaryMap),
      spreadsheetId: (json['spreadsheetId'] ?? '').toString(),
      sheetGid: (json['sheetGid'] as num?)?.toInt(),
      availableDates: rawDates.map((e) => e.toString()).toList(),
      serverTime: serverTime,
    );
  }
}
