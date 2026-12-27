import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FoodCategory,
  FoodStatus,
  RecommendedAction,
  StorageZone,
  WasteReason,
} from '../types/freshtrack.js';
import { eventBus } from '../services/eventBus.js';
import {
  connectNodeRedBridge,
  postBatchToNodeRed,
  syncViaNodeRed,
} from '../services/liveBridge.js';
import {
  addDaysFromToday,
  fromMember1Batch,
  generateBatchCode,
  mapDispositionToAction,
  formatActionLabel,
  scoreFoodBatch,
  toMember1Payload,
  validateBatchInput,
} from '../services/scoringEngine.js';
import {
  createSeedInventory,
  createSeedWasteLogs,
  DEFAULT_CONFIG,
  SIMULATED_NODE_RED_PRESETS,
} from '../services/seedData.js';

const STORAGE_KEYS = {
  inventory: 'freshtrack_inventory_v1',
  waste: 'freshtrack_waste_v1',
  alertsAck: 'freshtrack_alerts_ack_v1',
  config: 'freshtrack_config_v1',
};

const DEFAULT_NODERED_SYNC_URL = '/nodered/api/freshtrack/sync';
const DEFAULT_NODERED_BATCH_URL = '/nodered/api/batches';

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function buildAlertsFromInventory(items, acknowledgedIds, existingMap) {
  const alerts = [];

  for (const item of items) {
    if (item.status !== FoodStatus.Active) continue;
    const { action, riskScore, daysRemaining, rationale } = item.scoring;
    if (action === RecommendedAction.Safe && riskScore < 55) continue;

    const severity =
      action === RecommendedAction.Discard || riskScore >= 85
        ? 'critical'
        : action === RecommendedAction.UseFirst ||
          action === RecommendedAction.Markdown ||
          riskScore >= 65
        ? 'high'
        : 'medium';

    const id = `alert-${item.id}-${action}`;
    const prev = existingMap.get(id);

    alerts.push({
      id,
      batchId: item.id,
      batchCode: item.batchCode,
      itemName: item.name,
      category: item.category,
      storageZone: item.storageZone,
      daysRemaining,
      riskScore,
      action,
      severity,
      message: rationale,
      triggeredAt: prev?.triggeredAt ?? new Date().toISOString(),
      acknowledged: acknowledgedIds.has(id),
    });
  }

  return alerts.sort((a, b) => b.riskScore - a.riskScore || a.daysRemaining - b.daysRemaining);
}

