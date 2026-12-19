import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  BookOpen,
  Briefcase,
  Car,
  Dumbbell,
  Gamepad2,
  Grid,
  Headphones,
  Heart,
  Home,
  Laptop,
  MapPin,
  MessageCircle,
  Monitor,
  Package,
  PlusCircle,
  Refrigerator,
  Search,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  Smartphone,
  Store,
  Tablet,
  User,
  Watch,
  X,
  Armchair
} from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { formatINR, formatRelativeTime, relovedRequest } from '../../utils/relovedApi';

const ICON_MAP = {
  Car,
  Bike,
  Smartphone,
  Tablet,
  Laptop,
  Monitor,
  Headphones,
  Armchair,
  Refrigerator,
  Shirt,
  Watch,
  Gamepad2,
  BookOpen,
  Dumbbell,
  Briefcase,
  Package
};

export const getCategoryIcon = (iconName, size = 18) => {
  const Icon = ICON_MAP[iconName] || Package;
  return <Icon size={size} />;
};

const CITIES = ['All India', 'Mumbai', 'Pune', 'Jalgaon', 'Bengaluru', 'Delhi', 'Hyderabad', 'Chennai', 'Ahmedabad'];

export const ReLovedHeader = ({
  categories = [],
  selectedCity,
  onCityChange,
  unreadMessagesCount = 0,
  wishlistCount = 0
}) => {
  const { relovedUser: user, setActivePage, navigateReloved, relovedPath, setToast } = useShop();
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState(null);
  const [showSugg, setShowSugg] = useState(false);
  const [recentSearches, setRecentSearches] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('reloved_recent_searches') || '[]');
    } catch {
      return [];
    }
  });
  const searchBoxRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setShowSugg(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const handle = setTimeout(async () => {
      try {
        const res = await relovedRequest(`/listings/suggestions?q=${encodeURIComponent(searchInput.trim())}`);
        setSuggestions(res.data || null);
      } catch {
        setSuggestions(null);
      }
    }, 180);
    return () => clearTimeout(handle);
  }, [searchInput]);

  const submitSearch = (qVal) => {
    const q = String(qVal ?? searchInput).trim();
    if (q) {
      const updated = [q, ...recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
      setRecentSearches(updated);
      try {
        localStorage.setItem('reloved_recent_searches', JSON.stringify(updated));
      } catch {}
    }
    setShowSugg(false);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (selectedCity && selectedCity !== 'All India') params.set('city', selectedCity);
    navigateReloved(`/reloved/search${params.toString() ? `?${params.toString()}` : ''}`);
  };

  const studioUser = (() => {
    try {
      const raw = localStorage.getItem('vibe_admin_user') || sessionStorage.getItem('vibe_admin_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const isAdminUser =
    (user && ['admin', 'super_admin'].includes(String(user.role || '').toLowerCase())) ||
    (studioUser && ['admin', 'super_admin'].includes(String(studioUser.role || '').toLowerCase()));

  return (
    <header className="rl-header">
      <div className="rl-top-strip">
        <div className="rl-container rl-top-strip-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rl-store-switch-btn"
              onClick={() => setActivePage('home')}
            >
              <ArrowLeft size={13} />
              <span>Back to VibeBazzar Store</span>
            </button>
            <span style={{ color: '#C7C3DC' }}>
              Verified Community Marketplace • Buy &amp; Sell Pre-Loved Locally
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rl-store-switch-btn"
              onClick={() => navigateReloved('/reloved/seller/dashboard')}
            >
              <Store size={13} />
              <span>Seller Dashboard</span>
            </button>
            {isAdminUser && (
              <button
                type="button"
                className="rl-store-switch-btn"
                style={{ background: '#7655D9', color: '#fff', borderColor: '#7655D9' }}
                onClick={() => navigateReloved('/reloved/admin')}
              >
                <ShieldCheck size={13} />
                <span>ReLoved Admin</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="rl-container rl-header-main">
        <button
          type="button"
          className="rl-brand-btn"
          onClick={() => navigateReloved('/reloved')}
          aria-label="VibeBazzar ReLoved Home"
        >
          <img
            src="/assets/images/logo/vibe-3d-logo.jpg"
            alt="VibeBazzar ReLoved"
            className="rl-brand-logo"
          />
          <span className="rl-brand-text">
            <span className="rl-brand-title">VibeBazzar</span>
            <span className="rl-brand-sub">ReLoved</span>
          </span>
        </button>

        <div className="rl-city-select-wrap" title="Select Marketplace Location">
          <MapPin size={15} color="#C7BAFF" />
          <select
            className="rl-city-select"
            aria-label="Location filter"
            value={selectedCity}
            onChange={(e) => {
              onCityChange(e.target.value);
              setToast?.({ type: 'info', message: `Location set to ${e.target.value}` });
            }}
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="rl-search-wrap" ref={searchBoxRef}>
          <form
            className="rl-search-box"
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(searchInput);
            }}
          >
            <input
              type="text"
              className="rl-search-input"
              placeholder="Search pre-loved iPhones, Royal Enfield, MacBooks, sofas..."
              value={searchInput}
              onFocus={() => setShowSugg(true)}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setShowSugg(true);
              }}
              aria-label="Search ReLoved listings"
            />
            {searchInput && (
              <button
                type="button"
                className="rl-search-clear"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
            <button type="submit" className="rl-search-submit">
              <Search size={15} />
              <span>Search</span>
            </button>
          </form>

          {showSugg && suggestions && (
            <div className="rl-suggestions-dd" role="listbox">
              {suggestions.listings?.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#858585', padding: '4px 8px' }}>
                    MATCHING LISTINGS
                  </div>
                  {suggestions.listings.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="rl-sugg-row"
                      onClick={() => {
                        setShowSugg(false);
                        navigateReloved(`/reloved/product/${item.id}`);
                      }}
                    >
                      <img src={item.coverImage} alt="" className="rl-sugg-thumb" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13, color: '#151C2C', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#858585' }}>
                          {item.brand || item.categorySlug} • {item.city}
                        </div>
                      </div>
                      <strong style={{ fontSize: 13, color: '#7655D9' }}>{formatINR(item.sellingPrice)}</strong>
                    </button>
                  ))}
                </div>
              )}

              {recentSearches.length > 0 && (
                <div style={{ marginTop: 6, padding: '6px 8px', borderTop: '1px solid #EAE7F5' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#858585', marginBottom: 6 }}>
                    RECENT &amp; POPULAR SEARCHES
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {[...new Set([...recentSearches, ...(suggestions.popularSearches || [])])].slice(0, 6).map((term) => (
                      <button
                        key={term}
                        type="button"
                        className="rl-cat-pill"
                        onClick={() => {
                          setSearchInput(term);
                          submitSearch(term);
                        }}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rl-header-actions">
          <button
            type="button"
            className="rl-nav-icon-btn"
            onClick={() => navigateReloved('/reloved/messages')}
            title="Messages & Offers"
          >
            <MessageCircle size={17} />
            <span className="rl-desktop-only-label">Messages</span>
            {unreadMessagesCount > 0 && <span className="rl-badge-pill">{unreadMessagesCount}</span>}
          </button>

          <button
            type="button"
            className="rl-nav-icon-btn"
            onClick={() => navigateReloved('/reloved/wishlist')}
            title="ReLoved Wishlist"
          >
            <Heart size={17} />
            <span className="rl-desktop-only-label">Wishlist</span>
            {wishlistCount > 0 && <span className="rl-badge-pill">{wishlistCount}</span>}
          </button>

          <button
            type="button"
            className="rl-nav-icon-btn"
            onClick={() => navigateReloved(user ? '/reloved/account' : '/reloved/login')}
            title={user ? 'My ReLoved Account' : 'ReLoved Login / Signup'}
          >
            <User size={17} />
            <span className="rl-desktop-only-label">
              {user ? (user.fullName || user.email || 'ReLoved').split(' ')[0] : 'ReLoved Login'}
            </span>
          </button>

          <button
            type="button"
            className="rl-sell-cta"
            onClick={() => navigateReloved('/reloved/sell')}
          >
            <PlusCircle size={17} />
            <span>+ Sell Product</span>
          </button>
        </div>
      </div>

      <div className="rl-cat-strip">
        <div className="rl-container rl-cat-strip-inner">
          <button
            type="button"
            className={`rl-cat-pill ${relovedPath === '/reloved' ? 'is-active' : ''}`}
            onClick={() => navigateReloved('/reloved')}
          >
            All Categories
          </button>
          {categories.map((cat) => {
            const active = relovedPath.toLowerCase() === `/reloved/category/${cat.slug}`;
            return (
              <button
                key={cat.slug}
                type="button"
                className={`rl-cat-pill ${active ? 'is-active' : ''}`}
                onClick={() => navigateReloved(`/reloved/category/${cat.slug}`)}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};

export const ReLovedMobileNav = ({ unreadCount = 0 }) => {
  const { relovedUser: user, navigateReloved, relovedPath } = useShop();
  const clean = String(relovedPath || '').toLowerCase();

  return (
    <nav className="rl-mobile-dock" aria-label="ReLoved Mobile Navigation">
      <button
        type="button"
        className={`rl-mob-dock-btn ${clean === '/reloved' ? 'is-active' : ''}`}
        onClick={() => navigateReloved('/reloved')}
      >
        <Home size={18} />
        <span>Home</span>
      </button>
      <button
        type="button"
        className={`rl-mob-dock-btn ${clean.startsWith('/reloved/category') || clean.startsWith('/reloved/search') ? 'is-active' : ''}`}
        onClick={() => navigateReloved('/reloved/search')}
      >
        <Grid size={18} />
        <span>Categories</span>
      </button>
      <button
        type="button"
        className="rl-mob-dock-btn is-active"
        onClick={() => navigateReloved('/reloved/sell')}
      >
        <span className="rl-mob-sell-pill">
          <PlusCircle size={17} />
        </span>
        <span>Sell</span>
      </button>
      <button
        type="button"
        className={`rl-mob-dock-btn ${clean.startsWith('/reloved/messages') ? 'is-active' : ''}`}
        onClick={() => navigateReloved('/reloved/messages')}
      >
        <MessageCircle size={18} />
        <span>Messages{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
      </button>
      <button
        type="button"
        className={`rl-mob-dock-btn ${clean === '/reloved/account' || clean === '/reloved/login' ? 'is-active' : ''}`}
        onClick={() => navigateReloved(user ? '/reloved/account' : '/reloved/login')}
      >
        <User size={18} />
        <span>{user ? 'Account' : 'Sign In'}</span>
      </button>
    </nav>
  );
};

export const ReLovedListingCard = ({ listing, onToggleWishlist }) => {
  const { navigateReloved } = useShop();
  if (!listing) return null;

  const hasDiscount =
    Number(listing.originalPrice || 0) > Number(listing.sellingPrice || 0);

  return (
    <article
      className="rl-card"
      onClick={() => navigateReloved(`/reloved/product/${listing.id}`)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') navigateReloved(`/reloved/product/${listing.id}`);
      }}
    >
      <div className="rl-card-media">
        <img
          src={listing.coverImage || '/assets/images/logo/vibe-3d-logo.jpg'}
          alt={listing.title}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.src = '/assets/images/logo/vibe-3d-logo.jpg';
          }}
        />
        <span className="rl-cond-badge">{listing.condition}</span>
        {listing.status === 'sold' && <span className="rl-sold-overlay">SOLD</span>}
        <button
          type="button"
          className={`rl-wish-btn ${listing.isWishlisted ? 'is-active' : ''}`}
          aria-label={listing.isWishlisted ? 'Remove from ReLoved wishlist' : 'Save to ReLoved wishlist'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist?.(listing.id);
          }}
        >
          <Heart size={16} fill={listing.isWishlisted ? '#DC2626' : 'none'} />
        </button>
      </div>

      <div className="rl-card-body">
        <div className="rl-card-price-row">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
            <span className="rl-card-price">{formatINR(listing.sellingPrice)}</span>
            {hasDiscount && (
              <span className="rl-card-mrp">{formatINR(listing.originalPrice)}</span>
            )}
          </div>
          {listing.isNegotiable && <span className="rl-neg-pill">Negotiable</span>}
        </div>

        <h3 className="rl-card-title">{listing.title}</h3>

        {listing.seller?.isVerified && (
          <div>
            <span className="rl-verified-chip">
              <ShieldCheck size={12} /> Verified Seller
            </span>
          </div>
        )}

        <div className="rl-card-meta">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <MapPin size={12} />
            {[listing.locality, listing.city].filter(Boolean).join(', ') || 'India'}
          </span>
          <span>{formatRelativeTime(listing.createdAt)}</span>
        </div>
      </div>
    </article>
  );
};

export const ReLovedSafetyBanner = () => (
  <div className="rl-safety-box">
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <ShieldAlert size={18} color="#7655D9" style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <strong style={{ color: '#151C2C' }}>Trade Safe on VibeBazzar ReLoved:</strong> Never share
        banking OTPs, passwords, or UPI PINs. Always inspect pre-owned items in person at well-lit
        public places before completing payment. Accepting an offer agrees on price — VibeBazzar
        never asks you to pay via external QR links.
      </div>
    </div>
  </div>
);
