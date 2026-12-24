import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../models/appointment.dart';
import '../../providers/clinic_provider.dart';
import '../../services/api_service.dart';

class AddPatientTab extends StatefulWidget {
  const AddPatientTab({super.key, this.onRegistered});

  final VoidCallback? onRegistered;

  @override
  State<AddPatientTab> createState() => _AddPatientTabState();
}

class _AddPatientTabState extends State<AddPatientTab> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _notesController = TextEditingController();

  bool _isEmergency = false;
  String _preferredDoctorId = '';
  String? _pendingRequestId;

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (!_formKey.currentState!.validate()) return;

    final provider = context.read<ClinicProvider>();
    _pendingRequestId ??= provider.newRequestId();

    try {
      final res = await provider.addPatient(
        patientName: _nameController.text.trim(),
        phone: _phoneController.text.trim(),
        priority: _isEmergency
            ? AppointmentPriority.emergency
            : AppointmentPriority.normal,
        preferredDoctorId: _preferredDoctorId,
        notes: _notesController.text.trim(),
        requestId: _pendingRequestId!,
      );

      _pendingRequestId = null;
      _nameController.clear();
      _phoneController.clear();
      _notesController.clear();
      setState(() {
        _isEmergency = false;
        _preferredDoctorId = '';
      });

      if (!mounted) return;
      final appt = res['appointment'] as Map<String, dynamic>?;
      final doc = res['doctor'] as Map<String, dynamic>?;
      final tokenNo = appt?['tokenNo'] ?? '';
      final msg = doc != null
          ? 'Token #$tokenNo sent to ${doc['name']} (Cabin ${doc['cabinNo']})'
          : 'Token #$tokenNo added to waiting queue.';

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(msg),
          behavior: SnackBarBehavior.floating,
        ),
      );
      widget.onRegistered?.call();
    } on ClinicApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.message),
            backgroundColor: const Color(0xFFBE123C),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.toString()),
            backgroundColor: const Color(0xFFBE123C),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();
    final doctors = provider.doctors;
    final isToday = provider.state?.isToday ?? true;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Card(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
        ),
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Register Walk-in Patient',
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Auto-assigns a free doctor cabin or enters priority queue.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
                if (!isToday) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFFBEB),
                      border: Border.all(color: const Color(0xFFFDE68A)),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Text(
                      'Switch to Today in Reports tab before registering new patients.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF92400E)),
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                TextFormField(
                  controller: _nameController,
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.next,
                  enabled: isToday && !provider.isMutating,
                  onChanged: (_) => _pendingRequestId = null,
                  decoration: const InputDecoration(
                    labelText: 'Patient Full Name *',
                    hintText: 'e.g. Sunita Sharma',
                    prefixIcon: Icon(Icons.person_outline_rounded),
                    border: OutlineInputBorder(),
                  ),
                  validator: (val) {
                    final cleaned =
                        (val ?? '').replaceAll(RegExp(r'^[=+\-@\s]+'), '').trim();
                    if (cleaned.length < 2) {
                      return 'Enter patient name (min 2 characters)';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _phoneController,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.next,
                  enabled: isToday && !provider.isMutating,
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(10),
                  ],
                  onChanged: (_) => _pendingRequestId = null,
                  decoration: const InputDecoration(
                    labelText: '10-Digit Mobile Number *',
                    hintText: '9876543210',
                    prefixIcon: Icon(Icons.phone_outlined),
                    border: OutlineInputBorder(),
                  ),
                  validator: (val) {
                    final digits = (val ?? '').trim();
                    if (!RegExp(r'^\d{10}$').hasMatch(digits)) {
                      return 'Enter valid 10-digit mobile number';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                SwitchListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                    side: BorderSide(
                      color: _isEmergency
                          ? const Color(0xFFFDA4AF)
                          : const Color(0xFFE2E8F0),
                    ),
                  ),
                  tileColor: _isEmergency
                      ? const Color(0xFFFFF1F2)
                      : Colors.transparent,
                  title: const Text(
                    'Emergency Priority',
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  subtitle: const Text(
                    'Places patient ahead of normal queue',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: _isEmergency,
                  onChanged: (!isToday || provider.isMutating)
                      ? null
                      : (v) => setState(() => _isEmergency = v),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                  initialValue: doctors.any((d) => d.doctorId == _preferredDoctorId)
                      ? _preferredDoctorId
                      : '',
                  decoration: const InputDecoration(
                    labelText: 'Preferred Doctor (Optional)',
                    prefixIcon: Icon(Icons.local_hospital_outlined),
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    const DropdownMenuItem(
                      value: '',
                      child: Text('Auto-assign first FREE doctor'),
                    ),
                    ...doctors.map(
                      (d) => DropdownMenuItem(
                        value: d.doctorId,
                        child: Text('${d.name} (Cabin ${d.cabinNo}) - ${d.status.displayLabel}'),
                      ),
                    ),
                  ],
                  onChanged: (!isToday || provider.isMutating)
                      ? null
                      : (v) => setState(() => _preferredDoctorId = v ?? ''),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _notesController,
                  enabled: isToday && !provider.isMutating,
                  maxLines: 2,
                  maxLength: 250,
                  decoration: const InputDecoration(
                    labelText: 'Symptoms / Notes (Optional)',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: FilledButton.icon(
                    onPressed:
                        (!isToday || provider.isMutating) ? null : _submit,
                    style: FilledButton.styleFrom(
                      backgroundColor: _isEmergency
                          ? const Color(0xFFBE123C)
                          : null,
                    ),
                    icon: const Icon(Icons.person_add_alt_1_rounded),
                    label: Text(
                      _isEmergency
                          ? 'Register Emergency Patient'
                          : 'Register & Issue Token',
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
