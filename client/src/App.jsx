import React, { useState, useEffect } from 'react';
import { useShop } from './context/ShopContext';
import { Header } from './components/Header';
import { Banner } from './components/Banner';
import { Category } from './components/Category';
import { TodaysDeals } from './components/TodaysDeals';
import { ProductGrid } from './components/ProductGrid';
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

// Secondary Marketplace Pages (Preserved)
import { DealsPage } from './components/DealsPage';
import { OrdersPage } from './components/OrdersPage';
import { WishlistPage } from './components/WishlistPage';
import { SupportPage } from './components/SupportPage';
import { LoginPage } from './components/LoginPage';
import { AdminPanel } from './components/AdminPanel';

export function App() {
  const { activePage } = useShop();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/products')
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

  return (
    <div className="anon-app-root vb-marketplace-root">
      {/* 1 & 2. Dark Navy Header + Second Navigation Bar */}
      <Header />

      {/* Main Content Views */}
      <main className="vb-main-content">
        {activePage === 'login' ? (
          <LoginPage />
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
          /* Redesigned Amazon-India-Inspired Homepage */
          <div className="vb-homepage-canvas">
            {/* 3. Hero Promotional Slider */}
            <Banner />

            {/* 4. Shop by Category */}
            <Category products={products} />

            {/* 5. Today's Deals (Horizontal Carousel) */}
            <TodaysDeals products={products} />

            {/* 6. Best Sellers & Search/Category Results Grid */}
            <ProductGrid products={products} loading={loading} />

            {/* 7. Promotional Banners (Electronics, Fashion, Home Appliances) */}
            <PromoBanners />

            {/* 8. Recommended Products */}
            <RecommendedProducts products={products} />

            {/* 9. Recently Viewed */}
            <RecentlyViewed products={products} />
          </div>
        )}
      </main>

      {/* 10. Multi-Column Marketplace Footer */}
      <Footer />

      {/* Preserved Modals, Drawers & Notifications */}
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
