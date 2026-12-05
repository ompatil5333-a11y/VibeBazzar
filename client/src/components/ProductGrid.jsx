import React from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { matchesCategoryFilter, getCategoryLabel } from '../utils/categoryMap';
import { Award, Search, RotateCcw } from 'lucide-react';

export const ProductGrid = ({ products = [], loading = false }) => {
  const {
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory
  } = useShop();

  const isFiltered = Boolean(searchQuery.trim()) || (selectedCategory && selectedCategory !== 'all');

  const filtered = products.filter((p) => {
    const matchesCategory = matchesCategoryFilter(p, selectedCategory);
    const term = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !term ||
      p.title.toLowerCase().includes(term) ||
      (p.category && p.category.toLowerCase().includes(term)) ||
      (p.description && p.description.toLowerCase().includes(term));

    return matchesCategory && matchesSearch;
  });

  // When unfiltered, showcase Best Sellers ordered by sold count / trending / rating
  const displayProducts = isFiltered
    ? filtered
    : [...products].sort((a, b) => (b.sold || 0) - (a.sold || 0) || (b.rating || 0) - (a.rating || 0)).slice(0, 8);

  const sectionHeading = searchQuery.trim()
    ? `Results for "${searchQuery.trim()}"`
    : selectedCategory !== 'all'
    ? `${getCategoryLabel(selectedCategory)}`
    : 'Best Sellers';

  return (
    <section className="vb-section" id="best-sellers-section" aria-label={sectionHeading}>
      <div className="vb-container">
        <div className="vb-surface-box">
          <div className="vb-section-header">
            <div className="vb-deals-heading">
              <span className="vb-bestseller-icon">
                {searchQuery.trim() ? <Search size={18} /> : <Award size={18} />}
              </span>
              <div>
                <h2 className="vb-section-title">{sectionHeading}</h2>
                <p className="vb-section-subtitle">
                  {isFiltered
                    ? `Showing ${displayProducts.length} matching products from VibeBazzar catalog`
                    : 'Most popular customer favorites across India'}
                </p>
              </div>
            </div>

            {isFiltered && (
              <button
                type="button"
                className="vb-clear-filter-btn"
                onClick={() => {
                  setSelectedCategory('all');
                  setSearchQuery('');
                }}
              >
                <RotateCcw size={14} />
                <span>Clear Filters</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="vb-loading-grid">
              {[...Array(4)].map((_, idx) => (
                <div className="vb-skeleton-card" key={idx} />
              ))}
            </div>
          ) : displayProducts.length === 0 ? (
            <div className="vb-empty-results">
              <h3>No products found in {getCategoryLabel(selectedCategory)}</h3>
              <p>
                {searchQuery.trim()
                  ? `We couldn't find items matching "${searchQuery.trim()}". Try another keyword or explore all departments.`
                  : 'New arrivals for this department are being stocked. Browse our full VibeBazzar catalog below!'}
              </p>
              <button
                type="button"
                className="vb-btn-cart"
                onClick={() => {
                  setSelectedCategory('all');
                  setSearchQuery('');
                }}
              >
                Explore All Products
              </button>
            </div>
          ) : (
            <div className="vb-product-grid" id="products-section">
              {displayProducts.map((product) => (
                <MarketplaceProductCard
                  key={product.id}
                  product={product}
                  variant="grid"
                  showBuyNow
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
