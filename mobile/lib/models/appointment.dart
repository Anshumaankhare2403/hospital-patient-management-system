enum AppointmentPriority {
  normal('NORMAL'),
  emergency('EMERGENCY');

  const AppointmentPriority(this.wireValue);
  final String wireValue;

  static AppointmentPriority fromString(String? value) {
    final normalized = (value ?? '').trim().toUpperCase();
    return normalized == 'EMERGENCY'
        ? AppointmentPriority.emergency
        : AppointmentPriority.normal;
  }
}

enum AppointmentStatus {
  waiting('WAITING'),
  inCabin('IN_CABIN'),
  completed('COMPLETED'),
  noShow('NO_SHOW'),
  cancelled('CANCELLED');

  const AppointmentStatus(this.wireValue);
  final String wireValue;

  static AppointmentStatus fromString(String? value) {
    final normalized = (value ?? '').trim().toUpperCase();
    return AppointmentStatus.values.firstWhere(
      (s) => s.wireValue == normalized,
      orElse: () => AppointmentStatus.waiting,
    );
  }

  String get displayLabel {
    switch (this) {
      case AppointmentStatus.waiting:
        return 'WAITING';
      case AppointmentStatus.inCabin:
        return 'IN CABIN';
      case AppointmentStatus.completed:
        return 'COMPLETED';
      case AppointmentStatus.noShow:
        return 'NO SHOW';
      case AppointmentStatus.cancelled:
        return 'CANCELLED';
    }
  }
}

class Appointment {
  const Appointment({
    required this.appointmentId,
    required this.tokenNo,
    required this.patientName,
    required this.phone,
    required this.priority,
    required this.doctorId,
    required this.status,
    required this.checkInTime,
    required this.startTime,
    required this.endTime,
    required this.notes,
  });

  final String appointmentId;
  final int tokenNo;
  final String patientName;
  final String phone;
  final AppointmentPriority priority;
  final String doctorId;
  final AppointmentStatus status;
  final String checkInTime;
  final String startTime;
  final String endTime;
  final String notes;

  factory Appointment.fromJson(Map<String, dynamic> json) {
    final rawToken = json['tokenNo'];
    final token = rawToken is int
        ? rawToken
        : int.tryParse((rawToken ?? '0').toString()) ?? 0;

    return Appointment(
      appointmentId: (json['appointmentId'] ?? '').toString(),
      tokenNo: token,
      patientName: (json['patientName'] ?? '').toString(),
      phone: (json['phone'] ?? '').toString(),
      priority: AppointmentPriority.fromString(json['priority']?.toString()),
      doctorId: (json['doctorId'] ?? '').toString(),
      status: AppointmentStatus.fromString(json['status']?.toString()),
      checkInTime: (json['checkInTime'] ?? '').toString(),
      startTime: (json['startTime'] ?? '').toString(),
      endTime: (json['endTime'] ?? '').toString(),
      notes: (json['notes'] ?? '').toString(),
    );
  }
}
