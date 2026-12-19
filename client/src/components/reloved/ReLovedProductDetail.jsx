import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Flag,
  Handshake,
  Heart,
  MapPin,
  MessageCircle,
  Share2,
  ShieldCheck,
  Star,
  Truck
} from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { formatINR, formatRelativeTime, relovedRequest, updateRelovedSeoTags } from '../../utils/relovedApi';
import { ReLovedListingCard, ReLovedSafetyBanner } from './ReLovedShared';

export const ReLovedProductDetail = ({ listingId, onToggleWishlist, onDataChange }) => {
  const { relovedUser: user, relovedToken: token, navigateReloved, setToast } = useShop();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  // Modals / Drawers
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState('');
  const [offerNote, setOfferNote] = useState('');
  const [txOpen, setTxOpen] = useState(false);
  const [txMode, setTxMode] = useState('local_pickup');
  const [txMeeting, setTxMeeting] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Suspected Fraud or Misleading Details');
  const [reportDetails, setReportDetails] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const loadDetail = () => {
    setLoading(true);
    setError('');
    relovedRequest(`/listings/${encodeURIComponent(listingId)}`, { token })
      .then((res) => {
        setDetail(res.data || null);
        setActiveImageIdx(0);
        if (res.data?.listing) {
          const l = res.data.listing;
          setOfferAmount(String(Math.round(Number(l.sellingPrice || 0) * 0.9)));
          setTxMeeting([l.locality, l.city].filter(Boolean).join(', '));
          updateRelovedSeoTags(l.title, `${l.condition} ${l.brand || ''} ${l.title} in ${l.city} for ${formatINR(l.sellingPrice)}`);
        }
      })
      .catch((err) => {
        setError(err.message || 'Could not load listing.');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadDetail();
  }, [listingId, token]);

  if (loading) {
    return (
      <div className="rl-container">
        <div className="rl-panel" style={{ marginTop: 20, textAlign: 'center', padding: 48 }}>
          Loading listing details...
        </div>
      </div>
    );
  }

  if (error || !detail?.listing) {
    return (
      <div className="rl-container">
        <div className="rl-panel" style={{ marginTop: 20, textAlign: 'center', padding: 40 }}>
          <h2>{error || 'Listing not found'}</h2>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved')}>
            Back to ReLoved Marketplace
          </button>
        </div>
      </div>
    );
  }

  const { listing, sellerOtherListings = [], similarListings = [], sellerReviews = [] } = detail;
  const images = listing.images?.length
    ? listing.images
    : [{ id: 'cover', imageUrl: listing.coverImage || '/assets/images/logo/vibe-3d-logo.jpg' }];
  const currentImg = images[activeImageIdx]?.imageUrl || images[0]?.imageUrl;
  const isOwner = user && Number(user.id) === Number(listing.sellerUserId);

  const jsonLd = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: listing.title,
    brand: listing.brand || 'Pre-Owned',
    description: listing.description,
    image: images.map((i) => i.imageUrl),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: listing.sellingPrice,
      availability: listing.status === 'active' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut'
    }
  };

  const requireLogin = () => {
    if (user) return true;
    setToast?.({ type: 'info', message: 'Please sign in to your ReLoved account to chat or make offers.' });
    navigateReloved('/reloved/login', 'Sign in with your ReLoved account to chat, make offers, or arrange pickup.');
    return false;
  };

  const handleChatWithSeller = async () => {
    if (!requireLogin()) return;
    setBusyAction(true);
    try {
      const res = await relovedRequest('/conversations', {
        method: 'POST',
        token,
        body: {
          listingId: listing.id,
          initialMessage: `Hi, I am interested in "${listing.title}" listed at ${formatINR(listing.sellingPrice)}. Is it still available?`
        }
      });
      navigateReloved(`/reloved/messages?conv=${encodeURIComponent(res.conversation.id)}`);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitOffer = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    setBusyAction(true);
    try {
      const res = await relovedRequest('/offers', {
        method: 'POST',
        token,
        body: {
          listingId: listing.id,
          offeredAmount: Number(offerAmount),
          note: offerNote
        }
      });
      setOfferOpen(false);
      setToast?.({ type: 'success', message: 'Offer sent to seller in chat!' });
      navigateReloved(`/reloved/messages?conv=${encodeURIComponent(res.conversation.id)}`);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateTransaction = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    setBusyAction(true);
    try {
      await relovedRequest('/transactions', {
        method: 'POST',
        token,
        body: {
          listingId: listing.id,
          agreedPrice: Number(listing.sellingPrice),
          handoverMode: txMode,
          meetingLocation: txMeeting,
          notes: 'Buyer requested pickup/delivery handover confirmation.'
        }
      });
      setTxOpen(false);
      setToast?.({
        type: 'success',
        message: 'Handover request recorded! Coordinate pickup & mark Completed in Account -> ReLoved Activity.'
      });
      onDataChange?.();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    setBusyAction(true);
    try {
      await relovedRequest('/reports', {
        method: 'POST',
        token,
        body: {
          targetType: 'listing',
          targetId: listing.id,
          reason: reportReason,
          details: reportDetails
        }
      });
      setReportOpen(false);
      setReportDetails('');
      setToast?.({ type: 'success', message: 'Report submitted to ReLoved Moderation Team.' });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setBusyAction(false);
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: listing.title, url: shareUrl });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setToast?.({ type: 'success', message: 'Listing link copied to clipboard!' });
    } catch {}
  };

  return (
    <div className="rl-container">
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>

      <div style={{ marginTop: 14, fontSize: 12.5, color: '#858585', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className="rl-view-all-btn" onClick={() => navigateReloved('/reloved')}>ReLoved</button>
        <span>/</span>
        <button type="button" className="rl-view-all-btn" onClick={() => navigateReloved(`/reloved/category/${listing.categorySlug}`)}>
          {listing.categoryName}
        </button>
        <span>/</span>
        <span style={{ color: '#151C2C', fontWeight: 600 }}>{listing.title}</span>
      </div>

      <div className="rl-pdp-grid">
        {/* Left: Image Gallery + Description + Specs */}
        <div>
          <div className="rl-panel" style={{ padding: 14 }}>
            <img
              src={currentImg}
              alt={listing.title}
              className="rl-pdp-main-img"
              onError={(e) => {
                e.currentTarget.src = '/assets/images/logo/vibe-3d-logo.jpg';
              }}
            />
            {images.length > 1 && (
              <div className="rl-pdp-thumbs">
                {images.map((img, i) => (
                  <img
                    key={img.id || i}
                    src={img.imageUrl}
                    alt={`View ${i + 1}`}
                    className={`rl-pdp-thumb ${i === activeImageIdx ? 'is-active' : ''}`}
                    onClick={() => setActiveImageIdx(i)}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="rl-panel" style={{ marginTop: 16 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 18, color: '#151C2C' }}>Product Specifications &amp; Condition</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, fontSize: 13.5 }}>
              <div><span style={{ color: '#858585' }}>Condition:</span> <strong>{listing.condition}</strong></div>
              <div><span style={{ color: '#858585' }}>Brand:</span> <strong>{listing.brand || 'Pre-Owned'}</strong></div>
              {listing.model && <div><span style={{ color: '#858585' }}>Model:</span> <strong>{listing.model}</strong></div>}
              {listing.purchaseYear && <div><span style={{ color: '#858585' }}>Year:</span> <strong>{listing.purchaseYear}</strong></div>}
              {listing.warrantyInfo && <div><span style={{ color: '#858585' }}>Warranty:</span> <strong>{listing.warrantyInfo}</strong></div>}
              {Object.entries(listing.specs || {}).map(([k, v]) => (
                <div key={k}>
                  <span style={{ color: '#858585', textTransform: 'capitalize' }}>
                    {k.replace(/([A-Z])/g, ' $1')}:
                  </span>{' '}
                  <strong>{String(v)}</strong>
                </div>
              ))}
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid #EAE7F5', margin: '16px 0' }} />
            <h3 style={{ margin: '0 0 8px', fontSize: 16, color: '#151C2C' }}>Description</h3>
            <p style={{ margin: 0, lineHeight: 1.6, color: '#252525', whiteSpace: 'pre-line' }}>
              {listing.description}
            </p>
          </div>
        </div>

        {/* Right: Pricing, Actions, Seller Profile & Safety */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="rl-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <span className="rl-neg-pill">{listing.condition}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="rl-nav-icon-btn"
                  style={{ color: '#151C2C', borderColor: '#E2DFF0', background: '#FAF9FE', height: 34 }}
                  onClick={() => onToggleWishlist?.(listing.id).then?.(loadDetail) || onToggleWishlist?.(listing.id)}
                  aria-label="Wishlist"
                >
                  <Heart size={16} fill={listing.isWishlisted ? '#DC2626' : 'none'} color={listing.isWishlisted ? '#DC2626' : '#151C2C'} />
                </button>
                <button
                  type="button"
                  className="rl-nav-icon-btn"
                  style={{ color: '#151C2C', borderColor: '#E2DFF0', background: '#FAF9FE', height: 34 }}
                  onClick={handleShare}
                  aria-label="Share Listing"
                >
                  <Share2 size={16} />
                </button>
                <button
                  type="button"
                  className="rl-nav-icon-btn"
                  style={{ color: '#DC2626', borderColor: '#FECACA', background: '#FEF2F2', height: 34 }}
                  onClick={() => setReportOpen(true)}
                  aria-label="Report Listing"
                >
                  <Flag size={15} />
                </button>
              </div>
            </div>

            <div style={{ marginTop: 10, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 30, fontWeight: 800, color: '#151C2C' }}>
                {formatINR(listing.sellingPrice)}
              </span>
              {Number(listing.originalPrice || 0) > Number(listing.sellingPrice || 0) && (
                <span style={{ fontSize: 15, color: '#858585', textDecoration: 'line-through' }}>
                  {formatINR(listing.originalPrice)}
                </span>
              )}
              <span className="rl-neg-pill">
                {listing.isNegotiable ? 'Price Negotiable' : 'Fixed Price'}
              </span>
            </div>

            <h1 style={{ margin: '10px 0 8px', fontSize: 20, color: '#151C2C', lineHeight: 1.3 }}>
              {listing.title}
            </h1>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: '#858585', marginBottom: 14 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={14} color="#7655D9" />
                {[listing.locality, listing.city, listing.state].filter(Boolean).join(', ')}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Eye size={14} /> {listing.viewsCount} views
              </span>
              <span>Posted {formatRelativeTime(listing.createdAt)}</span>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16, fontSize: 12.5 }}>
              {listing.pickupAvailable && (
                <span className="rl-verified-chip">
                  <CheckCircle2 size={12} /> Local Pickup Available
                </span>
              )}
              {listing.deliveryAvailable && (
                <span className="rl-neg-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Truck size={12} /> Seller Can Arrange Delivery
                </span>
              )}
            </div>

            {listing.status !== 'active' ? (
              <div style={{ padding: 12, borderRadius: 10, background: '#FEF2F2', color: '#991B1B', fontWeight: 700 }}>
                Listing Status: {listing.status.toUpperCase()}
              </div>
            ) : isOwner ? (
              <button
                type="button"
                className="rl-btn-primary"
                style={{ width: '100%' }}
                onClick={() => navigateReloved('/reloved/seller/listings')}
              >
                Manage Your Listing
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  className="rl-btn-primary"
                  style={{ width: '100%' }}
                  disabled={busyAction}
                  onClick={handleChatWithSeller}
                >
                  <MessageCircle size={17} /> Chat with Seller
                </button>
                {listing.isNegotiable && (
                  <button
                    type="button"
                    className="rl-btn-secondary"
                    style={{ width: '100%' }}
                    onClick={() => requireLogin() && setOfferOpen(true)}
                  >
                    <Handshake size={17} /> Make an Offer
                  </button>
                )}
                <button
                  type="button"
                  className="rl-btn-outline"
                  style={{ width: '100%' }}
                  onClick={() => requireLogin() && setTxOpen(true)}
                >
                  Arrange Local Pickup / Delivery
                </button>
              </div>
            )}
          </div>

          {/* Seller Card */}
          {listing.seller && (
            <div className="rl-panel">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <img
                  src={listing.seller.profileImage}
                  alt={listing.seller.sellerName}
                  style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover', border: '2px solid #7655D9' }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 16, color: '#151C2C' }}>{listing.seller.sellerName}</strong>
                    {listing.seller.isVerified && (
                      <span className="rl-verified-chip">
                        <ShieldCheck size={12} /> Verified Seller
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: '#858585', marginTop: 2 }}>
                    {listing.seller.sellerType === 'business' ? 'Business Seller' : 'Individual Seller'} • {listing.seller.responseTimeLabel}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 16, fontSize: 13, marginBottom: 12 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                  <Star size={14} fill="#7655D9" color="#7655D9" /> {listing.seller.ratingAvg || 'New'} ({listing.seller.ratingCount} reviews)
                </span>
                <span>{listing.seller.completedSales} completed sales</span>
              </div>

              {listing.seller.showContact && listing.seller.mobileNumber ? (
                <div style={{ fontSize: 12.5, marginBottom: 10, color: '#151C2C', fontWeight: 700 }}>
                  Contact: {listing.seller.mobileNumber}
                </div>
              ) : (
                <div style={{ fontSize: 12, marginBottom: 10, color: '#858585' }}>
                  Phone number protected for privacy. Message directly in secure ReLoved Chat.
                </div>
              )}

              <button
                type="button"
                className="rl-btn-secondary"
                style={{ width: '100%' }}
                onClick={() => navigateReloved(`/reloved/seller/${listing.seller.id}`)}
              >
                View Seller Storefront &amp; Reviews
              </button>
            </div>
          )}

          <ReLovedSafetyBanner />
        </div>
      </div>

      {/* Seller Reviews Preview */}
      {sellerReviews.length > 0 && (
        <section className="rl-section">
          <div className="rl-section-head">
            <h2>Verified Buyer Reviews for {listing.seller?.sellerName}</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {sellerReviews.map((r) => (
              <div key={r.id} className="rl-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <strong>{r.buyerName}</strong>
                  <span style={{ color: '#7655D9', fontWeight: 800 }}>★ {r.rating}/5</span>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: '#252525' }}>{r.comment}</p>
                {r.sellerReply && (
                  <div style={{ marginTop: 8, padding: 8, background: '#F5F3FC', borderRadius: 8, fontSize: 12.5 }}>
                    <strong>Seller Reply:</strong> {r.sellerReply}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {sellerOtherListings.length > 0 && (
        <section className="rl-section">
          <div className="rl-section-head">
            <h2>More from {listing.seller?.sellerName}</h2>
          </div>
          <div className="rl-listings-grid">
            {sellerOtherListings.map((item) => (
              <ReLovedListingCard key={item.id} listing={item} onToggleWishlist={onToggleWishlist} />
            ))}
          </div>
        </section>
      )}

      {similarListings.length > 0 && (
        <section className="rl-section">
          <div className="rl-section-head">
            <h2>Similar Pre-Loved Finds</h2>
          </div>
          <div className="rl-listings-grid">
            {similarListings.map((item) => (
              <ReLovedListingCard key={item.id} listing={item} onToggleWishlist={onToggleWishlist} />
            ))}
          </div>
        </section>
      )}

      {/* Make Offer Modal */}
      {offerOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(21,28,44,0.6)', zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="rl-panel" style={{ maxWidth: 440, width: '100%' }} onSubmit={handleSubmitOffer}>
            <h3 style={{ marginTop: 0 }}>Make an Offer to {listing.seller?.sellerName}</h3>
            <p style={{ fontSize: 12.5, color: '#858585' }}>
              Listed Price: <strong>{formatINR(listing.sellingPrice)}</strong>. Submitting an offer sends a formal negotiation card in chat — no payment is charged automatically.
            </p>
            <div className="rl-field" style={{ marginBottom: 12 }}>
              <label>Your Offer Amount (₹)</label>
              <input
                type="number"
                required
                min={1}
                value={offerAmount}
                onChange={(e) => setOfferAmount(e.target.value)}
              />
            </div>
            <div className="rl-field" style={{ marginBottom: 16 }}>
              <label>Note (Optional)</label>
              <textarea
                rows={3}
                placeholder="e.g., Can pick up this weekend after inspecting the device."
                value={offerNote}
                onChange={(e) => setOfferNote(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="rl-btn-secondary" onClick={() => setOfferOpen(false)}>Cancel</button>
              <button type="submit" className="rl-btn-primary" disabled={busyAction}>Send Offer</button>
            </div>
          </form>
        </div>
      )}

      {/* Arrange Pickup / Handover Modal */}
      {txOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(21,28,44,0.6)', zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="rl-panel" style={{ maxWidth: 460, width: '100%' }} onSubmit={handleCreateTransaction}>
            <h3 style={{ marginTop: 0 }}>Arrange Local Pickup / Delivery</h3>
            <p style={{ fontSize: 12.5, color: '#858585' }}>
              Create an agreement record for <strong>{formatINR(listing.sellingPrice)}</strong>. Pay only after inspecting the item in person (no automatic payment is collected here).
            </p>
            <div className="rl-field" style={{ marginBottom: 12 }}>
              <label>Handover Mode</label>
              <select value={txMode} onChange={(e) => setTxMode(e.target.value)}>
                <option value="local_pickup">Local Pickup &amp; In-Person Inspection</option>
                {listing.deliveryAvailable && <option value="delivery">Seller-Arranged Delivery</option>}
              </select>
            </div>
            <div className="rl-field" style={{ marginBottom: 16 }}>
              <label>Preferred Public Meeting Point / Area</label>
              <input
                type="text"
                required
                value={txMeeting}
                onChange={(e) => setTxMeeting(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="rl-btn-secondary" onClick={() => setTxOpen(false)}>Cancel</button>
              <button type="submit" className="rl-btn-primary" disabled={busyAction}>Confirm Handover Plan</button>
            </div>
          </form>
        </div>
      )}

      {/* Report Listing Modal */}
      {reportOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(21,28,44,0.6)', zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="rl-panel" style={{ maxWidth: 440, width: '100%' }} onSubmit={handleSubmitReport}>
            <h3 style={{ marginTop: 0 }}>Report Listing</h3>
            <div className="rl-field" style={{ marginBottom: 12 }}>
              <label>Reason</label>
              <select value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
                <option>Suspected Fraud or Misleading Details</option>
                <option>Prohibited or Counterfeit Item</option>
                <option>Seller Asking for Advance UPI / OTP</option>
                <option>Already Sold or Unresponsive</option>
              </select>
            </div>
            <div className="rl-field" style={{ marginBottom: 16 }}>
              <label>Additional Details</label>
              <textarea rows={3} value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="rl-btn-secondary" onClick={() => setReportOpen(false)}>Cancel</button>
              <button type="submit" className="rl-btn-primary" disabled={busyAction}>Submit Report</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
