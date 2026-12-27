/**
 * Live integration adapter for the Node-RED gateway:
 * - Sync (GET): /nodered/api/freshtrack/sync
 * - Batch write (POST): /nodered/api/batches
 * - Realtime stream (WS): ws://127.0.0.1:1880/ws/freshtrack
 */

const DEFAULT_NODERED_SYNC_URL = '/nodered/api/freshtrack/sync';
const DEFAULT_NODERED_BATCH_URL = '/nodered/api/batches';

function stripTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

/** Node-RED gateway: GET /api/freshtrack/sync */
export async function syncViaNodeRed(syncUrl) {
  const url = stripTrailingSlash(syncUrl || DEFAULT_NODERED_SYNC_URL);
  try {
    const response = await fetch(url, { method: 'GET' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: data.error || `Node-RED returned HTTP ${response.status}`,
      };
    }
    return {
      ok: true,
      status: response.status,
      today: data.today,
      batches: Array.isArray(data.batches) ? data.batches : [],
      recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
      data,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Unable to reach Node-RED sync endpoint',
    };
  }
}

/**
 * WebSocket adapter for Node-RED when Live mode is toggled on.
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
        `WebSocket closed (${config.nodeRedWsUrl}). Check Node-RED flow.`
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
  const targetUrl = stripTrailingSlash(url || DEFAULT_NODERED_BATCH_URL);
  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: data.error || `HTTP ${response.status} from endpoint`,
        data,
      };
    }
    return {
      ok: true,
      status: response.status,
      batchId: data.batch_id,
      message: 'Batch forwarded to Node-RED',
      data,
    };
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