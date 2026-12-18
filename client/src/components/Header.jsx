import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META } from '../utils/categoryMap';
import { SearchBar } from './SearchBar';
import { LocationPickerModal } from './LocationPickerModal';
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
  HelpCircle,
  Store,
  Sparkles,
  Grid,
  Globe,
  Bell,
  ArrowRight
} from 'lucide-react';

const FK_CATEGORIES = [
  {
    id: 'all-categories',
    label: 'All Categories',
    slug: 'all',
    image: '/assets/images/logo/vibe-3d-logo.jpg',
    fallbackIcon: Grid,
    isAllDrawer: true,
    subLinks: [
      { label: 'All Products (Catalog)', type: 'category', slug: 'all' },
      { label: "Men's Fashion", type: 'category', slug: 'mens-fashion' },
      { label: "Women's Fashion", type: 'category', slug: 'womens-fashion' },
      { label: 'Toys & Games', type: 'category', slug: 'toys-games' },
      { label: 'Books & Stationery', type: 'category', slug: 'books-stationery' },
      { label: 'Sports & Fitness', type: 'category', slug: 'sports-fitness' }
    ]
  },
  {
    id: 'fashion',
    label: 'Fashion',
    slug: 'fashion',
    image: '/images/products/fashion/womens-anarkali-kurta.webp',
    subLinks: [
      { label: "Men's Clothing", type: 'category', slug: 'mens-fashion' },
      { label: "Women's Clothing", type: 'category', slug: 'womens-fashion' },
      { label: 'Winter Jackets', type: 'search', query: 'Jacket' },
      { label: 'Ethnic Kurtas', type: 'search', query: 'Kurta' },
      { label: 'Shirts & T-Shirts', type: 'search', query: 'Shirt' }
    ]
  },
  {
    id: 'electronics',
    label: 'Electronics',
    slug: 'electronics',
    image: '/images/amazon/B0B6F7LX4C.jpg',
    subLinks: [
      { label: 'All Electronics', type: 'category', slug: 'electronics' },
      { label: 'Smartphones & Mobiles', type: 'search', query: 'Phone' },
      { label: 'Headphones & Audio', type: 'search', query: 'Headphones' },
      { label: 'Laptops & Work', type: 'search', query: 'Laptop' },
      { label: 'Smartwatches', type: 'search', query: 'Smartwatch' }
    ]
  },
  {
    id: 'home-kitchen',
    label: 'Home & Kitchen',
    slug: 'home-kitchen',
    image: '/images/products/home-kitchen/stainless-pressure-cooker.webp',
    subLinks: [
      { label: 'All Home & Kitchen', type: 'category', slug: 'home-kitchen' },
      { label: 'Air Conditioners', type: 'search', query: 'Air Conditioner' },
      { label: 'Kitchen Cookware', type: 'search', query: 'Cooker' },
      { label: 'Small Appliances', type: 'search', query: 'Kettle' },
      { label: 'Mixer & Grinders', type: 'search', query: 'Mixer' }
    ]
  },
  {
    id: 'beauty',
    label: 'Beauty',
    slug: 'beauty-personal-care',
    image: '/images/products/beauty/vitamin-c-glow-serum.webp',
    subLinks: [
      { label: 'Beauty & Personal Care', type: 'category', slug: 'beauty-personal-care' },
      { label: 'Face Serums & Glow', type: 'search', query: 'Serum' },
      { label: 'Skincare Essentials', type: 'search', query: 'Cream' },
      { label: 'Haircare & Styling', type: 'search', query: 'Hair' }
    ]
  },
  {
    id: 'footwear',
    label: 'Footwear',
    slug: 'footwear',
    image: '/images/products/footwear/all-terrain-running-shoes.webp',
    subLinks: [
      { label: 'All Footwear', type: 'category', slug: 'footwear' },
      { label: 'Running Shoes', type: 'search', query: 'Running Shoes' },
      { label: 'Sneakers & Casual', type: 'search', query: 'Sneakers' },
      { label: 'Nike & Puma Picks', type: 'search', query: 'Nike' }
    ]
  },
  {
    id: 'grocery',
    label: 'Grocery',
    slug: 'grocery-gourmet',
    image: '/images/products/grocery/instant-coffee-glass-jar.webp',
    subLinks: [
      { label: 'Grocery & Gourmet', type: 'category', slug: 'grocery-gourmet' },
      { label: 'Coffee & Beverages', type: 'search', query: 'Coffee' },
      { label: 'Healthy Pantry', type: 'search', query: 'Organic' }
    ]
  },
  {
    id: 'kids-wear',
    label: 'Kids Wear',
    slug: 'kids-wear',
    image: '/images/products/fashion/mens-terry-lounge-shorts.webp',
    subLinks: [
      { label: 'All Kids Wear', type: 'category', slug: 'kids-wear' },
      { label: 'Toys & Learning', type: 'category', slug: 'toys-games' },
      { label: 'Casual Sets & Shorts', type: 'search', query: 'Kids' }
    ]
  },
  {
    id: 'accessories',
    label: 'Accessories',
    slug: 'bags-accessories',
    image: '/images/products/accessories/classic-bezel-smartwatch.webp',
    subLinks: [
      { label: 'Bags & Accessories', type: 'category', slug: 'bags-accessories' },
      { label: 'Watches & Wearables', type: 'search', query: 'Watch' },
      { label: 'Sports Gear', type: 'category', slug: 'sports-fitness' }
    ]
  },
  {
    id: 'todays-deals',
    label: "Today's Deals",
    slug: 'deals',
    image: '/images/products/electronics/jbl-portable-speaker.webp',
    isDeals: true,
    badge: 'HOT',
    subLinks: [
      { label: 'Flash Deals & Discounts', type: 'deals' },
      { label: 'Trending Best Sellers', type: 'search', query: 'Sony' },
      { label: 'Top Budget Picks', type: 'search', query: 'boAt' }
    ]
  }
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [openMegaId, setOpenMegaId] = useState(null);
  const [allCategoriesDrawerOpen, setAllCategoriesDrawerOpen] = useState(false);

  const loginRef = useRef(null);
  const moreRef = useRef(null);
  const catBarRef = useRef(null);

  // Close menus cleanly on outside click or Escape
  useEffect(() => {
    const handleOutside = (e) => {
      if (loginRef.current && !loginRef.current.contains(e.target)) {
        setLoginMenuOpen(false);
      }
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
      if (catBarRef.current && !catBarRef.current.contains(e.target)) {
        setOpenMegaId(null);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setLoginMenuOpen(false);
        setMoreMenuOpen(false);
        setOpenMegaId(null);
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

  const handleCategoryTrigger = (cat) => {
    setOpenMegaId(null);
    setAllCategoriesDrawerOpen(false);
    if (cat.isDeals) {
      setActivePage('deals');
    } else if (cat.isAllDrawer) {
      openCategoryPage('all');
    } else {
      openCategoryPage(cat.slug);
    }
  };

  const handleMegaSubClick = (sub) => {
    setOpenMegaId(null);
    if (sub.type === 'deals') {
      setActivePage('deals');
    } else if (sub.type === 'search') {
      openSearchPage(sub.query, 'all');
    } else {
      openCategoryPage(sub.slug || 'all');
    }
  };

  const goToAuth = (mode = 'login') => {
    setLoginMenuOpen(false);
    if (typeof setAuthMode === 'function') setAuthMode(mode);
    setActivePage('login');
  };

  return (
    <header className="vb-header-shell vb-fk-header-shell" id="top">
      {/* 1. Flipkart-Inspired Primary Blue Header */}
      <div className="vb-fk-main">
        <div className="vb-fk-inner">
          {/* LEFT: Hamburger (mobile) + VibeBazzar Logo & VibeBazzar.in Wordmark */}
          <div className="vb-fk-left">
            <button
              type="button"
              className="vb-fk-mobile-drawer-btn"
              onClick={() => setAllCategoriesDrawerOpen(true)}
              aria-label="Open category menu"
            >
              <Menu size={21} />
            </button>

            <button
              type="button"
              className="vb-fk-brand-btn"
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
                className="vb-fk-brand-logo"
              />
              <span className="vb-fk-brand-text">
                <span className="vb-fk-wordmark">
                  VibeBazzar<span className="vb-fk-tld">.in</span>
                </span>
                <span className="vb-fk-subbrand">
                  Explore <span className="vb-fk-plus">Plus</span>
                  <Sparkles size={10} />
                </span>
              </span>
            </button>
          </div>

          {/* CENTER: Large Crisp White Search Bar */}
          <div className="vb-fk-search-slot">
            <SearchBar variant="desktop" />
          </div>

          {/* RIGHT: Login/Account Dropdown, Become a Seller, More Dropdown, Wishlist, Cart */}
          <div className="vb-fk-right">
            {/* Login / My Account Dropdown */}
            <div
              ref={loginRef}
              className="vb-fk-dropdown-wrap vb-fk-login-wrap"
              onMouseEnter={() => setLoginMenuOpen(true)}
              onMouseLeave={() => setLoginMenuOpen(false)}
            >
              {user ? (
                <button
                  type="button"
                  className="vb-fk-account-pill"
                  onClick={() => setLoginMenuOpen((v) => !v)}
                  aria-expanded={loginMenuOpen}
                >
                  <img
                    key={`hdr-${user.profileImage || 'default'}`}
                    src={user.profileImage || '/assets/images/logo/vibe-3d-logo.jpg'}
                    alt={user.fullName || user.username || 'Profile'}
                    className="vb-fk-avatar-thumb"
                    onError={(e) => {
                      e.currentTarget.src = '/assets/images/logo/vibe-3d-logo.jpg';
                    }}
                  />
                  <span className="vb-fk-account-name">
                    {(user.fullName || user.username || 'Account').split(' ')[0]}
                  </span>
                  <ChevronDown size={14} className={`vb-fk-caret ${loginMenuOpen ? 'rotated' : ''}`} />
                </button>
              ) : (
                <button
                  type="button"
                  className="vb-fk-login-pill"
                  onClick={() => goToAuth('login')}
                  aria-expanded={loginMenuOpen}
                >
                  <User size={15} />
                  <span>Login</span>
                  <ChevronDown size={13} className={`vb-fk-caret ${loginMenuOpen ? 'rotated' : ''}`} />
                </button>
              )}

              {loginMenuOpen && (
                <div className="vb-fk-dropdown vb-fk-account-dropdown" role="menu">
                  {user ? (
                    <div className="vb-fk-dropdown-head">
                      <img
                        src={user.profileImage || '/assets/images/logo/vibe-3d-logo.jpg'}
                        alt={user.fullName || 'Account'}
                        className="vb-fk-dd-avatar"
                        onError={(e) => {
                          e.currentTarget.src = '/assets/images/logo/vibe-3d-logo.jpg';
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <strong>{user.fullName || user.username}</strong>
                        <span>{user.email || user.phone}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="vb-fk-dropdown-signup-row">
                      <span>New customer?</span>
                      <button type="button" onClick={() => goToAuth('register')}>
                        Sign Up
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setLoginMenuOpen(false);
                      requireAuthForPage('account');
                    }}
                  >
                    <User size={14} /> My Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMenuOpen(false);
                      requireAuthForPage('orders');
                    }}
                  >
                    <Package size={14} /> Orders
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMenuOpen(false);
                      requireAuthForPage('wishlist');
                    }}
                  >
                    <Heart size={14} /> Wishlist ({wishlistCount})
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
                  {user && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMenuOpen(false);
                        openAccountTab('security');
                      }}
                    >
                      <ShieldCheck size={14} /> Security &amp; Password
                    </button>
                  )}
                  {hasStudioAccess && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMenuOpen(false);
                        setActivePage('admin');
                      }}
                    >
                      <Store size={14} /> Admin &amp; Merchant Studio
                    </button>
                  )}
                  {user && (
                    <button
                      type="button"
                      className="vb-fk-dd-logout"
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

            {/* Become a Seller (Navigates to Admin & Merchant Studio) */}
            <button
              type="button"
              className="vb-fk-action-link vb-fk-seller-btn"
              onClick={() => setActivePage('admin')}
              title="Open VibeBazzar Merchant & Admin Studio"
            >
              <Store size={17} />
              <span>Become a Seller</span>
            </button>

            {/* More Options Dropdown (Delivery Location, Currency, Theme, Deals, 24x7 Care) */}
            <div
              ref={moreRef}
              className="vb-fk-dropdown-wrap vb-fk-more-wrap"
              onMouseEnter={() => setMoreMenuOpen(true)}
              onMouseLeave={() => setMoreMenuOpen(false)}
            >
              <button
                type="button"
                className="vb-fk-action-link"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-expanded={moreMenuOpen}
              >
                <span>More</span>
                <ChevronDown size={14} className={`vb-fk-caret ${moreMenuOpen ? 'rotated' : ''}`} />
              </button>

              {moreMenuOpen && (
                <div className="vb-fk-dropdown vb-fk-more-dropdown" role="menu">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setIsLocationModalOpen(true);
                    }}
                  >
                    <MapPin size={15} />
                    <span>
                      Deliver to: <b>{deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'}</b>
                    </span>
                  </button>

                  <div className="vb-fk-more-currency-row">
                    <span className="vb-fk-more-label">
                      <Globe size={15} /> Currency
                    </span>
                    <select
                      aria-label="Currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="vb-fk-currency-select"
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
                      setMoreMenuOpen(false);
                    }}
                  >
                    {theme === 'dark' ? <Sun size={15} color="#f59e0b" /> : <Moon size={15} />}
                    <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setActivePage('deals');
                    }}
                  >
                    <Bell size={15} /> Today&apos;s Notifications &amp; Deals
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setActivePage('support');
                    }}
                  >
                    <HelpCircle size={15} /> 24x7 Customer Care
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Account Quick Button (<= 768px) */}
            <button
              type="button"
              className="vb-fk-mob-icon-btn"
              onClick={() => (user ? requireAuthForPage('account') : goToAuth('login'))}
              aria-label={user ? 'My Account' : 'Sign In'}
            >
              <User size={20} />
            </button>

            {/* Wishlist Icon */}
            <button
              type="button"
              className="vb-fk-icon-action"
              onClick={() => requireAuthForPage('wishlist', 'Please sign in to view your saved wishlist.')}
              title="Wishlist"
              aria-label="Wishlist"
            >
              <span className="vb-fk-badge-anchor">
                <Heart size={20} />
                {wishlistCount > 0 && <span className="vb-fk-count-pill">{wishlistCount}</span>}
              </span>
              <span className="vb-fk-desktop-label">Wishlist</span>
            </button>

            {/* Cart Icon with Live Count */}
            <button
              type="button"
              className="vb-fk-icon-action vb-fk-cart-btn"
              onClick={() => setIsCartOpen(true)}
              aria-label="Open Shopping Cart"
            >
              <span className="vb-fk-badge-anchor">
                <ShoppingCart size={21} />
                <span className="vb-fk-count-pill vb-fk-cart-pill">{cartCount}</span>
              </span>
              <span className="vb-fk-desktop-label">Cart</span>
            </button>
          </div>
        </div>

        {/* MOBILE SEARCH BAR ROW (Full-width white search inside Flipkart blue header) */}
        <div className="vb-fk-mobile-search-row">
          <SearchBar variant="mobile" />
        </div>

        {/* MOBILE COMPACT LOCATION & QUICK UTILITIES BAR */}
        <div className="vb-fk-mobile-substrip">
          <button
            type="button"
            className="vb-fk-mob-loc-btn"
            onClick={() => setIsLocationModalOpen(true)}
          >
            <MapPin size={13} />
            <span>
              Deliver to{' '}
              <b>
                {deliveryLocation?.area && deliveryLocation.area !== deliveryLocation?.city
                  ? `${deliveryLocation.area}, `
                  : ''}
                {deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'}
              </b>
            </span>
            <ChevronDown size={13} />
          </button>

          <button
            type="button"
            className="vb-fk-mob-seller-chip"
            onClick={() => setActivePage('admin')}
          >
            <Store size={12} /> Seller Studio
          </button>
        </div>
      </div>

      {/* 2. Flipkart-Inspired Horizontal Category Strip with Icons & Mega Menus */}
      <nav className="vb-fk-catbar" ref={catBarRef} aria-label="Marketplace Categories">
        <div className="vb-fk-catbar-inner">
          {FK_CATEGORIES.map((cat) => {
            const isSelected =
              (cat.isDeals && activePage === 'deals') ||
              (activePage === 'category' && selectedCategory === cat.slug) ||
              (cat.isAllDrawer && activePage === 'home' && selectedCategory === 'all');
            const isMegaOpen = openMegaId === cat.id;

            return (
              <div
                key={cat.id}
                className="vb-fk-cat-item-wrap"
                onMouseEnter={() => setOpenMegaId(cat.id)}
                onMouseLeave={() => setOpenMegaId((cur) => (cur === cat.id ? null : cur))}
              >
                <button
                  type="button"
                  className={`vb-fk-cat-item ${isSelected ? 'active' : ''}`}
                  onClick={() => handleCategoryTrigger(cat)}
                >
                  <span className="vb-fk-cat-thumb-box">
                    <img
                      src={cat.image}
                      alt={cat.label}
                      className="vb-fk-cat-thumb"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                    {cat.badge && <span className="vb-fk-cat-badge">{cat.badge}</span>}
                  </span>
                  <span className="vb-fk-cat-label">
                    {cat.label}
                    <ChevronDown size={12} className="vb-fk-cat-caret" />
                  </span>
                </button>

                {/* Desktop Hover Mega Menu */}
                {isMegaOpen && Array.isArray(cat.subLinks) && cat.subLinks.length > 0 && (
                  <div className="vb-fk-megamenu" role="menu">
                    <div className="vb-fk-mega-title">
                      {cat.isDeals ? <Flame size={14} color="#f59e0b" /> : null}
                      <span>Explore {cat.label}</span>
                    </div>
                    {cat.subLinks.map((sub) => (
                      <button
                        key={sub.label}
                        type="button"
                        className="vb-fk-mega-link"
                        onClick={() => handleMegaSubClick(sub)}
                      >
                        <span>{sub.label}</span>
                        <ArrowRight size={13} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      {/* Mobile / All Categories Slide-Over Drawer */}
      {allCategoriesDrawerOpen && (
        <div className="vb-drawer-backdrop" onClick={() => setAllCategoriesDrawerOpen(false)}>
          <aside className="vb-categories-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="vb-drawer-top vb-fk-drawer-top">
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
              <button
                type="button"
                onClick={() => {
                  setAllCategoriesDrawerOpen(false);
                  openCategoryPage('all');
                }}
              >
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
              <h4>Account &amp; Utilities</h4>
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
              <button type="button" onClick={() => { setAllCategoriesDrawerOpen(false); setIsLocationModalOpen(true); }}>
                Delivery Location ({deliveryLocation?.pincode || '425001'})
              </button>
              <button type="button" onClick={() => { toggleTheme(); }}>
                Theme: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
              </button>
              <button type="button" onClick={() => { setActivePage('support'); setAllCategoriesDrawerOpen(false); }}>
                24x7 Customer Service
              </button>
              <button type="button" onClick={() => { setActivePage('admin'); setAllCategoriesDrawerOpen(false); }}>
                Become a Seller / Studio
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
