import 'package:flutter/material.dart';
import '../models/doctor.dart';

class DoctorStatusBadge extends StatelessWidget {
  const DoctorStatusBadge({super.key, required this.status});

  final DoctorStatus status;

  @override
  Widget build(BuildContext context) {
    late Color bg;
    late Color border;
    late Color text;

    switch (status) {
      case DoctorStatus.free:
        bg = const Color(0xFFDCFCE7);
        border = const Color(0xFF86EFAC);
        text = const Color(0xFF166534);
      case DoctorStatus.occupied:
        bg = const Color(0xFFFEF3C7);
        border = const Color(0xFFFCD34D);
        text = const Color(0xFF92400E);
      case DoctorStatus.onBreak:
        bg = const Color(0xFFE2E8F0);
        border = const Color(0xFFCBD5E1);
        text = const Color(0xFF334155);
      case DoctorStatus.offline:
        bg = const Color(0xFFF4F4F5);
        border = const Color(0xFFD4D4D8);
        text = const Color(0xFF52525B);
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        border: Border.all(color: border),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        status.displayLabel,
        style: TextStyle(
          color: text,
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.3,
        ),
      ),
    );
  }
}
