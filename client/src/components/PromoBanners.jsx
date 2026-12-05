import React from 'react';
import { useShop } from '../context/ShopContext';
import { ArrowRight } from 'lucide-react';

const PROMO_CARDS = [
  {
    id: 'promo-electronics',
    eyebrow: 'ELECTRONICS FEST',
    title: 'Laptops, Sony Audio & Wearables',
    caption: 'HP, Dell, Lenovo, Sony & JBL • Instant Bank Savings',
    image: '/assets/images/electronics-banner-1.jpg',
    category: 'electronics',
    cta: 'Shop Electronics',
    bg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)'
  },
  {
    id: 'promo-fashion',
    eyebrow: 'SEASONAL FASHION EDIT',
    title: 'Clothing, Footwear & Accessories',
    caption: "Levi's, Nike, Adidas, Puma & Biba Starting ₹599",
    image: '/assets/images/mens-banner.jpg',
    category: 'fashion',
    cta: 'Explore Fashion',
    bg: 'linear-gradient(135deg, #1f2937 0%, #7c2d12 100%)'
  },
  {
    id: 'promo-appliances',
    eyebrow: 'HOME APPLIANCES & KITCHEN',
    title: 'LG, Samsung, Philips & Prestige',
    caption: 'Up to 40% Off • Express Jalgaon Delivery',
    image: '/assets/images/electronics-banner-2.jpg',
    category: 'appliances',
    cta: 'View Appliances',
    bg: 'linear-gradient(135deg, #111827 0%, #065f46 100%)'
  }
];

export const PromoBanners = () => {
  const { openCategoryPage } = useShop();

  return (
    <section className="vb-section" aria-label="Featured Department Promotions">
      <div className="vb-container">
        <div className="vb-promo-grid">
          {PROMO_CARDS.map((promo) => (
            <div
              key={promo.id}
              className="vb-promo-card"
              style={{ background: promo.bg }}
              onClick={() => openCategoryPage(promo.category)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') openCategoryPage(promo.category);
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
