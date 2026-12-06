import React, { useState } from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META } from '../utils/categoryMap';
import { SearchBar } from './SearchBar';
import {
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

const SECOND_NAV_ITEMS = [
  { label: 'Mobiles', slug: 'mobiles' },
  { label: 'Electronics', slug: 'electronics' },
  { label: 'Fashion', slug: 'fashion' },
  { label: 'Home & Kitchen', slug: 'home-kitchen' },
  { label: 'Beauty', slug: 'beauty' },
  { label: 'Grocery', slug: 'grocery' },
  { label: 'Appliances', slug: 'appliances' },
  { label: 'Sports', slug: 'sports' },
  { label: 'Accessories', slug: 'accessories' }
];

export const Header = () => {
  const {
    user,
    logout,
    cartCount,
    wishlistCount,
    setIsCartOpen,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    activePage,
    setActivePage,
    requireAuthForPage,
    openCategoryPage,
    deliveryLocation,
    setDeliveryLocation
  } = useShop();

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [allCategoriesDrawerOpen, setAllCategoriesDrawerOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState(deliveryLocation?.pincode || '425001');
  const [cityInput, setCityInput] = useState(deliveryLocation?.city || 'Jalgaon');

  const navigateToCategory = (slug) => {
    setAllCategoriesDrawerOpen(false);
    openCategoryPage(slug);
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

          {/* Center: Global Search Bar with Live Autocomplete Suggestions */}
          <SearchBar variant="desktop" />

          {/* Right: Currency/Theme + Account + Orders + Cart */}
          <div className="vb-header-right">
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
                      Hello, {(user.fullName || user.username || 'Shopper').split(' ')[0]}
                    </span>
                    <span className="vb-action-line2">
                      My Account <ChevronDown size={12} style={{ display: 'inline' }} />
                    </span>
                  </button>

                  {profileDropdownOpen && (
                    <div className="vb-account-dropdown">
                      <div className="vb-dropdown-user">
                        <strong>{user.fullName || user.username}</strong>
                        <span>{user.phone || user.email}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          requireAuthForPage('account');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <User size={14} /> My Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          requireAuthForPage('orders');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <Package size={14} /> My Orders
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          requireAuthForPage('wishlist');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <Heart size={14} /> My Wishlist ({wishlistCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          requireAuthForPage('addresses');
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <MapPin size={14} /> Addresses
                      </button>
                      {user.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePage('admin');
                            setProfileDropdownOpen(false);
                          }}
                        >
                          <ShieldCheck size={14} /> Admin Studio
                        </button>
                      )}
                      <button
                        type="button"
                        className="vb-dropdown-logout"
                        onClick={() => {
                          logout();
                          setProfileDropdownOpen(false);
                        }}
                      >
                        <LogOut size={14} /> Logout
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

            <button
              type="button"
              className="vb-mobile-icon-btn"
              onClick={() => (user ? requireAuthForPage('account') : setActivePage('login'))}
              aria-label={user ? 'My Account' : 'Sign In'}
            >
              <User size={20} />
            </button>

            <button
              type="button"
              className="vb-nav-action-btn vb-orders-btn"
              onClick={() => requireAuthForPage('orders', 'Please login with your mobile number to view your orders.')}
              aria-label="My Orders"
            >
              <span className="vb-action-line1">Returns</span>
              <span className="vb-action-line2">&amp; Orders</span>
            </button>

            <button
              type="button"
              className="vb-wishlist-header-btn"
              onClick={() => requireAuthForPage('wishlist', 'Please login with your mobile number to view your saved wishlist.')}
              title="Saved Wishlist"
              aria-label="Wishlist"
            >
              <Heart size={19} />
              {wishlistCount > 0 && <span className="vb-count-dot">{wishlistCount}</span>}
            </button>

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

        {/* Mobile Search Bar with Live Suggestions */}
        <div className="vb-search-mobile-wrap">
          <SearchBar variant="mobile" />
        </div>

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
              className={`vb-subnav-item ${activePage === 'category' && selectedCategory === item.slug ? 'active' : ''}`}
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
              <h4>Shop By Category (12 Departments)</h4>
              <button type="button" onClick={() => navigateToCategory('all')}>All Products (Storefront)</button>
              {ALL_CATEGORIES_META.map((cat) => (
                <button key={cat.slug} type="button" onClick={() => navigateToCategory(cat.slug)}>
                  {cat.name}
                </button>
              ))}

              <hr />
              <h4>Programs &amp; Features</h4>
              <button type="button" onClick={() => { setActivePage('deals'); setAllCategoriesDrawerOpen(false); }}>
                Today&apos;s Deals
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('account'); }}>
                My Profile &amp; Account
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('orders'); }}>
                My Orders &amp; Tracking
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('wishlist'); }}>
                My Wishlist ({wishlistCount})
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('addresses'); }}>
                Saved Addresses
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
