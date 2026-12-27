import { Beef, Croissant, CupSoda, Leaf, Milk, Package } from 'lucide-react';
import { FoodCategory } from '../types/freshtrack.js';
import { getCategoryIconStyle } from './semanticStyles.js';

const CATEGORY_ICON_MAP = {
  [FoodCategory.Dairy]: Milk,
  [FoodCategory.Produce]: Leaf,
  [FoodCategory.MeatSeafood]: Beef,
  [FoodCategory.Bakery]: Croissant,
  [FoodCategory.Beverages]: CupSoda,
  [FoodCategory.Pantry]: Package,
};

export function ProductThumb({ category, size = 'md' }) {
  const Icon = CATEGORY_ICON_MAP[category] || Package;
  const dims = size === 'sm' ? 'product-thumb-sm' : 'product-thumb-md';

  return (
    <span
      className={`product-thumb ${dims} ${getCategoryIconStyle(category)}`}
      title={category}
      aria-hidden="true"
    >
      <Icon className={size === 'sm' ? 'icon-md' : 'icon-lg'} />
    </span>
  );
}