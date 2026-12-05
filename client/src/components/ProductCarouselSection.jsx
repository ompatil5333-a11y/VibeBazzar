import React, { useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

export const ProductCarouselSection = ({
  id,
  title,
  subtitle,
  icon,
  products = [],
  viewAllCategory = null,
  viewAllLabel = 'Explore all'
}) => {
  const { openCategoryPage } = useShop();
  const railRef = useRef(null);

  if (!products || products.length === 0) return null;

  const scrollRail = (direction) => {
    if (!railRef.current) return;
    const step = Math.min(railRef.current.clientWidth * 0.85, 680);
    railRef.current.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth'
    });
  };

  return (
    <section className="vb-section" id={id} aria-label={title}>
      <div className="vb-container">
        <div className="vb-surface-box">
          <div className="vb-section-header">
            <div className="vb-deals-heading">
              {icon && <span className="vb-bestseller-icon">{icon}</span>}
              <div>
                <h2 className="vb-section-title">{title}</h2>
                {subtitle && <p className="vb-section-subtitle">{subtitle}</p>}
              </div>
            </div>

            <div className="vb-deals-controls">
              <button
                type="button"
                className="vb-rail-btn"
                onClick={() => scrollRail('left')}
                aria-label={`Scroll ${title} left`}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className="vb-rail-btn"
                onClick={() => scrollRail('right')}
                aria-label={`Scroll ${title} right`}
              >
                <ChevronRight size={18} />
              </button>
              {viewAllCategory && (
                <button
                  type="button"
                  className="vb-link-btn"
                  onClick={() => openCategoryPage(viewAllCategory)}
                >
                  {viewAllLabel} <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="vb-deals-rail" ref={railRef}>
            {products.map((product) => (
              <div className="vb-deals-slide" key={product.id}>
                <MarketplaceProductCard
                  product={product}
                  variant="grid"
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
