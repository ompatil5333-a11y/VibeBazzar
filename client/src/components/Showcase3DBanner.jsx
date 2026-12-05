import React, { useMemo, useRef, useState } from 'react';
import { useShop } from '../context/ShopContext';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Pause,
  Play
} from 'lucide-react';

// Preferred featured database product IDs across Lifestyle, Footwear, Audio, Mobiles & Wearables
const PREFERRED_SHOWCASE_IDS = [1, 8, 21, 16, 58, 24];

// Clean transparent-background studio cutouts mapped strictly by existing product ID
const TRANSPARENT_CUTOUT_MAP = {
  1: '/assets/images/showcase-jacket.webp',
  8: '/assets/images/showcase-running-shoe.webp',
  16: '/assets/images/hero-tech-phone.webp',
  21: '/assets/images/hero-tech-headphones.webp',
  22: '/assets/images/hero-tech-speaker.webp',
  24: '/assets/images/hero-tech-laptop.webp',
  34: '/assets/images/showcase-sneakers.webp',
  58: '/assets/images/hero-tech-watch.webp'
};

const getVariantConfig = (product) => {
  const cat = String(product?.category || '').toLowerCase();
  if (cat === 'mens-clothing' || cat === 'womens-clothing' || cat === 'fashion') {
    return { label: 'Select Size', options: ['S', 'M', 'L', 'XL'] };
  }
  if (cat === 'footwear') {
    return { label: 'Select UK Size', options: ['UK 7', 'UK 8', 'UK 9', 'UK 10'] };
  }
  const specColor = product?.specifications?.Color || product?.specifications?.Finish;
  const specCap = product?.specifications?.Storage || product?.specifications?.RAM;
  if (specCap) {
    return { label: 'Configuration', options: [String(specCap), specColor ? String(specColor) : 'Standard Edition'] };
  }
  if (cat === 'mobiles' || cat === 'electronics' || cat === 'accessories') {
    return { label: 'Finish', options: ['Midnight', 'Silver', 'Obsidian'] };
  }
  return null;
};

