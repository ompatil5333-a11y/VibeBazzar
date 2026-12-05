import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META } from '../utils/categoryMap';
import { Search, X, ChevronDown, Tag, ArrowUpRight } from 'lucide-react';

const HighlightText = ({ text = '', query = '' }) => {
  const cleanQ = query.trim();
  if (!cleanQ) return <>{text}</>;
  const escaped = cleanQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = String(text).split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === cleanQ.toLowerCase() ? (
          <mark key={i} className="vb-search-highlight">{part}</mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

export const SearchBar = ({ variant = 'desktop' }) => {
  const {
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    openSearchPage,
    openCategoryPage,
    openProductPage,
    formatPrice
  } = useShop();

  const [suggestions, setSuggestions] = useState({ products: [], categories: [], brands: [] });
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Fetch live search suggestions (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSuggestions({ products: [], categories: [], brands: [] });
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products/suggestions?q=${encodeURIComponent(q)}`, {
          signal: controller.signal
        });
        const data = await res.json();
        if (data.success) {
          setSuggestions({
            products: data.products || [],
            categories: data.categories || [],
            brands: data.brands || []
          });
          setActiveIndex(-1);
        }
      } catch {}
    }, 160);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Flatten items for keyboard navigation
  const navigableItems = [
    ...suggestions.categories.map((c) => ({ type: 'category', item: c })),
    ...suggestions.products.map((p) => ({ type: 'product', item: p }))
  ];

  const handleSubmit = (e) => {
    e.preventDefault();
    setDropdownOpen(false);
    if (activeIndex >= 0 && navigableItems[activeIndex]) {
      const selected = navigableItems[activeIndex];
      if (selected.type === 'category') {
        openCategoryPage(selected.item.slug);
      } else {
        openProductPage(selected.item);
      }
      return;
    }
    openSearchPage(searchQuery, selectedCategory);
  };

  const handleKeyDown = (e) => {
    if (!dropdownOpen || navigableItems.length === 0) {
      if (e.key === 'Escape') setDropdownOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % navigableItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? navigableItems.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
    }
  };

  const hasResults =
    suggestions.products.length > 0 ||
    suggestions.categories.length > 0 ||
    suggestions.brands.length > 0;

  return (
    <div
      ref={containerRef}
      className={`vb-search-container ${variant === 'mobile' ? 'vb-search-mobile-container' : 'vb-search-desktop-container'}`}
    >
      <form
        className={`vb-search-form ${variant === 'mobile' ? 'vb-search-mobile' : ''}`}
        onSubmit={handleSubmit}
        role="search"
      >
        {variant === 'desktop' && (
          <div className="vb-search-select-wrap">
            <select
              aria-label="Search category"
              className="vb-search-select"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
            >
              <option value="all">All</option>
              {ALL_CATEGORIES_META.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
            <ChevronDown size={13} className="vb-search-select-caret" />
          </div>
        )}

        <input
          type="text"
          className="vb-search-input"
          placeholder={
            variant === 'mobile'
              ? 'Search iPhone, Samsung, Nike, Laptops...'
              : 'Search VibeBazzar.in for iPhone, Samsung, Nike, Laptops, Appliances...'
          }
          value={searchQuery}
          onFocus={() => {
            if (searchQuery.trim()) setDropdownOpen(true);
          }}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setDropdownOpen(Boolean(e.target.value.trim()));
          }}
          onKeyDown={handleKeyDown}
          aria-label="Search products"
          aria-autocomplete="list"
          aria-expanded={dropdownOpen}
        />

        {searchQuery && (
          <button
            type="button"
            className="vb-search-clear-btn"
            onClick={() => {
              setSearchQuery('');
              setSuggestions({ products: [], categories: [], brands: [] });
              setDropdownOpen(false);
            }}
            aria-label="Clear search"
            title="Clear search"
          >
            <X size={15} />
          </button>
        )}

        <button type="submit" className="vb-search-submit" aria-label="Search">
          <Search size={variant === 'mobile' ? 18 : 19} strokeWidth={2.4} />
        </button>
      </form>

      {/* Live Search Suggestions Dropdown */}
      {dropdownOpen && searchQuery.trim().length > 0 && (
        <div className="vb-suggestions-dropdown" role="listbox">
          {!hasResults ? (
            <div className="vb-suggestion-empty">
              No instant matches for &ldquo;{searchQuery.trim()}&rdquo;. Press <b>Enter</b> to search all catalog.
            </div>
          ) : (
            <>
              {/* Matching Categories */}
              {suggestions.categories.length > 0 && (
                <div className="vb-suggestion-group">
                  <div className="vb-suggestion-group-label">Matching Categories</div>
                  <div className="vb-suggestion-cat-pills">
                    {suggestions.categories.map((cat, idx) => (
                      <button
                        key={cat.slug}
                        type="button"
                        className={`vb-suggestion-cat-pill ${activeIndex === idx ? 'is-focused' : ''}`}
                        onClick={() => {
                          setDropdownOpen(false);
                          openCategoryPage(cat.slug);
                        }}
                      >
                        <Tag size={12} />
                        <span>in <HighlightText text={cat.name} query={searchQuery} /></span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Brands */}
              {suggestions.brands.length > 0 && (
                <div className="vb-suggestion-group">
                  <div className="vb-suggestion-group-label">Matching Brands</div>
                  <div className="vb-suggestion-cat-pills">
                    {suggestions.brands.map((brand) => (
                      <button
                        key={brand}
                        type="button"
                        className="vb-suggestion-cat-pill"
                        onClick={() => {
                          setDropdownOpen(false);
                          openSearchPage(brand);
                        }}
                      >
                        <span>Brand: <b><HighlightText text={brand} query={searchQuery} /></b></span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Products */}
              {suggestions.products.length > 0 && (
                <div className="vb-suggestion-group">
                  <div className="vb-suggestion-group-label">Products</div>
                  {suggestions.products.map((prod, pIdx) => {
                    const navIdx = suggestions.categories.length + pIdx;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        role="option"
                        aria-selected={activeIndex === navIdx}
                        className={`vb-suggestion-product ${activeIndex === navIdx ? 'is-focused' : ''}`}
                        onClick={() => {
                          setDropdownOpen(false);
                          openProductPage(prod);
                        }}
                      >
                        <img
                          src={prod.imageDefault}
                          alt={prod.title}
                          className="vb-suggestion-thumb"
                          onError={(e) => {
                            if (!e.target.dataset.fallbackApplied) {
                              e.target.dataset.fallbackApplied = '1';
                              e.target.src = '/images/products/fashion/mens-winter-bomber-jacket.webp';
                            }
                          }}
                        />
                        <div className="vb-suggestion-info">
                          <div className="vb-suggestion-title">
                            <HighlightText text={prod.title} query={searchQuery} />
                          </div>
                          <div className="vb-suggestion-meta">
                            <span className="vb-suggestion-brand">{prod.brand}</span>
                            <span>•</span>
                            <span className="vb-suggestion-price">{formatPrice(prod.price)}</span>
                          </div>
                        </div>
                        <ArrowUpRight size={15} className="vb-suggestion-arrow" />
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                className="vb-suggestion-view-all"
                onClick={() => {
                  setDropdownOpen(false);
                  openSearchPage(searchQuery, selectedCategory);
                }}
              >
                See all search results for &ldquo;{searchQuery.trim()}&rdquo; →
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
