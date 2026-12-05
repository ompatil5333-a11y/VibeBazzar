import React, { useEffect, useRef, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { ChevronLeft, ChevronRight, ArrowRight, MoveHorizontal, Pause, Play } from 'lucide-react';

export const ProductCarouselSection = ({
  id,
  title,
  subtitle,
  icon,
  products = [],
  viewAllCategory = null,
  viewAllLabel = 'Explore all',
  autoScroll = false
}) => {
  const { openCategoryPage } = useShop();
  const railRef = useRef(null);
  const [isPaused, setIsPaused] = useState(false);

  const scrollRail = (direction) => {
    const rail = railRef.current;
    if (!rail) return;
    const maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const step = Math.min(rail.clientWidth * 0.85, 560);

    if (direction === 'right') {
      if (rail.scrollLeft >= maxScroll - 8) {
        rail.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        rail.scrollBy({ left: step, behavior: 'smooth' });
      }
    } else {
      if (rail.scrollLeft <= 8) {
        rail.scrollTo({ left: maxScroll, behavior: 'smooth' });
      } else {
        rail.scrollBy({ left: -step, behavior: 'smooth' });
      }
    }
  };

  useEffect(() => {
    if (!autoScroll || products.length <= 1 || isPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const timer = window.setInterval(() => {
      const rail = railRef.current;
      if (!rail || document.hidden) return;
      const maxScroll = rail.scrollWidth - rail.clientWidth;
      if (maxScroll <= 12) return;

      if (rail.scrollLeft >= maxScroll - 10) {
        rail.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        const card = rail.querySelector('.vb-deals-slide');
        const step = card ? card.getBoundingClientRect().width + 16 : 261;
        rail.scrollBy({ left: step, behavior: 'smooth' });
      }
    }, 3400);

    return () => window.clearInterval(timer);
  }, [autoScroll, isPaused, products.length]);

  if (!products || products.length === 0) return null;

  return (
    <section
      className="vb-section"
      id={id}
      aria-label={title}
      onMouseEnter={autoScroll ? () => setIsPaused(true) : undefined}
      onMouseLeave={autoScroll ? () => setIsPaused(false) : undefined}
      onFocusCapture={autoScroll ? () => setIsPaused(true) : undefined}
      onBlurCapture={autoScroll ? (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsPaused(false);
      } : undefined}
      onTouchStart={autoScroll ? () => setIsPaused(true) : undefined}
      onTouchEnd={autoScroll ? () => window.setTimeout(() => setIsPaused(false), 3500) : undefined}
    >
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
              {autoScroll && (
                <>
                  <span className="vb-carousel-status" aria-live="off">
                    {isPaused ? <Pause size={12} /> : <Play size={12} />}
                    <span>{isPaused ? 'Paused' : 'Auto-slide'}</span>
                  </span>
                  <span className="vb-swipe-badge" aria-hidden="true">
                    <MoveHorizontal size={13} /> Swipe
                  </span>
                </>
              )}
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

          <div
            className="vb-deals-rail"
            ref={railRef}
            tabIndex={0}
            aria-label={`${title} horizontal product slider`}
          >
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
