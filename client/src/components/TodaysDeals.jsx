import React, { useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { Flame, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

export const TodaysDeals = ({ products = [] }) => {
  const { setActivePage } = useShop();
  const railRef = useRef(null);

  const dealItems = products.filter(
    (p) => (p.originalPrice && Number(p.originalPrice) > Number(p.price)) || p.isDealOfDay
  );
  const displayDeals = dealItems.length > 0 ? dealItems.slice(0, 10) : products.slice(0, 8);

  if (displayDeals.length === 0) return null;

  const scrollRail = (direction) => {
    if (!railRef.current) return;
    const step = Math.min(railRef.current.clientWidth * 0.8, 640);
    railRef.current.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth'
    });
  };

  return (
    <section className="vb-section" id="todays-deals-section" aria-label="Today's Deals">
      <div className="vb-container">
        <div className="vb-surface-box">
          <div className="vb-section-header">
            <div className="vb-deals-heading">
              <span className="vb-deals-pill">
                <Flame size={15} fill="#ffffff" />
                LIVE DEALS
              </span>
              <div>
                <h2 className="vb-section-title">Today&apos;s Deals</h2>
                <p className="vb-section-subtitle">Blockbuster discounts on top-rated products</p>
              </div>
            </div>

            <div className="vb-deals-controls">
              <button
                type="button"
                className="vb-rail-btn"
                onClick={() => scrollRail('left')}
                aria-label="Scroll deals left"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className="vb-rail-btn"
                onClick={() => scrollRail('right')}
                aria-label="Scroll deals right"
              >
                <ChevronRight size={18} />
              </button>
              <button
                type="button"
                className="vb-link-btn"
                onClick={() => setActivePage('deals')}
              >
                See all deals <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="vb-deals-rail" ref={railRef}>
            {displayDeals.map((product) => (
              <div className="vb-deals-slide" key={product.id}>
                <MarketplaceProductCard
                  product={product}
                  variant="deal"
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
