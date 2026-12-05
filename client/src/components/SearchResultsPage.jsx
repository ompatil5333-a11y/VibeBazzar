import React from 'react';
import { useShop } from '../context/ShopContext';
import { CatalogExplorer } from './CatalogExplorer';
import { getCategoryLabel } from '../utils/categoryMap';

export const SearchResultsPage = () => {
  const { submittedSearchQuery, searchQuery, activeCategorySlug } = useShop();
  const activeQuery = submittedSearchQuery || searchQuery || '';
  const catSlug = activeCategorySlug || 'all';

  return (
    <CatalogExplorer
      mode="search"
      categorySlug={catSlug}
      searchTerm={activeQuery}
      title={activeQuery ? `Results for "${activeQuery}"` : 'Search Catalog'}
      subtitle={
        catSlug !== 'all'
          ? `Filtered in ${getCategoryLabel(catSlug)}`
          : 'Matching across names, brands, categories & specifications'
      }
    />
  );
};
