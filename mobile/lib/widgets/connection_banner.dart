import 'package:flutter/material.dart';
import '../providers/clinic_provider.dart';

class ConnectionBanner extends StatelessWidget {
  const ConnectionBanner({
    super.key,
    required this.provider,
  });

  final ClinicProvider provider;

  @override
  Widget build(BuildContext context) {
    if (provider.syncStatus != SyncStatus.offlineRetrying) {
      return const SizedBox.shrink();
    }

    return Material(
      color: const Color(0xFFFFF1F2),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: const BoxDecoration(
          border: Border(
            bottom: BorderSide(color: Color(0xFFFECDD3)),
          ),
        ),
        child: Row(
          children: [
            const Icon(
              Icons.wifi_off_rounded,
              color: Color(0xFFBE123C),
              size: 18,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                'Offline — Retrying in ${provider.nextRetrySeconds}s'
                '${provider.syncError != null ? ' (${provider.syncError})' : ''}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF881337),
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            const SizedBox(width: 8),
            TextButton(
              onPressed: () => provider.refreshState(),
              style: TextButton.styleFrom(
                foregroundColor: const Color(0xFFBE123C),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: const Text(
                'Retry',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class SyncStatusChip extends StatelessWidget {
  const SyncStatusChip({super.key, required this.status});

  final SyncStatus status;

  @override
  Widget build(BuildContext context) {
    late Color bg;
    late Color fg;
    late String label;
    late IconData icon;

    switch (status) {
      case SyncStatus.connected:
        bg = const Color(0xFFECFDF5);
        fg = const Color(0xFF047857);
        label = 'Live';
        icon = Icons.circle;
      case SyncStatus.syncing:
        bg = const Color(0xFFEFF6FF);
        fg = const Color(0xFF1D4ED8);
        label = 'Sync';
        icon = Icons.sync_rounded;
      case SyncStatus.offlineRetrying:
        bg = const Color(0xFFFFF1F2);
        fg = const Color(0xFFBE123C);
        label = 'Offline';
        icon = Icons.wifi_off_rounded;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            icon,
            size: status == SyncStatus.connected ? 8 : 13,
            color: fg,
          ),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(
              color: fg,
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}
