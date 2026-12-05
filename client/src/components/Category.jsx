import React from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META, matchesCategoryFilter } from '../utils/categoryMap';
import {
  Smartphone,
  Laptop,
  Shirt,
  ShoppingBag,
  UtensilsCrossed,
  Sparkles,
  ShoppingBasket,
  Dumbbell,
  Tv,
  Watch,
  Footprints,
  UserCheck
} from 'lucide-react';

const ICON_BY_SLUG = {
  mobiles: { Icon: Smartphone, accent: '#eff6ff', color: '#1d4ed8' },
  electronics: { Icon: Laptop, accent: '#f0fdf4', color: '#15803d' },
  fashion: { Icon: ShoppingBag, accent: '#fef2f2', color: '#b91c1c' },
  'mens-clothing': { Icon: Shirt, accent: '#eff6ff', color: '#0369a1' },
  'womens-clothing': { Icon: UserCheck, accent: '#fdf2f8', color: '#be185d' },
  footwear: { Icon: Footprints, accent: '#fff7ed', color: '#c2410c' },
  'home-kitchen': { Icon: UtensilsCrossed, accent: '#fffbeb', color: '#b45309' },
  beauty: { Icon: Sparkles, accent: '#fdf2f8', color: '#be185d' },
  appliances: { Icon: Tv, accent: '#f1f5f9', color: '#334155' },
  grocery: { Icon: ShoppingBasket, accent: '#ecfdf5', color: '#047857' },
  sports: { Icon: Dumbbell, accent: '#eef2ff', color: '#4338ca' },
  accessories: { Icon: Watch, accent: '#fefce8', color: '#a16207' }
};

export const Category = ({ products = [] }) => {
  const { openCategoryPage, selectedCategory } = useShop();

  return (
    <section className="vb-section vb-category-section" aria-label="Shop by Category">
      <div className="vb-container">
        <div className="vb-section-header">
          <div>
            <h2 className="vb-section-title">Shop by Category</h2>
            <p className="vb-section-subtitle">Explore all 12 curated departments on VibeBazzar</p>
          </div>
        </div>

        <div className="vb-category-grid">
          {ALL_CATEGORIES_META.map((cat) => {
            const visual = ICON_BY_SLUG[cat.slug] || { Icon: ShoppingBag, accent: '#f8fafc', color: '#334155' };
            const Icon = visual.Icon;
            const liveCount = products.filter((p) => matchesCategoryFilter(p, cat.slug)).length;
            const isActive = selectedCategory === cat.slug;

            return (
              <button
                key={cat.slug}
                type="button"
                className={`vb-category-card ${isActive ? 'is-active' : ''}`}
                onClick={() => openCategoryPage(cat.slug)}
              >
                <div className="vb-cat-thumb" style={{ background: visual.accent }}>
                  <img src={cat.image} alt={cat.name} loading="lazy" />
                  <span className="vb-cat-icon-badge" style={{ color: visual.color }}>
                    <Icon size={15} />
                  </span>
                </div>
                <div className="vb-cat-meta">
                  <h3>{cat.name}</h3>
                  <p>{liveCount > 0 ? `${liveCount} products` : cat.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
