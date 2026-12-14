import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ShieldCheck,
  Truck,
  Snowflake,
  Flame
} from 'lucide-react';

const HERO_SLIDES = [
  {
    id: 1,
    type: 'artwork',
    title: 'Fall Collection — New Arrivals 40% Off',
    targetCategory: 'fashion',
    image: '/assets/images/banner-fall-collection.jpg',
    wideImage: '/assets/images/banner-fall-collection-wide.jpg',
    bgGradient: 'linear-gradient(90deg, #FAEFDB 0%, #EFE2CE 50%, #E3D4BD 100%)',
    isLight: true
  },
  {
    id: 2,
    type: 'artwork',
    title: 'VibeBazzar New Arrivals — Fresh Lifestyle Drops',
    targetCategory: 'fashion',
    image: '/assets/images/banner-new-arrivals.jpg',
    wideImage: '/assets/images/banner-new-arrivals-wide.jpg',
    bgGradient: 'linear-gradient(90deg, #F9D7BC 0%, #FBE4CD 50%, #FCEDDA 100%)',
    isLight: true
  },
  {
    id: 3,
    type: 'winter-sale',
    tag: 'WINTER MEGA SALE • UP TO 70% OFF',
    title: 'Big Winter Blast',
    subheadline: 'Cozy Layers, Winter Boots, Heaters & Warm Brews — Biggest Drops of the Season.',
    subtitle: 'Flat savings across puffer jackets, knitwear, leather boots, insulated flasks & room heaters with express delivery.',
    cta: 'Shop Winter Blast',
    secondaryCta: 'Explore Appliances',
    targetPage: 'deals',
    secondaryCategory: 'appliances',
    image: '/assets/images/banner-winter-blast.webp',
    highlights: ['Up to 70% Off Winterwear', 'Extra 10% Bank Offer', 'Free Express Delivery'],
    isLight: false
  }
];

