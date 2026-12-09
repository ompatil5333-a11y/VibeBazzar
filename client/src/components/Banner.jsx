import React, { useState, useEffect, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import {
  ChevronLeft,
  ChevronRight,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Truck,
  Cpu,
  Snowflake,
  Flame
} from 'lucide-react';

const HERO_SLIDES = [
  {
    id: 1,
    type: 'fashion',
    tag: 'Great Indian Vibe Sale',
    title: 'Upgrade Your Wardrobe & Daily Style',
    subtitle: 'Up to 60% Off on Fashion, Jackets, Kurtas & Footwear • Express Delivery in Jalgaon',
    cta: 'Shop Fashion',
    secondaryCta: 'Shop Now',
    targetCategory: 'fashion',
    image: '/assets/images/banner-1.jpg'
  },
  {
    id: 2,
    type: 'tech-upgrade',
    tag: 'TECHNOLOGY COLLECTION',
    headlineWords: ['Upgrade', 'Your', 'World'],
    subheadline: 'Discover Technology That Makes Life Better.',
    subtitle: 'Explore the latest smartphones, laptops, audio devices and smart accessories at exciting prices.',
    cta: 'Explore Electronics',
    secondaryCta: 'View Trending Deals',
    targetCategory: 'electronics',
    image: '/assets/images/banner-upgrade-world.webp',
    highlights: ['Up to 45% Off Tech', 'No-Cost EMI', 'Free Express Delivery']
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
    highlights: ['Up to 70% Off Winterwear', 'Extra 10% Bank Offer', 'Free Express Delivery']
  }
];

const FLOATING_TECH_ITEMS = [
  { key: 'laptop', src: '/assets/images/hero-tech-laptop.webp', alt: 'Slim Laptop', depth: 1.4, cls: 'vb-tech-float--laptop' },
  { key: 'phone', src: '/assets/images/hero-tech-phone.webp', alt: '5G Smartphone', depth: 1.9, cls: 'vb-tech-float--phone' },
  { key: 'headphones', src: '/assets/images/hero-tech-headphones.webp', alt: 'Wireless Headphones', depth: 1.6, cls: 'vb-tech-float--headphones' },
  { key: 'watch', src: '/assets/images/hero-tech-watch.webp', alt: 'Smartwatch', depth: 2.1, cls: 'vb-tech-float--watch' },
  { key: 'speaker', src: '/assets/images/hero-tech-speaker.webp', alt: 'Bluetooth Speaker', depth: 1.5, cls: 'vb-tech-float--speaker' },
  { key: 'mouse', src: '/assets/images/hero-tech-mouse.webp', alt: 'Gaming Mouse', depth: 2.0, cls: 'vb-tech-float--mouse' }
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
    if (slide.type === 'tech-upgrade') {
      const trendingEl = document.getElementById('trending-section');
      if (trendingEl) {
        trendingEl.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      setActivePage('deals');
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
          activeSlideObj?.type === 'tech-upgrade'
            ? 'is-tech-active'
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

          if (slide.type === 'tech-upgrade') {
            return (
              <div
                key={slide.id}
                className={`vb-hero-slide vb-hero-slide--tech ${isActive ? 'is-active' : ''}`}
                aria-hidden={!isActive}
              >
                {/* Wide 16:5 Soft Cream Commercial Backdrop Image */}
                <img
                  src={slide.image}
                  alt="Upgrade Your World Technology Collection backdrop"
                  className="vb-hero-img vb-hero-img--tech"
                />

                {/* Animated Geometric Background Shapes (0.5s reveal + slow orbit) */}
                <div className="vb-tech-geo-layer" aria-hidden="true">
                  <span className="vb-tech-shape vb-tech-shape--ring" />
                  <span className="vb-tech-shape vb-tech-shape--orb" />
                  <span className="vb-tech-shape vb-tech-shape--pill" />
                </div>

                {/* Desktop/Mobile Split Composition */}
                <div className="vb-hero-tech-grid">
                  {/* LEFT SIDE: Typography, Highlights & CTAs */}
                  <div className="vb-hero-content vb-hero-content--tech">
                    <span className="vb-hero-badge vb-hero-badge--tech">
                      <Cpu size={13} />
                      {slide.tag}
                    </span>

                    <h1 className="vb-hero-title vb-hero-title--tech" aria-label="Upgrade Your World">
                      {slide.headlineWords.map((word, wIdx) => (
                        <span
                          key={word}
                          className="vb-word-reveal"
                          style={{ '--word-idx': wIdx }}
                        >
                          {word}{' '}
                        </span>
                      ))}
                    </h1>

                    <p className="vb-hero-subheadline--tech">{slide.subheadline}</p>
                    <p className="vb-hero-subtitle vb-hero-subtitle--tech">{slide.subtitle}</p>

                    <div className="vb-hero-cta-row vb-hero-cta-row--tech">
                      <button
                        type="button"
                        className="vb-hero-cta vb-hero-cta--tech"
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => handleSlideCta(slide)}
                      >
                        <span>{slide.cta}</span>
                        <ArrowRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="vb-hero-cta-secondary vb-hero-cta-secondary--tech"
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => handleSecondaryCta(slide)}
                      >
                        {slide.secondaryCta}
                      </button>
                    </div>

                    <div className="vb-tech-highlights">
                      <span><Sparkles size={12} /> {slide.highlights[0]}</span>
                      <span><ShieldCheck size={12} /> {slide.highlights[1]}</span>
                      <span><Truck size={12} /> {slide.highlights[2]}</span>
                    </div>
                  </div>

                  {/* RIGHT SIDE: Stylish Male Tech Visual & Floating 3D Products */}
                  <div className="vb-hero-tech-stage" aria-hidden="true">
                    <div className="vb-tech-stage-glow" />

                    <div className="vb-tech-character-wrap">
                      <img
                        src="/assets/images/hero-tech-character.webp"
                        alt="Stylish young customer exploring futuristic technology"
                        className="vb-tech-character-img"
                      />
                    </div>

                    {FLOATING_TECH_ITEMS.map((item) => (
                      <div
                        key={item.key}
                        className={`vb-tech-float ${item.cls}`}
                        style={{ '--depth': item.depth }}
                      >
                        <img src={item.src} alt={item.alt} className="vb-tech-float-img" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={slide.id}
              className={`vb-hero-slide vb-hero-slide--fashion ${isActive ? 'is-active' : ''}`}
              aria-hidden={!isActive}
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
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => handleSlideCta(slide)}
                  >
                    <span>{slide.cta}</span>
                    <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="vb-hero-cta-secondary"
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => handleSecondaryCta(slide)}
                  >
                    {slide.secondaryCta}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className={`vb-hero-arrow vb-hero-arrow--prev ${activeSlideObj?.type === 'tech-upgrade' ? 'is-light-slide' : ''}`}
          onClick={prevSlide}
          aria-label="Previous promotional slide"
        >
          <ChevronLeft size={26} />
        </button>

        <button
          type="button"
          className={`vb-hero-arrow vb-hero-arrow--next ${activeSlideObj?.type === 'tech-upgrade' ? 'is-light-slide' : ''}`}
          onClick={nextSlide}
          aria-label="Next promotional slide"
        >
          <ChevronRight size={26} />
        </button>

        <div
          className={`vb-hero-dots ${activeSlideObj?.type === 'tech-upgrade' ? 'is-light-slide' : ''}`}
          role="tablist"
          aria-label="Slide selector"
        >
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === currentSlide}
              aria-label={`Go to slide ${idx + 1}: ${slide.type === 'tech-upgrade' ? 'Upgrade Your World' : slide.title}`}
              className={`vb-hero-dot ${idx === currentSlide ? 'active' : ''}`}
              onClick={() => setCurrentSlide(idx)}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
