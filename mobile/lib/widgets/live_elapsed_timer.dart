import 'dart:async';
import 'package:flutter/material.dart';

class LiveElapsedTimer extends StatefulWidget {
  const LiveElapsedTimer({
    super.key,
    required this.startTimeIso,
    required this.serverClockOffset,
    this.style,
  });

  final String startTimeIso;
  final Duration serverClockOffset;
  final TextStyle? style;

  @override
  State<LiveElapsedTimer> createState() => _LiveElapsedTimerState();
}

class _LiveElapsedTimerState extends State<LiveElapsedTimer> {
  Timer? _ticker;
  String _formatted = '00:00';

  @override
  void initState() {
    super.initState();
    _updateFormatted();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) _updateFormatted();
    });
  }

  @override
  void didUpdateWidget(covariant LiveElapsedTimer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.startTimeIso != widget.startTimeIso ||
        oldWidget.serverClockOffset != widget.serverClockOffset) {
      _updateFormatted();
    }
  }

  void _updateFormatted() {
    final start = DateTime.tryParse(widget.startTimeIso);
    if (start == null) {
      setState(() => _formatted = '00:00');
      return;
    }

    final adjustedNow = DateTime.now().add(widget.serverClockOffset);
    var seconds = adjustedNow.difference(start).inSeconds;
    if (seconds < 0) seconds = 0;

    final hours = seconds ~/ 3600;
    final mins = (seconds % 3600) ~/ 60;
    final secs = seconds % 60;

    final mm = mins.toString().padLeft(2, '0');
    final ss = secs.toString().padLeft(2, '0');
    setState(() {
      _formatted = hours > 0
          ? '${hours.toString().padLeft(2, '0')}:$mm:$ss'
          : '$mm:$ss';
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: const Color(0xFFFFFBEB),
        border: Border.all(color: const Color(0xFFFDE68A)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            Icons.timer_outlined,
            size: 14,
            color: Color(0xFFB45309),
          ),
          const SizedBox(width: 4),
          Text(
            _formatted,
            style: widget.style ??
                const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFFB45309),
                ),
          ),
        ],
      ),
    );
  }
}