export const Banner = () => {
  const { openCategoryPage, setActivePage } = useShop();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isTabActive, setIsTabActive] = useState(
    typeof document !== 'undefined' ? !document.hidden : true
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const sliderRef = useRef(null);
  const touchStartX = useRef(null);
  const touchStartY = useRef(null);

  // Track reduced motion preference cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Stop autoplay whenever the browser tab becomes inactive
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisChange = () => setIsTabActive(!document.hidden);
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  // Automatic 6-second hero slide transitions
  useEffect(() => {
    if (isPaused || !isTabActive || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isPaused, isTabActive, prefersReducedMotion]);

  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);

  const handleSlideCta = (slide) => {
    if (slide.targetPage) {
      setActivePage(slide.targetPage);
      return;
    }
    openCategoryPage(slide.targetCategory || 'all');
  };

  const handleSecondaryCta = (slide) => {
    if (slide.secondaryCategory) {
      openCategoryPage(slide.secondaryCategory);
      return;
    }
    const dealsEl = document.getElementById('todays-deals-section');
    if (dealsEl) dealsEl.scrollIntoView({ behavior: 'smooth' });
  };

  // Zero-re-render desktop parallax via CSS custom properties
  const handleMouseMove = (e) => {
    if (prefersReducedMotion || !sliderRef.current) return;
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    sliderRef.current.style.setProperty('--vb-px', nx.toFixed(3));
    sliderRef.current.style.setProperty('--vb-py', ny.toFixed(3));
  };

  const resetParallax = () => {
    if (!sliderRef.current) return;
    sliderRef.current.style.setProperty('--vb-px', '0');
    sliderRef.current.style.setProperty('--vb-py', '0');
  };

  const handleTouchStart = (e) => {
    if (!e.touches || e.touches.length === 0) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    setIsPaused(true);
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current !== null && e.changedTouches && e.changedTouches.length > 0) {
      const dx = e.changedTouches[0].clientX - touchStartX.current;
      const dy = e.changedTouches[0].clientY - (touchStartY.current ?? e.changedTouches[0].clientY);
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        if (dx < 0) nextSlide();
        else prevSlide();
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
    window.setTimeout(() => setIsPaused(false), 1200);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextSlide();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prevSlide();
    }
  };

  const activeSlideObj = HERO_SLIDES[currentSlide];

  return (
    <section
      className="vb-hero-section"
      aria-label="Featured Promotions"
      aria-roledescription="carousel"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => {
        setIsPaused(false);
        resetParallax();
      }}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsPaused(false);
      }}
    >
      <div
        ref={sliderRef}
        className={`vb-hero-slider ${
          activeSlideObj?.type === 'artwork'
            ? 'is-artwork-active'
            : activeSlideObj?.type === 'winter-sale'
            ? 'is-winter-active'
            : ''
        }`}
        onMouseMove={handleMouseMove}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {HERO_SLIDES.map((slide, index) => {
          const isActive = index === currentSlide;

          if (slide.type === 'winter-sale') {
            return (
              <div
                key={slide.id}
                className={`vb-hero-slide vb-hero-slide--winter ${isActive ? 'is-active' : ''}`}
                aria-hidden={!isActive}
              >
                <img
                  src={slide.image}
                  alt={slide.title}
                  className="vb-hero-img vb-hero-img--winter"
                />
                <div className="vb-hero-scrim vb-hero-scrim--winter" />

                <div className="vb-winter-frost-layer" aria-hidden="true">
                  <span className="vb-frost-orb vb-frost-orb--ice" />
                  <span className="vb-frost-orb vb-frost-orb--amber" />
                  <span className="vb-snow-flake vb-snow-flake--1" />
                  <span className="vb-snow-flake vb-snow-flake--2" />
                  <span className="vb-snow-flake vb-snow-flake--3" />
                  <span className="vb-snow-flake vb-snow-flake--4" />
                  <span className="vb-snow-flake vb-snow-flake--5" />
                </div>

                <div className="vb-hero-content vb-hero-content--winter">
                  <span className="vb-hero-badge vb-hero-badge--winter">
                    <Snowflake size={13} />
                    {slide.tag}
                  </span>

                  <h1 className="vb-hero-title vb-hero-title--winter">
                    Big <span className="vb-winter-accent">Winter Blast</span>
                  </h1>

                  <p className="vb-hero-subheadline--winter">{slide.subheadline}</p>
                  <p className="vb-hero-subtitle vb-hero-subtitle--winter">{slide.subtitle}</p>

                  <div className="vb-hero-cta-row">
                    <button
                      type="button"
                      className="vb-hero-cta vb-hero-cta--winter"
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => handleSlideCta(slide)}
                    >
                      <span>{slide.cta}</span>
                      <ArrowRight size={16} />
                    </button>
                    <button
                      type="button"
                      className="vb-hero-cta-secondary vb-hero-cta-secondary--winter"
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => handleSecondaryCta(slide)}
                    >
                      {slide.secondaryCta}
                    </button>
                  </div>

                  <div className="vb-winter-highlights">
                    <span><Flame size={12} /> {slide.highlights[0]}</span>
                    <span><ShieldCheck size={12} /> {slide.highlights[1]}</span>
                    <span><Truck size={12} /> {slide.highlights[2]}</span>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={slide.id}
              className={`vb-hero-slide vb-hero-slide--artwork ${isActive ? 'is-active' : ''}`}
              style={{ background: slide.bgGradient }}
              aria-hidden={!isActive}
            >
              <div
                role="button"
                className="vb-hero-artwork-trigger"
                tabIndex={isActive ? 0 : -1}
                onClick={() => handleSlideCta(slide)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSlideCta(slide);
                  }
                }}
                aria-label={slide.title}
              >
                <picture className="vb-hero-artwork-picture">
                  <source media="(min-width: 769px)" srcSet={slide.wideImage || slide.image} />
                  <img
                    src={slide.image}
                    alt={slide.title}
                    className="vb-hero-img vb-hero-img--artwork"
                  />
                </picture>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className={`vb-hero-arrow vb-hero-arrow--prev ${activeSlideObj?.isLight ? 'is-light-slide' : ''}`}
          onClick={prevSlide}
          aria-label="Previous promotional slide"
        >
          <ChevronLeft size={26} />
        </button>

        <button
          type="button"
          className={`vb-hero-arrow vb-hero-arrow--next ${activeSlideObj?.isLight ? 'is-light-slide' : ''}`}
          onClick={nextSlide}
          aria-label="Next promotional slide"
        >
          <ChevronRight size={26} />
        </button>

        <div
          className={`vb-hero-dots ${activeSlideObj?.isLight ? 'is-light-slide' : ''}`}
          role="tablist"
          aria-label="Slide selector"
        >
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === currentSlide}
              aria-label={`Go to slide ${idx + 1}: ${slide.title}`}
              className={`vb-hero-dot ${idx === currentSlide ? 'active' : ''}`}
              onClick={() => setCurrentSlide(idx)}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
