import React, { useEffect, useMemo, useState } from 'react';
import { Filter, RotateCcw } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { relovedRequest, updateRelovedSeoTags } from '../../utils/relovedApi';
import { ReLovedListingCard } from './ReLovedShared';

export const ReLovedDiscovery = ({
  categories = [],
  categorySlug = '',
  searchString = '',
  selectedCity = '',
  onToggleWishlist,
  refreshKey
}) => {
  const { navigateReloved } = useShop();
  const initialParams = useMemo(() => new URLSearchParams(searchString || ''), [searchString]);

  const [filters, setFilters] = useState({
    q: initialParams.get('q') || '',
    category: categorySlug || initialParams.get('category') || 'all',
    subcategory: initialParams.get('subcategory') || '',
    minPrice: initialParams.get('minPrice') || '',
    maxPrice: initialParams.get('maxPrice') || '',
    city: initialParams.get('city') || (selectedCity && selectedCity !== 'All India' ? selectedCity : ''),
    condition: initialParams.get('condition') || '',
    brand: initialParams.get('brand') || '',
    minYear: initialParams.get('minYear') || '',
    sellerType: initialParams.get('sellerType') || '',
    sort: initialParams.get('sort') || 'recent',
    page: Number(initialParams.get('page') || 1)
  });

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [availableBrands, setAvailableBrands] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const p = new URLSearchParams(searchString || '');
    setFilters((prev) => ({
      ...prev,
      q: p.get('q') ?? prev.q,
      category: categorySlug || p.get('category') || 'all',
      sort: p.get('sort') || prev.sort,
      city: p.get('city') ?? (selectedCity && selectedCity !== 'All India' ? selectedCity : '')
    }));
  }, [categorySlug, searchString, selectedCity]);

  const activeCategoryObj = categories.find((c) => c.slug === filters.category) || null;

  useEffect(() => {
    const catName = activeCategoryObj?.name || 'All Categories';
    updateRelovedSeoTags(
      filters.q ? `Search: ${filters.q}` : `${catName} Pre-Loved Listings`,
      `Browse inspected second-hand ${catName.toLowerCase()} deals on VibeBazzar ReLoved.`
    );
  }, [filters.q, activeCategoryObj]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const sp = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined && v !== 'all') {
        sp.set(k, String(v));
      }
    });
    sp.set('limit', '12');

    relovedRequest(`/listings?${sp.toString()}`)
      .then((res) => {
        if (!active) return;
        setItems(res.data || []);
        setPagination(res.pagination || { page: 1, total: 0, totalPages: 1 });
        setAvailableBrands(res.facets?.brands || []);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, refreshKey]);

  const resetFilters = () => {
    setFilters({
      q: '',
      category: 'all',
      subcategory: '',
      minPrice: '',
      maxPrice: '',
      city: '',
      condition: '',
      brand: '',
      minYear: '',
      sellerType: '',
      sort: 'recent',
      page: 1
    });
    navigateReloved('/reloved/search');
  };

  return (
    <div className="rl-container">
      <div className="rl-discovery-layout">
        {/* Left Filters Sidebar */}
        <aside className="rl-panel" style={{ alignSelf: 'start' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#151C2C' }}>
              <Filter size={16} color="#7655D9" /> Filters
            </strong>
            <button
              type="button"
              className="rl-view-all-btn"
              style={{ fontSize: 12 }}
              onClick={resetFilters}
            >
              <RotateCcw size={13} /> Reset
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="rl-field">
              <label>Category</label>
              <select
                value={filters.category}
                onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value, subcategory: '', page: 1 }))}
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>

            {activeCategoryObj?.subcategories?.length > 0 && (
              <div className="rl-field">
                <label>Subcategory</label>
                <select
                  value={filters.subcategory}
                  onChange={(e) => setFilters((f) => ({ ...f, subcategory: e.target.value, page: 1 }))}
                >
                  <option value="">All Subcategories</option>
                  {activeCategoryObj.subcategories.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="rl-field">
              <label>Location / City</label>
              <input
                type="text"
                placeholder="e.g., Mumbai, Pune"
                value={filters.city}
                onChange={(e) => setFilters((f) => ({ ...f, city: e.target.value, page: 1 }))}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="rl-field">
                <label>Min Price (₹)</label>
                <input
                  type="number"
                  placeholder="0"
                  value={filters.minPrice}
                  onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value, page: 1 }))}
                />
              </div>
              <div className="rl-field">
                <label>Max Price (₹)</label>
                <input
                  type="number"
                  placeholder="1000000"
                  value={filters.maxPrice}
                  onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value, page: 1 }))}
                />
              </div>
            </div>

            <div className="rl-field">
              <label>Condition</label>
              <select
                value={filters.condition}
                onChange={(e) => setFilters((f) => ({ ...f, condition: e.target.value, page: 1 }))}
              >
                <option value="">Any Condition</option>
                {['Like New', 'Excellent', 'Good', 'Fair', 'For Parts / Repair'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="rl-field">
              <label>Brand</label>
              <input
                type="text"
                list="rl-brand-suggestions"
                placeholder="Apple, Sony, Royal Enfield..."
                value={filters.brand}
                onChange={(e) => setFilters((f) => ({ ...f, brand: e.target.value, page: 1 }))}
              />
              <datalist id="rl-brand-suggestions">
                {availableBrands.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>

            <div className="rl-field">
              <label>Min Purchase / Mfg Year</label>
              <input
                type="number"
                placeholder="e.g., 2021"
                value={filters.minYear}
                onChange={(e) => setFilters((f) => ({ ...f, minYear: e.target.value, page: 1 }))}
              />
            </div>

            <div className="rl-field">
              <label>Seller Type</label>
              <select
                value={filters.sellerType}
                onChange={(e) => setFilters((f) => ({ ...f, sellerType: e.target.value, page: 1 }))}
              >
                <option value="">All Sellers</option>
                <option value="individual">Individual Sellers</option>
                <option value="business">Verified Businesses</option>
              </select>
            </div>
          </div>
        </aside>

        {/* Results Grid */}
        <div>
          <div className="rl-panel" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 20, color: '#151C2C' }}>
                {filters.q
                  ? `Search Results for "${filters.q}"`
                  : activeCategoryObj?.name || 'All Pre-Loved Products'}
              </h1>
              <span style={{ fontSize: 12.5, color: '#858585' }}>
                Showing {items.length} of {pagination.total} verified marketplace listings
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700, color: '#151C2C' }}>Sort by:</label>
              <select
                value={filters.sort}
                onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value, page: 1 }))}
                style={{ border: '1.5px solid #E2DFF0', borderRadius: 10, padding: '7px 11px', fontSize: 13 }}
              >
                <option value="recent">Recently Posted</option>
                <option value="price_asc">Lowest Price</option>
                <option value="price_desc">Highest Price</option>
                <option value="most_viewed">Most Viewed</option>
                <option value="nearest">Nearest First</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="rl-panel" style={{ textAlign: 'center', padding: 40, color: '#858585' }}>
              Searching ReLoved marketplace...
            </div>
          ) : items.length === 0 ? (
            <div className="rl-panel" style={{ textAlign: 'center', padding: 40 }}>
              <h3 style={{ margin: '0 0 8px', color: '#151C2C' }}>No matching pre-loved listings found</h3>
              <p style={{ color: '#858585', marginBottom: 16 }}>
                Try broadening your price range, clearing the city filter, or checking another category.
              </p>
              <button type="button" className="rl-btn-primary" onClick={resetFilters}>
                Clear All Filters
              </button>
            </div>
          ) : (
            <>
              <div className="rl-listings-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                {items.map((item) => (
                  <ReLovedListingCard
                    key={item.id}
                    listing={item}
                    onToggleWishlist={onToggleWishlist}
                  />
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 22 }}>
                  <button
                    type="button"
                    className="rl-btn-secondary"
                    disabled={pagination.page <= 1}
                    onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
                  >
                    Previous
                  </button>
                  <span style={{ alignSelf: 'center', fontWeight: 700, fontSize: 13 }}>
                    Page {pagination.page} of {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    className="rl-btn-secondary"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
