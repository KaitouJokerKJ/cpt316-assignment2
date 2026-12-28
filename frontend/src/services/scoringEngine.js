import {
  FoodCategory,
  FoodStatus,
  RecommendedAction,
  StorageZone,
} from '../types/freshtrack.js';

/**
 * ============================================================================
 * MEMBER 1 MIRROR — Procedural / Functional stateless helpers (Python Flask)
 * Matches api.py & app.py SQLite table: food_batches
 * Columns: batch_id, item_name, category, weight_kg, hours_to_expiry,
 *          ambient_temp_c, status ("Available" | "Consumed" | "Discarded")
 * ============================================================================
 */

export function toDateInputString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysFromToday(offsetDays) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return toDateInputString(date);
}

export function computeDaysRemaining(expiryDateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = expiryDateStr.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const expiry = new Date(y, m - 1, d);
  expiry.setHours(0, 0, 0, 0);
  const diffMs = expiry.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function computeHoursToExpiry(expiryDateStr, fallbackHours) {
  if (typeof fallbackHours === 'number' && Number.isFinite(fallbackHours)) {
    return fallbackHours;
  }
  return computeDaysRemaining(expiryDateStr) * 24;
}

export function validateBatchInput(input) {
  const errors = {};

  if (!input.name || input.name.trim().length < 2) {
    errors.name = 'Item name must be at least 2 characters.';
  }
  if (!input.category) {
    errors.category = 'Select a food category.';
  }
  if (!input.storageZone) {
    errors.storageZone = 'Select a storage zone.';
  }
  if (typeof input.quantity !== 'number' || Number.isNaN(input.quantity) || input.quantity <= 0) {
    errors.quantity = 'Quantity must be greater than zero.';
  }
  if (!input.unit || input.unit.trim().length === 0) {
    errors.unit = 'Specify a unit (e.g., pcs, kg, L).';
  }
  if (!input.purchaseDate) {
    errors.purchaseDate = 'Enter purchase date.';
  }
  if (!input.expiryDate) {
    errors.expiryDate = 'Enter expiry date.';
  }
  if (input.purchaseDate && input.expiryDate && input.expiryDate < input.purchaseDate) {
    errors.expiryDate = 'Expiry date cannot precede purchase date.';
  }
  if (
    typeof input.estimatedValue !== 'number' ||
    Number.isNaN(input.estimatedValue) ||
    input.estimatedValue < 0
  ) {
    errors.estimatedValue = 'Estimated value cannot be negative.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatActionLabel(action) {
  switch (action) {
    case RecommendedAction.Discard:
      return 'Discard';
    case RecommendedAction.Donate:
      return 'Donate';
    case RecommendedAction.Markdown:
      return 'Markdown';
    case RecommendedAction.UseFirst:
      return 'Use First';
    case RecommendedAction.Safe:
    default:
      return 'Safe';
  }
}

/** Map UI category labels to Member 1/2 canonical category names */
export function toBackendCategory(category) {
  switch (category) {
    case FoodCategory.MeatSeafood:
      return 'ChilledMeat';
    case FoodCategory.Produce:
      return 'FreshProduce';
    case FoodCategory.Dairy:
      return 'Dairy';
    case FoodCategory.Bakery:
      return 'Bakery';
    case FoodCategory.Beverages:
      return 'Beverages';
    case FoodCategory.Pantry:
    default:
      return 'Pantry';
  }
}

/** Map Member 1/2 category names back to UI FoodCategory values */
export function fromBackendCategory(rawCategory = '') {
  const norm = String(rawCategory).toLowerCase().replace(/[\s_-]/g, '');
  if (norm === 'chilledmeat' || norm === 'meat' || norm === 'seafood') {
    return FoodCategory.MeatSeafood;
  }
  if (norm === 'freshproduce' || norm === 'produce') {
    return FoodCategory.Produce;
  }
  if (norm === 'dairy') return FoodCategory.Dairy;
  if (norm === 'bakery') return FoodCategory.Bakery;
  if (norm === 'beverages' || norm === 'beverage') return FoodCategory.Beverages;
  return FoodCategory.Pantry;
}

/** Convert UI quantity + unit into weight_kg (approximate for pcs/g/ml) */
function toWeightKg(quantity, unit) {
  const u = String(unit || '').toLowerCase().trim();
  if (u === 'g' || u === 'ml') return Math.max(0.01, Number((quantity / 1000).toFixed(3)));
  return Math.max(0.01, Number(quantity));
}

/** Build exact Member 1 POST/PATCH payload for Flask /batches */
export function toMember1Payload(input, ambientTempC = 4, uiStatus = FoodStatus.Active) {
  let status = 'Available';
  if (uiStatus === FoodStatus.Consumed || uiStatus === FoodStatus.Donated) {
    status = 'Consumed';
  } else if (uiStatus === FoodStatus.Discarded) {
    status = 'Discarded';
  }

  return {
    item_name: input.name.trim(),
    category: input.backendCategory || toBackendCategory(input.category),
    weight_kg: toWeightKg(input.quantity, input.unit),
    hours_to_expiry: Number(computeHoursToExpiry(input.expiryDate, input.hoursToExpiry).toFixed(1)),
    ambient_temp_c: Number(ambientTempC),
    status,
  };
}

/** Convert a Member 1 SQLite batch row into FreshTrack UI inventory shape */
export function fromMember1Batch(row, fallbackTempC = 4) {
  const hours = Number(row.hours_to_expiry ?? 0);
  const daysOffset = Math.floor(hours / 24);
  const category = fromBackendCategory(row.category);
  const tempC = typeof row.ambient_temp_c === 'number' ? row.ambient_temp_c : fallbackTempC;
  const rawStatus = String(row.status || 'Available');
  const status =
    rawStatus === 'Consumed'
      ? FoodStatus.Consumed
      : rawStatus === 'Discarded'
      ? FoodStatus.Discarded
      : FoodStatus.Active;

  const weightKg = Number(row.weight_kg ?? 1);
  const expiryDate = addDaysFromToday(daysOffset);
  const nowIso = new Date().toISOString();

  const batch = {
    id: `m1-${row.batch_id}`,
    member1BatchId: Number(row.batch_id),
    batchCode: `M1-${String(row.batch_id).padStart(3, '0')}`,
    name: String(row.item_name || 'Unnamed Batch'),
    category,
    backendCategory: row.category ? String(row.category) : toBackendCategory(category),
    storageZone:
      category === FoodCategory.Pantry
        ? StorageZone.Pantry
        : category === FoodCategory.Bakery
        ? StorageZone.Counter
        : StorageZone.Chiller,
    quantity: weightKg,
    unit: 'kg',
    purchaseDate: addDaysFromToday(0),
    expiryDate,
    hoursToExpiry: hours,
    ambientTempC: tempC,
    estimatedValue: Number((weightKg * 12).toFixed(2)),
    notes: `Synced from Member 1 Flask API (batch_id #${row.batch_id})`,
    status,
    createdAt: nowIso,
    updatedAt: nowIso,
    source: 'api',
  };

  return {
    ...batch,
    scoring: scoreFoodBatch(batch, tempC),
  };
}

/** Convert Member 1 Consumed/Discarded database rows into WasteTracker entries */
export function buildWasteLogsFromMember1(items) {
  return items
    .filter((item) => item.status === FoodStatus.Consumed || item.status === FoodStatus.Discarded)
    .map((item) => ({
      id: `m1-log-${item.member1BatchId ?? item.id}`,
      batchId: item.id,
      member1BatchId: item.member1BatchId,
      itemName: item.name,
      category: item.category,
      outcome: item.status === FoodStatus.Discarded ? 'Discarded' : 'Consumed',
      quantity: item.quantity,
      unit: item.unit,
      estimatedValue: item.estimatedValue,
      reason: item.status === FoodStatus.Discarded ? 'Expired' : undefined,
      recordedAt: item.updatedAt || item.createdAt || new Date().toISOString(),
      notes: `Synced from Member 1 SQLite (batch_id #${item.member1BatchId ?? '—'})`,
      source: 'api',
    }));
}

/**
 * Translate FreshTrack inventory + waste events into Member 2 /api/expiry/score
 * and /api/analytics/summary request payload (mirrors Member 3's Node-RED node).
 * Uses local calendar date (YYYY-MM-DD) so UTC+8 timezones never shift days_left.
 */
export function toMember2Payload(items, wasteLogs = [], defaultTempC = 4, topN = 5) {
  const now = new Date();
  const today = toDateInputString(now);

  const normalizeCatKey = (raw) => String(raw || '').toLowerCase().replace(/[\s_-]/g, '');
  const discardedCountByCat = new Map();
  for (const w of wasteLogs) {
    if (w.outcome !== 'Discarded') continue;
    const key = normalizeCatKey(w.backendCategory || toBackendCategory(w.category));
    discardedCountByCat.set(key, Math.min(5, (discardedCountByCat.get(key) || 0) + 1));
  }

  const mappedItems = items
    .filter((item) => item.status === FoodStatus.Active)
    .map((item, idx) => {
      const hours = Number(computeHoursToExpiry(item.expiryDate, item.hoursToExpiry).toFixed(1));
      const daysOffset = Math.floor(hours / 24);
      const expiryDate = item.expiryDate
        ? item.expiryDate
        : addDaysFromToday(daysOffset);
      const numericId = item.member1BatchId ?? idx + 1;
      const backendCat = item.backendCategory || toBackendCategory(item.category);
      const discardedCount = discardedCountByCat.get(normalizeCatKey(backendCat)) || 0;

      return {
        id: numericId,
        batch_id: numericId,
        name: item.name,
        item_name: item.name,
        category: backendCat,
        quantity: toWeightKg(item.quantity, item.unit),
        weight_kg: toWeightKg(item.quantity, item.unit),
        hours_to_expiry: hours,
        ambient_temp_c: typeof item.ambientTempC === 'number' ? item.ambientTempC : defaultTempC,
        expiry_date: expiryDate,
        status: 'available',
        discarded_count: discardedCount,
      };
    });

  const mappedEvents = wasteLogs
    .filter((w) => w.outcome === 'Consumed' || w.outcome === 'Discarded')
    .map((w) => ({
      category: toBackendCategory(w.category).toLowerCase(),
      status: w.outcome.toLowerCase(),
      quantity: toWeightKg(w.quantity, w.unit),
    }));

  return {
    today,
    ambient_temp_c: defaultTempC,
    items: mappedItems,
    events: mappedEvents,
    top_n: topN,
  };
}

/** Map Member 2 disposition string into UI RecommendedAction enum */
export function mapDispositionToAction(disposition, hoursToExpiry, daysRemaining) {
  const d = String(disposition || '').toUpperCase();
  if (d === 'DISCARD') return RecommendedAction.Discard;
  if (d === 'MARKDOWN') return RecommendedAction.Markdown;
  if (d === 'DONATE') {
    // Long-shelf items (>7 days) stay Safe in dashboard priority view
    if (hoursToExpiry > 168 && daysRemaining > 7) return RecommendedAction.Safe;
    return RecommendedAction.Donate;
  }
  return RecommendedAction.Safe;
}

/**
 * ============================================================================
 * MEMBER 2 MIRROR — OOP Polymorphic Risk Scoring Engine (cpp/engine.cpp)
 * Exact mirror of FoodBatch, ChilledMeat, Dairy, FreshProduce, GenericBatch
 * sigmoid formula and thresholds.
 * ============================================================================
 */

class ScorableFoodBatch {
  constructor(name, category, daysRemaining, hoursToExpiry, storageZone, ambientTempC, discardedCount = 0) {
    this.name = name;
    this.category = category;
    this.daysRemaining = daysRemaining;
    this.hoursToExpiry = hoursToExpiry;
    this.storageZone = storageZone;
    this.ambientTempC = ambientTempC;
    this.discardedCount = discardedCount;
  }

  get className() {
    return 'FoodBatch';
  }

  baseUrgency() {
    const daysEq = this.hoursToExpiry / 24.0;
    return 100.0 / (1.0 + Math.exp(daysEq / 2.0));
  }

  wasteBoost() {
    const c = Math.min(this.discardedCount, 5);
    return 1.0 + 0.15 * c;
  }

  tempPenalty(safeTemp, rate) {
    if (this.storageZone === StorageZone.Freezer) return 1.0;
    const diff = this.ambientTempC - safeTemp;
    return diff > 0 ? 1.0 + rate * diff : 1.0;
  }

  calculateRawScore() {
    const base = this.baseUrgency();
    const mult = this.tempPenalty(4.0, 0.05);
    return Math.round(base * 1.0 * mult * this.wasteBoost() * 100) / 100;
  }

  recommendedAction() {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0) return 'DISCARD';
    if (this.hoursToExpiry <= 48) return 'MARKDOWN';
    return 'DONATE';
  }

  evaluate() {
    const rawPriorityScore = this.calculateRawScore();
    const riskScore = Math.max(0, Math.min(100, Math.round(rawPriorityScore)));
    const disposition = this.recommendedAction();
    const action = mapDispositionToAction(disposition, this.hoursToExpiry, this.daysRemaining);
    const tempPenalty = Math.max(0, Math.round((this.tempFactor - 1) * 100));

    return {
      daysRemaining: this.daysRemaining,
      hoursToExpiry: this.hoursToExpiry,
      baseExpiryScore: Math.round(this.baseUrgency()),
      perishabilityFactor: this.multiplier,
      tempPenalty,
      riskScore,
      rawPriorityScore,
      disposition,
      action,
      actionLabel: formatActionLabel(action),
      rationale: this.buildRationale(rawPriorityScore, disposition),
      engineClass: this.className,
    };
  }
}

class ChilledMeatBatch extends ScorableFoodBatch {
  get className() {
    return 'ChilledMeat';
  }
  get multiplier() {
    return 1.45;
  }
  get tempFactor() {
    return this.tempPenalty(3.0, 0.14);
  }
  calculateRawScore() {
    return Math.round(this.baseUrgency() * 1.45 * this.tempFactor * this.wasteBoost() * 100) / 100;
  }
  recommendedAction() {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0 || this.ambientTempC > 10.0) return 'DISCARD';
    if (this.hoursToExpiry <= 36 || this.ambientTempC > 6.0) return 'MARKDOWN';
    return 'DONATE';
  }
  buildRationale(raw, disposition) {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0) return 'Expired protein batch — DISCARD immediately.';
    if (this.ambientTempC > 10) return `Unsafe temp (${this.ambientTempC.toFixed(1)}°C > 10°C) triggered DISCARD.`;
    return `ChilledMeat OOP score ${raw.toFixed(1)} (${this.hoursToExpiry}h left, ${this.ambientTempC.toFixed(1)}°C) → ${disposition}.`;
  }
}

