import React from 'react';
import { useShop } from '../context/ShopContext';
import { ArrowRight } from 'lucide-react';

const PROMO_CARDS = [
  {
    id: 'promo-electronics',
    eyebrow: 'ELECTRONICS FEST',
    title: 'Smartwatches & Tech Upgrades',
    caption: 'Up to 55% Off • No-Cost EMI & Instant UPI Savings',
    image: '/assets/images/electronics-banner-1.jpg',
    category: 'electronics',
    cta: 'Shop Electronics',
    bg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)'
  },
  {
    id: 'promo-fashion',
    eyebrow: 'SEASONAL FASHION EDIT',
    title: 'Men & Women Trending Styles',
    caption: 'Jackets, Pure Cotton Shirts & Kurtas Starting ₹499',
    image: '/assets/images/mens-banner.jpg',
    category: 'fashion',
    cta: 'Explore Fashion',
    bg: 'linear-gradient(135deg, #1f2937 0%, #7c2d12 100%)'
  },
  {
    id: 'promo-appliances',
    eyebrow: 'HOME APPLIANCES & ESSENTIALS',
    title: 'Smart Living & Daily Appliances',
    caption: 'Top-rated picks with Express Jalgaon Delivery',
    image: '/assets/images/electronics-banner-2.jpg',
    category: 'appliances',
    cta: 'View Offers',
    bg: 'linear-gradient(135deg, #111827 0%, #065f46 100%)'
  }
];

export const PromoBanners = () => {
  const { setSelectedCategory, setActivePage } = useShop();

  const handlePromoClick = (category) => {
    setSelectedCategory(category);
    setActivePage('home');
    setTimeout(() => {
      const target = document.getElementById('best-sellers-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <section className="vb-section" aria-label="Featured Department Promotions">
      <div className="vb-container">
        <div className="vb-promo-grid">
          {PROMO_CARDS.map((promo) => (
            <div
              key={promo.id}
              className="vb-promo-card"
              style={{ background: promo.bg }}
              onClick={() => handlePromoClick(promo.category)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handlePromoClick(promo.category);
              }}
            >
              <img src={promo.image} alt={promo.title} className="vb-promo-bg" loading="lazy" />
              <div className="vb-promo-overlay" />
              <div className="vb-promo-content">
                <span className="vb-promo-eyebrow">{promo.eyebrow}</span>
                <h3>{promo.title}</h3>
                <p>{promo.caption}</p>
                <span className="vb-promo-link">
                  {promo.cta} <ArrowRight size={14} />
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
