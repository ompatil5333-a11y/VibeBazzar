import React, { useState } from 'react';
import { useShop } from '../context/ShopContext';
import { Heart, Eye, ShoppingBag, Star, Zap } from 'lucide-react';

export const MarketplaceProductCard = ({
  product,
  variant = 'grid', // 'grid' | 'deal' | 'compact'
  showBuyNow = true
}) => {
  const {
    addToCart,
    buyNow,
    toggleWishlist,
    isInWishlist,
    openQuickView,
    openProductPage,
    openCategoryPage,
    formatPrice
  } = useShop();

  const [hovered, setHovered] = useState(false);

  if (!product) return null;

  const inWishlist = isInWishlist(product.id);
  const imgSrc = hovered && product.imageHover ? product.imageHover : (product.imageDefault || '/images/products/fashion/mens-winter-bomber-jacket.webp');

  const hasDiscount = product.originalPrice && Number(product.originalPrice) > Number(product.price);
  const discountPct = product.discountPercent && product.discountPercent > 0
    ? product.discountPercent
    : hasDiscount
    ? Math.round(((Number(product.originalPrice) - Number(product.price)) / Number(product.originalPrice)) * 100)
    : 0;

  const ratingVal = Number(product.rating || 4.8);
  const isOutOfStock = product.stock !== undefined && Number(product.stock) <= 0;

  return (
    <article
      className={`vb-product-card vb-product-card--${variant}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Top Image Frame */}
      <div className="vb-card-media" onClick={() => openProductPage(product)}>
        <img
          src={imgSrc}
          alt={product.title}
          loading={variant === 'deal' ? 'eager' : 'lazy'}
          decoding="async"
          onError={(e) => {
            if (!e.target.dataset.fallbackApplied) {
              e.target.dataset.fallbackApplied = '1';
              e.target.src = '/images/products/fashion/mens-winter-bomber-jacket.webp';
            }
          }}
        />

        {discountPct > 0 ? (
          <span className="vb-badge-discount">{discountPct}% OFF</span>
        ) : product.badge ? (
          <span className="vb-badge-tag">{product.badge}</span>
        ) : null}

        <div className="vb-card-floating-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`vb-icon-pill ${inWishlist ? 'active' : ''}`}
            onClick={() => toggleWishlist(product)}
            aria-label={inWishlist ? 'Remove from Wishlist' : 'Add to Wishlist'}
            title={inWishlist ? 'Remove from Wishlist' : 'Add to Wishlist'}
          >
            <Heart size={15} fill={inWishlist ? '#e11d48' : 'none'} color={inWishlist ? '#e11d48' : 'currentColor'} />
          </button>
          <button
            type="button"
            className="vb-icon-pill"
            onClick={() => openQuickView(product)}
            aria-label="Quick View"
            title="Quick View"
          >
            <Eye size={15} />
          </button>
        </div>
      </div>

      {/* Card Body */}
      <div className="vb-card-body">
        {variant === 'deal' && discountPct > 0 && (
          <div className="vb-deal-label-row">
            <span className="vb-deal-pill">Limited time deal</span>
          </div>
        )}

        <div className="vb-card-brand-row">
          {product.brand && <span className="vb-card-brand-chip">{product.brand}</span>}
          <button
            type="button"
            className="vb-card-category"
            onClick={() => openCategoryPage(product.category || 'all')}
          >
            {product.category}
          </button>
        </div>

        <h3
          className="vb-card-title"
          onClick={() => openProductPage(product)}
          title={product.title}
        >
          {product.title}
        </h3>

        {/* Rating */}
        <div className="vb-card-rating">
          <div className="vb-stars" aria-label={`Rated ${ratingVal} out of 5`}>
            {[...Array(5)].map((_, i) => (
              <Star
                key={i}
                size={13}
                fill={i < Math.round(ratingVal) ? '#ffa41c' : '#e2e8f0'}
                color={i < Math.round(ratingVal) ? '#ffa41c' : '#cbd5e1'}
              />
            ))}
          </div>
          <span className="vb-rating-score">{ratingVal.toFixed(1)}</span>
          <span className="vb-rating-count">({product.ratingCount || 45})</span>
        </div>

        {/* Pricing */}
        <div className="vb-card-pricing">
          <span className="vb-price-now">{formatPrice(product.price)}</span>
          {hasDiscount && (
            <del className="vb-price-mrp">{formatPrice(product.originalPrice)}</del>
          )}
          {discountPct > 0 && (
            <span className="vb-price-save">({discountPct}% off)</span>
          )}
        </div>

        <p className="vb-delivery-hint">
          {isOutOfStock ? (
            <span style={{ color: '#dc2626', fontWeight: 600 }}>Out of stock</span>
          ) : product.stock !== undefined && product.stock < 15 ? (
            <span style={{ color: '#d97706', fontWeight: 600 }}>Only {product.stock} left in stock</span>
          ) : (
            <>FREE Delivery by <b>VibeBazzar</b></>
          )}
        </p>

        {/* Actions */}
        <div className="vb-card-actions">
          <button
            type="button"
            disabled={isOutOfStock}
            className="vb-btn-cart"
            onClick={() => addToCart(product)}
          >
            <ShoppingBag size={14} />
            <span>Add to Cart</span>
          </button>

          {showBuyNow && variant === 'grid' && (
            <button
              type="button"
              disabled={isOutOfStock}
              className="vb-btn-buy"
              onClick={() => buyNow(product)}
              title="Instant Buy Now"
            >
              <Zap size={14} />
              <span>Buy</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
