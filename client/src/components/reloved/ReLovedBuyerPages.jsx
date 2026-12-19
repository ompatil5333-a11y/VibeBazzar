import React, { useEffect, useState } from 'react';
import { Flag, Heart, MapPin, ShieldCheck, Star } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { relovedRequest, updateRelovedSeoTags } from '../../utils/relovedApi';
import { ReLovedListingCard } from './ReLovedShared';

export const ReLovedWishlistPage = ({ onToggleWishlist, refreshKey }) => {
  const { relovedToken: token, relovedUser: user, navigateReloved } = useShop();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateRelovedSeoTags('My ReLoved Wishlist');
    if (!token && !user) return;
    setLoading(true);
    relovedRequest('/wishlist', { token })
      .then((res) => setItems(res.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [token, user?.id, refreshKey]);

  return (
    <div className="rl-container">
      <div className="rl-panel" style={{ marginTop: 20, marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 22, color: '#151C2C', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Heart size={20} color="#7655D9" fill="#7655D9" /> Saved ReLoved Favorites ({items.length})
        </h1>
      </div>

      {loading ? (
        <div className="rl-panel" style={{ textAlign: 'center', padding: 36 }}>Loading wishlist...</div>
      ) : items.length === 0 ? (
        <div className="rl-panel" style={{ textAlign: 'center', padding: 40 }}>
          <h3>Your ReLoved Wishlist is empty</h3>
          <p style={{ color: '#858585' }}>Tap the heart icon on any second-hand listing to save it here.</p>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved')}>
            Browse Pre-Loved Listings
          </button>
        </div>
      ) : (
        <div className="rl-listings-grid">
          {items.map((item) => (
            <ReLovedListingCard key={item.id} listing={item} onToggleWishlist={onToggleWishlist} />
          ))}
        </div>
      )}
    </div>
  );
};

export const ReLovedSellerPublicProfile = ({ sellerId, onToggleWishlist }) => {
  const { relovedToken: token, relovedUser: user, setToast } = useShop();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    relovedRequest(`/sellers/${encodeURIComponent(sellerId)}/public`, { token })
      .then((res) => {
        setProfile(res.data || null);
        if (res.data?.seller) {
          updateRelovedSeoTags(res.data.seller.sellerName, res.data.seller.description);
        }
      })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [sellerId, token]);

  const handleReportSeller = async () => {
    if (!user) {
      setToast?.({ type: 'info', message: 'Please sign in to submit a report.' });
      return;
    }
    try {
      await relovedRequest('/reports', {
        method: 'POST',
        token,
        body: {
          targetType: 'seller',
          targetId: profile.seller.id,
          reason: 'Suspicious seller behavior'
        }
      });
      setToast?.({ type: 'success', message: 'Seller reported for moderation review.' });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  if (loading) {
    return (
      <div className="rl-container">
        <div className="rl-panel" style={{ marginTop: 20, textAlign: 'center', padding: 40 }}>Loading seller profile...</div>
      </div>
    );
  }

  if (!profile?.seller) {
    return (
      <div className="rl-container">
        <div className="rl-panel" style={{ marginTop: 20, textAlign: 'center', padding: 40 }}>Seller profile not found.</div>
      </div>
    );
  }

  const { seller, listings = [], reviews = [] } = profile;

  return (
    <div className="rl-container">
      <div className="rl-panel" style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img
            src={seller.profileImage}
            alt={seller.sellerName}
            style={{ width: 68, height: 68, borderRadius: '50%', objectFit: 'cover', border: '2px solid #7655D9' }}
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 22, color: '#151C2C' }}>{seller.sellerName}</h1>
              {seller.isVerified && (
                <span className="rl-verified-chip"><ShieldCheck size={12} /> Verified Seller</span>
              )}
            </div>
            <p style={{ margin: '4px 0', fontSize: 13.5, color: '#252525' }}>{seller.description}</p>
            <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: '#858585', flexWrap: 'wrap' }}>
              <span><MapPin size={13} style={{ verticalAlign: 'middle' }} /> {seller.city}, {seller.state}</span>
              <span><Star size={13} fill="#7655D9" color="#7655D9" style={{ verticalAlign: 'middle' }} /> {seller.ratingAvg || 'New'} ({seller.ratingCount} reviews)</span>
              <span>{seller.completedSales} completed sales</span>
            </div>
          </div>
        </div>

        <button type="button" className="rl-btn-secondary" style={{ color: '#DC2626' }} onClick={handleReportSeller}>
          <Flag size={14} /> Report Seller
        </button>
      </div>

      <section className="rl-section">
        <h2>Active Listings by {seller.sellerName} ({listings.length})</h2>
        <div className="rl-listings-grid">
          {listings.map((item) => (
            <ReLovedListingCard key={item.id} listing={item} onToggleWishlist={onToggleWishlist} />
          ))}
        </div>
      </section>

      <section className="rl-section">
        <h2>Customer Reviews ({reviews.length})</h2>
        {reviews.length === 0 ? (
          <div className="rl-panel">No reviews yet.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {reviews.map((r) => (
              <div key={r.id} className="rl-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <strong>{r.buyerName}</strong>
                  <span style={{ color: '#7655D9', fontWeight: 800 }}>★ {r.rating}/5</span>
                </div>
                <p style={{ margin: 0 }}>{r.comment}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
