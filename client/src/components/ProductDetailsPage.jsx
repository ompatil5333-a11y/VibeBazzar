import React, { useState, useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { MarketplaceProductCard } from './MarketplaceProductCard';
import { getCategoryLabel } from '../utils/categoryMap';
import {
  Star,
  ShoppingBag,
  Zap,
  Heart,
  Truck,
  ShieldCheck,
  RotateCcw,
  Plus,
  Minus,
  CheckCircle2,
  MapPin
} from 'lucide-react';

export const ProductDetailsPage = () => {
  const {
    activeProductId,
    setActivePage,
    openCategoryPage,
    addToCart,
    buyNow,
    toggleWishlist,
    isInWishlist,
    trackRecentlyViewed,
    formatPrice,
    deliveryLocation,
    token,
    user
  } = useShop();

  const [product, setProduct] = useState(null);
  const [selectedImage, setSelectedImage] = useState('');
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Review Form State
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewStatus, setReviewStatus] = useState(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadProduct = async (id) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${id}`);
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setProduct(json.data);
        const gallery = Array.isArray(json.data.images) && json.data.images.length > 0
          ? json.data.images
          : [json.data.imageDefault];
        setSelectedImage(gallery[0]);
        setQty(1);
        trackRecentlyViewed(json.data);
      } else {
        setError(json.message || 'Product not found.');
      }
    } catch (err) {
      setError('Failed to load product details: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeProductId) {
      loadProduct(activeProductId);
    }
  }, [activeProductId]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!token) {
      setActivePage('login');
      return;
    }
    setSubmittingReview(true);
    setReviewStatus(null);
    try {
      const res = await fetch(`/api/products/${product.id}/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          rating: reviewRating,
          title: reviewTitle,
          comment: reviewComment
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setReviewStatus({ type: 'success', text: 'Thank you! Your review has been posted.' });
        setReviewTitle('');
        setReviewComment('');
        setProduct((prev) => ({
          ...prev,
          reviews: [data.review, ...(prev.reviews || [])],
          ratingCount: (prev.ratingCount || 0) + 1
        }));
      } else {
        setReviewStatus({ type: 'error', text: data.message || 'Could not submit review.' });
      }
    } catch (err) {
      setReviewStatus({ type: 'error', text: err.message });
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="vb-pdp-page">
        <div className="vb-container">
          <div className="vb-surface-box" style={{ padding: 60, textAlign: 'center' }}>
            Loading product details...
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="vb-pdp-page">
        <div className="vb-container">
          <div className="vb-surface-box" style={{ padding: 60, textAlign: 'center' }}>
            <h2>{error || 'Product not found'}</h2>
            <button type="button" className="vb-btn-cart" onClick={() => setActivePage('home')}>
              Back to VibeBazzar Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  const gallery = Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : [product.imageDefault, product.imageHover].filter(Boolean);
  const uniqueGallery = [...new Set(gallery)];
  const inWishlist = isInWishlist(product.id);
  const maxStock = Math.max(0, Number(product.stock ?? 50));
  const isOutOfStock = maxStock <= 0;
  const hasDiscount = product.originalPrice && Number(product.originalPrice) > Number(product.price);
  const discountPct = product.discountPercent > 0
    ? product.discountPercent
    : hasDiscount
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;
  const specsEntries = Object.entries(product.specifications || {});
  const reviews = product.reviews || [];
  const relatedProducts = product.relatedProducts || [];

  return (
    <div className="vb-pdp-page">
      <div className="vb-container">
        {/* Breadcrumb */}
        <nav className="vb-breadcrumb" aria-label="Breadcrumb" style={{ marginBottom: 14 }}>
          <button type="button" onClick={() => setActivePage('home')}>Home</button>
          <span>/</span>
          <button type="button" onClick={() => openCategoryPage(product.category)}>
            {getCategoryLabel(product.category)}
          </button>
          {product.subcategory && (
            <>
              <span>/</span>
              <span>{product.subcategory}</span>
            </>
          )}
          <span>/</span>
          <span className="vb-breadcrumb-current">{product.title}</span>
        </nav>

        {/* Main Product Showcase Box */}
        <div className="vb-surface-box vb-pdp-grid">
          {/* Left: Gallery */}
          <div className="vb-pdp-gallery">
            <div className="vb-pdp-thumbs">
              {uniqueGallery.map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`vb-pdp-thumb ${selectedImage === imgUrl ? 'active' : ''}`}
                  onClick={() => setSelectedImage(imgUrl)}
                >
                  <img
                    src={imgUrl}
                    alt={`${product.title} view ${idx + 1}`}
                    onError={(e) => {
                      if (!e.target.dataset.fallbackApplied) {
                        e.target.dataset.fallbackApplied = '1';
                        e.target.src = '/images/products/fashion/mens-winter-bomber-jacket.webp';
                      }
                    }}
                  />
                </button>
              ))}
            </div>

            <div className="vb-pdp-main-img-wrap">
              <img
                src={selectedImage || product.imageDefault}
                alt={product.title}
                className="vb-pdp-main-img"
                onError={(e) => {
                  if (!e.target.dataset.fallbackApplied) {
                    e.target.dataset.fallbackApplied = '1';
                    e.target.src = '/images/products/fashion/mens-winter-bomber-jacket.webp';
                  }
                }}
              />
              {discountPct > 0 && (
                <span className="vb-badge-discount">{discountPct}% OFF</span>
              )}
            </div>
          </div>

          {/* Center: Product Info & Specifications */}
          <div className="vb-pdp-info">
            <div className="vb-pdp-brand-line">
              <span>Brand: <b>{product.brand || 'VibeBazzar'}</b></span>
              {product.sku && <span className="vb-pdp-sku">SKU: {product.sku}</span>}
            </div>

            <h1 className="vb-pdp-title">{product.title}</h1>

            <div className="vb-card-rating" style={{ marginBottom: 12 }}>
              <div className="vb-stars">
                {[...Array(5)].map((_, i) => (
                  <Star
                    key={i}
                    size={16}
                    fill={i < Math.round(product.rating || 5) ? '#ffa41c' : '#e2e8f0'}
                    color={i < Math.round(product.rating || 5) ? '#ffa41c' : '#cbd5e1'}
                  />
                ))}
              </div>
              <span className="vb-rating-score" style={{ fontSize: 14 }}>
                {Number(product.rating || 5).toFixed(1)}
              </span>
              <span className="vb-rating-count" style={{ fontSize: 13 }}>
                ({product.ratingCount || 0} ratings)
              </span>
            </div>

            <hr className="vb-pdp-divider" />

            <div className="vb-pdp-price-block">
              {discountPct > 0 && <span className="vb-pdp-discount-pct">-{discountPct}%</span>}
              <span className="vb-pdp-price">{formatPrice(product.price)}</span>
              {hasDiscount && (
                <div className="vb-pdp-mrp">
                  M.R.P.: <del>{formatPrice(product.originalPrice)}</del>
                </div>
              )}
              <p className="vb-pdp-tax-note">Inclusive of all taxes • EMI &amp; UPI options available</p>
            </div>

            {/* Trust Badges */}
            <div className="vb-pdp-perks">
              <div><Truck size={18} /><span>Free Delivery</span></div>
              <div><RotateCcw size={18} /><span>7-Day Replacement</span></div>
              <div><ShieldCheck size={18} /><span>Razorpay Secured</span></div>
            </div>

            <hr className="vb-pdp-divider" />

            <div className="vb-pdp-description">
              <h3>About this item</h3>
              <p>{product.description}</p>
            </div>

            {specsEntries.length > 0 && (
              <div className="vb-pdp-specs">
                <h3>Technical Specifications</h3>
                <table>
                  <tbody>
                    {specsEntries.map(([k, v]) => (
                      <tr key={k}>
                        <th>{k}</th>
                        <td>{String(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Buy Box */}
          <aside className="vb-pdp-buybox">
            <div className="vb-pdp-buybox-price">{formatPrice(product.price)}</div>
            <p className="vb-pdp-deliver-box">
              <MapPin size={15} />
              <span>
                FREE Express delivery to <b>{deliveryLocation?.city || 'Jalgaon'} {deliveryLocation?.pincode || '425001'}</b>
              </span>
            </p>

            <div className={`vb-pdp-stock-badge ${isOutOfStock ? 'out' : maxStock < 15 ? 'low' : 'in'}`}>
              {isOutOfStock
                ? 'Currently Out of Stock'
                : maxStock < 15
                ? `Hurry! Only ${maxStock} left in stock`
                : `In Stock (${maxStock} units ready to ship)`}
            </div>

            {!isOutOfStock && (
              <div className="vb-pdp-qty-row">
                <span>Quantity:</span>
                <div className="qty-box">
                  <button
                    type="button"
                    className="qty-btn-mini"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                  >
                    <Minus size={13} />
                  </button>
                  <span className="qty-num">{qty}</span>
                  <button
                    type="button"
                    className="qty-btn-mini"
                    onClick={() => setQty((q) => Math.min(maxStock, q + 1))}
                    aria-label="Increase quantity"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            )}

            <div className="vb-pdp-buybox-actions">
              <button
                type="button"
                disabled={isOutOfStock}
                className="vb-btn-cart"
                style={{ width: '100%', padding: '11px 14px', fontSize: 14 }}
                onClick={() => addToCart(product, qty)}
              >
                <ShoppingBag size={16} />
                <span>Add to Cart</span>
              </button>

              <button
                type="button"
                disabled={isOutOfStock}
                className="vb-btn-buy"
                style={{ width: '100%', padding: '11px 14px', fontSize: 14 }}
                onClick={() => buyNow(product, qty)}
              >
                <Zap size={16} />
                <span>Buy Now</span>
              </button>

              <button
                type="button"
                className="vb-pdp-wishlist-btn"
                onClick={() => toggleWishlist(product)}
              >
                <Heart size={16} fill={inWishlist ? '#e11d48' : 'none'} color={inWishlist ? '#e11d48' : 'currentColor'} />
                <span>{inWishlist ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
              </button>
            </div>
          </aside>
        </div>

        {/* Customer Reviews Section */}
        <section className="vb-surface-box vb-pdp-reviews-section" style={{ marginTop: 22 }}>
          <div className="vb-pdp-reviews-grid">
            <div>
              <h2 className="vb-section-title">Customer Reviews</h2>
              <p className="vb-section-subtitle">
                Average {Number(product.rating || 5).toFixed(1)} out of 5 stars ({product.ratingCount || 0} ratings)
              </p>

              <form className="vb-review-form" onSubmit={handleSubmitReview}>
                <h4>Write a Customer Review</h4>
                {!user && (
                  <p className="vb-review-signin-note">
                    Please <button type="button" onClick={() => setActivePage('login')}>Sign in</button> to post a verified review.
                  </p>
                )}

                <label>
                  Rating
                  <select value={reviewRating} onChange={(e) => setReviewRating(Number(e.target.value))}>
                    <option value={5}>5 Stars — Excellent</option>
                    <option value={4}>4 Stars — Very Good</option>
                    <option value={3}>3 Stars — Good</option>
                    <option value={2}>2 Stars — Fair</option>
                    <option value={1}>1 Star — Poor</option>
                  </select>
                </label>

                <label>
                  Review Headline
                  <input
                    type="text"
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="What's most important to know?"
                  />
                </label>

                <label>
                  Written Review *
                  <textarea
                    rows={3}
                    required
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share what you liked or disliked about this product..."
                  />
                </label>

                {reviewStatus && (
                  <p className={`vb-review-msg ${reviewStatus.type}`}>{reviewStatus.text}</p>
                )}

                <button
                  type="submit"
                  disabled={submittingReview}
                  className="vb-btn-cart"
                  style={{ width: 'fit-content', padding: '9px 20px' }}
                >
                  {submittingReview ? 'Submitting...' : user ? 'Submit Review' : 'Sign In to Review'}
                </button>
              </form>
            </div>

            <div className="vb-review-list">
              <h3>Top Verified Reviews</h3>
              {reviews.length === 0 ? (
                <p className="vb-section-subtitle">
                  No written reviews yet for this item. Be the first to review it!
                </p>
              ) : (
                reviews.map((rev) => (
                  <article className="vb-review-card" key={rev.id}>
                    <div className="vb-review-author">
                      <strong>{rev.authorName}</strong>
                      {rev.isVerified && (
                        <span className="vb-verified-pill">
                          <CheckCircle2 size={12} /> Verified Purchase
                        </span>
                      )}
                    </div>
                    <div className="vb-review-stars">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          size={13}
                          fill={i < rev.rating ? '#ffa41c' : '#e2e8f0'}
                          color={i < rev.rating ? '#ffa41c' : '#cbd5e1'}
                        />
                      ))}
                      {rev.title && <strong>{rev.title}</strong>}
                    </div>
                    <p>{rev.comment}</p>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <section className="vb-surface-box" style={{ marginTop: 22 }}>
            <div className="vb-section-header">
              <div>
                <h2 className="vb-section-title">Related Products in {getCategoryLabel(product.category)}</h2>
                <p className="vb-section-subtitle">Customers also viewed these items</p>
              </div>
            </div>
            <div className="vb-product-grid">
              {relatedProducts.map((rel) => (
                <MarketplaceProductCard key={rel.id} product={rel} variant="grid" showBuyNow />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
