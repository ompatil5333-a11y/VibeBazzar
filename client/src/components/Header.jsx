import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META } from '../utils/categoryMap';
import { SearchBar } from './SearchBar';
import { LocationPickerModal } from './LocationPickerModal';
import {
  MapPin,
  ShoppingBag,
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
  HelpCircle,
  Store,
  Bell,
  Globe,
  Sparkles,
  ArrowRight
} from 'lucide-react';

const PARTNER_BRANDS = [
  { name: 'Apple', tag: 'iPhones & Mac' },
  { name: 'Samsung', tag: 'Galaxy & Appliances' },
  { name: 'Sony', tag: 'Audio & Bravia' },
  { name: 'Nike', tag: 'Footwear & Active' },
  { name: 'Adidas', tag: 'Sneakers & Sport' },
  { name: 'Puma', tag: 'Streetwear & Gear' },
  { name: 'boAt', tag: 'Airdopes & Watches' },
  { name: 'JBL', tag: 'Speakers & Sound' },
  { name: 'HP', tag: 'Laptops & Work' },
  { name: 'Lenovo', tag: 'Ideapad & Tablets' },
  { name: 'Prestige', tag: 'Home & Kitchen' },
  { name: 'Minimalist', tag: 'Beauty & Skincare' }
];

const QUICK_MOBILE_CATS = [
  { label: 'All Categories', slug: 'all' },
  { label: 'Fashion', slug: 'fashion' },
  { label: 'Electronics', slug: 'electronics' },
  { label: 'Home & Kitchen', slug: 'home-kitchen' },
  { label: 'Beauty', slug: 'beauty-personal-care' },
  { label: 'Footwear', slug: 'footwear' },
  { label: 'Grocery', slug: 'grocery-gourmet' },
  { label: 'Kids Wear', slug: 'kids-wear' },
  { label: 'Accessories', slug: 'bags-accessories' },
  { label: "Today's Deals", slug: 'deals', isDeals: true }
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
    navigateReloved,
    setAuthMode,
    requireAuthForPage,
    openAccountTab,
    openCategoryPage,
    openSearchPage,
    deliveryLocation,
    isLocationModalOpen,
    setIsLocationModalOpen
  } = useShop();

  const [loginMenuOpen, setLoginMenuOpen] = useState(false);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [allCategoriesDrawerOpen, setAllCategoriesDrawerOpen] = useState(false);

  const loginRef = useRef(null);
  const catRef = useRef(null);
  const brandRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (loginRef.current && !loginRef.current.contains(e.target)) setLoginMenuOpen(false);
      if (catRef.current && !catRef.current.contains(e.target)) setCatMenuOpen(false);
      if (brandRef.current && !brandRef.current.contains(e.target)) setBrandMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifMenuOpen(false);
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setLoginMenuOpen(false);
        setCatMenuOpen(false);
        setBrandMenuOpen(false);
        setNotifMenuOpen(false);
        setAllCategoriesDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const userRole = String(user?.role || '').toLowerCase();
  const hasStudioAccess = ['super_admin', 'admin', 'merchant'].includes(userRole);

  const goToAuth = (mode = 'login') => {
    setLoginMenuOpen(false);
    if (typeof setAuthMode === 'function') setAuthMode(mode);
    setActivePage('login');
  };

  const navigateHome = () => {
    setActivePage('home');
    setSelectedCategory('all');
    setSearchQuery('');
  };

  return (
    <header className="vb-header-shell vb-cliq-header-shell" id="top">
      {/* Desktop & Tablet CLiQ-Inspired Dual-Level Luxury Charcoal + Black Header */}
      <div className="vb-cliq-desktop-wrap">
        <div className="vb-cliq-outer-grid">
          {/* LEFT: Full-Height Original VibeBazzar Brand Lockup */}
          <div className="vb-cliq-brand-col">
            <button
              type="button"
              className="vb-cliq-brand-btn"
              onClick={navigateHome}
              aria-label="VibeBazzar Home"
            >
              <img
                src="/assets/images/logo/vibe-3d-logo.jpg"
                alt="VibeBazzar"
                className="vb-cliq-logo-img"
              />
              <span className="vb-cliq-wordmark-stack">
                <span className="vb-cliq-brand-top">VIBE</span>
                <span className="vb-cliq-brand-bottom">
                  <span className="vb-cliq-accent-b">Bazzar</span>
                  <span className="vb-cliq-accent-in">.in</span>
                </span>
              </span>
            </button>
          </div>

          {/* RIGHT: 2-Row Stack (Row 1 Pure Black Utility Bar + Row 2 Charcoal Main Nav & Search) */}
          <div className="vb-cliq-right-stack">
            {/* Row 1: Pure Black Top Utility Strip (#000000) */}
            <div className="vb-cliq-top-bar">
              <div className="vb-cliq-top-bar-inner">
                <div className="vb-cliq-top-left">
                  <button
                    type="button"
                    className="vb-cliq-top-link vb-cliq-luxe-link"
                    onClick={() => setActivePage('deals')}
                  >
                    <Sparkles size={12} color="#ff3b7f" />
                    <span>VibeBazzar Luxe</span>
                  </button>
                  <button
                    type="button"
                    className="vb-cliq-top-link"
                    style={{ color: '#c4b5fd', fontWeight: 700 }}
                    onClick={() => navigateReloved('/reloved')}
                  >
                    <span>VibeBazzar ReLoved</span>
                  </button>
                  <button
                    type="button"
                    className="vb-cliq-top-loc-btn"
                    onClick={() => setIsLocationModalOpen(true)}
                    title="Change Google Maps delivery location"
                  >
                    <MapPin size={12} />
                    <span>
                      {deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'}
                    </span>
                  </button>
                </div>

                <div className="vb-cliq-top-right">
                  <button
                    type="button"
                    className="vb-cliq-top-link"
                    onClick={() => (user ? openAccountTab('overview') : setActivePage('deals'))}
                  >
                    VibeRewards
                  </button>
                  <button
                    type="button"
                    className="vb-cliq-top-link"
                    onClick={() => setActivePage('admin')}
                  >
                    Seller Studio
                  </button>
                  <button
                    type="button"
                    className="vb-cliq-top-link"
                    onClick={() => setActivePage('support')}
                  >
                    VibeCare
                  </button>
                  <button
                    type="button"
                    className="vb-cliq-top-link"
                    onClick={() => requireAuthForPage('orders', 'Please sign in to track your orders.')}
                  >
                    Track Orders
                  </button>

                  {/* Auth / Account Trigger */}
                  <div
                    ref={loginRef}
                    className="vb-cliq-rel"
                    onMouseEnter={() => setLoginMenuOpen(true)}
                    onMouseLeave={() => setLoginMenuOpen(false)}
                  >
                    {user ? (
                      <button
                        type="button"
                        className="vb-cliq-top-link vb-cliq-top-user-btn"
                        onClick={() => setLoginMenuOpen((v) => !v)}
                        aria-expanded={loginMenuOpen}
                      >
                        <img
                          src={user.profileImage || '/assets/images/logo/vibe-3d-logo.jpg'}
                          alt={user.fullName || 'Account'}
                          className="vb-cliq-mini-avatar"
                          onError={(e) => {
                            e.currentTarget.src = '/assets/images/logo/vibe-3d-logo.jpg';
                          }}
                        />
                        <span>Hi, {(user.fullName || user.username || 'User').split(' ')[0]}</span>
                        <ChevronDown size={12} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="vb-cliq-top-link vb-cliq-auth-trigger"
                        onClick={() => setLoginMenuOpen((v) => !v)}
                        aria-expanded={loginMenuOpen}
                      >
                        Sign in / Sign Up
                      </button>
                    )}

                    {loginMenuOpen && (
                      <div className="vb-cliq-dropdown vb-cliq-account-dd" role="menu">
                        {user ? (
                          <div className="vb-cliq-dd-user-head">
                            <strong>{user.fullName || user.username}</strong>
                            <span>{user.email || user.phone}</span>
                          </div>
                        ) : (
                          <div className="vb-cliq-dd-auth-cta-row">
                            <button
                              type="button"
                              className="vb-cliq-dd-primary-cta"
                              onClick={() => goToAuth('login')}
                            >
                              Sign In / Login
                            </button>
                            <button
                              type="button"
                              className="vb-cliq-dd-link-btn"
                              onClick={() => goToAuth('register')}
                            >
                              New customer? Create Account →
                            </button>
                          </div>
                        )}
                        <button type="button" onClick={() => { setLoginMenuOpen(false); requireAuthForPage('account'); }}>
                          <User size={14} /> My Account &amp; Profile
                        </button>
                        <button type="button" onClick={() => { setLoginMenuOpen(false); requireAuthForPage('orders'); }}>
                          <Package size={14} /> My Orders
                        </button>
                        <button type="button" onClick={() => { setLoginMenuOpen(false); requireAuthForPage('wishlist'); }}>
                          <Heart size={14} /> Saved Wishlist ({wishlistCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginMenuOpen(false);
                            if (user) openAccountTab('addresses');
                            else goToAuth('login');
                          }}
                        >
                          <MapPin size={14} /> Saved Addresses
                        </button>
                        {hasStudioAccess && (
                          <button type="button" onClick={() => { setLoginMenuOpen(false); setActivePage('admin'); }}>
                            <Store size={14} /> Admin &amp; Merchant Studio
                          </button>
                        )}
                        {user && (
                          <button
                            type="button"
                            className="vb-cliq-dd-logout"
                            onClick={() => {
                              setLoginMenuOpen(false);
                              logout();
                            }}
                          >
                            <LogOut size={14} /> Logout
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Row 2: Charcoal Main Nav Bar (#212121) — Categories, Brands, Dark Search Box, Bell, Wishlist, Bag */}
            <div className="vb-cliq-main-bar">
              <div className="vb-cliq-main-bar-inner">
                <div className="vb-cliq-nav-menus">
                  {/* Categories Mega Dropdown */}
                  <div
                    ref={catRef}
                    className="vb-cliq-rel"
                    onMouseEnter={() => { setCatMenuOpen(true); setBrandMenuOpen(false); }}
                    onMouseLeave={() => setCatMenuOpen(false)}
                  >
                    <button
                      type="button"
                      className={`vb-cliq-nav-trigger ${catMenuOpen ? 'open' : ''}`}
                      onClick={() => setCatMenuOpen((v) => !v)}
                      aria-expanded={catMenuOpen}
                    >
                      <span>Categories</span>
                      <ChevronDown size={15} className={`vb-cliq-chevron ${catMenuOpen ? 'rotated' : ''}`} />
                    </button>

                    {catMenuOpen && (
                      <div className="vb-cliq-megamenu" role="menu">
                        <div className="vb-cliq-mega-header">
                          <span>Shop All Departments</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCatMenuOpen(false);
                              openCategoryPage('all');
                            }}
                          >
                            View Complete Catalog <ArrowRight size={13} />
                          </button>
                        </div>
                        <div className="vb-cliq-mega-grid">
                          {ALL_CATEGORIES_META.map((cat) => (
                            <button
                              key={cat.slug}
                              type="button"
                              className={`vb-cliq-mega-card ${selectedCategory === cat.slug && activePage === 'category' ? 'active' : ''}`}
                              onClick={() => {
                                setCatMenuOpen(false);
                                openCategoryPage(cat.slug);
                              }}
                            >
                              <img
                                src={cat.image}
                                alt={cat.name}
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                              <div>
                                <strong>{cat.name}</strong>
                                <span>{cat.subtitle}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                        <div className="vb-cliq-mega-footer">
                          <button type="button" onClick={() => { setCatMenuOpen(false); setActivePage('deals'); }}>
                            <Flame size={14} color="#fb7185" /> Today&apos;s Flash Deals &amp; Offers
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Brands Mega Dropdown */}
                  <div
                    ref={brandRef}
                    className="vb-cliq-rel"
                    onMouseEnter={() => { setBrandMenuOpen(true); setCatMenuOpen(false); }}
                    onMouseLeave={() => setBrandMenuOpen(false)}
                  >
                    <button
                      type="button"
                      className={`vb-cliq-nav-trigger ${brandMenuOpen ? 'open' : ''}`}
                      onClick={() => setBrandMenuOpen((v) => !v)}
                      aria-expanded={brandMenuOpen}
                    >
                      <span>Brands</span>
                      <ChevronDown size={15} className={`vb-cliq-chevron ${brandMenuOpen ? 'rotated' : ''}`} />
                    </button>

                    {brandMenuOpen && (
                      <div className="vb-cliq-megamenu vb-cliq-brands-mega" role="menu">
                        <div className="vb-cliq-mega-header">
                          <span>Official Partner Brands</span>
                          <span>Click any brand to explore</span>
                        </div>
                        <div className="vb-cliq-brands-grid">
                          {PARTNER_BRANDS.map((b) => (
                            <button
                              key={b.name}
                              type="button"
                              className="vb-cliq-brand-chip"
                              onClick={() => {
                                setBrandMenuOpen(false);
                                openSearchPage(b.name, 'all');
                              }}
                            >
                              <strong>{b.name}</strong>
                              <span>{b.tag}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Wide Dark Search Input with Magnifying Glass + Voice Search Mic */}
                <div className="vb-cliq-search-slot">
                  <SearchBar variant="desktop" />
                </div>

                {/* Minimalist Right Icons: Bell (Notifications + Currency/Theme), Heart (Wishlist), ShoppingBag (Cart) */}
                <div className="vb-cliq-icons">
                  <div
                    ref={notifRef}
                    className="vb-cliq-rel"
                    onMouseEnter={() => setNotifMenuOpen(true)}
                    onMouseLeave={() => setNotifMenuOpen(false)}
                  >
                    <button
                      type="button"
                      className="vb-cliq-icon-btn"
                      onClick={() => setNotifMenuOpen((v) => !v)}
                      aria-label="Notifications & Preferences"
                      title="Alerts, Currency & Theme"
                    >
                      <Bell size={20} strokeWidth={1.7} />
                    </button>

                    {notifMenuOpen && (
                      <div className="vb-cliq-dropdown vb-cliq-notif-dd" role="menu">
                        <div className="vb-cliq-dd-section-title">Preferences &amp; Alerts</div>
                        <button type="button" onClick={() => { setNotifMenuOpen(false); setActivePage('deals'); }}>
                          <Flame size={14} color="#ec4899" /> Today&apos;s Hot Deals Live Now
                        </button>
                        <button type="button" onClick={() => { setNotifMenuOpen(false); setIsLocationModalOpen(true); }}>
                          <MapPin size={14} /> Location: {deliveryLocation?.city || 'Jalgaon'} ({deliveryLocation?.pincode || '425001'})
                        </button>
                        <div className="vb-cliq-currency-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <Globe size={14} /> Currency
                          </span>
                          <select
                            aria-label="Currency"
                            value={currency}
                            onChange={(e) => setCurrency(e.target.value)}
                            className="vb-cliq-currency-select"
                          >
                            <option value="INR">🇮🇳 INR ₹</option>
                            <option value="USD">🇺🇸 USD $</option>
                            <option value="EUR">🇪🇺 EUR €</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            toggleTheme();
                            setNotifMenuOpen(false);
                          }}
                        >
                          {theme === 'dark' ? <Sun size={14} color="#fbbf24" /> : <Moon size={14} />}
                          <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="vb-cliq-icon-btn"
                    onClick={() => requireAuthForPage('wishlist', 'Please sign in to view your saved wishlist.')}
                    aria-label="Wishlist"
                    title="Wishlist"
                  >
                    <Heart size={20} strokeWidth={1.7} />
                    {wishlistCount > 0 && <span className="vb-cliq-badge">{wishlistCount}</span>}
                  </button>

                  <button
                    type="button"
                    className="vb-cliq-icon-btn"
                    onClick={() => setIsCartOpen(true)}
                    aria-label="Open Shopping Bag"
                    title="Shopping Bag"
                  >
                    <ShoppingBag size={20} strokeWidth={1.7} />
                    {cartCount > 0 && <span className="vb-cliq-badge vb-cliq-bag-badge">{cartCount}</span>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile CLiQ Header (<= 768px) */}
      <div className="vb-cliq-mobile-wrap">
        <div className="vb-cliq-mob-top">
          <div className="vb-cliq-mob-left">
            <button
              type="button"
              className="vb-cliq-icon-btn"
              onClick={() => setAllCategoriesDrawerOpen(true)}
              aria-label="Open Menu"
            >
              <Menu size={21} />
            </button>
            <button type="button" className="vb-cliq-mob-brand" onClick={navigateHome}>
              <img
                src="/assets/images/logo/vibe-3d-logo.jpg"
                alt="VibeBazzar"
                className="vb-cliq-mob-logo"
              />
              <span>
                Vibe<span className="vb-cliq-accent-b">Bazzar</span>
                <span className="vb-cliq-accent-in">.in</span>
              </span>
            </button>
          </div>

          <div className="vb-cliq-mob-right">
            <button
              type="button"
              className="vb-cliq-icon-btn"
              onClick={() => (user ? requireAuthForPage('account') : goToAuth('login'))}
              aria-label={user ? 'My Account' : 'Sign In'}
            >
              <User size={20} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="vb-cliq-icon-btn"
              onClick={() => requireAuthForPage('wishlist', 'Please sign in to view your saved wishlist.')}
              aria-label="Wishlist"
            >
              <Heart size={20} strokeWidth={1.8} />
              {wishlistCount > 0 && <span className="vb-cliq-badge">{wishlistCount}</span>}
            </button>
            <button
              type="button"
              className="vb-cliq-icon-btn"
              onClick={() => setIsCartOpen(true)}
              aria-label="Open Shopping Bag"
            >
              <ShoppingBag size={20} strokeWidth={1.8} />
              {cartCount > 0 && <span className="vb-cliq-badge vb-cliq-bag-badge">{cartCount}</span>}
            </button>
          </div>
        </div>

        <div className="vb-cliq-mob-search-row">
          <SearchBar variant="mobile" />
        </div>

        <div className="vb-cliq-mob-util-strip">
          <button type="button" onClick={() => setIsLocationModalOpen(true)}>
            <MapPin size={12} />
            <span>
              {deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'} ▾
            </span>
          </button>
          <div className="vb-cliq-mob-util-links">
            <button type="button" onClick={() => setActivePage('admin')}>Seller</button>
            <button type="button" onClick={() => setActivePage('support')}>VibeCare</button>
            <button type="button" onClick={() => requireAuthForPage('orders')}>Orders</button>
          </div>
        </div>

        <div className="vb-cliq-mob-cats">
          {QUICK_MOBILE_CATS.map((c) => {
            const act = c.isDeals ? activePage === 'deals' : activePage === 'category' && selectedCategory === c.slug;
            return (
              <button
                key={c.slug}
                type="button"
                className={act ? 'active' : ''}
                onClick={() => (c.isDeals ? setActivePage('deals') : openCategoryPage(c.slug))}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile / Full Slide-Over Navigation Drawer */}
      {allCategoriesDrawerOpen && (
        <div className="vb-drawer-backdrop" onClick={() => setAllCategoriesDrawerOpen(false)}>
          <aside className="vb-categories-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="vb-drawer-top vb-cliq-drawer-top">
              <div className="vb-drawer-user">
                <User size={18} />
                <span>Hello, {user ? (user.fullName || user.username) : 'Sign in'}</span>
              </div>
              <button
                type="button"
                className="vb-drawer-close"
                onClick={() => setAllCategoriesDrawerOpen(false)}
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>

            <div className="vb-drawer-body">
              <button
                type="button"
                style={{ background: '#151C2C', color: '#FFFFFF', fontWeight: 700, borderRadius: '10px', marginBottom: '12px' }}
                onClick={() => { setAllCategoriesDrawerOpen(false); navigateReloved('/reloved'); }}
              >
                ✨ VibeBazzar ReLoved (Buy & Sell Used)
              </button>
              <h4>Departments (12 Categories)</h4>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); openCategoryPage('all'); }}>
                All Products (Storefront)
              </button>
              {ALL_CATEGORIES_META.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => {
                    setAllCategoriesDrawerOpen(false);
                    openCategoryPage(cat.slug);
                  }}
                >
                  {cat.name}
                </button>
              ))}

              <hr />
              <h4>VibeBazzar Services</h4>
              <button type="button" onClick={() => { setActivePage('deals'); setAllCategoriesDrawerOpen(false); }}>
                VibeBazzar Luxe &amp; Today&apos;s Deals
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('account'); }}>
                My Profile &amp; Account
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('orders'); }}>
                Track Orders
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); requireAuthForPage('wishlist'); }}>
                Saved Wishlist ({wishlistCount})
              </button>
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); setIsLocationModalOpen(true); }}>
                Delivery Location ({deliveryLocation?.pincode || '425001'})
              </button>
              <button type="button" onClick={() => toggleTheme()}>
                Theme: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
              </button>
              <button type="button" onClick={() => { setActivePage('support'); setAllCategoriesDrawerOpen(false); }}>
                VibeCare (24x7 Support)
              </button>
              <button type="button" onClick={() => { setActivePage('admin'); setAllCategoriesDrawerOpen(false); }}>
                Seller &amp; Admin Studio
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Google Maps Interactive Delivery Location Modal */}
      <LocationPickerModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
      />
    </header>
  );
};
