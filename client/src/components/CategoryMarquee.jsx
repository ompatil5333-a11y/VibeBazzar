import React, { useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META, matchesCategoryFilter } from '../utils/categoryMap';
import { ArrowRight, Sparkles, MoveHorizontal } from 'lucide-react';

const MARQUEE_CATEGORY_SLUGS = [
  'kids-wear',
  'home-kitchen',
  'footwear',
  'electronics',
  'womens-fashion',
  'beauty-personal-care',
  'mens-fashion',
  'bags-accessories'
];

export const CategoryMarquee = ({ products = [], categoryCounts = {} }) => {
  const { openCategoryPage, selectedCategory } = useShop();
  const viewportRef = useRef(null);

  const featuredCats = MARQUEE_CATEGORY_SLUGS
    .map((slug) => ALL_CATEGORIES_META.find((c) => c.slug === slug))
    .filter(Boolean);

  const renderGroup = (isDuplicate = false) => (
    <div
      className={`vb-cat-marquee-group ${isDuplicate ? 'vb-cat-marquee-group--dup' : ''}`}
      aria-hidden={isDuplicate ? 'true' : undefined}
    >
      {featuredCats.map((cat) => {
        const count = categoryCounts[cat.slug] ?? products.filter((p) => matchesCategoryFilter(p, cat.slug)).length;
        const isActive = selectedCategory === cat.slug;

        return (
          <button
            key={`${isDuplicate ? 'dup' : 'main'}-${cat.slug}`}
            type="button"
            className={`vb-cat-marquee-card ${isActive ? 'is-active' : ''}`}
            tabIndex={isDuplicate ? -1 : 0}
            onClick={() => openCategoryPage(cat.slug)}
          >
            <div className="vb-cat-marquee-thumb">
              <img
                src={cat.image}
                alt={cat.name}
                width={76}
                height={76}
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  if (!e.target.dataset.fallbackApplied) {
                    e.target.dataset.fallbackApplied = '1';
                    e.target.src = '/images/placeholder-product.svg';
                  }
                }}
              />
            </div>
            <div className="vb-cat-marquee-info">
              <span className="vb-cat-marquee-title">{cat.name}</span>
              <span className="vb-cat-marquee-sub">
                {count > 0 ? `${count} items` : cat.subtitle}
              </span>
              <span className="vb-cat-marquee-cta">
                Shop now <ArrowRight size={12} />
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <section
      className="vb-section vb-cat-marquee-section"
      aria-label="Explore Popular Categories"
    >
      <div className="vb-container">
        <div className="vb-cat-marquee-box">
          <div className="vb-cat-marquee-head">
            <div className="vb-deals-heading">
              <span className="vb-cat-marquee-pill">
                <Sparkles size={13} /> QUICK DEPARTMENTS
              </span>
              <div>
                <h2 className="vb-section-title">Featured Categories</h2>
                <p className="vb-section-subtitle">
                  Browse Mobiles, Electronics, Fashion, Footwear, Beauty, Home &amp; Appliances
                </p>
              </div>
            </div>

            <span className="vb-swipe-badge" aria-hidden="true">
              <MoveHorizontal size={13} /> Swipe
            </span>
          </div>

          <div className="vb-cat-marquee-viewport" ref={viewportRef}>
            <div className="vb-cat-marquee-track">
              {renderGroup(false)}
              {renderGroup(true)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
