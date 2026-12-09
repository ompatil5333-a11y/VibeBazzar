import React, { useState, useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { ALL_CATEGORIES_META, getCategoryLabel } from '../utils/categoryMap';
import {
  SlidersHorizontal,
  X,
  Star,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search
} from 'lucide-react';

const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'popularity', label: 'Popularity' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest First' },
  { value: 'rating', label: 'Customer Rating' },
  { value: 'discount', label: 'Discount' }
];

const SUGGESTED_SEARCHES = ['Sony', 'Puma', 'Prestige', 'Shirt', 'Cooker', 'Serum', 'Watch', 'Coffee'];

export const CatalogExplorer = ({
  mode = 'category', // 'category' | 'search'
  categorySlug = 'all',
  searchTerm = '',
  title,
  subtitle
}) => {
  const { openCategoryPage, openSearchPage, setActivePage } = useShop();

  const [selectedBrands, setSelectedBrands] = useState([]);
  const [selectedSubcategory, setSelectedSubcategory] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [minDiscount, setMinDiscount] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState('relevance');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [facets, setFacets] = useState({ brands: [], subcategories: [], priceRange: { min: 0, max: 0 } });
  const [loading, setLoading] = useState(true);

  // Reset attribute filters & page when switching category or search keyword
  useEffect(() => {
    setSelectedBrands([]);
    setSelectedSubcategory('');
    setMinPrice('');
    setMaxPrice('');
    setMinRating('');
    setMinDiscount('');
    setInStockOnly(false);
    setSortBy('relevance');
    setPage(1);
  }, [categorySlug, searchTerm, mode]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (categorySlug && categorySlug !== 'all') params.set('category', categorySlug);
    if (searchTerm && searchTerm.trim()) params.set('q', searchTerm.trim());
    if (selectedBrands.length > 0) params.set('brand', selectedBrands.join(','));
    if (selectedSubcategory) params.set('subcategory', selectedSubcategory);
    if (minPrice !== '') params.set('minPrice', minPrice);
    if (maxPrice !== '') params.set('maxPrice', maxPrice);
    if (minRating !== '') params.set('minRating', minRating);
    if (minDiscount !== '') params.set('minDiscount', minDiscount);
    if (inStockOnly) params.set('availability', 'in_stock');
    params.set('sort', sortBy);
    params.set('page', String(page));
    params.set('limit', '24');

    setLoading(true);
    fetch(`/api/products?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.success) {
          setItems(json.data || []);
          setTotal(json.total ?? (json.data?.length || 0));
          setTotalPages(json.totalPages || 1);
          setFacets(json.facets || { brands: [], subcategories: [], priceRange: { min: 0, max: 0 } });
        }
      })
      .catch((err) => console.error('Failed to load filtered catalog:', err))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    categorySlug,
    searchTerm,
    selectedBrands,
    selectedSubcategory,
    minPrice,
    maxPrice,
    minRating,
    minDiscount,
    inStockOnly,
    sortBy,
    page
  ]);

  const toggleBrand = (brandName) => {
    setPage(1);
    setSelectedBrands((prev) =>
      prev.includes(brandName) ? prev.filter((b) => b !== brandName) : [...prev, brandName]
    );
  };

  const resetAllFilters = () => {
    setSelectedBrands([]);
    setSelectedSubcategory('');
    setMinPrice('');
    setMaxPrice('');
    setMinRating('');
    setMinDiscount('');
    setInStockOnly(false);
    setSortBy('relevance');
    setPage(1);
  };

  const hasActiveFilters =
    selectedBrands.length > 0 ||
    selectedSubcategory !== '' ||
    minPrice !== '' ||
    maxPrice !== '' ||
    minRating !== '' ||
    minDiscount !== '' ||
    inStockOnly;

  const FilterPanelContent = (
    <div className="vb-filter-panel">
      <div className="vb-filter-panel-top">
        <h3>Filters</h3>
        {hasActiveFilters && (
          <button type="button" className="vb-filter-reset" onClick={resetAllFilters}>
            <RotateCcw size={12} /> Clear All
          </button>
        )}
      </div>

      {/* Category Switcher */}
      <div className="vb-filter-group">
        <h4>Department</h4>
        <div className="vb-filter-links">
          <button
            type="button"
            className={!categorySlug || categorySlug === 'all' ? 'active' : ''}
            onClick={() => (mode === 'search' ? openSearchPage(searchTerm, 'all') : setActivePage('home'))}
          >
            All Categories
          </button>
          {ALL_CATEGORIES_META.map((c) => (
            <button
              key={c.slug}
              type="button"
              className={categorySlug === c.slug ? 'active' : ''}
              onClick={() => (mode === 'search' ? openSearchPage(searchTerm, c.slug) : openCategoryPage(c.slug))}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Subcategories */}
      {facets.subcategories && facets.subcategories.length > 0 && (
        <div className="vb-filter-group">
          <h4>Subcategory</h4>
          <div className="vb-filter-chips">
            <button
              type="button"
              className={`vb-chip ${selectedSubcategory === '' ? 'active' : ''}`}
              onClick={() => { setPage(1); setSelectedSubcategory(''); }}
            >
              All
            </button>
            {facets.subcategories.map((sub) => (
              <button
                key={sub.name}
                type="button"
                className={`vb-chip ${selectedSubcategory === sub.name ? 'active' : ''}`}
                onClick={() => {
                  setPage(1);
                  setSelectedSubcategory(selectedSubcategory === sub.name ? '' : sub.name);
                }}
              >
                {sub.name} ({sub.count})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Brands */}
      {facets.brands && facets.brands.length > 0 && (
        <div className="vb-filter-group">
          <h4>Brand</h4>
          <div className="vb-filter-checkboxes">
            {facets.brands.map((b) => (
              <label key={b.name} className="vb-checkbox-row">
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(b.name)}
                  onChange={() => toggleBrand(b.name)}
                />
                <span>{b.name}</span>
                <small>({b.count})</small>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Price Range */}
      <div className="vb-filter-group">
        <h4>Price Range (₹)</h4>
        <div className="vb-price-inputs">
          <input
            type="number"
            min="0"
            placeholder="Min"
            value={minPrice}
            onChange={(e) => { setPage(1); setMinPrice(e.target.value); }}
            aria-label="Minimum price"
          />
          <span>to</span>
          <input
            type="number"
            min="0"
            placeholder="Max"
            value={maxPrice}
            onChange={(e) => { setPage(1); setMaxPrice(e.target.value); }}
            aria-label="Maximum price"
          />
        </div>
        <div className="vb-filter-chips" style={{ marginTop: 8 }}>
          {[
            { label: 'Under ₹1,000', min: '', max: '1000' },
            { label: '₹1k – ₹5k', min: '1000', max: '5000' },
            { label: '₹5k – ₹25k', min: '5000', max: '25000' },
            { label: '₹25k+', min: '25000', max: '' }
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`vb-chip ${minPrice === preset.min && maxPrice === preset.max ? 'active' : ''}`}
              onClick={() => {
                setPage(1);
                setMinPrice(preset.min);
                setMaxPrice(preset.max);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Rating */}
      <div className="vb-filter-group">
        <h4>Customer Rating</h4>
        <div className="vb-filter-chips">
          {[4.5, 4, 3].map((r) => (
            <button
              key={r}
              type="button"
              className={`vb-chip ${Number(minRating) === r ? 'active' : ''}`}
              onClick={() => {
                setPage(1);
                setMinRating(Number(minRating) === r ? '' : String(r));
              }}
            >
              <Star size={12} fill="#ffa41c" color="#ffa41c" /> {r}★ &amp; Up
            </button>
          ))}
        </div>
      </div>

      {/* Discount */}
      <div className="vb-filter-group">
        <h4>Discount</h4>
        <div className="vb-filter-chips">
          {[10, 25, 40, 50].map((d) => (
            <button
              key={d}
              type="button"
              className={`vb-chip ${Number(minDiscount) === d ? 'active' : ''}`}
              onClick={() => {
                setPage(1);
                setMinDiscount(Number(minDiscount) === d ? '' : String(d));
              }}
            >
              {d}%+ Off
            </button>
          ))}
        </div>
      </div>

      {/* Availability */}
      <div className="vb-filter-group">
        <h4>Availability</h4>
        <label className="vb-checkbox-row">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => { setPage(1); setInStockOnly(e.target.checked); }}
          />
          <span>Exclude Out of Stock</span>
        </label>
      </div>
    </div>
  );

  return (
    <div className="vb-explorer-page">
      <div className="vb-container">
        {/* Top Breadcrumb & Toolbar */}
        <div className="vb-explorer-topbar">
          <div>
            <nav className="vb-breadcrumb" aria-label="Breadcrumb">
              <button type="button" onClick={() => setActivePage('home')}>Home</button>
              <span>/</span>
              <span>{mode === 'search' ? 'Search' : getCategoryLabel(categorySlug)}</span>
            </nav>
            <h1 className="vb-explorer-title">{title}</h1>
            <p className="vb-explorer-sub">
              {subtitle} • <b>{total}</b> {total === 1 ? 'product' : 'products'} found
            </p>
          </div>

          <div className="vb-explorer-controls">
            <button
              type="button"
              className="vb-mobile-filter-trigger"
              onClick={() => setMobileFiltersOpen(true)}
            >
              <SlidersHorizontal size={15} />
              <span>Filters{hasActiveFilters ? ' • Active' : ''}</span>
            </button>

            <label className="vb-sort-wrap">
              <span>Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => { setPage(1); setSortBy(e.target.value); }}
                aria-label="Sort products"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Active Filter Pills */}
        {hasActiveFilters && (
          <div className="vb-active-pills-bar">
            {selectedBrands.map((b) => (
              <button key={b} type="button" className="vb-active-pill" onClick={() => toggleBrand(b)}>
                Brand: {b} <X size={12} />
              </button>
            ))}
            {selectedSubcategory && (
              <button type="button" className="vb-active-pill" onClick={() => setSelectedSubcategory('')}>
                {selectedSubcategory} <X size={12} />
              </button>
            )}
            {(minPrice || maxPrice) && (
              <button
                type="button"
                className="vb-active-pill"
                onClick={() => { setMinPrice(''); setMaxPrice(''); }}
              >
                ₹{minPrice || '0'} – ₹{maxPrice || 'Max'} <X size={12} />
              </button>
            )}
            {minRating && (
              <button type="button" className="vb-active-pill" onClick={() => setMinRating('')}>
                {minRating}★ &amp; Up <X size={12} />
              </button>
            )}
            {minDiscount && (
              <button type="button" className="vb-active-pill" onClick={() => setMinDiscount('')}>
                {minDiscount}%+ Off <X size={12} />
              </button>
            )}
            {inStockOnly && (
              <button type="button" className="vb-active-pill" onClick={() => setInStockOnly(false)}>
                In Stock Only <X size={12} />
              </button>
            )}
          </div>
        )}

        {/* Layout: Sidebar + Product Grid */}
        <div className="vb-explorer-layout">
          <aside className="vb-explorer-sidebar">{FilterPanelContent}</aside>

          <div className="vb-explorer-main">
            {loading ? (
              <div className="vb-loading-grid">
                {[...Array(6)].map((_, idx) => (
                  <div className="vb-skeleton-card" key={idx} />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="vb-surface-box vb-empty-results">
                <Search size={42} color="var(--vb-text-muted)" style={{ margin: '0 auto 12px' }} />
                <h3>
                  {mode === 'search' && searchTerm
                    ? `No results found for "${searchTerm}"`
                    : 'No products matched the selected filters'}
                </h3>
                <p>Try clearing some filters or try one of these popular searches:</p>

                <div className="vb-suggested-searches">
                  {SUGGESTED_SEARCHES.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      className="vb-chip"
                      onClick={() => openSearchPage(kw)}
                    >
                      {kw}
                    </button>
                  ))}
                </div>

                {hasActiveFilters && (
                  <button type="button" className="vb-btn-cart" style={{ marginTop: 16 }} onClick={resetAllFilters}>
                    Reset All Filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="vb-product-grid vb-explorer-grid">
                  {items.map((product) => (
                    <MarketplaceProductCard
                      key={product.id}
                      product={product}
                      variant="grid"
                      showBuyNow
                    />
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <nav className="vb-pagination" aria-label="Catalog pagination">
                    <button
                      type="button"
                      className="vb-page-btn"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={15} /> Previous
                    </button>

                    <div className="vb-page-numbers">
                      {(() => {
                        const pages = [];
                        if (totalPages <= 7) {
                          for (let i = 1; i <= totalPages; i++) pages.push(i);
                        } else {
                          pages.push(1);
                          if (page > 3) pages.push('ellipsis-left');
                          for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) {
                            pages.push(i);
                          }
                          if (page < totalPages - 2) pages.push('ellipsis-right');
                          pages.push(totalPages);
                        }
                        return pages.map((item) =>
                          typeof item === 'number' ? (
                            <button
                              key={item}
                              type="button"
                              className={`vb-page-num ${page === item ? 'active' : ''}`}
                              onClick={() => setPage(item)}
                            >
                              {item}
                            </button>
                          ) : (
                            <span key={item} className="vb-page-ellipsis" aria-hidden="true" style={{ padding: '0 6px', color: 'var(--vb-text-muted)' }}>
                              ...
                            </span>
                          )
                        );
                      })()}
                    </div>

                    <button
                      type="button"
                      className="vb-page-btn"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next <ChevronRight size={15} />
                    </button>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filters Drawer */}
      {mobileFiltersOpen && (
        <div className="vb-drawer-backdrop" onClick={() => setMobileFiltersOpen(false)}>
          <div className="vb-mobile-filter-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="vb-drawer-top">
              <strong>Filter Products</strong>
              <button
                type="button"
                className="vb-drawer-close"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
              >
                <X size={20} />
              </button>
            </div>
            <div className="vb-mobile-filter-scroll">{FilterPanelContent}</div>
            <div className="vb-mobile-filter-footer">
              <button
                type="button"
                className="vb-btn-cart"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setMobileFiltersOpen(false)}
              >
                Show {total} Results
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
