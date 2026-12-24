import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { formatISTTime } from '../utils/time';

export default function ConnectionBadge({
  status,
  lastSyncedAt,
  nextRetrySeconds,
  onRefresh,
  disabled,
}) {
  const isConnected = status === 'Connected';
  const isSyncing = status === 'Syncing';

  const badgeStyle = isConnected
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : isSyncing
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : 'bg-rose-50 text-rose-700 border-rose-200';

  return (
    <div className="flex items-center gap-2">
      <div
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${badgeStyle}`}
      >
        {isConnected ? (
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
        ) : isSyncing ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <WifiOff className="h-3.5 w-3.5" />
        )}

        <span>{status}</span>

        {isConnected && lastSyncedAt && (
          <span className="hidden sm:inline text-emerald-600/80 border-l border-emerald-200 pl-2">
            {formatISTTime(lastSyncedAt.toISOString(), true)} IST
          </span>
        )}

        {!isConnected && !isSyncing && nextRetrySeconds > 0 && (
          <span className="text-rose-600/90 border-l border-rose-200 pl-2">
            retry ~{nextRetrySeconds}s
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={onRefresh}
        disabled={disabled || isSyncing}
        title="Sync immediately"
        className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isConnected ? (
          <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
        ) : (
          <Wifi className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}
