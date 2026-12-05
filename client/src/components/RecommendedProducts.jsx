import React from 'react';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { Sparkles } from 'lucide-react';

export const RecommendedProducts = ({ products = [] }) => {
  if (!products || products.length === 0) return null;

  // Prefer top-rated products from real DB catalog, falling back to remaining catalog items
  const topRated = products.filter((p) => p.isTopRated);
  const recommended = (topRated.length >= 4 ? topRated : products).slice(0, 8);

  return (
    <section className="vb-section" aria-label="Recommended Products">
      <div className="vb-container">
        <div className="vb-surface-box">
          <div className="vb-section-header">
            <div className="vb-deals-heading">
              <span className="vb-recommended-icon">
                <Sparkles size={18} />
              </span>
              <div>
                <h2 className="vb-section-title">Recommended for You</h2>
                <p className="vb-section-subtitle">Top-rated selections curated from our live catalog</p>
              </div>
            </div>
          </div>

          <div className="vb-product-grid">
            {recommended.map((product) => (
              <MarketplaceProductCard
                key={product.id}
                product={product}
                variant="grid"
                showBuyNow
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
