import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/doctor.dart';
import '../providers/clinic_provider.dart';
import '../services/api_service.dart';
import '../widgets/loading_overlay.dart';

class ManageDoctorsScreen extends StatefulWidget {
  const ManageDoctorsScreen({super.key});

  @override
  State<ManageDoctorsScreen> createState() => _ManageDoctorsScreenState();
}

class _ManageDoctorsScreenState extends State<ManageDoctorsScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _specialtyController = TextEditingController();
  final _cabinController = TextEditingController();

  String? _editingDoctorId;
  String _initialStatus = 'OFFLINE';

  @override
  void dispose() {
    _nameController.dispose();
    _specialtyController.dispose();
    _cabinController.dispose();
    super.dispose();
  }

  void _startEdit(Doctor doc) {
    setState(() {
      _editingDoctorId = doc.doctorId;
      _nameController.text = doc.name;
      _specialtyController.text = doc.specialty;
      _cabinController.text = doc.cabinNo;
    });
  }

  void _resetForm() {
    setState(() {
      _editingDoctorId = null;
      _nameController.clear();
      _specialtyController.clear();
      _cabinController.clear();
      _initialStatus = 'OFFLINE';
    });
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final provider = context.read<ClinicProvider>();

    try {
      await provider.manageDoctor(
        mode: _editingDoctorId != null ? 'EDIT' : 'ADD',
        doctorId: _editingDoctorId,
        name: _nameController.text.trim(),
        specialty: _specialtyController.text.trim(),
        cabinNo: _cabinController.text.trim(),
        status: _editingDoctorId == null ? _initialStatus : null,
      );
      final wasEdit = _editingDoctorId != null;
      _resetForm();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(wasEdit ? 'Doctor updated.' : 'Doctor added.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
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
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();

    return LoadingOverlay(
      isLoading: provider.isMutating,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Manage Doctors'),
        ),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            _editingDoctorId != null
                                ? 'Edit $_editingDoctorId'
                                : 'Add New Doctor',
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          if (_editingDoctorId != null)
                            TextButton(
                              onPressed: _resetForm,
                              child: const Text('Cancel Edit'),
                            ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _nameController,
                        decoration: const InputDecoration(
                          labelText: 'Doctor Name *',
                          border: OutlineInputBorder(),
                        ),
                        validator: (v) => (v == null || v.trim().isEmpty)
                            ? 'Required'
                            : null,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _specialtyController,
                        decoration: const InputDecoration(
                          labelText: 'Specialty *',
                          border: OutlineInputBorder(),
                        ),
                        validator: (v) => (v == null || v.trim().isEmpty)
                            ? 'Required'
                            : null,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _cabinController,
                        decoration: const InputDecoration(
                          labelText: 'Cabin No *',
                          border: OutlineInputBorder(),
                        ),
                        validator: (v) => (v == null || v.trim().isEmpty)
                            ? 'Required'
                            : null,
                      ),
                      if (_editingDoctorId == null) ...[
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: _initialStatus,
                          decoration: const InputDecoration(
                            labelText: 'Initial Status',
                            border: OutlineInputBorder(),
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: 'OFFLINE',
                              child: Text('OFFLINE'),
                            ),
                            DropdownMenuItem(
                              value: 'FREE',
                              child: Text('FREE'),
                            ),
                            DropdownMenuItem(
                              value: 'ON_BREAK',
                              child: Text('ON_BREAK'),
                            ),
                          ],
                          onChanged: (val) => setState(
                            () => _initialStatus = val ?? 'OFFLINE',
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      SizedBox(
                        width: double.infinity,
                        height: 46,
                        child: FilledButton(
                          onPressed: provider.isMutating ? null : _save,
                          child: Text(
                            _editingDoctorId != null
                                ? 'Update Doctor'
                                : 'Add Doctor',
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'Clinic Doctors',
              style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            ...provider.doctors.map(
              (doc) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  title: Text('${doc.name} (${doc.doctorId})'),
                  subtitle: Text('${doc.specialty} · Cabin ${doc.cabinNo} · ${doc.status.displayLabel}'),
                  trailing: IconButton(
                    icon: const Icon(Icons.edit_outlined),
                    onPressed: () => _startEdit(doc),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
