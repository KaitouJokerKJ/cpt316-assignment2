export const FoodCategory = Object.freeze({
  Dairy: 'Dairy',
  Produce: 'Produce',
  MeatSeafood: 'Meat & Seafood',
  Bakery: 'Bakery',
  Pantry: 'Pantry',
  Beverages: 'Beverages',
});

export const StorageZone = Object.freeze({
  Chiller: 'Chiller',
  Freezer: 'Freezer',
  Pantry: 'Pantry',
  Counter: 'Counter',
});

export const FoodStatus = Object.freeze({
  Active: 'Active',
  Consumed: 'Consumed',
  Donated: 'Donated',
  Discarded: 'Discarded',
});

export const RecommendedAction = Object.freeze({
  Safe: 'SAFE',
  UseFirst: 'USE_FIRST',
  Markdown: 'MARKDOWN',
  Donate: 'DONATE',
  Discard: 'DISCARD',
});

export const WasteReason = Object.freeze({
  Expired: 'Expired',
  Spoiled: 'Spoiled',
  Overbought: 'Overbought',
  Damaged: 'Damaged',
  Leftover: 'Leftover',
});