class DairyBatch extends ScorableFoodBatch {
  get className() {
    return 'Dairy';
  }
  get multiplier() {
    return 1.35;
  }
  get tempFactor() {
    return this.tempPenalty(4.0, 0.09);
  }
  calculateRawScore() {
    return Math.round(this.baseUrgency() * 1.35 * this.tempFactor * this.wasteBoost() * 100) / 100;
  }
  recommendedAction() {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0 || this.ambientTempC > 12.0) return 'DISCARD';
    if (this.hoursToExpiry <= 48 || this.ambientTempC > 7.0) return 'MARKDOWN';
    return 'DONATE';
  }
  buildRationale(raw, disposition) {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0) return 'Expired dairy batch — DISCARD to prevent spoilage.';
    if (this.ambientTempC > 12) return `Unsafe temp (${this.ambientTempC.toFixed(1)}°C > 12°C) triggered DISCARD.`;
    return `Dairy OOP score ${raw.toFixed(1)} (${this.hoursToExpiry}h left, ${this.ambientTempC.toFixed(1)}°C) → ${disposition}.`;
  }
}

class FreshProduceBatch extends ScorableFoodBatch {
  get className() {
    return 'FreshProduce';
  }
  get multiplier() {
    return 1.25;
  }
  get tempFactor() {
    return this.tempPenalty(7.0, 0.04);
  }
  calculateRawScore() {
    return Math.round(this.baseUrgency() * 1.25 * this.tempFactor * this.wasteBoost() * 100) / 100;
  }
  recommendedAction() {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0) return 'DISCARD';
    if (this.hoursToExpiry <= 72) return 'MARKDOWN';
    return 'DONATE';
  }
  buildRationale(raw, disposition) {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0) return 'Produce exceeded shelf life — compost or DISCARD.';
    return `FreshProduce OOP score ${raw.toFixed(1)} (${this.hoursToExpiry}h left, ${this.ambientTempC.toFixed(1)}°C) → ${disposition}.`;
  }
}

