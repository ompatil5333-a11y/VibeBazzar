import React from 'react';
import { useShop } from '../context/ShopContext';
import { matchesCategoryFilter } from '../utils/categoryMap';
import {
  Smartphone,
  Laptop,
  Shirt,
  UtensilsCrossed,
  Sparkles,
  ShoppingBasket,
  Dumbbell,
  Tv,
  ChevronRight
} from 'lucide-react';

const SHOP_CATEGORIES = [
  {
    name: 'Mobiles',
    slug: 'mobiles',
    subtitle: 'Smartphones & 5G',
    image: '/assets/images/electronics-banner-1.jpg',
    accent: '#eff6ff',
    color: '#1d4ed8',
    Icon: Smartphone
  },
  {
    name: 'Electronics',
    slug: 'electronics',
    subtitle: 'Smartwatches & Audio',
    image: '/assets/images/products/watch-3.jpg',
    accent: '#f0fdf4',
    color: '#15803d',
    Icon: Laptop
  },
  {
    name: 'Fashion',
    slug: 'fashion',
    subtitle: 'Clothing & Footwear',
    image: '/assets/images/products/jacket-3.jpg',
    accent: '#fef2f2',
    color: '#b91c1c',
    Icon: Shirt
  },
  {
    name: 'Home & Kitchen',
    slug: 'home-kitchen',
    subtitle: 'Decor & Essentials',
    image: '/assets/images/banner-3.jpg',
    accent: '#fffbeb',
    color: '#b45309',
    Icon: UtensilsCrossed
  },
  {
    name: 'Beauty',
    slug: 'beauty',
    subtitle: 'Skincare & Perfumes',
    image: '/assets/images/products/perfume.jpg',
    accent: '#fdf2f8',
    color: '#be185d',
    Icon: Sparkles
  },
  {
    name: 'Grocery',
    slug: 'grocery',
    subtitle: 'Daily Fresh Staples',
    image: '/assets/images/products/shampoo.jpg',
    accent: '#ecfdf5',
    color: '#047857',
    Icon: ShoppingBasket
  },
  {
    name: 'Sports',
    slug: 'sports',
    subtitle: 'Running & Fitness',
    image: '/assets/images/products/sports-2.jpg',
    accent: '#eef2ff',
    color: '#4338ca',
    Icon: Dumbbell
  },
  {
    name: 'Appliances',
    slug: 'appliances',
    subtitle: 'Home Tech & Care',
    image: '/assets/images/electronics-banner-2.jpg',
    accent: '#f8fafc',
    color: '#334155',
    Icon: Tv
  }
];

export const Category = ({ products = [] }) => {
  const { setSelectedCategory, selectedCategory, setActivePage } = useShop();

  const handleSelect = (slug) => {
    setSelectedCategory(selectedCategory === slug ? 'all' : slug);
    setActivePage('home');
    setTimeout(() => {
      const target = document.getElementById('best-sellers-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <section className="vb-section vb-category-section" aria-label="Shop by Category">
      <div className="vb-container">
        <div className="vb-section-header">
          <div>
            <h2 className="vb-section-title">Shop by Category</h2>
            <p className="vb-section-subtitle">Explore curated departments across VibeBazzar</p>
          </div>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              className="vb-link-btn"
              onClick={() => setSelectedCategory('all')}
            >
              Show All Categories <ChevronRight size={15} />
            </button>
          )}
        </div>

        <div className="vb-category-grid">
          {SHOP_CATEGORIES.map((cat) => {
            const Icon = cat.Icon;
            const liveCount = products.filter((p) => matchesCategoryFilter(p, cat.slug)).length;
            const isActive = selectedCategory === cat.slug;

            return (
              <button
                key={cat.slug}
                type="button"
                className={`vb-category-card ${isActive ? 'is-active' : ''}`}
                onClick={() => handleSelect(cat.slug)}
              >
                <div className="vb-cat-thumb" style={{ background: cat.accent }}>
                  <img src={cat.image} alt={cat.name} loading="lazy" />
                  <span className="vb-cat-icon-badge" style={{ color: cat.color }}>
                    <Icon size={15} />
                  </span>
                </div>
                <div className="vb-cat-meta">
                  <h3>{cat.name}</h3>
                  <p>{liveCount > 0 ? `${liveCount} items available` : cat.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
