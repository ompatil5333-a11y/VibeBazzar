import React from 'react';
import { useShop } from '../context/ShopContext';
import { CatalogExplorer } from './CatalogExplorer';
import { getCategoryLabel, ALL_CATEGORIES_META } from '../utils/categoryMap';

export const CategoryPage = () => {
  const { activeCategorySlug } = useShop();
  const slug = activeCategorySlug || 'all';
  const meta = ALL_CATEGORIES_META.find((c) => c.slug === slug);

  return (
    <CatalogExplorer
      mode="category"
      categorySlug={slug}
      title={getCategoryLabel(slug)}
      subtitle={meta?.subtitle || 'Authentic products curated by VibeBazzar'}
    />
  );
};
