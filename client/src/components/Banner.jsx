import React, { useState, useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { ChevronLeft, ChevronRight, Sparkles, ArrowRight } from 'lucide-react';

const HERO_SLIDES = [
  {
    id: 1,
    tag: 'Great Indian Vibe Sale',
    title: 'Upgrade Your Wardrobe & Daily Style',
    subtitle: 'Up to 60% Off on Fashion, Jackets, Kurtas & Footwear • Express Delivery in Jalgaon',
    cta: 'Shop Fashion',
    targetCategory: 'fashion',
    image: '/assets/images/banner-1.jpg'
  },
  {
    id: 2,
    tag: 'Mobiles & Electronics Carnival',
    title: 'iPhone 15, Galaxy S24, Laptops & Audio',
    subtitle: 'Latest 5G Smartphones, Sony ANC Headphones, HP/Dell Laptops & Smartwatches',
    cta: 'Shop Mobiles',
    targetCategory: 'mobiles',
    image: '/assets/images/banner-2.jpg'
  },
  {
    id: 3,
    tag: 'Blockbuster Super Value',
    title: 'Home Appliances, Kitchen & Daily Grocery',
    subtitle: 'LG Inverter Appliances, Prestige Cookware & Daily Staples at Super Value Prices',
    cta: 'Shop Appliances',
    targetCategory: 'appliances',
    image: '/assets/images/banner-3.jpg'
  },
  {
    id: 4,
    tag: 'Beauty, Grooming & Luxury Fragrances',
    title: 'Curated Self-Care & Signature Perfumes',
    subtitle: "L'Oreal, Minimalist Serums, Philips Grooming & Artisanal Eau De Parfum",
    cta: 'Shop Beauty',
    targetCategory: 'beauty',
    image: '/assets/images/cta-banner.jpg'
  }
];

export const Banner = () => {
  const { openCategoryPage, setActivePage } = useShop();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [isPaused]);

  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);

  const handleSlideCta = (slide) => {
    if (slide.targetPage) {
      setActivePage(slide.targetPage);
      return;
    }
    openCategoryPage(slide.targetCategory || 'all');
  };

  return (
    <section
      className="vb-hero-section"
      aria-label="Featured Promotions"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="vb-hero-slider">
        {HERO_SLIDES.map((slide, index) => (
          <div
            key={slide.id}
            className={`vb-hero-slide ${index === currentSlide ? 'is-active' : ''}`}
            aria-hidden={index !== currentSlide}
          >
            <img
              src={slide.image}
              alt={slide.title}
              className="vb-hero-img"
            />
            <div className="vb-hero-scrim" />

            <div className="vb-hero-content">
              <span className="vb-hero-badge">
                <Sparkles size={13} />
                {slide.tag}
              </span>
              <h1 className="vb-hero-title">{slide.title}</h1>
              <p className="vb-hero-subtitle">{slide.subtitle}</p>
              <div className="vb-hero-cta-row">
                <button
                  type="button"
                  className="vb-hero-cta"
                  onClick={() => handleSlideCta(slide)}
                >
                  <span>{slide.cta}</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="vb-hero-cta-secondary"
                  onClick={() => {
                    const el = document.getElementById('todays-deals-section');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                >
                  Shop Now
                </button>
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="vb-hero-arrow vb-hero-arrow--prev"
          onClick={prevSlide}
          aria-label="Previous promotional slide"
        >
          <ChevronLeft size={26} />
        </button>

        <button
          type="button"
          className="vb-hero-arrow vb-hero-arrow--next"
          onClick={nextSlide}
          aria-label="Next promotional slide"
        >
          <ChevronRight size={26} />
        </button>

        <div className="vb-hero-dots" role="tablist" aria-label="Slide selector">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === currentSlide}
              aria-label={`Go to slide ${idx + 1}`}
              className={`vb-hero-dot ${idx === currentSlide ? 'active' : ''}`}
              onClick={() => setCurrentSlide(idx)}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
