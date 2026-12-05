import React from 'react';
import { useShop } from '../context/ShopContext';
import { Award } from 'lucide-react';

const FEATURED_BRANDS = [
  { name: 'Apple', tag: 'Smartphones & Watch', wordmarkStyle: 'serif-tight', accent: '#1e293b' },
  { name: 'Samsung', tag: 'Galaxy AI & Appliances', wordmarkStyle: 'sans-caps', accent: '#1d4ed8' },
  { name: 'Sony', tag: 'Noise Cancelling Audio', wordmarkStyle: 'serif-wide', accent: '#0f172a' },
  { name: 'JBL', tag: 'Portable Speakers', wordmarkStyle: 'bold-badge', accent: '#ea580c' },
  { name: 'Nike', tag: 'Running & Training', wordmarkStyle: 'italic-sport', accent: '#111827' },
  { name: 'Adidas', tag: 'Ultraboost & Gear', wordmarkStyle: 'mono-bold', accent: '#1e293b' },
  { name: 'Puma', tag: 'Streetwear & Sports', wordmarkStyle: 'italic-sport', accent: '#b91c1c' },
  { name: 'boAt', tag: 'Airdopes & Smartwatches', wordmarkStyle: 'lowercase-mix', accent: '#dc2626' },
  { name: 'Lenovo', tag: 'IdeaPad Slim OLED', wordmarkStyle: 'sans-clean', accent: '#c2410c' },
  { name: 'HP', tag: 'Pavilion Notebooks', wordmarkStyle: 'circle-mark', accent: '#0369a1' }
];

export const BrandMarquee = () => {
  const { executeSearch } = useShop();

  const renderGroup = (isDuplicate = false) => (
    <div
      className="vb-brand-group"
      aria-hidden={isDuplicate ? 'true' : undefined}
    >
      {FEATURED_BRANDS.map((brand) => (
        <button
          key={`${isDuplicate ? 'dup' : 'main'}-${brand.name}`}
          type="button"
          className="vb-brand-card"
          tabIndex={isDuplicate ? -1 : 0}
          onClick={() => executeSearch(brand.name, 'all')}
          title={`Shop ${brand.name} products on VibeBazzar`}
        >
          <span
            className={`vb-brand-wordmark vb-brand-wordmark--${brand.wordmarkStyle}`}
            style={{ color: brand.accent }}
          >
            {brand.name}
          </span>
          <span className="vb-brand-sub">{brand.tag}</span>
        </button>
      ))}
    </div>
  );

  return (
    <section
      className="vb-section vb-brand-marquee-section"
      aria-label="Top Featured Brands"
    >
      <div className="vb-container">
        <div className="vb-brand-shell">
          <div className="vb-brand-header">
            <span className="vb-brand-kicker">
              <Award size={14} /> Official Partner Storefronts
            </span>
            <span className="vb-brand-hint">Hover to pause • Click any brand to explore</span>
          </div>

          <div className="vb-brand-viewport">
            <div className="vb-brand-track">
              {renderGroup(false)}
              {renderGroup(true)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
