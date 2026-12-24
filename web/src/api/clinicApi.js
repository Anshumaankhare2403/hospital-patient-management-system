const GAS_URL = (import.meta.env.VITE_GAS_URL || '').trim();
const API_KEY = (import.meta.env.VITE_API_KEY || '').trim();
const REQUEST_TIMEOUT_MS = 15000;
const WEB_ACTOR_ID = 'WEB_RECEPTION';

export const CLINIC_NAME =
  (import.meta.env.VITE_CLINIC_NAME || 'Vasudev Multispeciality Hospital').trim();

export class ClinicApiError extends Error {
  constructor(code, message, serverTime = null) {
    super(message || 'Unexpected clinic API error');
    this.name = 'ClinicApiError';
    this.code = code || 'UNKNOWN_ERROR';
    this.serverTime = serverTime;
  }
}

export function isApiConfigured() {
  return (
    Boolean(GAS_URL) &&
    Boolean(API_KEY) &&
    !GAS_URL.includes('YOUR_DEPLOYMENT_ID') &&
    !API_KEY.includes('replace_with_strong')
  );
}

export function generateRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rand = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${rand()}${rand()}-${rand()}-4${rand().slice(1)}-${rand()}-${rand()}${rand()}${rand()}`;
}

async function parseGasEnvelope(response) {
  const rawText = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ClinicApiError(
      'INVALID_RESPONSE',
      `Unexpected non-JSON response from Apps Script (HTTP ${response.status}). Check deployment access and URL.`
    );
  }

  if (typeof parsed !== 'object' || parsed === null || typeof parsed.success !== 'boolean') {
    throw new ClinicApiError('INVALID_ENVELOPE', 'Response does not match expected API envelope.');
  }

  if (!parsed.success) {
    const errCode = parsed.error?.code || 'API_ERROR';
    const errMsg = parsed.error?.message || 'Request failed.';
    throw new ClinicApiError(errCode, errMsg, parsed.serverTime || null);
  }

  return {
    data: parsed.data,
    serverTime: parsed.serverTime || null,
  };
}

function combineAbortSignals(externalSignal, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException('Request timed out after 15 seconds.', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  return { signal: controller.signal, cleanup };
}

function assertConfigured() {
  if (!GAS_URL || !API_KEY) {
    throw new ClinicApiError(
      'CLIENT_MISCONFIGURED',
      'Missing VITE_GAS_URL or VITE_API_KEY environment variables.'
    );
  }
}

async function postAction(action, payload = {}) {
  assertConfigured();
  const { signal, cleanup } = combineAbortSignals(null, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(GAS_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        apiKey: API_KEY,
        actorId: WEB_ACTOR_ID,
        ...payload,
      }),
      signal,
    });
    return await parseGasEnvelope(response);
  } catch (err) {
    if (err instanceof ClinicApiError) throw err;
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      throw new ClinicApiError('NETWORK_TIMEOUT', 'Request timed out (15s). Check clinic Wi-Fi.');
    }
    throw new ClinicApiError('NETWORK_ERROR', err?.message || 'Unable to reach clinic server.');
  } finally {
    cleanup();
  }
}

export async function getState({ date, signal: externalSignal } = {}) {
  assertConfigured();
  const url = new URL(GAS_URL);
  url.searchParams.set('action', 'getState');
  url.searchParams.set('apiKey', API_KEY);
  if (date) {
    url.searchParams.set('date', date);
  }

  const { signal, cleanup } = combineAbortSignals(externalSignal, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal,
    });
    return await parseGasEnvelope(response);
  } catch (err) {
    if (err instanceof ClinicApiError) throw err;
    if (err?.name === 'AbortError' && externalSignal?.aborted) {
      throw err;
    }
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      throw new ClinicApiError('NETWORK_TIMEOUT', 'Sync timed out (15s). Retrying...');
    }
    throw new ClinicApiError('NETWORK_ERROR', err?.message || 'Network unavailable.');
  } finally {
    cleanup();
  }
}

/**
 * Registers a walk-in patient with idempotency protection.
 * Automatically retries once on transient network timeout or LOCK_TIMEOUT using the same requestId.
 */
export async function addPatient({
  patientName,
  phone,
  priority,
  notes,
  preferredDoctorId,
  requestId,
}) {
  const idempotencyKey = requestId || generateRequestId();
  const body = {
    patientName,
    phone,
    priority,
    notes: notes || '',
    preferredDoctorId: preferredDoctorId || '',
    requestId: idempotencyKey,
  };

  try {
    return await postAction('addPatient', body);
  } catch (err) {
    const isRetryable =
      err instanceof ClinicApiError &&
      (err.code === 'LOCK_TIMEOUT' || err.code === 'NETWORK_TIMEOUT' || err.code === 'NETWORK_ERROR');

    if (!isRetryable) {
      throw err;
    }

    await new Promise((resolve) => setTimeout(resolve, 900));
    return postAction('addPatient', body);
  }
}

export async function completeSlot({ doctorId, notes }) {
  return postAction('completeSlot', {
    doctorId,
    notes: notes || '',
  });
}

export async function updateDoctorStatus({ doctorId, status }) {
  return postAction('updateDoctorStatus', {
    doctorId,
    status,
  });
}

export async function updateAppointmentStatus({ appointmentId, status, date }) {
  return postAction('updateAppointmentStatus', {
    appointmentId,
    status,
    ...(date ? { date } : {}),
  });
}

export async function manageDoctor({ mode, doctorId, name, specialty, cabinNo, status }) {
  return postAction('manageDoctor', {
    mode,
    ...(doctorId ? { doctorId } : {}),
    name,
    specialty,
    cabinNo,
    ...(status ? { status } : {}),
  });
}