export const Showcase3DBanner = ({ products = [] }) => {
  const { openProductPage, openCategoryPage, addToCart, formatPrice } = useShop();
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(1);
  const [isMotionPaused, setIsMotionPaused] = useState(false);
  const containerRef = useRef(null);

  const showcaseProducts = useMemo(() => {
    if (!Array.isArray(products) || products.length === 0) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    const picked = PREFERRED_SHOWCASE_IDS.map((id) => byId.get(id)).filter(Boolean);
    if (picked.length >= 4) return picked;
    // Fallback gracefully to available real database products without inventing static data
    const extras = products.filter((p) => !picked.some((x) => x.id === p.id)).slice(0, 6 - picked.length);
    return [...picked, ...extras];
  }, [products]);

  if (showcaseProducts.length === 0) return null;

  const safeIndex = activeIndex % showcaseProducts.length;
  const activeProduct = showcaseProducts[safeIndex];
  const nextPreviewIndex = (safeIndex + 1) % showcaseProducts.length;
  const nextPreviewProduct = showcaseProducts[nextPreviewIndex];

  const hasDiscount =
    activeProduct.originalPrice &&
    Number(activeProduct.originalPrice) > Number(activeProduct.price);
  const discountPct =
    activeProduct.discountPercent && activeProduct.discountPercent > 0
      ? activeProduct.discountPercent
      : hasDiscount
      ? Math.round(
          ((Number(activeProduct.originalPrice) - Number(activeProduct.price)) /
            Number(activeProduct.originalPrice)) *
            100
        )
      : 0;

  const stockNum =
    activeProduct.stock !== undefined && activeProduct.stock !== null
      ? Number(activeProduct.stock)
      : 0;
  const isOutOfStock = stockNum <= 0;
  const isLowStock = stockNum > 0 && stockNum < 15;

  const variantConfig = getVariantConfig(activeProduct);
  const activeCutoutSrc =
    TRANSPARENT_CUTOUT_MAP[activeProduct.id] || activeProduct.imageDefault;
  const hasTransparentCutout = Boolean(TRANSPARENT_CUTOUT_MAP[activeProduct.id]);

  const handleSelectProduct = (idx) => {
    setActiveIndex(idx);
    setSelectedVariantIdx(0);
  };

  const handlePrev = () => {
    handleSelectProduct((safeIndex - 1 + showcaseProducts.length) % showcaseProducts.length);
  };

  const handleNext = () => {
    handleSelectProduct((safeIndex + 1) % showcaseProducts.length);
  };

  const handleMouseMove = (e) => {
    if (isMotionPaused || !containerRef.current) return;
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 1024) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    containerRef.current.style.setProperty('--s3d-px', nx.toFixed(3));
    containerRef.current.style.setProperty('--s3d-py', ny.toFixed(3));
  };

  const resetParallax = () => {
    if (!containerRef.current) return;
    containerRef.current.style.setProperty('--s3d-px', '0');
    containerRef.current.style.setProperty('--s3d-py', '0');
  };

  return (
    <section
      className="vb-showcase3d-section"
      id="showcase-3d-banner"
      aria-label="Stand Out With VibeBazzar 3D Product Showcase"
    >
      <div className="vb-showcase3d-bg-glow" aria-hidden="true" />

      <div className="vb-container">
        <div
          ref={containerRef}
          className={`vb-showcase3d-card ${isMotionPaused ? 'is-motion-paused' : ''}`}
          onMouseMove={handleMouseMove}
          onMouseLeave={resetParallax}
        >
          {/* Top Brand & Motion Bar */}
          <div className="vb-showcase3d-topbar">
            <div className="vb-showcase3d-brandmark">
              <img
                src="/assets/images/logo/vibe-3d-logo.jpg"
                alt="VibeBazzar"
                className="vb-showcase3d-logo"
              />
              <span>VIBEBAZZAR SIGNATURE STUDIO</span>
            </div>

            <div className="vb-showcase3d-top-controls">
              <button
                type="button"
                className="vb-showcase3d-motion-btn"
                aria-pressed={isMotionPaused}
                onClick={() => setIsMotionPaused((p) => !p)}
                title={isMotionPaused ? 'Resume 3D Animation' : 'Pause 3D Animation'}
              >
                {isMotionPaused ? <Play size={13} /> : <Pause size={13} />}
                <span>{isMotionPaused ? 'Resume Motion' : 'Pause Motion'}</span>
              </button>
              <div className="vb-showcase3d-nav-pair">
                <button
                  type="button"
                  className="vb-showcase3d-nav-btn"
                  onClick={handlePrev}
                  aria-label="Previous featured showcase product"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  className="vb-showcase3d-nav-btn"
                  onClick={handleNext}
                  aria-label="Next featured showcase product"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* Main 3-Column Editorial Glass Stage */}
          <div className="vb-showcase3d-grid">
            {/* LEFT CONTENT */}
            <div className="vb-showcase3d-left">
              <span className="vb-showcase3d-kicker">
                <Sparkles size={13} /> CURATED LIFESTYLE EDIT
              </span>
              <h2 className="vb-showcase3d-headline">Stand Out With VibeBazzar</h2>
              <p className="vb-showcase3d-desc">
                Discover products that match your lifestyle. Explore premium fashion,
                electronics and everyday essentials.
              </p>

              <button
                type="button"
                className="vb-showcase3d-explore-btn"
                onClick={() => openCategoryPage(activeProduct.category || 'fashion')}
              >
                <span>Explore Collection</span>
                <ArrowRight size={17} />
              </button>
            </div>

            {/* CENTER 3D FLOATING PRODUCT */}
            <div
              className="vb-showcase3d-stage"
              onMouseEnter={() => setIsMotionPaused(true)}
              onMouseLeave={() => setIsMotionPaused(false)}
            >
              <div className="vb-showcase3d-spotlight" aria-hidden="true" />
              <div className="vb-showcase3d-orbit-ring" aria-hidden="true" />

              <button
                key={activeProduct.id}
                type="button"
                className="vb-showcase3d-product-btn"
                onClick={() => openProductPage(activeProduct)}
                aria-label={`Inspect ${activeProduct.title}`}
              >
                <div className="vb-showcase3d-float-wrap">
                  <img
                    src={activeCutoutSrc}
                    alt={activeProduct.title}
                    className={`vb-showcase3d-product-img ${
                      hasTransparentCutout ? 'is-transparent' : 'is-framed'
                    }`}
                    onError={(e) => {
                      if (!e.target.dataset.fallbackApplied) {
                        e.target.dataset.fallbackApplied = '1';
                        e.target.src = activeProduct.imageDefault;
                      }
                    }}
                  />
                </div>
              </button>

              <div className="vb-showcase3d-floor-shadow" aria-hidden="true" />
            </div>

            {/* RIGHT PRODUCT DETAILS (Live Database Record) */}
            <div key={`details-${activeProduct.id}`} className="vb-showcase3d-details">
              <div className="vb-showcase3d-meta-row">
                <span className="vb-showcase3d-brand-tag">
                  {activeProduct.brand || 'VibeBazzar'}
                </span>
                {discountPct > 0 && (
                  <span className="vb-showcase3d-discount-pill">{discountPct}% OFF</span>
                )}
              </div>

              <h3 className="vb-showcase3d-product-title">{activeProduct.title}</h3>

              <div className="vb-showcase3d-price-row">
                <span className="vb-showcase3d-price">{formatPrice(activeProduct.price)}</span>
                {hasDiscount && (
                  <span className="vb-showcase3d-mrp">
                    {formatPrice(activeProduct.originalPrice)}
                  </span>
                )}
              </div>

              <div
                className={`vb-showcase3d-stock ${
                  isOutOfStock ? 'is-out' : isLowStock ? 'is-low' : 'is-in'
                }`}
              >
                {isOutOfStock ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
                <span>
                  {isOutOfStock
                    ? 'Currently Out of Stock'
                    : isLowStock
                    ? `Low Stock — Only ${stockNum} left`
                    : `In Stock (${stockNum} units ready)`}
                </span>
              </div>

              {variantConfig && (
                <div className="vb-showcase3d-variants">
                  <span className="vb-showcase3d-variant-label">{variantConfig.label}</span>
                  <div className="vb-showcase3d-variant-pills" role="group" aria-label={variantConfig.label}>
                    {variantConfig.options.map((opt, vIdx) => (
                      <button
                        key={opt}
                        type="button"
                        className={`vb-showcase3d-variant-pill ${
                          selectedVariantIdx === vIdx ? 'is-selected' : ''
                        }`}
                        onClick={() => setSelectedVariantIdx(vIdx)}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="vb-showcase3d-action-row">
                <button
                  type="button"
                  className="vb-showcase3d-shop-btn"
                  onClick={() => openProductPage(activeProduct)}
                >
                  Shop Now
                </button>
                <button
                  type="button"
                  className="vb-showcase3d-bag-btn"
                  disabled={isOutOfStock}
                  onClick={() => addToCart(activeProduct, 1)}
                  title="Add to Shopping Cart"
                  aria-label={`Add ${activeProduct.title} to Cart`}
                >
                  <ShoppingBag size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* BOTTOM ALTERNATE PRODUCT PREVIEW & SELECTOR DOCK */}
          <div className="vb-showcase3d-bottom-bar">
            <button
              type="button"
              className="vb-showcase3d-next-preview"
              onClick={() => handleSelectProduct(nextPreviewIndex)}
              aria-label={`Switch showcase to ${nextPreviewProduct.title}`}
            >
              <div className="vb-showcase3d-preview-thumb">
                <img
                  src={TRANSPARENT_CUTOUT_MAP[nextPreviewProduct.id] || nextPreviewProduct.imageDefault}
                  alt={nextPreviewProduct.title}
                  loading="lazy"
                />
              </div>
              <div className="vb-showcase3d-preview-text">
                <span className="vb-showcase3d-preview-kicker">Switch Showcase</span>
                <strong className="vb-showcase3d-preview-name">{nextPreviewProduct.title}</strong>
                <span className="vb-showcase3d-preview-price">
                  {formatPrice(nextPreviewProduct.price)}
                </span>
              </div>
              <ChevronRight size={16} className="vb-showcase3d-preview-arrow" />
            </button>

            <div className="vb-showcase3d-thumbs" role="tablist" aria-label="Featured showcase items">
              {showcaseProducts.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIndex}
                  aria-label={`Preview ${item.title}`}
                  className={`vb-showcase3d-thumb-chip ${idx === safeIndex ? 'is-active' : ''}`}
                  onClick={() => handleSelectProduct(idx)}
                >
                  <img
                    src={TRANSPARENT_CUTOUT_MAP[item.id] || item.imageDefault}
                    alt={item.title}
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
