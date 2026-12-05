import React, { useState } from 'react';
import { useShop } from '../context/ShopContext';
import {
  Search,
  MapPin,
  ShoppingCart,
  Menu,
  X,
  User,
  Heart,
  Package,
  Sun,
  Moon,
  ChevronDown,
  LogOut,
  ShieldCheck,
  Flame,
  HelpCircle
} from 'lucide-react';

const SEARCH_CATEGORIES = [
  { label: 'All', value: 'all' },
  { label: 'Mobiles', value: 'mobiles' },
  { label: 'Electronics', value: 'electronics' },
  { label: 'Fashion', value: 'fashion' },
  { label: 'Home & Kitchen', value: 'home-kitchen' },
  { label: 'Beauty', value: 'beauty' },
  { label: 'Grocery', value: 'grocery' },
  { label: 'Appliances', value: 'appliances' },
  { label: 'Sports', value: 'sports' },
  { label: 'Watches', value: 'watches' },
  { label: 'Footwear', value: 'footwear' }
];

const SECOND_NAV_ITEMS = [
  { label: 'Mobiles', slug: 'mobiles' },
  { label: 'Electronics', slug: 'electronics' },
  { label: 'Fashion', slug: 'fashion' },
  { label: 'Home & Kitchen', slug: 'home-kitchen' },
  { label: 'Beauty', slug: 'beauty' },
  { label: 'Grocery', slug: 'grocery' },
  { label: 'Appliances', slug: 'appliances' }
];