export function useFreshTrack() {
  const [config, setConfig] = useState(() =>
    readStorage(STORAGE_KEYS.config, DEFAULT_CONFIG)
  );

  const [inventory, setInventory] = useState(() => {
    const loaded = readStorage(STORAGE_KEYS.inventory, null);
    const initial =
      loaded && Array.isArray(loaded)
        ? loaded
        : createSeedInventory(DEFAULT_CONFIG.ambientTempC);
    // Re-score on boot so daysRemaining is always accurate for today's date
    return initial.map((item) => ({
      ...item,
      scoring: scoreFoodBatch(item, config.ambientTempC),
    }));
  });

  const [wasteLogs, setWasteLogs] = useState(() => {
    const loaded = readStorage(STORAGE_KEYS.waste, null);
    return loaded && Array.isArray(loaded) ? loaded : createSeedWasteLogs();
  });

  const [acknowledgedAlertIds, setAcknowledgedAlertIds] = useState(() =>
    readStorage(STORAGE_KEYS.alertsAck, [])
  );

  const [events, setEvents] = useState([]);
  const [bridgeState, setBridgeState] = useState('simulator');
  const [bridgeMessage, setBridgeMessage] = useState('Built-in local pipeline active');
  const [lastCheckAt, setLastCheckAt] = useState(() => new Date().toISOString());
  const presetCursorRef = useRef(0);
  const previousAlertsRef = useRef(new Map());
  const inventoryRef = useRef(inventory);

  useEffect(() => {
    inventoryRef.current = inventory;
  }, [inventory]);

  // Subscribe UI log to decoupled eventBus
  useEffect(() => {
    const unsub = eventBus.onAny((evt) => {
      setEvents((prev) => [evt, ...prev].slice(0, 80));
    });
    return unsub;
  }, []);

  // Persist slices to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.inventory, JSON.stringify(inventory));
    } catch {
      // ignore quota errors
    }
  }, [inventory]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.waste, JSON.stringify(wasteLogs));
    } catch {
      // ignore quota errors
    }
  }, [wasteLogs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.alertsAck, JSON.stringify(acknowledgedAlertIds));
    } catch {
      // ignore quota errors
    }
  }, [acknowledgedAlertIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config));
    } catch {
      // ignore quota errors
    }
  }, [config]);

  const ackSet = useMemo(() => new Set(acknowledgedAlertIds), [acknowledgedAlertIds]);

  const alerts = useMemo(() => {
    const computed = buildAlertsFromInventory(inventory, ackSet, previousAlertsRef.current);
    const nextMap = new Map();
    computed.forEach((a) => nextMap.set(a.id, a));
    previousAlertsRef.current = nextMap;
    return computed;
  }, [inventory, ackSet]);

  const addBatch = useCallback(
    (input, source = 'manual') => {
      eventBus.emit({
        stage: source === 'nodered' ? 'Node-RED' : 'Dashboard',
        type: 'batch_received',
        summary: `Received batch "${input.name}" (${input.quantity} ${input.unit})`,
        payload: { ...input, source },
      });

      const validation = validateBatchInput(input);
      if (!validation.valid) {
        eventBus.emit({
          stage: 'Node-RED',
          type: 'validation_error',
          summary: `Rejected "${input.name || 'Unnamed'}" — ${Object.values(validation.errors)[0]}`,
          payload: validation.errors,
        });
        return { ok: false, errors: validation.errors };
      }

      eventBus.emit({
        stage: 'Node-RED',
        type: 'validation_ok',
        summary: `Validated & normalized "${input.name}" (${input.category} / ${input.storageZone})`,
        payload: {
          name: input.name,
          category: input.category,
          storageZone: input.storageZone,
        },
      });

      const scoring = scoreFoodBatch(input, config.ambientTempC);
      const nowIso = new Date().toISOString();
      const newBatch = {
        ...input,
        id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        batchCode: generateBatchCode(input.category),
        status: FoodStatus.Active,
        createdAt: nowIso,
        updatedAt: nowIso,
        source,
        scoring,
      };

      setInventory((prev) => [newBatch, ...prev]);

      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `${newBatch.batchCode} scored ${scoring.riskScore}/100 via ${scoring.engineClass} → ${scoring.actionLabel}`,
        payload: {
          batchCode: newBatch.batchCode,
          class: scoring.engineClass,
          riskScore: scoring.riskScore,
          action: scoring.action,
        },
      });

      if (scoring.action !== RecommendedAction.Safe) {
        eventBus.emit({
          stage: 'Node-RED',
          type: 'alert_emitted',
          summary: `Alert triggered for ${newBatch.name}: ${scoring.actionLabel} (risk ${scoring.riskScore})`,
          payload: { batchCode: newBatch.batchCode, action: scoring.action },
        });
      }

      if (config.mode === 'live' && source === 'manual') {
        const batchPayload = toMember1Payload(input, config.ambientTempC, FoodStatus.Active);
        const batchUrl = config.nodeRedHttpUrl || DEFAULT_NODERED_BATCH_URL;
        void postBatchToNodeRed(batchUrl, batchPayload).then((res) => {
          if (res.ok) {
            if (res.batchId != null) {
              setInventory((prev) =>
                prev.map((item) =>
                  item.id === newBatch.id ? { ...item, member1BatchId: res.batchId } : item
                )
              );
            }
            eventBus.emit({
              stage: 'Node-RED',
              type: 'validation_ok',
              summary: `Forwarded "${input.name}" via Node-RED${res.batchId != null ? ` (batch_id #${res.batchId})` : ''}`,
              payload: { batch_id: res.batchId, ...batchPayload },
            });
          } else {
            eventBus.emit({
              stage: 'Node-RED',
              type: 'validation_error',
              summary: `Node-RED POST /api/batches failed: ${res.message}`,
              payload: batchPayload,
            });
          }
        });
      }

      return { ok: true, batch: newBatch };
    },
    [config.ambientTempC, config.mode, config.nodeRedHttpUrl]
  );

  // Connect WebSocket bridge when Live mode is enabled
  useEffect(() => {
    const cleanup = connectNodeRedBridge(config, {
      onStatusChange: (state, msg) => {
        setBridgeState(state);
        setBridgeMessage(msg);
        eventBus.emit({
          stage: 'Node-RED',
          type: 'bridge_status',
          summary: msg,
          payload: { state },
        });
      },
      onRemoteBatch: (partial) => {
        if (!partial.name || !partial.expiryDate) return;
        const input = {
          name: partial.name,
          category: partial.category || FoodCategory.Produce,
          storageZone: partial.storageZone || StorageZone.Chiller,
          quantity: typeof partial.quantity === 'number' ? partial.quantity : 1,
          unit: partial.unit || 'pcs',
          purchaseDate: partial.purchaseDate || addDaysFromToday(0),
          expiryDate: partial.expiryDate,
          estimatedValue: typeof partial.estimatedValue === 'number' ? partial.estimatedValue : 0,
          notes: partial.notes,
        };
        addBatch(input, 'nodered');
      },
      onRemoteTemp: (tempC) => {
        setConfig((prev) => ({ ...prev, ambientTempC: tempC }));
      },
    });
    return cleanup;
  }, [config.mode, config.nodeRedWsUrl, addBatch]);

  const updateBatch = useCallback(
    (id, input) => {
      const validation = validateBatchInput(input);
      if (!validation.valid) {
        return { ok: false, errors: validation.errors };
      }

      const scoring = scoreFoodBatch(input, config.ambientTempC);
      setInventory((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                ...input,
                scoring,
                updatedAt: new Date().toISOString(),
              }
            : item
        )
      );

      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `Re-scored "${input.name}" → ${scoring.riskScore}/100 (${scoring.actionLabel})`,
        payload: { id, riskScore: scoring.riskScore, action: scoring.action },
      });

      return { ok: true };
    },
    [config.ambientTempC]
  );

  const deleteBatch = useCallback((id) => {
    const target = inventoryRef.current.find((item) => item.id === id);
    if (target) {
      eventBus.emit({
        stage: 'Dashboard',
        type: 'alert_resolved',
        summary: `Removed ${target.batchCode} (${target.name}) from inventory`,
      });
    }
    setInventory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const resolveBatch = useCallback((id, outcome, reason, notes) => {
    const target = inventoryRef.current.find((item) => item.id === id);
    if (!target) return;

    const statusMap = {
      Consumed: FoodStatus.Consumed,
      Donated: FoodStatus.Donated,
      Discarded: FoodStatus.Discarded,
    };

    setInventory((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: statusMap[outcome], updatedAt: new Date().toISOString() }
          : item
      )
    );

    const entry = {
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      batchId: target.id,
      itemName: target.name,
      category: target.category,
      outcome,
      quantity: target.quantity,
      unit: target.unit,
      estimatedValue: target.estimatedValue,
      reason: outcome === 'Discarded' ? reason ?? WasteReason.Expired : undefined,
      recordedAt: new Date().toISOString(),
      notes,
    };

    setWasteLogs((prev) => [entry, ...prev]);

    eventBus.emit({
      stage: 'Dashboard',
      type: 'waste_recorded',
      summary: `Marked ${target.name} as ${outcome}${entry.reason ? ` (${entry.reason})` : ''}`,
      payload: { batchCode: target.batchCode, outcome, value: target.estimatedValue },
    });
  }, []);

  const logManualWaste = useCallback((entry) => {
    const newEntry = {
      ...entry,
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recordedAt: new Date().toISOString(),
    };
    setWasteLogs((prev) => [newEntry, ...prev]);
    eventBus.emit({
      stage: 'Dashboard',
      type: 'waste_recorded',
      summary: `Logged ${entry.outcome.toLowerCase()} entry: ${entry.itemName} (${entry.quantity} ${entry.unit})`,
    });
  }, []);

  const deleteWasteLog = useCallback((id) => {
    setWasteLogs((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setAmbientTemp = useCallback((tempC) => {
    const clamped = Math.max(-5, Math.min(35, tempC));
    setConfig((prev) => ({ ...prev, ambientTempC: clamped }));
    setInventory((prev) =>
      prev.map((item) =>
        item.status === FoodStatus.Active
          ? {
              ...item,
              scoring: scoreFoodBatch(item, clamped),
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
    eventBus.emit({
      stage: 'Node-RED',
      type: 'temp_updated',
      summary: `Ambient chiller sensor updated to ${clamped}°C — re-scoring active batches`,
      payload: { ambientTempC: clamped },
    });
  }, []);

  const runExpiryCheck = useCallback(() => {
    const now = new Date().toISOString();
    setLastCheckAt(now);
    let urgentCount = 0;

    setInventory((prev) =>
      prev.map((item) => {
        if (item.status !== FoodStatus.Active) return item;
        const scoring = scoreFoodBatch(item, config.ambientTempC);
        if (scoring.action !== RecommendedAction.Safe) urgentCount += 1;
        return { ...item, scoring };
      })
    );

    eventBus.emit({
      stage: 'Node-RED',
      type: 'scheduled_check',
      summary: `Scheduled expiry check completed — ${urgentCount} active batch${urgentCount === 1 ? '' : 'es'} need action`,
      payload: { urgentCount, ambientTempC: config.ambientTempC },
    });
  }, [config.ambientTempC]);

  const simulateNodeRedBatch = useCallback(() => {
    const preset =
      SIMULATED_NODE_RED_PRESETS[presetCursorRef.current % SIMULATED_NODE_RED_PRESETS.length];
    presetCursorRef.current += 1;

    return addBatch(
      {
        name: preset.name,
        category: preset.category,
        storageZone: preset.storageZone,
        quantity: preset.quantity,
        unit: preset.unit,
        purchaseDate: addDaysFromToday(-1),
        expiryDate: addDaysFromToday(preset.expiryOffset),
        estimatedValue: preset.estimatedValue,
        notes: preset.notes,
      },
      'nodered'
    );
  }, [addBatch]);

  const acknowledgeAlert = useCallback((alertId) => {
    setAcknowledgedAlertIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
    eventBus.emit({
      stage: 'Dashboard',
      type: 'alert_resolved',
      summary: 'Acknowledged expiry alert',
      payload: { alertId },
    });
  }, []);

  const acknowledgeAllAlerts = useCallback(() => {
    const ids = alerts.map((a) => a.id);
    setAcknowledgedAlertIds((prev) => Array.from(new Set([...prev, ...ids])));
    eventBus.emit({
      stage: 'Dashboard',
      type: 'alert_resolved',
      summary: `Acknowledged ${ids.length} active alert${ids.length === 1 ? '' : 's'}`,
    });
  }, [alerts]);

  const updateConfig = useCallback((patch) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = createSeedInventory(config.ambientTempC);
    setInventory(fresh);
    setWasteLogs(createSeedWasteLogs());
    setAcknowledgedAlertIds([]);
    setLastCheckAt(new Date().toISOString());
    eventBus.emit({
      stage: 'Dashboard',
      type: 'scheduled_check',
      summary: 'Demo inventory and waste history restored to defaults',
    });
  }, [config.ambientTempC]);

  // Scheduled Node-RED timer simulation
  useEffect(() => {
    if (!config.autoCheckEnabled || config.mode !== 'simulator') return;
    const timer = window.setInterval(() => {
      runExpiryCheck();
    }, Math.max(10, config.autoCheckIntervalSec) * 1000);
    return () => window.clearInterval(timer);
  }, [config.autoCheckEnabled, config.autoCheckIntervalSec, config.mode, runExpiryCheck]);

  const activeItems = useMemo(
    () => inventory.filter((item) => item.status === FoodStatus.Active),
    [inventory]
  );

  const unreadAlertCount = useMemo(
    () => alerts.filter((a) => !a.acknowledged).length,
    [alerts]
  );

  const syncWithLiveApis = useCallback(async () => {
    const syncUrl = config.nodeRedSyncUrl || DEFAULT_NODERED_SYNC_URL;
    setBridgeState('connecting');
    setBridgeMessage(`Syncing via Node-RED (${syncUrl})...`);

    const syncRes = await syncViaNodeRed(syncUrl);
    if (!syncRes.ok) {
      setBridgeState('error');
      setBridgeMessage(`Node-RED sync failed: ${syncRes.message}`);
      eventBus.emit({
        stage: 'Node-RED',
        type: 'validation_error',
        summary: `GET /api/freshtrack/sync failed: ${syncRes.message}`,
        payload: { url: syncUrl },
      });
      return { ok: false, message: syncRes.message };
    }

    const syncedItems = syncRes.batches.map((row) => fromMember1Batch(row, config.ambientTempC));
    eventBus.emit({
      stage: 'Node-RED',
      type: 'batch_received',
      summary: `Fetched ${syncedItems.length} batch${syncedItems.length === 1 ? '' : 'es'} via Node-RED gateway`,
      payload: syncRes.batches,
    });

    if (syncRes.recommendations.length > 0) {
      const recMap = new Map(
        syncRes.recommendations.map((rec) => [Number(rec.batch_id ?? rec.id), rec])
      );
      const scoredItems = syncedItems.map((item) => {
        const rec = recMap.get(Number(item.member1BatchId));
        if (!rec) return item;
        const hours = Number(rec.hours_to_expiry ?? item.hoursToExpiry ?? 0);
        const daysRemaining = Number(rec.days_left ?? item.scoring.daysRemaining);
        const rawScore = Number(rec.priority_score ?? item.scoring.riskScore);
        const action = mapDispositionToAction(rec.disposition, hours, daysRemaining);
        return {
          ...item,
          scoring: {
            ...item.scoring,
            daysRemaining,
            hoursToExpiry: hours,
            rawPriorityScore: rawScore,
            riskScore: Math.max(0, Math.min(100, Math.round(rawScore))),
            disposition: rec.disposition,
            action,
            actionLabel: formatActionLabel(action),
            rationale: `Scored by C++ engine via Node-RED (${rawScore.toFixed(1)}) → ${rec.disposition}.`,
          },
        };
      });

      setInventory(scoredItems);
      setLastCheckAt(new Date().toISOString());
      setBridgeState('connected');
      setBridgeMessage(`Synced ${scoredItems.length} batches + C++ scores via Node-RED`);
      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `Received ${syncRes.recommendations.length} scored recommendation(s) via Node-RED`,
        payload: syncRes.recommendations,
      });
      return { ok: true, count: scoredItems.length, scored: true };
    }

    setInventory(syncedItems);
    setLastCheckAt(new Date().toISOString());
    setBridgeState('connected');
    setBridgeMessage(`Loaded ${syncedItems.length} batches via Node-RED (using local JS mirror scores)`);
    return { ok: true, count: syncedItems.length, scored: false };
  }, [config.ambientTempC, config.nodeRedSyncUrl]);

  return {
    inventory,
    activeItems,
    wasteLogs,
    alerts,
    unreadAlertCount,
    events,
    config,
    bridgeState,
    bridgeMessage,
    lastCheckAt,
    addBatch,
    updateBatch,
    deleteBatch,
    resolveBatch,
    logManualWaste,
    deleteWasteLog,
    setAmbientTemp,
    runExpiryCheck,
    simulateNodeRedBatch,
    syncWithLiveApis,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    updateConfig,
    resetDemoData,
  };
}