import React from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { Clock } from 'lucide-react';

export const RecentlyViewed = ({ products = [] }) => {
  const { recentlyViewed } = useShop();

  // Combine user-tracked items with real DB products so section stays live & authentic
  const items = recentlyViewed.length > 0 ? recentlyViewed : products.slice(0, 4);

  if (items.length === 0) return null;

  return (
    <section className="vb-section" aria-label="Recently Viewed">
      <div className="vb-container">
        <div className="vb-surface-box">
          <div className="vb-section-header">
            <div className="vb-deals-heading">
              <span className="vb-recent-icon">
                <Clock size={18} />
              </span>
              <div>
                <h2 className="vb-section-title">Recently Viewed</h2>
                <p className="vb-section-subtitle">
                  {recentlyViewed.length > 0
                    ? 'Pick up right where you left off'
                    : 'Explore items from VibeBazzar to build your browsing history'}
                </p>
              </div>
            </div>
          </div>

          <div className="vb-deals-rail">
            {items.map((product) => (
              <div className="vb-deals-slide" key={product.id}>
                <MarketplaceProductCard
                  product={product}
                  variant="compact"
                  showBuyNow={false}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