export const Header = () => {
  const {
    user,
    logout,
    cartCount,
    wishlistCount,
    setIsCartOpen,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    activePage,
    setActivePage,
    deliveryLocation,
    setDeliveryLocation
  } = useShop();

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [allCategoriesDrawerOpen, setAllCategoriesDrawerOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState(deliveryLocation?.pincode || '425001');
  const [cityInput, setCityInput] = useState(deliveryLocation?.city || 'Jalgaon');

  const navigateToCategory = (slug) => {
    setSelectedCategory(slug);
    setActivePage('home');
    setAllCategoriesDrawerOpen(false);
    setTimeout(() => {
      const target = document.getElementById('best-sellers-section') || document.getElementById('products-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (activePage !== 'home') setActivePage('home');
    setTimeout(() => {
      const target = document.getElementById('best-sellers-section') || document.getElementById('products-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleLocationSave = (e) => {
    e.preventDefault();
    if (pinInput.trim()) {
      setDeliveryLocation({
        city: cityInput.trim() || 'Jalgaon',
        pincode: pinInput.trim()
      });
    }
    setLocationModalOpen(false);
  };

  return (
    <header className="vb-header-shell" id="top">
      {/* 1. Primary Dark Navy Marketplace Header */}
      <div className="vb-header-main">
        <div className="vb-header-inner">
          {/* Left: Brand Logo + Delivery Location */}
          <div className="vb-header-left">
            <button
              type="button"
              className="vb-brand-btn"
              onClick={() => {
                setActivePage('home');
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              aria-label="VibeBazzar Home"
            >
              <img
                src="/assets/images/logo/vibe-3d-logo.jpg"
                alt="VibeBazzar"
                className="vb-brand-logo"
              />
              <span className="vb-brand-wordmark">
                Vibe<span className="vb-brand-accent">Bazzar</span>
                <span className="vb-brand-tld">.in</span>
              </span>
            </button>

            <button
              type="button"
              className="vb-deliver-btn"
              onClick={() => setLocationModalOpen(true)}
              title="Change delivery location"
            >
              <MapPin size={17} className="vb-deliver-icon" />
              <div className="vb-deliver-text">
                <span className="vb-deliver-top">Deliver to</span>
                <span className="vb-deliver-bottom">
                  {deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'}
                </span>
              </div>
            </button>
          </div>

          {/* Center: Large Search Capsule (Desktop & Tablet) */}
          <form className="vb-search-form vb-search-desktop" onSubmit={handleSearchSubmit}>
            <div className="vb-search-select-wrap">
              <select
                aria-label="Search category"
                className="vb-search-select"
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  if (activePage !== 'home') setActivePage('home');
                }}
              >
                {SEARCH_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="vb-search-select-caret" />
            </div>

            <input
              type="search"
              className="vb-search-input"
              placeholder="Search VibeBazzar.in for mobiles, fashion, electronics, deals..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activePage !== 'home') setActivePage('home');
              }}
              aria-label="Search products"
            />

            <button type="submit" className="vb-search-submit" aria-label="Search">
              <Search size={19} strokeWidth={2.4} />
            </button>
          </form>

          {/* Right: Currency/Theme + Account + Orders + Cart */}
          <div className="vb-header-right">
            {/* Compact Currency & Theme Controls */}
            <div className="vb-utility-pills">
              <select
                aria-label="Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="vb-header-currency"
              >
                <option value="INR">🇮🇳 INR ₹</option>
                <option value="USD">🇺🇸 USD $</option>
                <option value="EUR">🇪🇺 EUR €</option>
              </select>

              <button
                type="button"
                className="vb-theme-btn"
                onClick={toggleTheme}
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun size={15} color="#febd69" /> : <Moon size={15} />}
              </button>
            </div>

            {/* Account & Login */}
            <div className="vb-account-wrap">
              {user ? (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="vb-nav-action-btn"
                    onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  >
                    <span className="vb-action-line1">
                      Hello, {(user.fullName || user.username || 'User').split(' ')[0]}
                    </span>
                    <span className="vb-action-line2">
                      Account &amp; Lists <ChevronDown size={12} style={{ display: 'inline' }} />
                    </span>
                  </button>

                  {profileDropdownOpen && (
                    <div className="vb-account-dropdown">
                      <div className="vb-dropdown-user">
                        <strong>{user.fullName || user.username}</strong>
                        <span>{user.email}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('orders');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <Package size={14} /> My Orders
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('wishlist');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <Heart size={14} /> Saved Wishlist ({wishlistCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('admin');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <ShieldCheck size={14} /> Admin Studio
                      </button>
                      <button
                        type="button"
                        className="vb-dropdown-logout"
                        onClick={() => {
                          logout();
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <LogOut size={14} /> Sign Out
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="vb-nav-action-btn"
                  onClick={() => setActivePage('login')}
                  aria-label="Sign In or Register"
                >
                  <span className="vb-action-line1">Hello, Sign in</span>
                  <span className="vb-action-line2">Account &amp; Login</span>
                </button>
              )}
            </div>

            {/* Mobile Account Icon Button */}
            <button
              type="button"
              className="vb-mobile-icon-btn"
              onClick={() => (user ? setProfileDropdownOpen(!profileDropdownOpen) : setActivePage('login'))}
              aria-label="Account"
            >
              <User size={20} />
            </button>

            {/* My Orders */}
            <button
              type="button"
              className="vb-nav-action-btn vb-orders-btn"
              onClick={() => setActivePage('orders')}
              aria-label="My Orders"
            >
              <span className="vb-action-line1">Returns</span>
              <span className="vb-action-line2">&amp; Orders</span>
            </button>

            {/* Wishlist Quick Pill */}
            <button
              type="button"
              className="vb-wishlist-header-btn"
              onClick={() => setActivePage('wishlist')}
              title="Saved Wishlist"
              aria-label="Wishlist"
            >
              <Heart size={19} />
              {wishlistCount > 0 && <span className="vb-count-dot">{wishlistCount}</span>}
            </button>

            {/* Shopping Cart with Live Count */}
            <button
              type="button"
              className="vb-cart-header-btn"
              onClick={() => setIsCartOpen(true)}
              aria-label="Open Shopping Cart"
            >
              <div className="vb-cart-icon-wrap">
                <ShoppingCart size={24} />
                <span className="vb-cart-count-badge">{cartCount}</span>
              </div>
              <span className="vb-cart-label">Cart</span>
            </button>
          </div>
        </div>

        {/* Mobile Search Bar Row */}
        <div className="vb-search-mobile-wrap">
          <form className="vb-search-form vb-search-mobile" onSubmit={handleSearchSubmit}>
            <input
              type="search"
              className="vb-search-input"
              placeholder="Search VibeBazzar.in..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activePage !== 'home') setActivePage('home');
              }}
              aria-label="Mobile search products"
            />
            <button type="submit" className="vb-search-submit" aria-label="Search">
              <Search size={18} strokeWidth={2.4} />
            </button>
          </form>
        </div>

        {/* Mobile Location Strip */}
        <button
          type="button"
          className="vb-mobile-location-bar"
          onClick={() => setLocationModalOpen(true)}
        >
          <MapPin size={14} />
          <span>
            Deliver to <b>{deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'}</b>
          </span>
        </button>
      </div>

      {/* 2. Second Navigation Bar (Slate Navy) */}
      <nav className="vb-subnav" aria-label="Marketplace Categories">
        <div className="vb-subnav-inner">
          <button
            type="button"
            className={`vb-subnav-item vb-subnav-all ${activePage === 'home' && selectedCategory === 'all' ? 'active' : ''}`}
            onClick={() => setAllCategoriesDrawerOpen(true)}
          >
            <Menu size={16} />
            <span>All Categories</span>
          </button>

          {SECOND_NAV_ITEMS.map((item) => (
            <button
              key={item.slug}
              type="button"
              className={`vb-subnav-item ${activePage === 'home' && selectedCategory === item.slug ? 'active' : ''}`}
              onClick={() => navigateToCategory(item.slug)}
            >
              {item.label}
            </button>
          ))}

          <button
            type="button"
            className={`vb-subnav-item vb-subnav-deals ${activePage === 'deals' ? 'active' : ''}`}
            onClick={() => setActivePage('deals')}
          >
            <Flame size={14} color="#febd69" />
            <span>Today&apos;s Deals</span>
          </button>

          <button
            type="button"
            className={`vb-subnav-item vb-subnav-desktop-only ${activePage === 'support' ? 'active' : ''}`}
            onClick={() => setActivePage('support')}
          >
            <HelpCircle size={14} />
            <span>Customer Care</span>
          </button>
        </div>
      </nav>

      {/* All Categories Slide-Over Drawer */}
      {allCategoriesDrawerOpen && (
        <div className="vb-drawer-backdrop" onClick={() => setAllCategoriesDrawerOpen(false)}>
          <aside className="vb-categories-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="vb-drawer-top">
              <div className="vb-drawer-user">
                <User size={18} />
                <span>Hello, {user ? (user.fullName || user.username) : 'Sign in'}</span>
              </div>
              <button
                type="button"
                className="vb-drawer-close"
                onClick={() => setAllCategoriesDrawerOpen(false)}
                aria-label="Close categories menu"
              >
                <X size={20} />
              </button>
            </div>

            <div className="vb-drawer-body">
              <h4>Shop By Department</h4>
              <button type="button" onClick={() => navigateToCategory('all')}>All Products</button>
              {SECOND_NAV_ITEMS.map((item) => (
                <button key={item.slug} type="button" onClick={() => navigateToCategory(item.slug)}>
                  {item.label}
                </button>
              ))}
              <button type="button" onClick={() => navigateToCategory('sports')}>Sports &amp; Fitness</button>
              <button type="button" onClick={() => navigateToCategory('watches')}>Smartwatches</button>
              <button type="button" onClick={() => navigateToCategory('footwear')}>Footwear</button>

              <hr />
              <h4>Programs &amp; Features</h4>
              <button type="button" onClick={() => { setActivePage('deals'); setAllCategoriesDrawerOpen(false); }}>
                Today&apos;s Deals
              </button>
              <button type="button" onClick={() => { setActivePage('orders'); setAllCategoriesDrawerOpen(false); }}>
                My Orders &amp; Tracking
              </button>
              <button type="button" onClick={() => { setActivePage('wishlist'); setAllCategoriesDrawerOpen(false); }}>
                Saved Wishlist ({wishlistCount})
              </button>
              <button type="button" onClick={() => { setActivePage('support'); setAllCategoriesDrawerOpen(false); }}>
                24x7 Customer Service
              </button>
              <button type="button" onClick={() => { setActivePage('admin'); setAllCategoriesDrawerOpen(false); }}>
                Admin &amp; Merchant Studio
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Delivery Location Pincode Modal */}
      {locationModalOpen && (
        <div className="vb-drawer-backdrop" onClick={() => setLocationModalOpen(false)}>
          <div className="vb-location-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="vb-location-header">
              <h3>Choose your location</h3>
              <button type="button" onClick={() => setLocationModalOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleLocationSave} className="vb-location-body">
              <p>Select a delivery location to see product availability and express delivery options.</p>
              <label>
                City
                <input
                  type="text"
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  placeholder="Jalgaon"
                />
              </label>
              <label>
                PIN Code
                <input
                  type="text"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="425001"
                />
              </label>
              <button type="submit" className="vb-btn-cart" style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>
                Apply Location
              </button>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
