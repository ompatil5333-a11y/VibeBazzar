import React, { useState, useEffect } from 'react';
import { useShop } from './context/ShopContext';
import { matchesCategoryFilter } from './utils/categoryMap';
import { Header } from './components/Header';
import { AnnouncementMarquee } from './components/AnnouncementMarquee';
import { Banner } from './components/Banner';
import { BrandMarquee } from './components/BrandMarquee';
import { CategoryMarquee } from './components/CategoryMarquee';
import { Category } from './components/Category';
import { TodaysDeals } from './components/TodaysDeals';
import { ProductGrid } from './components/ProductGrid';
import { ProductCarouselSection } from './components/ProductCarouselSection';
import { Showcase3DBanner } from './components/Showcase3DBanner';
import { PromoBanners } from './components/PromoBanners';
import { RecommendedProducts } from './components/RecommendedProducts';
import { RecentlyViewed } from './components/RecentlyViewed';
import { Footer } from './components/Footer';
import { QuickViewModal } from './components/QuickViewModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { AuthModal } from './components/AuthModal';
import { NewsletterModal } from './components/NewsletterModal';
import { NotificationToast } from './components/NotificationToast';
import { AiAssistantWidget } from './components/AiAssistantWidget';

// Dedicated Phase 2 Catalog, Search & Product Details Pages
import { CategoryPage } from './components/CategoryPage';
import { SearchResultsPage } from './components/SearchResultsPage';
import { ProductDetailsPage } from './components/ProductDetailsPage';

// Secondary Marketplace Pages (Preserved)
import { DealsPage } from './components/DealsPage';
import { OrdersPage } from './components/OrdersPage';
import { WishlistPage } from './components/WishlistPage';
import { SupportPage } from './components/SupportPage';
import { ReLovedApp } from './components/reloved/ReLovedApp';
import { LoginPage } from './components/LoginPage';
import { AccountPage } from './components/AccountPage';
import { AdminPanel } from './components/AdminPanel';

import {
  TrendingUp,
  Clock,
  Laptop,
  Shirt,
  UtensilsCrossed,
  Sparkles
} from 'lucide-react';