class GenericFoodBatch extends ScorableFoodBatch {
  get className() {
    return 'GenericBatch';
  }
  get multiplier() {
    const norm = String(this.category || '').toLowerCase().replace(/[\s_-]/g, '');
    if (norm === 'seafood') return 1.35;
    if (norm === 'bakery') return 1.25;
    if (norm === 'leftovers') return 1.4;
    return 1.0;
  }
  get tempFactor() {
    return this.tempPenalty(4.0, 0.05);
  }
  calculateRawScore() {
    return Math.round(this.baseUrgency() * this.multiplier * this.tempFactor * this.wasteBoost() * 100) / 100;
  }
  buildRationale(raw, disposition) {
    if (this.hoursToExpiry <= 0 || this.daysRemaining < 0) return 'Past expiry date — remove from active inventory.';
    return `GenericBatch (${this.multiplier.toFixed(2)}x) score ${raw.toFixed(1)} → ${disposition}.`;
  }
}

export function scoreFoodBatch(input, ambientTempC) {
  const daysRemaining = computeDaysRemaining(input.expiryDate);
  const hoursToExpiry = computeHoursToExpiry(input.expiryDate, input.hoursToExpiry);
  const effectiveTemp = typeof input.ambientTempC === 'number' ? input.ambientTempC : ambientTempC;
  const discardedCount = Number(input.discardedCount ?? 0);

  let evaluator;
  switch (input.category) {
    case FoodCategory.MeatSeafood:
      evaluator = new ChilledMeatBatch(input.name, input.category, daysRemaining, hoursToExpiry, input.storageZone, effectiveTemp, discardedCount);
      break;
    case FoodCategory.Dairy:
      evaluator = new DairyBatch(input.name, input.category, daysRemaining, hoursToExpiry, input.storageZone, effectiveTemp, discardedCount);
      break;
    case FoodCategory.Produce:
      evaluator = new FreshProduceBatch(input.name, input.category, daysRemaining, hoursToExpiry, input.storageZone, effectiveTemp, discardedCount);
      break;
    default:
      evaluator = new GenericFoodBatch(input.name, input.category, daysRemaining, hoursToExpiry, input.storageZone, effectiveTemp, discardedCount);
      break;
  }

  return evaluator.evaluate();
}

export function getDaysRemainingLabel(days) {
  if (days < -1) return `${Math.abs(days)}d overdue`;
  if (days === -1) return '1d overdue';
  if (days === 0) return 'Today';
  if (days === 1) return '1d left';
  return `${days}d left`;
}

export function generateBatchCode(category) {
  const prefixMap = {
    [FoodCategory.Dairy]: 'DAI',
    [FoodCategory.Produce]: 'PRO',
    [FoodCategory.MeatSeafood]: 'MTS',
    [FoodCategory.Bakery]: 'BKY',
    [FoodCategory.Pantry]: 'PAN',
    [FoodCategory.Beverages]: 'BEV',
  };
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefixMap[category]}-${rand}`;
}