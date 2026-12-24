const IST_TIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const IST_TIME_SEC_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTodayISTDateString() {
  return IST_DATE_FORMATTER.format(new Date());
}

export function formatISTTime(isoString, includeSeconds = false) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return includeSeconds ? IST_TIME_SEC_FORMATTER.format(date) : IST_TIME_FORMATTER.format(date);
}

export function formatElapsedDuration(startIso, clockOffsetMs = 0, nowMs = Date.now()) {
  if (!startIso) return '00:00';
  const startMs = new Date(startIso).getTime();
  if (Number.isNaN(startMs)) return '00:00';

  const adjustedNowMs = nowMs + clockOffsetMs;
  const totalSeconds = Math.max(0, Math.floor((adjustedNowMs - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function getElapsedMinutes(startIso, clockOffsetMs = 0, nowMs = Date.now()) {
  if (!startIso) return 0;
  const startMs = new Date(startIso).getTime();
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((nowMs + clockOffsetMs - startMs) / 60000));
}
