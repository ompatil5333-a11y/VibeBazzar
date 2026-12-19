import React, { useCallback, useEffect, useState } from 'react';
import { useShop } from '../../context/ShopContext';
import { relovedRequest } from '../../utils/relovedApi';
import { ReLovedHeader, ReLovedMobileNav } from './ReLovedShared';
import { ReLovedHome } from './ReLovedHome';
import { ReLovedDiscovery } from './ReLovedDiscovery';
import { ReLovedProductDetail } from './ReLovedProductDetail';
import { ReLovedSellForm } from './ReLovedSellForm';
import { ReLovedSellerStudio } from './ReLovedSellerStudio';
import { ReLovedMessagesPage } from './ReLovedMessagesPage';
import { ReLovedSellerPublicProfile, ReLovedWishlistPage } from './ReLovedBuyerPages';
import { ReLovedAdminPanel } from './ReLovedAdminPanel';
import { ReLovedAuthPage } from './ReLovedAuthPage';
import { ReLovedAccountPage } from './ReLovedAccountPage';
import '../../styles/reloved.css';

export const ReLovedApp = () => {
  const {
    relovedUser: user,
    relovedToken: token,
    relovedPath,
    relovedQuery,
    navigateReloved,
    setToast
  } = useShop();
  const [categories, setCategories] = useState([]);
  const [selectedCity, setSelectedCity] = useState('All India');
  const [unreadCount, setUnreadCount] = useState(0);
  const [wishlistCount, setWishlistCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMeta = useCallback(async () => {
    try {
      const catRes = await relovedRequest('/categories');
      setCategories(catRes.data || []);
    } catch {}
    if (token || user) {
      try {
        const [wlRes, cvRes] = await Promise.all([
          relovedRequest('/wishlist', { token }),
          relovedRequest('/conversations', { token })
        ]);
        setWishlistCount((wlRes.data || []).length);
        setUnreadCount((cvRes.data || []).reduce((s, c) => s + Number(c.unreadCount || 0), 0));
      } catch {}
    } else {
      setWishlistCount(0);
      setUnreadCount(0);
    }
  }, [token, user?.id]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta, refreshKey]);

  const handleToggleWishlist = async (listingId) => {
    if (!user) {
      setToast?.({ type: 'info', message: 'Please sign in to your ReLoved account to save items.' });
      navigateReloved('/reloved/login', 'Please sign in or create a ReLoved account to save favorites.');
      return;
    }
    try {
      const res = await relovedRequest(`/wishlist/${encodeURIComponent(listingId)}`, {
        method: 'POST',
        token,
        body: { action: 'toggle' }
      });
      setToast?.({
        type: 'success',
        message: res.wishlisted ? 'Saved to ReLoved Wishlist!' : 'Removed from ReLoved Wishlist.'
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  const cleanPath = String(relovedPath || '/reloved').toLowerCase().replace(/\/+$/, '') || '/reloved';
  const rawParts = String(relovedPath || '/reloved').split('/').filter(Boolean);

  const renderRoute = () => {
    if (cleanPath === '/reloved/login') {
      return <ReLovedAuthPage initialMode="login" />;
    }
    if (cleanPath === '/reloved/register' || cleanPath === '/reloved/signup') {
      return <ReLovedAuthPage initialMode="register" />;
    }
    if (cleanPath === '/reloved/account') {
      return <ReLovedAccountPage />;
    }
    if (cleanPath === '/reloved/admin') {
      return <ReLovedAdminPanel onDataChange={bumpRefresh} />;
    }
    if (cleanPath === '/reloved/sell') {
      return (
        <ReLovedSellForm
          categories={categories}
          searchString={relovedQuery}
          onDataChange={bumpRefresh}
        />
      );
    }
    if (cleanPath.startsWith('/reloved/seller/')) {
      const seg = rawParts[2] || '';
      const lowerSeg = seg.toLowerCase();
      if (['dashboard', 'listings', 'messages', 'offers'].includes(lowerSeg)) {
        return <ReLovedSellerStudio subRoute={lowerSeg} onDataChange={bumpRefresh} />;
      }
      return <ReLovedSellerPublicProfile sellerId={seg} onToggleWishlist={handleToggleWishlist} />;
    }
    if (cleanPath === '/reloved/messages') {
      return <ReLovedMessagesPage searchString={relovedQuery} onUnreadSync={setUnreadCount} />;
    }
    if (cleanPath === '/reloved/wishlist') {
      return <ReLovedWishlistPage onToggleWishlist={handleToggleWishlist} refreshKey={refreshKey} />;
    }
    if (cleanPath.startsWith('/reloved/product/')) {
      const pid = rawParts[2] || '';
      return (
        <ReLovedProductDetail
          listingId={pid}
          onToggleWishlist={handleToggleWishlist}
          onDataChange={bumpRefresh}
        />
      );
    }
    if (cleanPath.startsWith('/reloved/category/')) {
      const catSlug = rawParts[2] || 'all';
      return (
        <ReLovedDiscovery
          categories={categories}
          categorySlug={catSlug.toLowerCase()}
          searchString={relovedQuery}
          selectedCity={selectedCity}
          onToggleWishlist={handleToggleWishlist}
          refreshKey={refreshKey}
        />
      );
    }
    if (cleanPath === '/reloved/search') {
      return (
        <ReLovedDiscovery
          categories={categories}
          searchString={relovedQuery}
          selectedCity={selectedCity}
          onToggleWishlist={handleToggleWishlist}
          refreshKey={refreshKey}
        />
      );
    }
    return (
      <ReLovedHome
        selectedCity={selectedCity}
        onToggleWishlist={handleToggleWishlist}
        refreshKey={refreshKey}
      />
    );
  };

  return (
    <>
      <ReLovedHeader
        categories={categories}
        selectedCity={selectedCity}
        onCityChange={setSelectedCity}
        unreadMessagesCount={unreadCount}
        wishlistCount={wishlistCount}
      />
      <main style={{ minHeight: '72vh', paddingBottom: 36 }}>{renderRoute()}</main>
      <ReLovedMobileNav unreadCount={unreadCount} />
    </>
  );
};
