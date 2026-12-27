import {
  FoodCategory,
  FoodStatus,
  StorageZone,
  WasteReason,
} from '../types/freshtrack.js';
import { addDaysFromToday, scoreFoodBatch } from './scoringEngine.js';

export const DEFAULT_CONFIG = {
  mode: 'simulator',
  nodeRedWsUrl: 'ws://127.0.0.1:1880/ws/freshtrack',
  nodeRedHttpUrl: 'http://127.0.0.1:1880/api/batches',
  pythonApiUrl: 'http://127.0.0.1:5000/batches',
  analyticsApiUrl: 'http://127.0.0.1:8081',
  ambientTempC: 4,
  autoCheckEnabled: true,
  autoCheckIntervalSec: 30,
  currency: 'RM',
};

function makeSeedBatch(
  id,
  batchCode,
  name,
  category,
  storageZone,
  quantity,
  unit,
  purchasedOffset,
  expiryOffset,
  estimatedValue,
  source,
  ambientTempC,
  notes
) {
  const purchaseDate = addDaysFromToday(purchasedOffset);
  const expiryDate = addDaysFromToday(expiryOffset);
  const nowIso = new Date(Date.now() - Math.abs(purchasedOffset) * 3600_000 * 6).toISOString();

  return {
    id,
    batchCode,
    name,
    category,
    storageZone,
    quantity,
    unit,
    purchaseDate,
    expiryDate,
    estimatedValue,
    notes,
    status: FoodStatus.Active,
    createdAt: nowIso,
    updatedAt: nowIso,
    source,
    scoring: scoreFoodBatch({ name, category, storageZone, expiryDate }, ambientTempC),
  };
}

export function createSeedInventory(ambientTempC = 4) {
  return [
    makeSeedBatch('seed-1', 'DAI-104', 'Fresh Full-Cream Milk', FoodCategory.Dairy, StorageZone.Chiller, 2, 'L', -6, -1, 15.8, 'nodered', ambientTempC, 'Opened carton in door shelf'),
    makeSeedBatch('seed-2', 'MTS-219', 'Chicken Breast Fillet', FoodCategory.MeatSeafood, StorageZone.Chiller, 0.8, 'kg', -3, 1, 16.5, 'api', ambientTempC, 'Use for evening meal prep'),
    makeSeedBatch('seed-3', 'PRO-302', 'Baby Spinach Pack', FoodCategory.Produce, StorageZone.Chiller, 250, 'g', -4, 2, 7.9, 'manual', ambientTempC, 'Crisper drawer left'),
    makeSeedBatch('seed-4', 'BKY-118', 'Wholemeal Loaf', FoodCategory.Bakery, StorageZone.Counter, 1, 'loaf', -3, 1, 5.4, 'nodered', ambientTempC, 'Sealed clip on pantry counter'),
    makeSeedBatch('seed-5', 'DAI-207', 'Greek Yogurt Tub', FoodCategory.Dairy, StorageZone.Chiller, 500, 'g', -5, 3, 13.2, 'api', ambientTempC),
    makeSeedBatch('seed-6', 'PRO-411', 'Cherry Tomatoes', FoodCategory.Produce, StorageZone.Chiller, 400, 'g', -2, 5, 8.5, 'manual', ambientTempC),
    makeSeedBatch('seed-7', 'MTS-305', 'Atlantic Salmon Portions', FoodCategory.MeatSeafood, StorageZone.Chiller, 2, 'pcs', -1, 2, 28.9, 'nodered', ambientTempC, 'Vacuum packed'),
    makeSeedBatch('seed-8', 'BEV-109', 'Cold-Pressed Orange Juice', FoodCategory.Beverages, StorageZone.Chiller, 1, 'L', -4, 4, 11.5, 'manual', ambientTempC),
    makeSeedBatch('seed-9', 'PAN-502', 'Rolled Oats Canister', FoodCategory.Pantry, StorageZone.Pantry, 1, 'kg', -20, 120, 12.4, 'api', ambientTempC),
    makeSeedBatch('seed-10', 'PAN-614', 'Jasmine Rice Bag', FoodCategory.Pantry, StorageZone.Pantry, 5, 'kg', -18, 210, 24.9, 'manual', ambientTempC),
    makeSeedBatch('seed-11', 'PRO-518', 'Avocados (Ripe)', FoodCategory.Produce, StorageZone.Counter, 3, 'pcs', -3, 0, 11.7, 'nodered', ambientTempC, 'Softening fast'),
    makeSeedBatch('seed-12', 'BKY-241', 'Croissant Box', FoodCategory.Bakery, StorageZone.Counter, 4, 'pcs', -2, 2, 14.0, 'api', ambientTempC, 'Surplus from weekend brunch'),
    makeSeedBatch('seed-13', 'BEV-208', 'Oat Milk Barista', FoodCategory.Beverages, StorageZone.Pantry, 2, 'L', -10, 45, 21.6, 'manual', ambientTempC),
    makeSeedBatch('seed-14', 'MTS-401', 'Frozen Edamame Beans', FoodCategory.Produce, StorageZone.Freezer, 500, 'g', -12, 90, 9.8, 'api', ambientTempC),
  ];
}

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

