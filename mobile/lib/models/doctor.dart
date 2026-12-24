enum DoctorStatus {
  free('FREE'),
  occupied('OCCUPIED'),
  onBreak('ON_BREAK'),
  offline('OFFLINE');

  const DoctorStatus(this.wireValue);
  final String wireValue;

  static DoctorStatus fromString(String? value) {
    final normalized = (value ?? '').trim().toUpperCase();
    return DoctorStatus.values.firstWhere(
      (s) => s.wireValue == normalized,
      orElse: () => DoctorStatus.offline,
    );
  }

  String get displayLabel {
    switch (this) {
      case DoctorStatus.free:
        return 'FREE';
      case DoctorStatus.occupied:
        return 'OCCUPIED';
      case DoctorStatus.onBreak:
        return 'ON BREAK';
      case DoctorStatus.offline:
        return 'OFFLINE';
    }
  }
}

class Doctor {
  const Doctor({
    required this.doctorId,
    required this.name,
    required this.specialty,
    required this.cabinNo,
    required this.status,
    required this.currentToken,
    required this.updatedAt,
  });

  final String doctorId;
  final String name;
  final String specialty;
  final String cabinNo;
  final DoctorStatus status;
  final int? currentToken;
  final String updatedAt;

  factory Doctor.fromJson(Map<String, dynamic> json) {
    final rawToken = json['currentToken'];
    int? token;
    if (rawToken is int) {
      token = rawToken;
    } else if (rawToken != null && rawToken.toString().trim().isNotEmpty) {
      token = int.tryParse(rawToken.toString().trim());
    }

    return Doctor(
      doctorId: (json['doctorId'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      specialty: (json['specialty'] ?? '').toString(),
      cabinNo: (json['cabinNo'] ?? '').toString(),
      status: DoctorStatus.fromString(json['status']?.toString()),
      currentToken: token,
      updatedAt: (json['updatedAt'] ?? '').toString(),
    );
  }
}