export function App() {
  const { activePage } = useShop();
  const [products, setProducts] = useState([]);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/products?limit=160').then((res) => res.json()),
      fetch('/api/products?category=electronics&sort=popularity&limit=40').then((res) => res.json()).catch(() => null),
      fetch('/api/products?category=home-kitchen&sort=popularity&limit=40').then((res) => res.json()).catch(() => null),
      fetch('/api/products?category=books-stationery&sort=popularity&limit=20').then((res) => res.json()).catch(() => null),
      fetch('/api/products?filter=deals&sort=popularity&limit=40').then((res) => res.json()).catch(() => null),
      fetch('/api/products/categories').then((res) => res.json()).catch(() => null)
    ])
      .then(([baseJson, elecJson, homeJson, booksJson, dealsJson, catJson]) => {
        const merged = [];
        const seen = new Set();
        for (const chunk of [elecJson, homeJson, dealsJson, booksJson, baseJson]) {
          if (chunk?.success && Array.isArray(chunk.data)) {
            for (const p of chunk.data) {
              if (!seen.has(p.id)) {
                seen.add(p.id);
                merged.push(p);
              }
            }
          }
        }
        setProducts(merged);
        if (catJson?.success && Array.isArray(catJson.data)) {
          const counts = {};
          for (const c of catJson.data) {
            if (c.slug) counts[c.slug] = c.count;
          }
          setCategoryCounts(counts);
        }
      })
      .catch((err) => {
        console.error('Failed to fetch products from backend API:', err);
      })
      .finally(() => setLoading(false));
  }, []);

  const trendingProducts = products.filter((p) => p.isTrending).slice(0, 10);
  const recentlyAddedProducts = [...products]
    .sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || b.id - a.id)
    .slice(0, 10);
  const mensFashionProducts = products.filter((p) => matchesCategoryFilter(p, 'mens-fashion')).slice(0, 10);
  const electronicsProducts = products.filter((p) => matchesCategoryFilter(p, 'electronics')).slice(0, 10);
  const womensFashionProducts = products.filter((p) => matchesCategoryFilter(p, 'womens-fashion')).slice(0, 10);
  const kitchenProducts = products.filter((p) => matchesCategoryFilter(p, 'home-kitchen')).slice(0, 10);
  const beautyProducts = products.filter((p) => matchesCategoryFilter(p, 'beauty-personal-care')).slice(0, 10);

  if (activePage === 'reloved') {
    return (
      <div className="anon-app-root vb-marketplace-root reloved-shell-root">
        <ReLovedApp />
        <Footer />
        <NotificationToast />
      </div>
    );
  }

  return (
    <div className="anon-app-root vb-marketplace-root">
      <Header />
      <AnnouncementMarquee />

      <main className="vb-main-content">
        {activePage === 'category' ? (
          <CategoryPage />
        ) : activePage === 'search' ? (
          <SearchResultsPage />
        ) : activePage === 'product' ? (
          <ProductDetailsPage />
        ) : activePage === 'login' ? (
          <LoginPage />
        ) : activePage === 'account' || activePage === 'addresses' ? (
          <AccountPage
            products={products}
            loadingProducts={loading}
            initialTab={activePage === 'addresses' ? 'addresses' : 'overview'}
          />
        ) : activePage === 'admin' ? (
          <AdminPanel />
        ) : activePage === 'deals' ? (
          <DealsPage products={products} />
        ) : activePage === 'orders' ? (
          <OrdersPage />
        ) : activePage === 'wishlist' ? (
          <WishlistPage />
        ) : activePage === 'support' ? (
          <SupportPage />
        ) : (
          <div className="vb-homepage-canvas">
            {/* Hero Slider */}
            <Banner />

            {/* Brand Logo Marquee Strip */}
            <BrandMarquee />

            {/* Category Infinite Marquee Strip */}
            <CategoryMarquee products={products} categoryCounts={categoryCounts} />

            {/* Shop by Category */}
            <Category products={products} categoryCounts={categoryCounts} />

            {/* 1. Today's Deals */}
            <TodaysDeals products={products} />

            {/* 2. Best Sellers */}
            <ProductGrid products={products} loading={loading} />

            {/* 3. Trending Products */}
            <ProductCarouselSection
              id="trending-section"
              title="Trending Products"
              subtitle="High-demand picks shoppers are buying right now"
              icon={<TrendingUp size={18} />}
              products={trendingProducts}
              autoScroll
            />

            {/* 3D Animated Product Showcase Campaign */}
            <Showcase3DBanner products={products} />

            {/* 4. Men's Fashion Picks */}
            <ProductCarouselSection
              id="mens-fashion-section"
              title="Men's Fashion"
              subtitle="Shirts, Tees, Chinos & Casual Wear from Peter England, Allen Solly & Roadster"
              icon={<Shirt size={18} />}
              products={mensFashionProducts}
              viewAllCategory="mens-fashion"
              viewAllLabel="See all Men's Fashion"
            />

            {/* 5. Electronics Collection */}
            <ProductCarouselSection
              id="electronics-section"
              title="Electronics Collection"
              subtitle="Headphones, Watches & Audio Gear from Sony, Logitech, realme & Portronics"
              icon={<Laptop size={18} />}
              products={electronicsProducts}
              viewAllCategory="electronics"
              viewAllLabel="See all Electronics"
            />

            {/* Promotional Banners */}
            <PromoBanners />

            {/* 6. Women's Fashion Collection */}
            <ProductCarouselSection
              id="fashion-section"
              title="Women's Fashion Collection"
              subtitle="Kurtas, Dresses, Leggings & Styles from Aurelia, Biba & Anouk"
              icon={<Shirt size={18} />}
              products={womensFashionProducts}
              viewAllCategory="womens-fashion"
              viewAllLabel="Explore Women's Fashion"
            />

            {/* 7. Home & Kitchen */}
            <ProductCarouselSection
              id="kitchen-section"
              title="Home & Kitchen"
              subtitle="Prestige Cookware, Solimo, Butterfly & Bajaj Home Essentials"
              icon={<UtensilsCrossed size={18} />}
              products={kitchenProducts}
              viewAllCategory="home-kitchen"
              viewAllLabel="See Home & Kitchen"
            />

            {/* 8. Beauty Products */}
            <ProductCarouselSection
              id="beauty-section"
              title="Beauty & Personal Care"
              subtitle="Minimalist, Maybelline, Nivea & Mamaearth Everyday Essentials"
              icon={<Sparkles size={18} />}
              products={beautyProducts}
              viewAllCategory="beauty-personal-care"
              viewAllLabel="See Beauty Products"
            />

            {/* 9. Recently Added */}
            <ProductCarouselSection
              id="recently-added-section"
              title="Recently Added"
              subtitle="Fresh arrivals just added to the VibeBazzar catalog"
              icon={<Clock size={18} />}
              products={recentlyAddedProducts}
            />

            {/* 10. Recommended Products */}
            <RecommendedProducts products={products} />

            {/* Recently Viewed */}
            <RecentlyViewed products={products} />
          </div>
        )}
      </main>

      <Footer />

      <AuthModal />
      <QuickViewModal />
      <CartDrawer />
      <CheckoutModal />
      <NewsletterModal />
      <NotificationToast />
      <AiAssistantWidget />
    </div>
  );
}

export default App;
