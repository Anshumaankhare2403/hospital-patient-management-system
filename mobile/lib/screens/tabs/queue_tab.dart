import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../models/appointment.dart';
import '../../providers/clinic_provider.dart';
import '../../services/api_service.dart';

enum _QueueFilter { all, waiting, inCabin, completed, closed }

class QueueTab extends StatefulWidget {
  const QueueTab({super.key});

  @override
  State<QueueTab> createState() => _QueueTabState();
}

class _QueueTabState extends State<QueueTab> {
  _QueueFilter _filter = _QueueFilter.all;
  String _searchQuery = '';

  String _formatTime(String iso) {
    if (iso.isEmpty) return '—';
    final dt = DateTime.tryParse(iso);
    if (dt == null) return '—';
    // Convert UTC instant to IST (+05:30) explicitly
    final ist = dt.toUtc().add(const Duration(hours: 5, minutes: 30));
    return DateFormat('hh:mm a').format(ist);
  }

  Future<bool> _confirmAndMutate(
    ClinicProvider provider,
    Appointment appt,
    String targetStatus,
  ) async {
    final actionLabel = targetStatus == 'NO_SHOW' ? 'No-Show' : 'Cancel';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Mark #${appt.tokenNo} as $actionLabel?'),
        content: Text(
          appt.status == AppointmentStatus.inCabin
              ? '${appt.patientName} is currently IN CABIN. Marking No-Show will free the doctor and assign the next waiting patient.'
              : 'Update ${appt.patientName} (Token #${appt.tokenNo}) to $actionLabel?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Keep'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: targetStatus == 'NO_SHOW'
                  ? const Color(0xFFD97706)
                  : const Color(0xFFBE123C),
            ),
            child: Text('Confirm $actionLabel'),
          ),
        ],
      ),
    );

    if (confirmed != true) return false;

    try {
      await provider.updateAppointmentStatus(
        appointmentId: appt.appointmentId,
        status: targetStatus,
      );
      if (!mounted) return true;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Token #${appt.tokenNo} marked $actionLabel.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return true;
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
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();
    final isToday = provider.state?.isToday ?? true;
    final doctorNames = {
      for (final d in provider.doctors) d.doctorId: '${d.name} (Cabin ${d.cabinNo})'
    };

    final query = _searchQuery.trim().toLowerCase().replaceFirst('#', '');
    final filtered = provider.appointments.where((a) {
      switch (_filter) {
        case _QueueFilter.waiting:
          if (a.status != AppointmentStatus.waiting) return false;
        case _QueueFilter.inCabin:
          if (a.status != AppointmentStatus.inCabin) return false;
        case _QueueFilter.completed:
          if (a.status != AppointmentStatus.completed) return false;
        case _QueueFilter.closed:
          if (a.status != AppointmentStatus.noShow &&
              a.status != AppointmentStatus.cancelled) {
            return false;
          }
        case _QueueFilter.all:
          break;
      }
      if (query.isEmpty) return true;
      return a.patientName.toLowerCase().contains(query) ||
          a.phone.contains(query) ||
          a.tokenNo.toString() == query;
    }).toList();

    filtered.sort((a, b) {
      if (_filter == _QueueFilter.waiting) {
        final aEmerg = a.priority == AppointmentPriority.emergency ? 0 : 1;
        final bEmerg = b.priority == AppointmentPriority.emergency ? 0 : 1;
        if (aEmerg != bEmerg) return aEmerg.compareTo(bEmerg);
        return a.tokenNo.compareTo(b.tokenNo);
      }
      return b.tokenNo.compareTo(a.tokenNo);
    });

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
          child: TextField(
            onChanged: (v) => setState(() => _searchQuery = v),
            decoration: InputDecoration(
              hintText: 'Search name, phone, or token #...',
              prefixIcon: const Icon(Icons.search_rounded),
              filled: true,
              fillColor: Colors.white,
              isDense: true,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
              ),
            ),
          ),
        ),
        SizedBox(
          height: 44,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            children: [
              _FilterChipItem(
                label: 'All',
                selected: _filter == _QueueFilter.all,
                onTap: () => setState(() => _filter = _QueueFilter.all),
              ),
              _FilterChipItem(
                label: 'Waiting',
                selected: _filter == _QueueFilter.waiting,
                onTap: () => setState(() => _filter = _QueueFilter.waiting),
              ),
              _FilterChipItem(
                label: 'In Cabin',
                selected: _filter == _QueueFilter.inCabin,
                onTap: () => setState(() => _filter = _QueueFilter.inCabin),
              ),
              _FilterChipItem(
                label: 'Completed',
                selected: _filter == _QueueFilter.completed,
                onTap: () => setState(() => _filter = _QueueFilter.completed),
              ),
              _FilterChipItem(
                label: 'No-Show/Cancel',
                selected: _filter == _QueueFilter.closed,
                onTap: () => setState(() => _filter = _QueueFilter.closed),
              ),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => provider.refreshState(),
            child: filtered.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: const [
                      SizedBox(height: 80),
                      Center(
                        child: Text(
                          'No appointments match this filter.',
                          style: TextStyle(color: Color(0xFF64748B)),
                        ),
                      ),
                    ],
                  )
                : ListView.builder(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(14),
                    itemCount: filtered.length,
                    itemBuilder: (context, idx) {
                      final appt = filtered[idx];
                      final canNoShow = isToday &&
                          !provider.isMutating &&
                          (appt.status == AppointmentStatus.waiting ||
                              appt.status == AppointmentStatus.inCabin);
                      final canCancel = isToday &&
                          !provider.isMutating &&
                          appt.status == AppointmentStatus.waiting;

                      final card = Card(
                        margin: const EdgeInsets.only(bottom: 10),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(
                            color: appt.priority ==
                                        AppointmentPriority.emergency &&
                                    appt.status == AppointmentStatus.waiting
                                ? const Color(0xFFFDA4AF)
                                : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 6,
                          ),
                          leading: CircleAvatar(
                            backgroundColor:
                                appt.priority == AppointmentPriority.emergency
                                    ? const Color(0xFFBE123C)
                                    : const Color(0xFF1E3A8A),
                            child: Text(
                              '#${appt.tokenNo}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          title: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  appt.patientName,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 14,
                                  ),
                                ),
                              ),
                              _AppointmentStatusPill(status: appt.status),
                            ],
                          ),
                          subtitle: Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${appt.phone} · In: ${_formatTime(appt.checkInTime)}'
                                  '${appt.doctorId.isNotEmpty ? ' · ${doctorNames[appt.doctorId] ?? appt.doctorId}' : ''}',
                                  style: const TextStyle(fontSize: 12),
                                ),
                                if (appt.notes.isNotEmpty)
                                  Text(
                                    appt.notes,
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: Color(0xFF475569),
                                    ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                              ],
                            ),
                          ),
                          trailing: (canNoShow || canCancel)
                              ? PopupMenuButton<String>(
                                  onSelected: (action) =>
                                      _confirmAndMutate(provider, appt, action),
                                  itemBuilder: (_) => [
                                    if (canNoShow)
                                      const PopupMenuItem(
                                        value: 'NO_SHOW',
                                        child: Text('Mark No-Show'),
                                      ),
                                    if (canCancel)
                                      const PopupMenuItem(
                                        value: 'CANCELLED',
                                        child: Text('Cancel Visit'),
                                      ),
                                  ],
                                )
                              : null,
                        ),
                      );

                      if (!canNoShow) return card;

                      return Dismissible(
                        key: ValueKey(appt.appointmentId),
                        direction: DismissDirection.endToStart,
                        confirmDismiss: (_) => _confirmAndMutate(
                          provider,
                          appt,
                          'NO_SHOW',
                        ),
                        background: Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.only(right: 20),
                          alignment: Alignment.centerRight,
                          decoration: BoxDecoration(
                            color: const Color(0xFFEA580C),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.person_off_rounded, color: Colors.white),
                              SizedBox(width: 6),
                              Text(
                                'No-Show',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                        child: card,
                      );
                    },
                  ),
          ),
        ),
      ],
    );
  }
}

class _FilterChipItem extends StatelessWidget {
  const _FilterChipItem({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label, style: const TextStyle(fontSize: 12)),
        selected: selected,
        onSelected: (_) => onTap(),
      ),
    );
  }
}

class _AppointmentStatusPill extends StatelessWidget {
  const _AppointmentStatusPill({required this.status});

  final AppointmentStatus status;

  @override
  Widget build(BuildContext context) {
    late Color bg;
    late Color fg;
    switch (status) {
      case AppointmentStatus.waiting:
        bg = const Color(0xFFFEF3C7);
        fg = const Color(0xFF92400E);
      case AppointmentStatus.inCabin:
        bg = const Color(0xFFE0F2FE);
        fg = const Color(0xFF075985);
      case AppointmentStatus.completed:
        bg = const Color(0xFFDCFCE7);
        fg = const Color(0xFF166534);
      case AppointmentStatus.noShow:
        bg = const Color(0xFFFFEDD5);
        fg = const Color(0xFF9A3412);
      case AppointmentStatus.cancelled:
        bg = const Color(0xFFF1F5F9);
        fg = const Color(0xFF475569);
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        status.displayLabel,
        style: TextStyle(
          color: fg,
          fontSize: 10,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}
