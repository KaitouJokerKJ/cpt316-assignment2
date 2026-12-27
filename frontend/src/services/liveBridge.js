/**
 * Live integration adapters for:
 * - Member 1 (Python Flask + SQLite): http://127.0.0.1:5000/batches
 * - Member 2 (C++ OOP Analytics API): http://127.0.0.1:8081/api/*
 * - Member 3 (Node-RED WebSocket/HTTP): http://127.0.0.1:1880
 */

function stripTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

/** Normalize base Member 1 URL to /batches endpoint */
function resolveBatchesUrl(pythonApiUrl) {
  const clean = stripTrailingSlash(pythonApiUrl || 'http://127.0.0.1:5000/batches');
  return clean.endsWith('/batches') ? clean : `${clean}/batches`;
}

/** Member 1: GET /batches */
export async function fetchMember1Batches(pythonApiUrl) {
  const url = resolveBatchesUrl(pythonApiUrl);
  try {
    const response = await fetch(url, { method: 'GET' });
    if (!response.ok) {
      return { ok: false, status: response.status, message: `Member 1 returned HTTP ${response.status}` };
    }
    const data = await response.json();
    return { ok: true, status: response.status, data: Array.isArray(data) ? data : [] };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Unable to reach Member 1 Flask API',
    };
  }
}

/** Member 1: POST /batches */
export async function createMember1Batch(pythonApiUrl, payload) {
  const url = resolveBatchesUrl(pythonApiUrl);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, status: response.status, message: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, batchId: data.batch_id, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

/** Member 1: PATCH /batches/<batch_id> */
export async function updateMember1Batch(pythonApiUrl, batchId, changes) {
  const url = `${resolveBatchesUrl(pythonApiUrl)}/${batchId}`;
  try {
    const response = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, status: response.status, message: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

/** Member 1: DELETE /batches/<batch_id> */
export async function deleteMember1Batch(pythonApiUrl, batchId) {
  const url = `${resolveBatchesUrl(pythonApiUrl)}/${batchId}`;
  try {
    const response = await fetch(url, { method: 'DELETE' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, status: response.status, message: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

/** Member 2: POST /api/expiry/score */
export async function scoreWithMember2(analyticsApiUrl, payload) {
  const url = `${stripTrailingSlash(analyticsApiUrl || 'http://127.0.0.1:8081')}/api/expiry/score`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, status: response.status, message: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Unable to reach Member 2 Analytics API',
    };
  }
}

/** Member 2: POST /api/analytics/summary */
export async function fetchMember2Summary(analyticsApiUrl, payload) {
  const url = `${stripTrailingSlash(analyticsApiUrl || 'http://127.0.0.1:8081')}/api/analytics/summary`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, status: response.status, message: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Unable to reach Member 2 Analytics API',
    };
  }
}

/** Member 2: POST /api/recommendations */
export async function fetchMember2Recommendations(analyticsApiUrl, payload) {
  const url = `${stripTrailingSlash(analyticsApiUrl || 'http://127.0.0.1:8081')}/api/recommendations`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, status: response.status, message: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Unable to reach Member 2 Analytics API',
    };
  }
}

/**
 * WebSocket adapter for Member 3 (Node-RED) when Live mode is toggled on.
 * Gracefully reports connection failure if Node-RED WebSocket node isn't active yet.
 */
export function connectNodeRedBridge(config, callbacks) {
  if (config.mode !== 'live') {
    callbacks.onStatusChange('simulator', 'Using built-in local pipeline simulator');
    return () => {};
  }

  callbacks.onStatusChange('connecting', `Connecting to ${config.nodeRedWsUrl}...`);

  let socket = null;
  let closedManually = false;

  try {
    socket = new WebSocket(config.nodeRedWsUrl);

    socket.onopen = () => {
      if (closedManually) return;
      callbacks.onStatusChange('connected', `Connected to Node-RED at ${config.nodeRedWsUrl}`);
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data));
        callbacks.onRemoteMessage?.(data);

        if (typeof data.ambientTempC === 'number') {
          callbacks.onRemoteTemp?.(data.ambientTempC);
        } else if (typeof data.ambient_temp_c === 'number') {
          callbacks.onRemoteTemp?.(data.ambient_temp_c);
        }

        if (data.type === 'batch' && data.batch && typeof data.batch === 'object') {
          callbacks.onRemoteBatch({
            ...data.batch,
            source: 'nodered',
          });
        } else if (Array.isArray(data.recommendations)) {
          callbacks.onRemoteRecommendations?.(data.recommendations);
        } else if (typeof data.name === 'string' && typeof data.expiryDate === 'string') {
          callbacks.onRemoteBatch({
            ...data,
            source: 'nodered',
          });
        }
      } catch {
        // Ignore malformed non-JSON messages safely
      }
    };

    socket.onerror = () => {
      if (closedManually) return;
      callbacks.onStatusChange(
        'error',
        `Unable to reach ${config.nodeRedWsUrl}. Use Sync Live APIs or switch to Demo Pipeline.`
      );
    };

    socket.onclose = () => {
      if (closedManually) return;
      callbacks.onStatusChange(
        'error',
        `WebSocket closed (${config.nodeRedWsUrl}). Check Member 3 Node-RED flow.`
      );
    };
  } catch {
    callbacks.onStatusChange('error', `Invalid WebSocket URL: ${config.nodeRedWsUrl}`);
  }

  return () => {
    closedManually = true;
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      socket.close();
    }
  };
}

export async function postBatchToNodeRed(url, payload) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, message: `HTTP ${response.status} from endpoint` };
    }
    return { ok: true, status: response.status, message: 'Batch forwarded to Node-RED' };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

export function formatCurrency(value, currency) {
  const symbol = currency === 'RM' ? 'RM ' : '$';
  return `${symbol}${value.toFixed(2)}`;
}