export function createSeedWasteLogs() {
  return [
    { id: 'wl-1', itemName: 'Mixed Salad Greens', category: FoodCategory.Produce, outcome: 'Discarded', quantity: 180, unit: 'g', estimatedValue: 6.5, reason: WasteReason.Spoiled, recordedAt: isoDaysAgo(1), notes: 'Wilted at bottom of crisper' },
    { id: 'wl-2', itemName: 'Fresh Tofu Block', category: FoodCategory.Produce, outcome: 'Consumed', quantity: 300, unit: 'g', estimatedValue: 3.8, recordedAt: isoDaysAgo(1) },
    { id: 'wl-3', itemName: 'Sourdough Baguette', category: FoodCategory.Bakery, outcome: 'Donated', quantity: 2, unit: 'pcs', estimatedValue: 11.0, recordedAt: isoDaysAgo(2), notes: 'Shared with neighbor pantry' },
    { id: 'wl-4', itemName: 'Cottage Cheese Cup', category: FoodCategory.Dairy, outcome: 'Discarded', quantity: 250, unit: 'g', estimatedValue: 9.2, reason: WasteReason.Expired, recordedAt: isoDaysAgo(3) },
    { id: 'wl-5', itemName: 'Prawn Pack', category: FoodCategory.MeatSeafood, outcome: 'Consumed', quantity: 450, unit: 'g', estimatedValue: 22.0, recordedAt: isoDaysAgo(3) },
    { id: 'wl-6', itemName: 'Fresh Coriander Bunch', category: FoodCategory.Produce, outcome: 'Discarded', quantity: 1, unit: 'bunch', estimatedValue: 2.5, reason: WasteReason.Overbought, recordedAt: isoDaysAgo(4) },
    { id: 'wl-7', itemName: 'Low-Fat Milk Carton', category: FoodCategory.Dairy, outcome: 'Consumed', quantity: 1, unit: 'L', estimatedValue: 7.9, recordedAt: isoDaysAgo(5) },
    { id: 'wl-8', itemName: 'Banana Bunch', category: FoodCategory.Produce, outcome: 'Consumed', quantity: 6, unit: 'pcs', estimatedValue: 6.2, recordedAt: isoDaysAgo(6) },
    { id: 'wl-9', itemName: 'Butter Croissants', category: FoodCategory.Bakery, outcome: 'Donated', quantity: 3, unit: 'pcs', estimatedValue: 12.6, recordedAt: isoDaysAgo(7) },
    { id: 'wl-10', itemName: 'Cooked Rice Box', category: FoodCategory.Pantry, outcome: 'Discarded', quantity: 350, unit: 'g', estimatedValue: 4.5, reason: WasteReason.Leftover, recordedAt: isoDaysAgo(8) },
    { id: 'wl-11', itemName: 'Strawberry Punnet', category: FoodCategory.Produce, outcome: 'Discarded', quantity: 250, unit: 'g', estimatedValue: 14.5, reason: WasteReason.Damaged, recordedAt: isoDaysAgo(10) },
    { id: 'wl-12', itemName: 'Soy Milk Pack', category: FoodCategory.Beverages, outcome: 'Consumed', quantity: 1, unit: 'L', estimatedValue: 6.4, recordedAt: isoDaysAgo(11) },
    { id: 'wl-13', itemName: 'Chicken Drumsticks', category: FoodCategory.MeatSeafood, outcome: 'Consumed', quantity: 1, unit: 'kg', estimatedValue: 15.9, recordedAt: isoDaysAgo(12) },
    { id: 'wl-14', itemName: 'Plain Cream Cheese', category: FoodCategory.Dairy, outcome: 'Discarded', quantity: 200, unit: 'g', estimatedValue: 10.8, reason: WasteReason.Expired, recordedAt: isoDaysAgo(14) },
    { id: 'wl-15', itemName: 'Whole Wheat Buns', category: FoodCategory.Bakery, outcome: 'Consumed', quantity: 6, unit: 'pcs', estimatedValue: 5.8, recordedAt: isoDaysAgo(15) },
    { id: 'wl-16', itemName: 'Apple Juice Bottle', category: FoodCategory.Beverages, outcome: 'Donated', quantity: 1, unit: 'L', estimatedValue: 8.2, recordedAt: isoDaysAgo(18) },
    { id: 'wl-17', itemName: 'Beef Slices Pack', category: FoodCategory.MeatSeafood, outcome: 'Consumed', quantity: 400, unit: 'g', estimatedValue: 26.5, recordedAt: isoDaysAgo(20) },
    { id: 'wl-18', itemName: 'Fresh Mushrooms', category: FoodCategory.Produce, outcome: 'Discarded', quantity: 200, unit: 'g', estimatedValue: 5.9, reason: WasteReason.Spoiled, recordedAt: isoDaysAgo(21) },
  ];
}

