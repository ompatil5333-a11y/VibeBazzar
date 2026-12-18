import React, { useState, useEffect, useMemo } from 'react';
import { useShop } from '../context/ShopContext';
import {
  Heart,
  ShoppingBag,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  TrendingDown,
  Zap,
  ShieldCheck,
  Eye,
  Star,
  Search,
  CheckCircle2,
  Layers
} from 'lucide-react';

const QUICK_COLLECTIONS = [
  { name: 'Electronics', slug: 'electronics', tag: 'Smart Tech & Audio', image: '/images/amazon/B0B6F7LX4C.jpg' },
  { name: "Women's Fashion", slug: 'womens-fashion', tag: 'Kurtas & Dresses', image: '/images/products/fashion/womens-anarkali-kurta.webp' },
  { name: "Men's Fashion", slug: 'mens-fashion', tag: 'Shirts & Outerwear', image: '/images/products/fashion/mens-cotton-casual-shirt.webp' },
  { name: 'Footwear', slug: 'footwear', tag: 'Sneakers & Runners', image: '/images/products/footwear/all-terrain-running-shoes.webp' },
  { name: 'Beauty & Glow', slug: 'beauty-personal-care', tag: 'Skincare & Serums', image: '/images/products/beauty/vitamin-c-glow-serum.webp' },
  { name: 'Home & Kitchen', slug: 'home-kitchen', tag: 'Cookware & Appliances', image: '/images/products/home-kitchen/stainless-pressure-cooker.webp' }
];

