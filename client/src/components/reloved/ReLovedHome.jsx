import React, { useEffect, useState } from 'react';
import { ArrowRight, MapPin, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { relovedRequest, updateRelovedSeoTags } from '../../utils/relovedApi';
import {
  ReLovedListingCard,
  ReLovedSafetyBanner,
  getCategoryIcon
} from './ReLovedShared';

export const ReLovedHome = ({ selectedCity, onToggleWishlist, refreshKey }) => {
  const { navigateReloved } = useShop();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateRelovedSeoTags(
      'Buy & Sell Pre-Loved Products',
      'Your Next Favourite Find Is Here. Trusted second-hand marketplace inside VibeBazzar.'
    );
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    relovedRequest(`/homepage?city=${encodeURIComponent(selectedCity || '')}`)
      .then((res) => {
        if (active) setData(res.data || null);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCity, refreshKey]);

  const SectionBlock = ({ title, items, viewAllUrl }) => {
    if (!items || !items.length) return null;
    return (
      <section className="rl-section">
        <div className="rl-section-head">
          <h2>{title}</h2>
          {viewAllUrl && (
            <button
              type="button"
              className="rl-view-all-btn"
              onClick={() => navigateReloved(viewAllUrl)}
            >
              <span>View All</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>
        <div className="rl-listings-grid">
          {items.map((item) => (
            <ReLovedListingCard
              key={`${title}-${item.id}`}
              listing={item}
              onToggleWishlist={onToggleWishlist}
            />
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="rl-container">
      {/* Hero Banner */}
      <section className="rl-hero">
        <div>
          <span className="rl-hero-eyebrow">
            <Sparkles size={13} />
            VibeBazzar ReLoved Marketplace
          </span>
          <h1>Your Next Favourite Find Is Here.</h1>
          <p>
            Buy smarter. Sell easier. Give pre-loved products a new home — with real-time buyer
            chat, transparent price negotiation, and moderated listings.
          </p>
          <div className="rl-hero-actions">
            <button
              type="button"
              className="rl-btn-primary"
              onClick={() => navigateReloved('/reloved/search')}
            >
              <span>Explore Products</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="rl-btn-secondary"
              onClick={() => navigateReloved('/reloved/sell')}
            >
              <span>Start Selling</span>
            </button>
          </div>
        </div>

        <div className="rl-hero-stats-grid">
          <div className="rl-hero-stat-card">
            <strong>16 Categories</strong>
            <span>Cars, Bikes, Mobiles, Laptops, Furniture &amp; More</span>
          </div>
          <div className="rl-hero-stat-card">
            <strong>Live Negotiation</strong>
            <span>Send offers &amp; counter-offers directly in chat</span>
          </div>
          <div className="rl-hero-stat-card">
            <strong>Admin Moderated</strong>
            <span>Listings reviewed before going live publicly</span>
          </div>
          <div className="rl-hero-stat-card">
            <strong>Zero Middlemen</strong>
            <span>Local pickup or arranged delivery with verified sellers</span>
          </div>
        </div>
      </section>

      {/* 1. Browse Categories */}
      <section className="rl-section">
        <div className="rl-section-head">
          <h2>1. Browse Categories</h2>
          <button
            type="button"
            className="rl-view-all-btn"
            onClick={() => navigateReloved('/reloved/search')}
          >
            <span>Explore All</span>
            <ArrowRight size={15} />
          </button>
        </div>
        <div className="rl-cat-grid">
          {(data?.categories || []).map((cat) => (
            <button
              key={cat.slug}
              type="button"
              className="rl-cat-card"
              onClick={() => navigateReloved(`/reloved/category/${cat.slug}`)}
            >
              <span className="rl-cat-icon-box">{getCategoryIcon(cat.icon, 19)}</span>
              <span>{cat.name}</span>
            </button>
          ))}
        </div>
      </section>

      {loading && !data ? (
        <div className="rl-panel" style={{ textAlign: 'center', padding: 36, color: '#858585' }}>
          Loading curated pre-loved listings...
        </div>
      ) : (
        <>
          <SectionBlock
            title="Featured Listings"
            items={data?.featuredListings}
            viewAllUrl="/reloved/search?sort=most_viewed"
          />

          <SectionBlock
            title={`Products Near You${selectedCity && selectedCity !== 'All India' ? ` (${selectedCity})` : ''}`}
            items={data?.productsNearYou}
            viewAllUrl={
              selectedCity && selectedCity !== 'All India'
                ? `/reloved/search?city=${encodeURIComponent(selectedCity)}`
                : '/reloved/search?sort=nearest'
            }
          />

          <SectionBlock
            title="Recently Added"
            items={data?.recentlyAdded}
            viewAllUrl="/reloved/search?sort=recent"
          />

          <SectionBlock
            title="Best Deals"
            items={data?.bestDeals}
            viewAllUrl="/reloved/search?sort=price_asc"
          />

          <SectionBlock
            title="Popular Electronics"
            items={data?.popularElectronics}
            viewAllUrl="/reloved/category/electronics"
          />

          <SectionBlock
            title="Vehicles & Bikes"
            items={data?.vehiclesAndBikes}
            viewAllUrl="/reloved/category/bikes-scooters"
          />

          <SectionBlock
            title="Furniture & Home"
            items={data?.furnitureAndHome}
            viewAllUrl="/reloved/category/furniture"
          />

          <SectionBlock
            title="Fashion & Accessories"
            items={data?.fashionAndAccessories}
            viewAllUrl="/reloved/category/fashion"
          />

          <SectionBlock
            title="Gaming & Entertainment"
            items={data?.gamingAndEntertainment}
            viewAllUrl="/reloved/category/gaming"
          />

          {/* Verified Sellers */}
          {data?.verifiedSellers?.length > 0 && (
            <section className="rl-section">
              <div className="rl-section-head">
                <h2>Verified Sellers</h2>
                <button
                  type="button"
                  className="rl-view-all-btn"
                  onClick={() => navigateReloved('/reloved/sell')}
                >
                  <span>Become a Seller</span>
                  <ArrowRight size={15} />
                </button>
              </div>
              <div className="rl-listings-grid">
                {data.verifiedSellers.map((s) => (
                  <div
                    key={s.id}
                    className="rl-panel"
                    style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
                    onClick={() => navigateReloved(`/reloved/seller/${s.id}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img
                        src={s.profileImage}
                        alt={s.sellerName}
                        style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', border: '2px solid #7655D9' }}
                      />
                      <div>
                        <strong style={{ fontSize: 15, color: '#151C2C', display: 'block' }}>{s.sellerName}</strong>
                        <span className="rl-verified-chip">
                          <ShieldCheck size={11} /> Verified Seller
                        </span>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: 12.5, color: '#858585' }}>{s.description}</p>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#252525', fontWeight: 700, marginTop: 'auto' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <MapPin size={13} color="#7655D9" /> {s.city}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Star size={13} color="#7655D9" fill="#7655D9" /> {s.ratingAvg} ({s.ratingCount})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <SectionBlock
            title="Recently Viewed"
            items={data?.recentlyViewed}
            viewAllUrl="/reloved/search"
          />

          <section className="rl-section">
            <ReLovedSafetyBanner />
          </section>
        </>
      )}
    </div>
  );
};
