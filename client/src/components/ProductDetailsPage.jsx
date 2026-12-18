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
  MapPin,
  ThumbsUp,
  MessageSquarePlus,
  Sparkles
} from 'lucide-react';

const RATING_LABELS = {
  5: 'Excellent — Loved it!',
  4: 'Very Good — Recommended',
  3: 'Good — Meets Expectations',
  2: 'Fair — Could Be Better',
  1: 'Poor — Needs Improvement'
};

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

  // Review Form & Interactive Feedback Filters State
  const [reviewRating, setReviewRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewStatus, setReviewStatus] = useState(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [starFilter, setStarFilter] = useState('all');
  const [reviewSort, setReviewSort] = useState('recent');
  const [helpfulIds, setHelpfulIds] = useState({});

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
                        e.target.src = '/images/placeholder-product.svg';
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
                    e.target.src = '/images/placeholder-product.svg';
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

        {/* Customer Feedback & Reviews Section */}
        <section className="vb-surface-box vb-fb-section" style={{ marginTop: 22 }}>
          {(() => {
            const avgScore = Number(product.rating || 4.5);
            const totalRatings = Number(product.ratingCount || reviews.length || 0);
            const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
            for (const r of reviews) {
              const s = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)));
              starCounts[s] += 1;
            }
            const totalSample = reviews.length || 1;
            const visibleReviews = [...reviews]
              .filter((r) => {
                if (starFilter === 'all') return true;
                if (starFilter === 'low') return Number(r.rating) <= 3;
                return Math.round(Number(r.rating)) === Number(starFilter);
              })
              .sort((a, b) => {
                if (reviewSort === 'highest') return Number(b.rating) - Number(a.rating);
                if (reviewSort === 'lowest') return Number(a.rating) - Number(b.rating);
                return Number(b.id || 0) - Number(a.id || 0);
              });

            const toggleHelpful = (revId) => {
              setHelpfulIds((prev) => ({ ...prev, [revId]: !prev[revId] }));
            };

            return (
              <>
                {/* Top Summary + Rating Breakdown */}
                <div className="vb-fb-header-row">
                  <div className="vb-fb-score-card">
                    <span className="vb-fb-kicker">
                      <Sparkles size={13} /> VERIFIED FEEDBACK
                    </span>
                    <h2 className="vb-fb-title">Customer Reviews</h2>
                    <div className="vb-fb-score-display">
                      <strong className="vb-fb-big-num">{avgScore.toFixed(1)}</strong>
                      <div className="vb-fb-score-meta">
                        <div className="vb-fb-score-stars">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              size={17}
                              fill={i < Math.round(avgScore) ? '#fbbf24' : 'transparent'}
                              color={i < Math.round(avgScore) ? '#fbbf24' : '#64748b'}
                            />
                          ))}
                        </div>
                        <span>{totalRatings.toLocaleString('en-IN')} global ratings</span>
                      </div>
                    </div>
                  </div>

                  <div className="vb-fb-histogram">
                    {[5, 4, 3, 2, 1].map((starNum) => {
                      const pct =
                        reviews.length > 0
                          ? Math.round((starCounts[starNum] / totalSample) * 100)
                          : starNum === 5
                          ? Math.round(avgScore >= 4.4 ? 68 : 48)
                          : starNum === 4
                          ? 24
                          : starNum === 3
                          ? 12
                          : starNum === 2
                          ? 4
                          : 2;
                      const isSel = String(starFilter) === String(starNum);
                      return (
                        <button
                          key={starNum}
                          type="button"
                          className={`vb-fb-hist-row ${isSel ? 'active' : ''}`}
                          onClick={() => setStarFilter(isSel ? 'all' : String(starNum))}
                          title={`Filter ${starNum}-star reviews`}
                        >
                          <span className="vb-fb-hist-label">{starNum} ★</span>
                          <span className="vb-fb-hist-track">
                            <span className="vb-fb-hist-fill" style={{ width: `${pct}%` }} />
                          </span>
                          <span className="vb-fb-hist-pct">{pct}%</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Main Split: Write Review Form (Left) + Reviews Feed (Right) */}
                <div className="vb-fb-grid">
                  <form className="vb-fb-form-card" onSubmit={handleSubmitReview}>
                    <div className="vb-fb-form-head">
                      <MessageSquarePlus size={18} color="#6366f1" />
                      <div>
                        <h4>Write a Customer Review</h4>
                        <span>Share honest feedback with future shoppers</span>
                      </div>
                    </div>

                    {!user && (
                      <div className="vb-fb-signin-banner">
                        <span>Sign in to publish a verified review</span>
                        <button type="button" onClick={() => setActivePage('login')}>
                          Sign In →
                        </button>
                      </div>
                    )}

                    <div className="vb-fb-field">
                      <span className="vb-fb-label">Your Overall Rating</span>
                      <div className="vb-fb-star-picker" role="radiogroup" aria-label="Select star rating">
                        {[1, 2, 3, 4, 5].map((num) => {
                          const filled = num <= (hoverRating || reviewRating);
                          return (
                            <button
                              key={num}
                              type="button"
                              className={`vb-fb-star-btn ${filled ? 'is-filled' : ''}`}
                              onMouseEnter={() => setHoverRating(num)}
                              onMouseLeave={() => setHoverRating(0)}
                              onClick={() => setReviewRating(num)}
                              aria-label={`${num} Star${num > 1 ? 's' : ''}`}
                            >
                              <Star
                                size={22}
                                fill={filled ? '#fbbf24' : 'transparent'}
                                color={filled ? '#fbbf24' : '#64748b'}
                              />
                            </button>
                          );
                        })}
                        <span className="vb-fb-rating-mood">
                          {RATING_LABELS[hoverRating || reviewRating]}
                        </span>
                      </div>
                    </div>

                    <label className="vb-fb-field">
                      <span className="vb-fb-label">Review Headline</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={reviewTitle}
                        onChange={(e) => setReviewTitle(e.target.value)}
                        placeholder="Summarize your experience in one line"
                        className="vb-fb-input"
                      />
                    </label>

                    <label className="vb-fb-field">
                      <span className="vb-fb-label">
                        Written Review *
                        <small>{reviewComment.length}/500</small>
                      </span>
                      <textarea
                        rows={4}
                        maxLength={500}
                        required
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="What stood out? Quality, fit, battery, packaging, or delivery..."
                        className="vb-fb-textarea"
                      />
                    </label>

                    {reviewStatus && (
                      <p className={`vb-review-msg ${reviewStatus.type}`}>{reviewStatus.text}</p>
                    )}

                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="vb-fb-submit-btn"
                    >
                      {submittingReview ? 'Submitting Feedback...' : user ? 'Submit Verified Review' : 'Sign In to Review'}
                    </button>
                  </form>

                  <div className="vb-fb-feed">
                    <div className="vb-fb-feed-bar">
                      <h3>Top Verified Reviews ({visibleReviews.length})</h3>
                      <div className="vb-fb-feed-controls">
                        <div className="vb-fb-filter-pills">
                          {[
                            { id: 'all', label: 'All' },
                            { id: '5', label: '5 ★' },
                            { id: '4', label: '4 ★' },
                            { id: 'low', label: '1–3 ★' }
                          ].map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className={`vb-fb-filter-pill ${starFilter === p.id ? 'active' : ''}`}
                              onClick={() => setStarFilter(p.id)}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <select
                          aria-label="Sort reviews"
                          value={reviewSort}
                          onChange={(e) => setReviewSort(e.target.value)}
                          className="vb-fb-sort-select"
                        >
                          <option value="recent">Most Recent</option>
                          <option value="highest">Highest Rated</option>
                          <option value="lowest">Lowest Rated</option>
                        </select>
                      </div>
                    </div>

                    {visibleReviews.length === 0 ? (
                      <div className="vb-fb-empty">
                        <Star size={28} color="#64748b" />
                        <h4>No reviews match this filter</h4>
                        <p>
                          {reviews.length === 0
                            ? 'Be the first customer to share feedback on this product.'
                            : 'Switch back to All reviews to read every verified customer opinion.'}
                        </p>
                        {starFilter !== 'all' && (
                          <button type="button" onClick={() => setStarFilter('all')} className="vb-fb-reset-btn">
                            Show All Reviews
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="vb-fb-cards-list">
                        {visibleReviews.map((rev) => {
                          const author = String(rev.authorName || 'Customer').trim();
                          const initials = author
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((w) => w[0]?.toUpperCase() || '')
                            .join('') || 'VB';
                          const isHelpful = Boolean(helpfulIds[rev.id]);
                          return (
                            <article className="vb-fb-card" key={rev.id}>
                              <div className="vb-fb-card-top">
                                <div className="vb-fb-author-wrap">
                                  <span className="vb-fb-avatar">{initials}</span>
                                  <div>
                                    <div className="vb-fb-author-name">{author}</div>
                                    <div className="vb-fb-card-stars">
                                      {[...Array(5)].map((_, i) => (
                                        <Star
                                          key={i}
                                          size={13}
                                          fill={i < rev.rating ? '#fbbf24' : 'transparent'}
                                          color={i < rev.rating ? '#fbbf24' : '#64748b'}
                                        />
                                      ))}
                                      <span>{rev.rating}.0</span>
                                    </div>
                                  </div>
                                </div>

                                {rev.isVerified && (
                                  <span className="vb-fb-verified-badge">
                                    <CheckCircle2 size={12} /> Verified Purchase
                                  </span>
                                )}
                              </div>

                              {rev.title && <h4 className="vb-fb-card-headline">{rev.title}</h4>}
                              <p className="vb-fb-card-body">{rev.comment}</p>

                              <div className="vb-fb-card-foot">
                                <button
                                  type="button"
                                  className={`vb-fb-helpful-btn ${isHelpful ? 'active' : ''}`}
                                  onClick={() => toggleHelpful(rev.id)}
                                >
                                  <ThumbsUp size={13} />
                                  <span>{isHelpful ? 'Helpful (1)' : 'Helpful'}</span>
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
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
