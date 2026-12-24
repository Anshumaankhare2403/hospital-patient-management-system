import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../providers/clinic_provider.dart';

class ReportsTab extends StatelessWidget {
  const ReportsTab({super.key});

  Future<void> _downloadExcel(BuildContext context, String? exportUrl) async {
    if (exportUrl == null || exportUrl.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Excel export link is not ready yet. Sync first.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    final uri = Uri.parse(exportUrl);
    final launched = await launchUrl(
      uri,
      mode: LaunchMode.externalApplication,
    );
    if (!launched && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Could not open browser to download Excel file.'),
          backgroundColor: Color(0xFFBE123C),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<ClinicProvider>();
    final state = provider.state;
    final summary = provider.summary;
    final availableDates = state?.availableDates ?? const <String>[];
    final currentSelected = provider.selectedDate;
    final todayIST = state?.todayIST ?? '';

    return RefreshIndicator(
      onRefresh: () => provider.refreshState(),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Daily Queue Report & Excel Export',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: availableDates.contains(currentSelected)
                        ? currentSelected
                        : (availableDates.isNotEmpty ? availableDates.first : null),
                    decoration: const InputDecoration(
                      labelText: 'Select Queue Date (IST)',
                      prefixIcon: Icon(Icons.calendar_today_rounded),
                      border: OutlineInputBorder(),
                    ),
                    items: availableDates
                        .map(
                          (d) => DropdownMenuItem(
                            value: d,
                            child: Text(d == todayIST ? '$d (Today)' : d),
                          ),
                        )
                        .toList(),
                    onChanged: (val) {
                      if (val != null) {
                        provider.selectDate(val);
                      }
                    },
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: FilledButton.icon(
                      onPressed: state == null
                          ? null
                          : () => _downloadExcel(context, state.excelExportUrl),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF047857),
                      ),
                      icon: const Icon(Icons.download_rounded),
                      label: const Text(
                        'Download Daily Excel (.xlsx)',
                        style: TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.6,
            children: [
              _SummaryCard(
                label: 'Total Visits',
                value: '${summary.total}',
                icon: Icons.groups_rounded,
              ),
              _SummaryCard(
                label: 'Completed',
                value: '${summary.completed}',
                icon: Icons.check_circle_outline_rounded,
              ),
              _SummaryCard(
                label: 'Waiting',
                value: '${summary.waiting}',
                icon: Icons.hourglass_bottom_rounded,
              ),
              _SummaryCard(
                label: 'Avg Wait Time',
                value: '${summary.avgWaitMins} min',
                icon: Icons.timer_outlined,
              ),
              _SummaryCard(
                label: 'No-Show',
                value: '${summary.noShow}',
                icon: Icons.person_off_outlined,
              ),
              _SummaryCard(
                label: 'Cancelled',
                value: '${summary.cancelled}',
                icon: Icons.cancel_outlined,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({
    required this.label,
    required this.value,
    required this.icon,
  });

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF64748B),
                  ),
                ),
                Icon(icon, size: 18, color: const Color(0xFF1D4ED8)),
              ],
            ),
            Text(
              value,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                color: Color(0xFF0F172A),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