export const SIMULATED_NODE_RED_PRESETS = [
  { name: 'Pasteurized Goat Milk', category: FoodCategory.Dairy, storageZone: StorageZone.Chiller, quantity: 1, unit: 'L', expiryOffset: 2, estimatedValue: 12.9, notes: 'Injected via Node-RED chiller sensor flow' },
  { name: 'Fresh Tiger Prawns', category: FoodCategory.MeatSeafood, storageZone: StorageZone.Chiller, quantity: 0.5, unit: 'kg', expiryOffset: 1, estimatedValue: 24.5, notes: 'Injected via Node-RED seafood dock flow' },
  { name: 'Artisan Multigrain Loaf', category: FoodCategory.Bakery, storageZone: StorageZone.Counter, quantity: 1, unit: 'loaf', expiryOffset: 2, estimatedValue: 9.8, notes: 'End-of-day bakery surplus event' },
  { name: 'Romaine Lettuce Head', category: FoodCategory.Produce, storageZone: StorageZone.Chiller, quantity: 2, unit: 'pcs', expiryOffset: 0, estimatedValue: 6.4, notes: 'Crisper humidity check batch' },
  { name: 'Yogurt Drink Multipack', category: FoodCategory.Dairy, storageZone: StorageZone.Chiller, quantity: 5, unit: 'btl', expiryOffset: -1, estimatedValue: 8.5, notes: 'Overdue batch simulation for discard alert' },
  { name: 'Fresh Orange Juice', category: FoodCategory.Beverages, storageZone: StorageZone.Chiller, quantity: 1, unit: 'L', expiryOffset: 6, estimatedValue: 9.2, notes: 'Routine chilled delivery batch' },
];