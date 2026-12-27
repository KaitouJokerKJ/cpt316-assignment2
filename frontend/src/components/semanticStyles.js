import { FoodCategory, RecommendedAction } from '../types/freshtrack.js';

export function getActionTextClass(action) {
  switch (action) {
    case RecommendedAction.Discard:
      return 'text-red font-semibold';
    case RecommendedAction.UseFirst:
      return 'text-amber font-semibold';
    case RecommendedAction.Markdown:
      return 'text-orange font-semibold';
    case RecommendedAction.Donate:
      return 'text-sky font-semibold';
    case RecommendedAction.Safe:
    default:
      return 'text-violet font-medium';
  }
}

export function getRiskScoreClass(score) {
  if (score >= 85) return 'text-red';
  if (score >= 65) return 'text-amber';
  if (score >= 45) return 'text-sky';
  return 'text-violet';
}

export function getRiskBarColor(score) {
  if (score >= 85) return '#dc2626';
  if (score >= 65) return '#d97706';
  if (score >= 45) return '#0284c7';
  return '#7c3aed';
}

export function getStageTextClass(stage) {
  switch (stage) {
    case 'Node-RED':
      return 'text-red';
    case 'Python':
      return 'text-sky';
    case 'C++':
      return 'text-slate-900';
    case 'Dashboard':
    default:
      return 'text-violet';
  }
}

export function getCategoryIconStyle(category) {
  switch (category) {
    case FoodCategory.Dairy:
      return 'cat-dairy';
    case FoodCategory.Produce:
      return 'cat-produce';
    case FoodCategory.MeatSeafood:
      return 'cat-meat';
    case FoodCategory.Bakery:
      return 'cat-bakery';
    case FoodCategory.Beverages:
      return 'cat-beverages';
    case FoodCategory.Pantry:
    default:
      return 'cat-pantry';
  }
}

export function formatShortDate(isoOrDate) {
  if (!isoOrDate) return '—';
  const date = isoOrDate.includes('T')
    ? new Date(isoOrDate)
    : (() => {
        const [y, m, d] = isoOrDate.split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1);
      })();
  return date.toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(iso) {
  const date = new Date(iso);
  return date.toLocaleTimeString('en-MY', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}