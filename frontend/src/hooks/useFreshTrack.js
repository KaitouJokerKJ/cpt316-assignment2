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
  createMember1Batch,
  deleteMember1Batch,
  fetchMember1Batches,
  fetchMember2Recommendations,
  fetchMember2Summary,
  postBatchToNodeRed,
  scoreWithMember2,
  updateMember1Batch,
} from '../services/liveBridge.js';
import {
  addDaysFromToday,
  buildWasteLogsFromMember1,
  fromMember1Batch,
  generateBatchCode,
  mapDispositionToAction,
  formatActionLabel,
  scoreFoodBatch,
  toMember1Payload,
  toMember2Payload,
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
  config: 'freshtrack_config_v2',
  dataSource: 'freshtrack_datasource_v2',
};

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

function isDemoInventoryItem(item) {
  return String(item?.id || '').startsWith('seed-');
}

function isDemoWasteLog(log) {
  return /^wl-\d+$/.test(String(log?.id || ''));
}

export function useFreshTrack() {
  const [config, setConfig] = useState(() =>
    readStorage(STORAGE_KEYS.config, DEFAULT_CONFIG)
  );

  const [dataSource, setDataSource] = useState(() => {
    const initialCfg = readStorage(STORAGE_KEYS.config, DEFAULT_CONFIG);
    if (initialCfg.mode === 'live') return 'live';
    return readStorage(STORAGE_KEYS.dataSource, 'demo');
  });

  const [inventory, setInventory] = useState(() => {
    const initialCfg = readStorage(STORAGE_KEYS.config, DEFAULT_CONFIG);
    const initialSource =
      initialCfg.mode === 'live' ? 'live' : readStorage(STORAGE_KEYS.dataSource, 'demo');
    if (initialCfg.mode === 'live' || initialSource === 'live') {
      // Never hydrate demo/seed inventory into a live session; wait for live API sync
      return [];
    }
    const loaded = readStorage(STORAGE_KEYS.inventory, null);
    const initial =
      loaded && Array.isArray(loaded)
        ? loaded
        : createSeedInventory(initialCfg.ambientTempC ?? DEFAULT_CONFIG.ambientTempC);
    // Re-score on boot so daysRemaining is always accurate for today's date
    return initial.map((item) => ({
      ...item,
      scoring: scoreFoodBatch(item, initialCfg.ambientTempC ?? DEFAULT_CONFIG.ambientTempC),
    }));
  });

  const [wasteLogs, setWasteLogs] = useState(() => {
    const initialCfg = readStorage(STORAGE_KEYS.config, DEFAULT_CONFIG);
    const initialSource =
      initialCfg.mode === 'live' ? 'live' : readStorage(STORAGE_KEYS.dataSource, 'demo');
    if (initialCfg.mode === 'live' || initialSource === 'live') {
      // Never hydrate demo waste logs into a live session
      return [];
    }
    const loaded = readStorage(STORAGE_KEYS.waste, null);
    return loaded && Array.isArray(loaded) ? loaded : createSeedWasteLogs();
  });

  const [acknowledgedAlertIds, setAcknowledgedAlertIds] = useState(() =>
    readStorage(STORAGE_KEYS.alertsAck, [])
  );

  const [liveAnalytics, setLiveAnalytics] = useState(null);
  const [liveRecommendations, setLiveRecommendations] = useState([]);
  const [events, setEvents] = useState([]);
  const [bridgeState, setBridgeState] = useState('simulator');
  const [bridgeMessage, setBridgeMessage] = useState('Built-in local pipeline active');
  const [lastCheckAt, setLastCheckAt] = useState(() => new Date().toISOString());
  const presetCursorRef = useRef(0);
  const previousAlertsRef = useRef(new Map());
  const liveAutoSyncedRef = useRef(false);

  // Subscribe UI log to decoupled eventBus
  useEffect(() => {
    const unsub = eventBus.onAny((evt) => {
      setEvents((prev) => [evt, ...prev].slice(0, 80));
    });
    return unsub;
  }, []);

  // Persist slices to localStorage (only persist demo slices when not in live mode)
  useEffect(() => {
    if (config.mode === 'live' || dataSource === 'live') return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.inventory, JSON.stringify(inventory));
    } catch {
      // ignore quota errors
    }
  }, [inventory, config.mode, dataSource]);

  useEffect(() => {
    if (config.mode === 'live' || dataSource === 'live') return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.waste, JSON.stringify(wasteLogs));
    } catch {
      // ignore quota errors
    }
  }, [wasteLogs, config.mode, dataSource]);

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

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.dataSource, JSON.stringify(dataSource));
    } catch {
      // ignore quota errors
    }
  }, [dataSource]);

  const isLiveDb = config.mode === 'live' || dataSource === 'live';

  const refreshMember2Analytics = useCallback(
    async (nextInventory, nextWasteLogs) => {
      if (!isLiveDb) return null;
      const m2Payload = toMember2Payload(nextInventory, nextWasteLogs, config.ambientTempC, 5);
      const [summaryRes, recsRes] = await Promise.all([
        fetchMember2Summary(config.analyticsApiUrl, m2Payload),
        fetchMember2Recommendations(config.analyticsApiUrl, m2Payload),
      ]);
      if (recsRes.ok && Array.isArray(recsRes.data?.use_first)) {
        setLiveRecommendations(recsRes.data.use_first);
      } else {
        setLiveRecommendations([]);
      }
      if (summaryRes.ok && summaryRes.data?.summary) {
        const snapshot = {
          today: summaryRes.data.today,
          summary: summaryRes.data.summary,
          discarded_by_category: summaryRes.data.discarded_by_category || {},
          fetchedAt: new Date().toISOString(),
        };
        setLiveAnalytics(snapshot);
        eventBus.emit({
          stage: 'C++',
          type: 'scored',
          summary: `Member 2 analytics refreshed — waste rate ${snapshot.summary.waste_rate_pct}% (${snapshot.summary.consumed_qty} kg consumed / ${snapshot.summary.discarded_qty} kg discarded)`,
          payload: summaryRes.data,
        });
        return snapshot;
      }
      return null;
    },
    [config.ambientTempC, config.analyticsApiUrl, isLiveDb]
  );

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
          stage: 'Python',
          type: 'validation_error',
          summary: `Rejected "${input.name || 'Unnamed'}" — ${Object.values(validation.errors)[0]}`,
          payload: validation.errors,
        });
        return { ok: false, errors: validation.errors };
      }

      eventBus.emit({
        stage: 'Python',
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

      if (isLiveDb && source === 'manual') {
        const m1Payload = toMember1Payload(input, config.ambientTempC, FoodStatus.Active);
        void createMember1Batch(config.pythonApiUrl, m1Payload).then((res) => {
          if (res.ok && res.batchId != null) {
            setInventory((prev) => {
              const updated = prev.map((item) =>
                item.id === newBatch.id ? { ...item, member1BatchId: res.batchId } : item
              );
              void refreshMember2Analytics(updated, wasteLogs);
              return updated;
            });
            eventBus.emit({
              stage: 'Python',
              type: 'validation_ok',
              summary: `Saved "${input.name}" to SQLite as batch_id #${res.batchId}`,
              payload: { batch_id: res.batchId, ...m1Payload },
            });
          } else if (!res.ok) {
            eventBus.emit({
              stage: 'Python',
              type: 'validation_error',
              summary: `Member 1 API offline/rejected POST: ${res.message}`,
              payload: m1Payload,
            });
          }
        });
        if (config.mode === 'live') {
          void postBatchToNodeRed(config.nodeRedHttpUrl, m1Payload);
        }
      }

      return { ok: true, batch: newBatch };
    },
    [config.ambientTempC, config.mode, config.nodeRedHttpUrl, config.pythonApiUrl, isLiveDb, refreshMember2Analytics, wasteLogs]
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
      const target = inventory.find((item) => item.id === id);
      const nextInventory = inventory.map((item) =>
        item.id === id
          ? {
              ...item,
              ...input,
              scoring,
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      setInventory(nextInventory);

      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `Re-scored "${input.name}" → ${scoring.riskScore}/100 (${scoring.actionLabel})`,
        payload: { id, riskScore: scoring.riskScore, action: scoring.action },
      });

      if (isLiveDb && target?.member1BatchId != null) {
        const patchPayload = toMember1Payload(input, config.ambientTempC, target.status);
        void updateMember1Batch(config.pythonApiUrl, target.member1BatchId, patchPayload).then((res) => {
          if (res.ok) {
            eventBus.emit({
              stage: 'Python',
              type: 'validation_ok',
              summary: `Updated batch_id #${target.member1BatchId} ("${input.name}") in SQLite`,
              payload: patchPayload,
            });
            void refreshMember2Analytics(nextInventory, wasteLogs);
          } else {
            eventBus.emit({
              stage: 'Python',
              type: 'validation_error',
              summary: `Failed to update batch_id #${target.member1BatchId} in SQLite: ${res.message}`,
              payload: patchPayload,
            });
          }
        });
      }

      return { ok: true };
    },
    [config.ambientTempC, config.pythonApiUrl, inventory, isLiveDb, refreshMember2Analytics, wasteLogs]
  );

  const deleteBatch = useCallback(
    (id) => {
      const target = inventory.find((item) => item.id === id);
      const nextInventory = inventory.filter((item) => item.id !== id);
      setInventory(nextInventory);

      if (target) {
        eventBus.emit({
          stage: 'Dashboard',
          type: 'alert_resolved',
          summary: `Removed ${target.batchCode} (${target.name}) from inventory`,
        });
        if (isLiveDb && target.member1BatchId != null) {
          void deleteMember1Batch(config.pythonApiUrl, target.member1BatchId).then((res) => {
            if (res.ok) {
              eventBus.emit({
                stage: 'Python',
                type: 'validation_ok',
                summary: `Deleted batch_id #${target.member1BatchId} from SQLite`,
                payload: { batch_id: target.member1BatchId },
              });
              void refreshMember2Analytics(nextInventory, wasteLogs);
            } else {
              eventBus.emit({
                stage: 'Python',
                type: 'validation_error',
                summary: `Failed to delete batch_id #${target.member1BatchId} from SQLite: ${res.message}`,
                payload: { batch_id: target.member1BatchId },
              });
            }
          });
        }
      }
    },
    [config.pythonApiUrl, inventory, isLiveDb, refreshMember2Analytics, wasteLogs]
  );

  const resolveBatch = useCallback(
    (id, outcome, reason, notes) => {
      const target = inventory.find((item) => item.id === id);
      if (!target) return;

      const statusMap = {
        Consumed: FoodStatus.Consumed,
        Donated: FoodStatus.Donated,
        Discarded: FoodStatus.Discarded,
      };

      const nextInventory = inventory.map((item) =>
        item.id === id
          ? { ...item, status: statusMap[outcome], updatedAt: new Date().toISOString() }
          : item
      );
      setInventory(nextInventory);

      const entry = {
        id: target.member1BatchId != null
          ? `m1-log-${target.member1BatchId}`
          : `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        batchId: target.id,
        member1BatchId: target.member1BatchId,
        itemName: target.name,
        category: target.category,
        outcome,
        quantity: target.quantity,
        unit: target.unit,
        estimatedValue: target.estimatedValue,
        reason: outcome === 'Discarded' ? reason ?? WasteReason.Expired : undefined,
        recordedAt: new Date().toISOString(),
        notes,
        source: target.member1BatchId != null ? 'api' : 'manual',
      };

      const nextWasteLogs = [
        entry,
        ...wasteLogs.filter((w) => w.id !== entry.id),
      ];
      setWasteLogs(nextWasteLogs);

      if (isLiveDb && target.member1BatchId != null) {
        const apiStatus = outcome === 'Discarded' ? 'Discarded' : 'Consumed';
        void updateMember1Batch(config.pythonApiUrl, target.member1BatchId, { status: apiStatus }).then(
          (res) => {
            if (res.ok) {
              eventBus.emit({
                stage: 'Python',
                type: 'validation_ok',
                summary: `Updated batch_id #${target.member1BatchId} status → ${apiStatus} in SQLite`,
                payload: { batch_id: target.member1BatchId, status: apiStatus },
              });
              void refreshMember2Analytics(nextInventory, nextWasteLogs);
            } else {
              eventBus.emit({
                stage: 'Python',
                type: 'validation_error',
                summary: `Failed to update batch_id #${target.member1BatchId} status: ${res.message}`,
                payload: { batch_id: target.member1BatchId, status: apiStatus },
              });
            }
          }
        );
      }

      eventBus.emit({
        stage: 'Dashboard',
        type: 'waste_recorded',
        summary: `Marked ${target.name} as ${outcome}${entry.reason ? ` (${entry.reason})` : ''}`,
        payload: { batchCode: target.batchCode, outcome, value: target.estimatedValue },
      });
    },
    [config.pythonApiUrl, inventory, isLiveDb, refreshMember2Analytics, wasteLogs]
  );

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
    if (isLiveDb) {
      return {
        ok: false,
        blocked: true,
        message: 'Simulated batches are disabled in live mode.',
      };
    }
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
  }, [addBatch, isLiveDb]);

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

  const updateConfig = useCallback(
    (patch) => {
      if (patch.mode === 'live' && config.mode !== 'live') {
        // Strictly clear all demo/local records when entering a live session
        liveAutoSyncedRef.current = false;
        setInventory((prev) => prev.filter((item) => !isDemoInventoryItem(item) && item.member1BatchId != null));
        setWasteLogs((prev) => prev.filter((log) => !isDemoWasteLog(log) && log.source === 'api'));
        setAcknowledgedAlertIds([]);
        setLiveAnalytics(null);
        setLiveRecommendations([]);
        setDataSource('live');
        eventBus.emit({
          stage: 'Dashboard',
          type: 'bridge_status',
          summary: 'Entered live session — cleared demo data and waiting for live backend sync',
        });
      } else if (patch.mode === 'simulator' && config.mode === 'live') {
        liveAutoSyncedRef.current = false;
        setDataSource('demo');
        setLiveAnalytics(null);
        setLiveRecommendations([]);
        setInventory(createSeedInventory(patch.ambientTempC ?? config.ambientTempC));
        setWasteLogs(createSeedWasteLogs());
        setAcknowledgedAlertIds([]);
        eventBus.emit({
          stage: 'Dashboard',
          type: 'scheduled_check',
          summary: 'Switched back to Demo Pipeline — demo dataset loaded',
        });
      }
      setConfig((prev) => ({ ...prev, ...patch }));
    },
    [config.ambientTempC, config.mode]
  );

  const resetDemoData = useCallback(() => {
    if (config.mode === 'live') return;
    const fresh = createSeedInventory(config.ambientTempC);
    setInventory(fresh);
    setWasteLogs(createSeedWasteLogs());
    setAcknowledgedAlertIds([]);
    setDataSource('demo');
    setLiveAnalytics(null);
    setLiveRecommendations([]);
    setLastCheckAt(new Date().toISOString());
    eventBus.emit({
      stage: 'Dashboard',
      type: 'scheduled_check',
      summary: 'Demo inventory and waste history restored to defaults',
    });
  }, [config.ambientTempC, config.mode]);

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
    liveAutoSyncedRef.current = true;
    setBridgeState('connecting');
    setBridgeMessage(`Syncing with Member 1 (${config.pythonApiUrl})...`);

    const m1Res = await fetchMember1Batches(config.pythonApiUrl);
    if (!m1Res.ok) {
      // Never show demo data when a live sync fails
      if (isLiveDb) {
        setInventory([]);
        setWasteLogs([]);
        setLiveAnalytics(null);
        setLiveRecommendations([]);
      }
      setBridgeState('error');
      setBridgeMessage(`Member 1 unreachable: ${m1Res.message}`);
      eventBus.emit({
        stage: 'Python',
        type: 'validation_error',
        summary: `GET /batches failed: ${m1Res.message}`,
        payload: { url: config.pythonApiUrl },
      });
      return { ok: false, message: m1Res.message };
    }

    const syncedItems = m1Res.data.map((row) => fromMember1Batch(row, config.ambientTempC));
    const liveWasteLogs = buildWasteLogsFromMember1(syncedItems);
    setDataSource('live');
    setWasteLogs(liveWasteLogs);

    eventBus.emit({
      stage: 'Python',
      type: 'batch_received',
      summary: `Fetched ${syncedItems.length} batch${syncedItems.length === 1 ? '' : 'es'} from Member 1 Flask SQLite (${liveWasteLogs.length} resolved waste/consumed)`,
      payload: m1Res.data,
    });

    const m2Payload = toMember2Payload(syncedItems, liveWasteLogs, config.ambientTempC, 5);
    const [m2Res, m2SummaryRes, m2RecsRes] = await Promise.all([
      scoreWithMember2(config.analyticsApiUrl, m2Payload),
      fetchMember2Summary(config.analyticsApiUrl, m2Payload),
      fetchMember2Recommendations(config.analyticsApiUrl, m2Payload),
    ]);

    if (m2RecsRes.ok && Array.isArray(m2RecsRes.data?.use_first)) {
      setLiveRecommendations(m2RecsRes.data.use_first);
      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `Member 2 /api/recommendations returned top ${m2RecsRes.data.use_first.length} use-first item(s)`,
        payload: m2RecsRes.data,
      });
    } else {
      setLiveRecommendations([]);
    }

    if (m2SummaryRes.ok && m2SummaryRes.data?.summary) {
      setLiveAnalytics({
        today: m2SummaryRes.data.today,
        summary: m2SummaryRes.data.summary,
        discarded_by_category: m2SummaryRes.data.discarded_by_category || {},
        fetchedAt: new Date().toISOString(),
      });
      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `Member 2 /api/analytics/summary returned waste rate ${m2SummaryRes.data.summary.waste_rate_pct}%`,
        payload: m2SummaryRes.data,
      });
    } else {
      setLiveAnalytics(null);
    }

    if (m2Res.ok && Array.isArray(m2Res.data?.recommendations)) {
      const recMap = new Map(
        m2Res.data.recommendations.map((rec) => [Number(rec.batch_id ?? rec.id), rec])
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
          hoursToExpiry: hours,
          scoring: {
            ...item.scoring,
            daysRemaining,
            hoursToExpiry: hours,
            rawPriorityScore: rawScore,
            riskScore: Math.max(0, Math.min(100, Math.round(rawScore))),
            disposition: rec.disposition,
            action,
            actionLabel: formatActionLabel(action),
            rationale: `Scored by Member 2 C++ engine (${rawScore.toFixed(1)}) → ${rec.disposition}.`,
          },
        };
      });

      setInventory(scoredItems);
      setLastCheckAt(new Date().toISOString());
      setBridgeState('connected');
      setBridgeMessage(
        `Synced ${scoredItems.length} batches (${liveWasteLogs.length} resolved) via Member 1 + Member 2 C++ API`
      );
      eventBus.emit({
        stage: 'C++',
        type: 'scored',
        summary: `Member 2 scored ${m2Res.data.recommendations.length} active batch(es) via /api/expiry/score`,
        payload: m2Res.data,
      });
      return {
        ok: true,
        count: scoredItems.length,
        wasteCount: liveWasteLogs.length,
        scored: true,
        analyticsSynced: m2SummaryRes.ok,
      };
    }

    // Member 2 unreachable/CORS — still display Member 1 data scored by JS mirror
    setInventory(syncedItems);
    setLastCheckAt(new Date().toISOString());
    setBridgeState('connected');
    setBridgeMessage(
      `Loaded ${syncedItems.length} batches (${liveWasteLogs.length} resolved) from Member 1 (Member 2 offline — using JS mirror)`
    );
    eventBus.emit({
      stage: 'C++',
      type: 'validation_error',
      summary: `Member 2 /api/expiry/score unreachable (${m2Res.message}); used local OOP mirror`,
      payload: { url: `${config.analyticsApiUrl}/api/expiry/score` },
    });
    return {
      ok: true,
      count: syncedItems.length,
      wasteCount: liveWasteLogs.length,
      scored: false,
      analyticsSynced: false,
    };
  }, [config.ambientTempC, config.analyticsApiUrl, config.pythonApiUrl, isLiveDb]);

  // Auto-sync real backend data whenever entering or booting into a live session
  useEffect(() => {
    if (!isLiveDb) {
      liveAutoSyncedRef.current = false;
      return;
    }
    if (liveAutoSyncedRef.current) return;
    liveAutoSyncedRef.current = true;
    void syncWithLiveApis();
  }, [isLiveDb, syncWithLiveApis]);

  return {
    inventory,
    activeItems,
    wasteLogs,
    alerts,
    unreadAlertCount,
    events,
    config,
    dataSource,
    isLiveSession: isLiveDb,
    liveAnalytics,
    liveRecommendations,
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