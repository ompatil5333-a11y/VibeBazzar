import React from 'react';
import { useShop } from '../context/ShopContext';
import { ALL_CATEGORIES_META, matchesCategoryFilter } from '../utils/categoryMap';
import {
  Baby,
  Laptop,
  Shirt,
  ShoppingBag,
  UtensilsCrossed,
  Sparkles,
  ShoppingBasket,
  Dumbbell,
  Gamepad2,
  BookOpen,
  Footprints,
  UserCheck
} from 'lucide-react';

const ICON_BY_SLUG = {
  'kids-wear': { Icon: Baby, accent: '#eff6ff', color: '#1d4ed8' },
  'home-kitchen': { Icon: UtensilsCrossed, accent: '#fffbeb', color: '#b45309' },
  'toys-games': { Icon: Gamepad2, accent: '#fef2f2', color: '#b91c1c' },
  footwear: { Icon: Footprints, accent: '#fff7ed', color: '#c2410c' },
  electronics: { Icon: Laptop, accent: '#f0fdf4', color: '#15803d' },
  'womens-fashion': { Icon: UserCheck, accent: '#fdf2f8', color: '#be185d' },
  'beauty-personal-care': { Icon: Sparkles, accent: '#fdf2f8', color: '#be185d' },
  'grocery-gourmet': { Icon: ShoppingBasket, accent: '#ecfdf5', color: '#047857' },
  'mens-fashion': { Icon: Shirt, accent: '#eff6ff', color: '#0369a1' },
  'bags-accessories': { Icon: ShoppingBag, accent: '#fefce8', color: '#a16207' },
  'books-stationery': { Icon: BookOpen, accent: '#f1f5f9', color: '#334155' },
  'sports-fitness': { Icon: Dumbbell, accent: '#eef2ff', color: '#4338ca' }
};

export const Category = ({ products = [], categoryCounts = {} }) => {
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
            const liveCount = categoryCounts[cat.slug] ?? products.filter((p) => matchesCategoryFilter(p, cat.slug)).length;
            const isActive = selectedCategory === cat.slug;

            return (
              <button
                key={cat.slug}
                type="button"
                className={`vb-category-card ${isActive ? 'is-active' : ''}`}
                onClick={() => openCategoryPage(cat.slug)}
              >
                <div className="vb-cat-thumb" style={{ background: visual.accent }}>
                  <img
                    src={cat.image}
                    alt={cat.name}
                    loading="lazy"
                    onError={(e) => {
                      if (!e.target.dataset.fallbackApplied) {
                        e.target.dataset.fallbackApplied = '1';
                        e.target.src = '/images/placeholder-product.svg';
                      }
                    }}
                  />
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
