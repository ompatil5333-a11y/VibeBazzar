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

// Dedicated Phase 2 Catalog, Search & Product Details Pages
import { CategoryPage } from './components/CategoryPage';
import { SearchResultsPage } from './components/SearchResultsPage';
import { ProductDetailsPage } from './components/ProductDetailsPage';

// Secondary Marketplace Pages (Preserved)
import { DealsPage } from './components/DealsPage';
import { OrdersPage } from './components/OrdersPage';
import { WishlistPage } from './components/WishlistPage';
import { SupportPage } from './components/SupportPage';
import { LoginPage } from './components/LoginPage';
import { AccountPage } from './components/AccountPage';
import { AdminPanel } from './components/AdminPanel';

import {
  TrendingUp,
  Clock,
  Smartphone,
  Laptop,
  Shirt,
  UtensilsCrossed,
  Sparkles
} from 'lucide-react';

export function App() {
  const { activePage } = useShop();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/products?limit=100')
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          setProducts(json.data);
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
  const mobileProducts = products.filter((p) => matchesCategoryFilter(p, 'mobiles'));
  const electronicsProducts = products.filter((p) => matchesCategoryFilter(p, 'electronics'));
  const fashionProducts = products.filter((p) => matchesCategoryFilter(p, 'fashion')).slice(0, 10);
  const kitchenProducts = products.filter((p) => matchesCategoryFilter(p, 'home-kitchen'));
  const beautyProducts = products.filter((p) => matchesCategoryFilter(p, 'beauty'));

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
          <AccountPage initialTab={activePage === 'addresses' ? 'addresses' : 'profile'} />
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
            <CategoryMarquee products={products} />

            {/* Shop by Category */}
            <Category products={products} />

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

            {/* 4. Popular Mobiles */}
            <ProductCarouselSection
              id="mobiles-section"
              title="Popular Mobiles"
              subtitle="5G Smartphones from Apple, Samsung, OnePlus, Redmi & Motorola"
              icon={<Smartphone size={18} />}
              products={mobileProducts}
              viewAllCategory="mobiles"
              viewAllLabel="See all Mobiles"
            />

            {/* 5. Electronics Collection */}
            <ProductCarouselSection
              id="electronics-section"
              title="Electronics Collection"
              subtitle="Laptops, Noise-Cancelling Headphones & Speakers from Sony, JBL, HP, Dell, Lenovo"
              icon={<Laptop size={18} />}
              products={electronicsProducts}
              viewAllCategory="electronics"
              viewAllLabel="See all Electronics"
            />

            {/* Promotional Banners */}
            <PromoBanners />

            {/* 6. Fashion Collection */}
            <ProductCarouselSection
              id="fashion-section"
              title="Fashion Collection"
              subtitle="Men's & Women's Clothing, Jackets, Kurtas & Footwear"
              icon={<Shirt size={18} />}
              products={fashionProducts}
              viewAllCategory="fashion"
              viewAllLabel="Explore Fashion"
            />

            {/* 7. Home & Kitchen */}
            <ProductCarouselSection
              id="kitchen-section"
              title="Home & Kitchen"
              subtitle="Prestige Cookware, Milton Flasks, Borosil & Philips Essentials"
              icon={<UtensilsCrossed size={18} />}
              products={kitchenProducts}
              viewAllCategory="home-kitchen"
              viewAllLabel="See Home & Kitchen"
            />

            {/* 8. Beauty Products */}
            <ProductCarouselSection
              id="beauty-section"
              title="Beauty & Personal Care"
              subtitle="Skincare Serums, Hair Spa Combos, Perfumes & Grooming"
              icon={<Sparkles size={18} />}
              products={beautyProducts}
              viewAllCategory="beauty"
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
    </div>
  );
}

export default App;
