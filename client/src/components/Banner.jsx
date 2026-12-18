import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import {
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const HERO_SLIDES = [
  {
    id: 1,
    type: 'cliq-editorial',
    emblemTop: 'END OF',
    emblemMid: 'SEASON',
    emblemBottom: 'SALE',
    emblemSub: 'NOW LIVE',
    offerHeadline: 'UP TO 50% OFF',
    offerCopy: 'One more reason to get your glam on',
    cta: 'SHOP NOW',
    targetCategory: 'beauty-personal-care',
    image: '/assets/images/banner-cliq-glam.jpg',
    bgGradient: 'linear-gradient(105deg, #0b3c78 0%, #165aa6 55%, #1d6fc2 100%)'
  },
  {
    id: 2,
    type: 'cliq-editorial',
    emblemTop: 'TECH',
    emblemMid: 'EDIT',
    emblemBottom: '2026',
    emblemSub: 'NEW DROPS',
    offerHeadline: 'UP TO 45% OFF',
    offerCopy: 'Flagship smartphones, audio & smartwatches',
    cta: 'SHOP NOW',
    targetCategory: 'electronics',
    techCluster: true,
    bgGradient: 'linear-gradient(108deg, #090d16 0%, #141e33 55%, #1e3a8a 100%)'
  },
  {
    id: 3,
    type: 'artwork',
    title: 'Fall Collection — New Arrivals 40% Off',
    targetCategory: 'fashion',
    image: '/assets/images/banner-fall-collection.jpg',
    wideImage: '/assets/images/banner-fall-collection-wide.jpg',
    bgGradient: 'linear-gradient(90deg, #FAEFDB 0%, #EFE2CE 50%, #E3D4BD 100%)'
  },
  {
    id: 4,
    type: 'cliq-editorial',
    emblemTop: 'BIG',
    emblemMid: 'WINTER',
    emblemBottom: 'BLAST',
    emblemSub: 'LIMITED DROP',
    offerHeadline: 'UP TO 70% OFF',
    offerCopy: 'Cozy jackets, winter boots & home warmth',
    cta: 'SHOP NOW',
    targetPage: 'deals',
    image: '/assets/images/banner-winter-blast.webp',
    imgDarkBlend: true,
    bgGradient: 'linear-gradient(105deg, #172554 0%, #1e3a8a 52%, #0f172a 100%)'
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

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisChange = () => setIsTabActive(!document.hidden);
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  useEffect(() => {
    if (isPaused || !isTabActive || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isPaused, isTabActive, prefersReducedMotion]);

  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);

  const handleSlideAction = (slide) => {
    if (slide.targetPage) {
      setActivePage(slide.targetPage);
      return;
    }
    openCategoryPage(slide.targetCategory || 'all');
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

  return (
    <section
      className="vb-hero-section vb-cliq-hero-section"
      aria-label="Featured Promotions"
      aria-roledescription="carousel"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsPaused(false);
      }}
    >
      <div
        ref={sliderRef}
        className="vb-hero-slider vb-cliq-hero-slider"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {HERO_SLIDES.map((slide, index) => {
          const isActive = index === currentSlide;

          if (slide.type === 'artwork') {
            return (
              <div
                key={slide.id}
                className={`vb-hero-slide vb-cliq-hero-slide ${isActive ? 'is-active' : ''}`}
                style={{ background: slide.bgGradient }}
                aria-hidden={!isActive}
              >
                <div
                  role="button"
                  className="vb-cliq-artwork-btn"
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => handleSlideAction(slide)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSlideAction(slide);
                    }
                  }}
                  aria-label={slide.title}
                >
                  <picture className="vb-cliq-artwork-pic">
                    <source media="(min-width: 769px)" srcSet={slide.wideImage || slide.image} />
                    <img
                      src={slide.image}
                      alt={slide.title}
                      className="vb-cliq-artwork-img"
                    />
                  </picture>
                </div>
              </div>
            );
          }

          return (
            <div
              key={slide.id}
              className={`vb-hero-slide vb-cliq-hero-slide ${isActive ? 'is-active' : ''}`}
              style={{ background: slide.bgGradient }}
              aria-hidden={!isActive}
            >
              {slide.image ? (
                <img
                  src={slide.image}
                  alt={slide.offerHeadline}
                  className={`vb-cliq-hero-bg-img ${slide.imgDarkBlend ? 'has-dark-blend' : ''} ${slide.imgRight ? 'align-right' : ''}`}
                />
              ) : null}
              {slide.techCluster && (
                <div className="vb-cliq-tech-cluster" aria-hidden="true">
                  <div className="vb-cliq-tech-glow" />
                  <img src="/assets/images/hero-tech-laptop.webp" alt="" className="vb-cliq-tech-item vb-cliq-tech-laptop" />
                  <img src="/assets/images/hero-tech-headphones.webp" alt="" className="vb-cliq-tech-item vb-cliq-tech-audio" />
                  <img src="/assets/images/hero-tech-phone.webp" alt="" className="vb-cliq-tech-item vb-cliq-tech-phone" />
                  <img src="/assets/images/hero-tech-watch.webp" alt="" className="vb-cliq-tech-item vb-cliq-tech-watch" />
                  <img src="/assets/images/hero-tech-speaker.webp" alt="" className="vb-cliq-tech-item vb-cliq-tech-speaker" />
                </div>
              )}
              <div className="vb-cliq-hero-scrim" />

              <div
                className="vb-cliq-hero-content"
                onClick={() => handleSlideAction(slide)}
                role="button"
                tabIndex={isActive ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSlideAction(slide);
                  }
                }}
              >
                {/* Left Editorial Emblem */}
                <div className="vb-cliq-emblem-col">
                  <div className="vb-cliq-emblem-stack">
                    <span className="vb-cliq-emblem-line1">{slide.emblemTop}</span>
                    <span className="vb-cliq-emblem-line2">{slide.emblemMid}</span>
                    <span className="vb-cliq-emblem-line3">{slide.emblemBottom}</span>
                  </div>
                  <span className="vb-cliq-emblem-sub">{slide.emblemSub}</span>
                </div>

                {/* Hairline Vertical Divider */}
                <div className="vb-cliq-hero-divider" aria-hidden="true" />

                {/* Offer Copy & Pill CTA */}
                <div className="vb-cliq-offer-col">
                  <h2 className="vb-cliq-offer-title">{slide.offerHeadline}</h2>
                  <p className="vb-cliq-offer-copy">{slide.offerCopy}</p>
                  <span className="vb-cliq-shop-pill">{slide.cta}</span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Circular White Left/Right Navigation Buttons matching Tata CLiQ */}
        <button
          type="button"
          className="vb-cliq-hero-arrow vb-cliq-hero-arrow--prev"
          onClick={prevSlide}
          aria-label="Previous promotional slide"
        >
          <ChevronLeft size={20} strokeWidth={2.2} />
        </button>

        <button
          type="button"
          className="vb-cliq-hero-arrow vb-cliq-hero-arrow--next"
          onClick={nextSlide}
          aria-label="Next promotional slide"
        >
          <ChevronRight size={20} strokeWidth={2.2} />
        </button>

        {/* Bottom-Right White Pill Dot Indicator Capsule */}
        <div
          className="vb-cliq-hero-dots"
          role="tablist"
          aria-label="Slide selector"
        >
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === currentSlide}
              aria-label={`Go to slide ${idx + 1}: ${slide.title || slide.offerHeadline}`}
              className={`vb-cliq-hero-dot ${idx === currentSlide ? 'active' : ''}`}
              onClick={() => setCurrentSlide(idx)}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