export const WishlistPage = ({ embedded = false }) => {
  const {
    wishlist,
    addToCart,
    buyNow,
    toggleWishlist,
    isInWishlist,
    openQuickView,
    recentlyViewed,
    formatPrice,
    setActivePage,
    openCategoryPage,
    openProductPage,
    setIsCartOpen
  } = useShop();

  const [selectedCat, setSelectedCat] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [trendingPicks, setTrendingPicks] = useState([]);

  // Load real trending recommendations when wishlist is empty (so users can save directly from suggestions)
  useEffect(() => {
    if (wishlist.length > 0 || embedded) return;
    let active = true;
    fetch('/api/products?filter=trending&limit=4')
      .then((r) => r.json())
      .then((json) => {
        if (active && json?.success && Array.isArray(json.data)) {
          setTrendingPicks(json.data.slice(0, 4));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [wishlist.length, embedded]);

  // Dynamic summary stats
  const summary = useMemo(() => {
    let totalValue = 0;
    let totalSavings = 0;
    let inStockCount = 0;
    const catCounts = new Map();

    for (const item of wishlist) {
      const p = Number(item.price) || 0;
      const orig = Number(item.originalPrice) || p;
      totalValue += p;
      if (orig > p) totalSavings += orig - p;
      if ((item.stock ?? 1) > 0) inStockCount += 1;
      const catKey = String(item.category || 'general');
      catCounts.set(catKey, (catCounts.get(catKey) || 0) + 1);
    }

    return {
      totalValue,
      totalSavings,
      inStockCount,
      categories: [...catCounts.entries()]
    };
  }, [wishlist]);

  // Filter & Sort visible items
  const filteredItems = useMemo(() => {
    let list = [...wishlist];
    if (selectedCat !== 'all') {
      list = list.filter((it) => String(it.category || '').toLowerCase() === selectedCat.toLowerCase());
    }
    if (inStockOnly) {
      list = list.filter((it) => (it.stock ?? 1) > 0);
    }
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase();
      list = list.filter(
        (it) =>
          (it.title || '').toLowerCase().includes(q) ||
          (it.brand || '').toLowerCase().includes(q) ||
          (it.category || '').toLowerCase().includes(q)
      );
    }

    if (sortBy === 'price-asc') {
      list.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (sortBy === 'price-desc') {
      list.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    } else if (sortBy === 'discount') {
      list.sort((a, b) => (Number(b.discountPercent) || 0) - (Number(a.discountPercent) || 0));
    }
    return list;
  }, [wishlist, selectedCat, inStockOnly, filterText, sortBy]);

  const handleMoveAllToBag = () => {
    const available = wishlist.filter((it) => (it.stock ?? 1) > 0);
    for (const item of available) {
      addToCart(item);
      toggleWishlist(item);
    }
    if (available.length > 0 && typeof setIsCartOpen === 'function') {
      setIsCartOpen(true);
    }
  };

  const inspirationItems = recentlyViewed?.length > 0 ? recentlyViewed.slice(0, 4) : trendingPicks;

  return (
    <div className={embedded ? 'vb-wl-embedded' : 'vb-wl-page'}>
      <div className={embedded ? '' : 'vb-wl-container'}>
        {/* 1. LUXURY HERO BANNER HEADER (Standalone Page) */}
        {!embedded && (
          <section className="vb-wl-hero">
            <div className="vb-wl-hero-glow vb-wl-hero-glow--rose" aria-hidden="true" />
            <div className="vb-wl-hero-glow vb-wl-hero-glow--indigo" aria-hidden="true" />

            <div className="vb-wl-hero-inner">
              <div className="vb-wl-hero-left">
                <span className="vb-wl-eyebrow">
                  <Heart size={13} fill="#ff2e7a" color="#ff2e7a" />
                  PERSONAL CURATED EDIT
                </span>
                <h1 className="vb-wl-title">
                  My Saved Wishlist
                  <span className="vb-wl-count-pill">{wishlist.length} {wishlist.length === 1 ? 'Item' : 'Items'}</span>
                </h1>
                <p className="vb-wl-subtitle">
                  Track price drops, check instant availability, and move your handpicked favourites straight to checkout.
                </p>
              </div>

              <div className="vb-wl-hero-right">
                {wishlist.length > 0 && (
                  <div className="vb-wl-metrics-strip">
                    <div className="vb-wl-metric">
                      <span>Total Value</span>
                      <strong>{formatPrice(summary.totalValue)}</strong>
                    </div>
                    <div className="vb-wl-metric">
                      <span>Savings on MRP</span>
                      <strong className="vb-wl-metric-green">{formatPrice(summary.totalSavings)}</strong>
                    </div>
                    <div className="vb-wl-metric">
                      <span>Ready to Ship</span>
                      <strong>{summary.inStockCount}</strong>
                    </div>
                  </div>
                )}

                <div className="vb-wl-hero-actions">
                  <button
                    type="button"
                    className="vb-wl-btn-ghost"
                    onClick={() => setActivePage('home')}
                  >
                    <ArrowLeft size={15} /> Continue Shopping
                  </button>
                  {summary.inStockCount > 0 && (
                    <button
                      type="button"
                      className="vb-wl-btn-accent"
                      onClick={handleMoveAllToBag}
                    >
                      <ShoppingBag size={15} /> Move All to Bag ({summary.inStockCount})
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 2. FILTER & SORT TOOLBAR (Populated Wishlist) */}
        {wishlist.length > 0 && (
          <div className="vb-wl-toolbar">
            <div className="vb-wl-filter-pills">
              <button
                type="button"
                className={`vb-wl-pill ${selectedCat === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedCat('all')}
              >
                All Saved ({wishlist.length})
              </button>
              {summary.categories.map(([catName, count]) => (
                <button
                  key={catName}
                  type="button"
                  className={`vb-wl-pill ${selectedCat.toLowerCase() === catName.toLowerCase() ? 'active' : ''}`}
                  onClick={() => setSelectedCat(catName)}
                >
                  {catName} ({count})
                </button>
              ))}
            </div>

            <div className="vb-wl-controls">
              <div className="vb-wl-search-wrap">
                <Search size={14} className="vb-wl-search-icon" />
                <input
                  type="text"
                  placeholder="Filter saved items..."
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  className="vb-wl-search-input"
                />
              </div>

              <label className="vb-wl-stock-toggle">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                />
                <span>In Stock Only</span>
              </label>

              <select
                aria-label="Sort wishlist"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="vb-wl-sort-select"
              >
                <option value="recent">Recently Saved</option>
                <option value="discount">Biggest Savings</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>
        )}

        {/* 3. EMPTY WISHLIST LUXURY EXPERIENCE OR POPULATED GRID */}
        {wishlist.length === 0 ? (
          <div className="vb-wl-empty-wrap">
            <div className="vb-wl-empty-card">
              <div className="vb-wl-empty-orb">
                <Heart size={36} color="#ff2e7a" fill="rgba(255, 46, 122, 0.14)" />
              </div>
              <h2>Your Curated Wishlist Awaits</h2>
              <p>
                Tap the heart icon on any fashion, electronics, beauty, or home favourite to track price drops and keep everything ready in one luxury space.
              </p>

              <div className="vb-wl-empty-ctas">
                <button
                  type="button"
                  className="vb-wl-cta-primary"
                  onClick={() => setActivePage('home')}
                >
                  <span>Explore VibeBazzar</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="vb-wl-cta-secondary"
                  onClick={() => setActivePage('deals')}
                >
                  <Sparkles size={15} />
                  <span>Browse Today&apos;s Deals</span>
                </button>
              </div>

              <div className="vb-wl-perks-grid">
                <div className="vb-wl-perk">
                  <TrendingDown size={18} color="#10b981" />
                  <div>
                    <strong>Instant Price Tracking</strong>
                    <span>See real-time MRP discounts</span>
                  </div>
                </div>
                <div className="vb-wl-perk">
                  <ShieldCheck size={18} color="#6366f1" />
                  <div>
                    <strong>Cloud Account Sync</strong>
                    <span>Saved across desktop &amp; mobile</span>
                  </div>
                </div>
                <div className="vb-wl-perk">
                  <Zap size={18} color="#f59e0b" />
                  <div>
                    <strong>1-Tap Move to Bag</strong>
                    <span>Checkout in seconds when ready</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Shop Popular Departments */}
            {!embedded && (
              <section className="vb-wl-discover-section">
                <div className="vb-wl-sec-head">
                  <div>
                    <span className="vb-wl-sec-kicker">START CURATING</span>
                    <h3>Explore Luxury Departments</h3>
                  </div>
                  <button type="button" onClick={() => openCategoryPage('all')} className="vb-wl-view-all-link">
                    View All Catalog <ArrowRight size={14} />
                  </button>
                </div>

                <div className="vb-wl-dept-grid">
                  {QUICK_COLLECTIONS.map((col) => (
                    <button
                      key={col.slug}
                      type="button"
                      className="vb-wl-dept-card"
                      onClick={() => openCategoryPage(col.slug)}
                    >
                      <div className="vb-wl-dept-thumb">
                        <img
                          src={col.image}
                          alt={col.name}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = '/images/placeholder-product.svg';
                          }}
                        />
                      </div>
                      <div className="vb-wl-dept-meta">
                        <strong>{col.name}</strong>
                        <span>{col.tag}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Quick-Save Trending Inspiration */}
            {!embedded && inspirationItems.length > 0 && (
              <section className="vb-wl-discover-section">
                <div className="vb-wl-sec-head">
                  <div>
                    <span className="vb-wl-sec-kicker">HANDPICKED FOR YOU</span>
                    <h3>{recentlyViewed?.length > 0 ? 'Recently Viewed Picks' : 'Trending Favourites to Save'}</h3>
                  </div>
                </div>

                <div className="vb-wl-grid">
                  {inspirationItems.map((prod) => {
                    const saved = isInWishlist(prod.id);
                    const discountPct =
                      prod.discountPercent > 0
                        ? prod.discountPercent
                        : prod.originalPrice && Number(prod.originalPrice) > Number(prod.price)
                        ? Math.round(((Number(prod.originalPrice) - Number(prod.price)) / Number(prod.originalPrice)) * 100)
                        : 0;
                    return (
                      <article className="vb-wl-card" key={prod.id}>
                        <div className="vb-wl-card-media" onClick={() => openProductPage(prod)}>
                          {discountPct > 0 && <span className="vb-wl-disc-badge">{discountPct}% OFF</span>}
                          <button
                            type="button"
                            className={`vb-wl-float-heart ${saved ? 'saved' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWishlist(prod);
                            }}
                            aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
                            title={saved ? 'Saved in Wishlist' : 'Save to Wishlist'}
                          >
                            <Heart size={16} fill={saved ? '#ff2e7a' : 'none'} color={saved ? '#ff2e7a' : '#1e293b'} />
                          </button>
                          <img
                            src={prod.imageDefault || '/images/placeholder-product.svg'}
                            alt={prod.title}
                            loading="lazy"
                            onError={(e) => {
                              if (!e.target.dataset.fallbackApplied) {
                                e.target.dataset.fallbackApplied = '1';
                                e.target.src = '/images/placeholder-product.svg';
                              }
                            }}
                          />
                        </div>
                        <div className="vb-wl-card-body">
                          <div className="vb-wl-card-topmeta">
                            <span className="vb-wl-brand">{prod.brand || 'VibeBazzar'}</span>
                            <span className="vb-wl-rating">
                              <Star size={12} fill="#f59e0b" color="#f59e0b" /> {Number(prod.rating || 4.5).toFixed(1)}
                            </span>
                          </div>
                          <h4 className="vb-wl-card-title" onClick={() => openProductPage(prod)}>
                            {prod.title}
                          </h4>
                          <div className="vb-wl-price-row">
                            <strong className="vb-wl-price">{formatPrice(prod.price)}</strong>
                            {prod.originalPrice && Number(prod.originalPrice) > Number(prod.price) && (
                              <del className="vb-wl-mrp">{formatPrice(prod.originalPrice)}</del>
                            )}
                          </div>
                          <button
                            type="button"
                            className="vb-wl-card-primary-btn"
                            onClick={() => toggleWishlist(prod)}
                          >
                            <Heart size={15} /> Save to Wishlist
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="vb-wl-empty-card" style={{ padding: '42px 24px', marginTop: 18 }}>
            <Layers size={34} color="#64748b" style={{ margin: '0 auto 12px' }} />
            <h3 style={{ margin: '0 0 6px' }}>No matching saved items</h3>
            <p style={{ margin: '0 0 16px' }}>Try clearing your search or category filter above.</p>
            <button
              type="button"
              className="vb-wl-cta-secondary"
              onClick={() => {
                setSelectedCat('all');
                setInStockOnly(false);
                setFilterText('');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className={embedded ? 'vb-wl-grid vb-wl-grid--embedded' : 'vb-wl-grid'}>
            {filteredItems.map((item) => {
              const outOfStock = (item.stock ?? 1) <= 0;
              const lowStock = !outOfStock && Number(item.stock) > 0 && Number(item.stock) < 10;
              const hasDiscount = item.originalPrice && Number(item.originalPrice) > Number(item.price);
              const discountPct =
                item.discountPercent > 0
                  ? item.discountPercent
                  : hasDiscount
                  ? Math.round(((Number(item.originalPrice) - Number(item.price)) / Number(item.originalPrice)) * 100)
                  : 0;
              const savingsAmt = hasDiscount ? Number(item.originalPrice) - Number(item.price) : 0;

              return (
                <article className="vb-wl-card" key={item.id}>
                  <div className="vb-wl-card-media" onClick={() => openProductPage(item)}>
                    {discountPct > 0 && <span className="vb-wl-disc-badge">{discountPct}% OFF</span>}

                    <div className="vb-wl-card-float-actions" onClick={(e) => e.stopPropagation()}>
                      {typeof openQuickView === 'function' && (
                        <button
                          type="button"
                          className="vb-wl-float-icon"
                          onClick={() => openQuickView(item)}
                          title="Quick View"
                          aria-label={`Quick view ${item.title}`}
                        >
                          <Eye size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="vb-wl-float-icon vb-wl-float-remove"
                        onClick={() => toggleWishlist(item)}
                        title="Remove from Wishlist"
                        aria-label={`Remove ${item.title} from wishlist`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    <img
                      src={item.imageDefault || '/images/placeholder-product.svg'}
                      alt={item.title}
                      loading="lazy"
                      onError={(e) => {
                        if (!e.target.dataset.fallbackApplied) {
                          e.target.dataset.fallbackApplied = '1';
                          e.target.src = '/images/placeholder-product.svg';
                        }
                      }}
                    />
                  </div>

                  <div className="vb-wl-card-body">
                    <div className="vb-wl-card-topmeta">
                      <span className="vb-wl-brand">{item.brand || item.category || 'VibeBazzar'}</span>
                      <span className="vb-wl-rating">
                        <Star size={12} fill="#f59e0b" color="#f59e0b" /> {Number(item.rating || 4.6).toFixed(1)}
                      </span>
                    </div>

                    <h3 className="vb-wl-card-title" onClick={() => openProductPage(item)}>
                      {item.title}
                    </h3>

                    <div className="vb-wl-price-row">
                      <strong className="vb-wl-price">{formatPrice(item.price)}</strong>
                      {hasDiscount && <del className="vb-wl-mrp">{formatPrice(item.originalPrice)}</del>}
                      {savingsAmt > 0 && (
                        <span className="vb-wl-save-chip">Save {formatPrice(savingsAmt)}</span>
                      )}
                    </div>

                    <div className={`vb-wl-stock-row ${outOfStock ? 'out' : lowStock ? 'low' : 'in'}`}>
                      <CheckCircle2 size={13} />
                      <span>
                        {outOfStock
                          ? 'Currently Out of Stock'
                          : lowStock
                          ? `Only ${item.stock} left in stock`
                          : 'In Stock • Free Express Delivery'}
                      </span>
                    </div>

                    <div className="vb-wl-card-actions">
                      <button
                        type="button"
                        className="vb-wl-card-primary-btn"
                        disabled={outOfStock}
                        onClick={() => {
                          addToCart(item);
                          toggleWishlist(item);
                        }}
                      >
                        <ShoppingBag size={15} />
                        <span>Move to Bag</span>
                      </button>

                      {typeof buyNow === 'function' && (
                        <button
                          type="button"
                          className="vb-wl-card-buy-btn"
                          disabled={outOfStock}
                          onClick={() => buyNow(item)}
                        >
                          Buy Now
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
