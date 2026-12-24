import { useCallback, useEffect, useRef, useState } from 'react';
import * as clinicApi from '../api/clinicApi';

const BASE_INTERVAL_MS = 7000;
const MAX_BACKOFF_MS = 60000;

export function useClinicPolling({ enabled }) {
  const [selectedDate, setSelectedDate] = useState('');
  const [data, setData] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState(enabled ? 'Syncing' : 'Offline - Retrying');
  const [errorMessage, setErrorMessage] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [activeMutations, setActiveMutations] = useState(0);
  const [nextRetrySeconds, setNextRetrySeconds] = useState(0);

  const failureCountRef = useRef(0);
  const timerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const isMountedRef = useRef(true);
  const selectedDateRef = useRef(selectedDate);
  const lastKnownTodayRef = useRef('');
  selectedDateRef.current = selectedDate;

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const fetchLatest = useCallback(
    async ({ overrideDate } = {}) => {
      if (!enabled) return null;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return null;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setConnectionStatus((prev) => (prev === 'Offline - Retrying' ? 'Offline - Retrying' : 'Syncing'));

      const targetDate = overrideDate !== undefined ? overrideDate : selectedDateRef.current;

      try {
        const result = await clinicApi.getState({
          date: targetDate || undefined,
          signal: controller.signal,
        });

        if (!isMountedRef.current) return null;

        const serverToday = result.data?.todayIST || '';
        const prevToday = lastKnownTodayRef.current;

        failureCountRef.current = 0;
        setNextRetrySeconds(0);
        setErrorMessage('');
        setConnectionStatus('Connected');
        setData(result.data);
        setLastSyncedAt(new Date());

        if (serverToday) {
          lastKnownTodayRef.current = serverToday;
        }

        if (!targetDate && serverToday) {
          setSelectedDate(serverToday);
          selectedDateRef.current = serverToday;
        } else if (prevToday && serverToday && prevToday !== serverToday && targetDate === prevToday) {
          setSelectedDate(serverToday);
          selectedDateRef.current = serverToday;
          const rolloverResult = await clinicApi.getState({ date: serverToday });
          if (isMountedRef.current && rolloverResult?.data) {
            setData(rolloverResult.data);
          }
        }

        if (result.serverTime) {
          const serverMs = new Date(result.serverTime).getTime();
          if (!Number.isNaN(serverMs)) {
            setServerClockOffsetMs(serverMs - Date.now());
          }
        }

        return result.data;
      } catch (err) {
        if (err?.name === 'AbortError' && controller.signal.aborted) {
          return null;
        }
        if (!isMountedRef.current) return null;

        failureCountRef.current += 1;
        setConnectionStatus('Offline - Retrying');
        setErrorMessage(err?.message || 'Unable to sync with clinic backend.');
        return null;
      }
    },
    [enabled]
  );

  const scheduleNextPoll = useCallback(() => {
    clearScheduledTimer();
    if (!enabled) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    const failures = failureCountRef.current;
    const delayMs =
      failures === 0
        ? BASE_INTERVAL_MS
        : Math.min(MAX_BACKOFF_MS, BASE_INTERVAL_MS * Math.pow(2, failures));

    setNextRetrySeconds(failures > 0 ? Math.round(delayMs / 1000) : 0);

    timerRef.current = setTimeout(async () => {
      await fetchLatest();
      if (isMountedRef.current) {
        scheduleNextPoll();
      }
    }, delayMs);
  }, [clearScheduledTimer, enabled, fetchLatest]);

  const refreshNow = useCallback(
    async (overrideDate) => {
      clearScheduledTimer();
      const result = await fetchLatest({ overrideDate });
      if (isMountedRef.current) {
        scheduleNextPoll();
      }
      return result;
    },
    [clearScheduledTimer, fetchLatest, scheduleNextPoll]
  );

  const changeDate = useCallback(
    async (nextDate) => {
      setSelectedDate(nextDate);
      selectedDateRef.current = nextDate;
      await refreshNow(nextDate);
    },
    [refreshNow]
  );

  const runMutation = useCallback(
    async (mutationFn) => {
      setActiveMutations((c) => c + 1);
      try {
        const result = await mutationFn();
        await refreshNow();
        return result;
      } finally {
        if (isMountedRef.current) {
          setActiveMutations((c) => Math.max(0, c - 1));
        }
      }
    },
    [refreshNow]
  );

  useEffect(() => {
    isMountedRef.current = true;
    if (!enabled) {
      clearScheduledTimer();
      return () => {
        isMountedRef.current = false;
      };
    }

    refreshNow();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') {
        clearScheduledTimer();
      } else {
        refreshNow();
      }
    };

    const handleOnline = () => {
      failureCountRef.current = 0;
      refreshNow();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      isMountedRef.current = false;
      clearScheduledTimer();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [enabled, clearScheduledTimer, refreshNow]);

  return {
    data,
    selectedDate,
    changeDate,
    connectionStatus,
    errorMessage,
    lastSyncedAt,
    serverClockOffsetMs,
    nextRetrySeconds,
    isMutating: activeMutations > 0,
    refreshNow,
    runMutation,
  };
}
