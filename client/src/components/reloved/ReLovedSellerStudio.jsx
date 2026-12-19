import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Edit3, Eye, Handshake, MessageCircle, PauseCircle, PlayCircle, PlusCircle, ShieldCheck, Trash2 } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { formatINR, formatRelativeTime, relovedRequest, updateRelovedSeoTags } from '../../utils/relovedApi';
import { ReLovedMessagesPage } from './ReLovedMessagesPage';

export const ReLovedSellerStudio = ({ subRoute = 'dashboard', onDataChange }) => {
  const { relovedUser: user, relovedToken: token, navigateReloved, setToast } = useShop();
  const [tab, setTab] = useState(subRoute || 'dashboard');
  const [analytics, setAnalytics] = useState(null);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [counterDraft, setCounterDraft] = useState({});
  const [replyDraft, setReplyDraft] = useState({});

  useEffect(() => {
    setTab(subRoute || 'dashboard');
    updateRelovedSeoTags('Seller Studio');
  }, [subRoute]);

  const loadStudio = async () => {
    if (!token && !user) return;
    setLoading(true);
    try {
      const [anaRes, offRes] = await Promise.all([
        relovedRequest('/seller/analytics', { token }),
        relovedRequest('/offers?scope=seller', { token })
      ]);
      setAnalytics(anaRes);
      setOffers(offRes.data || []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadStudio();
  }, [token, user?.id]);

  const handleToggleStatus = async (listing, nextStatus) => {
    try {
      await relovedRequest(`/listings/${encodeURIComponent(listing.id)}`, {
        method: 'PATCH',
        token,
        body: { status: nextStatus }
      });
      setToast?.({ type: 'success', message: `Listing updated to ${nextStatus.toUpperCase()}` });
      onDataChange?.();
      loadStudio();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleDeleteListing = async (listingId) => {
    try {
      await relovedRequest(`/listings/${encodeURIComponent(listingId)}`, {
        method: 'DELETE',
        token
      });
      setToast?.({ type: 'success', message: 'Listing deleted.' });
      onDataChange?.();
      loadStudio();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleOfferRespond = async (offerId, action) => {
    try {
      await relovedRequest(`/offers/${encodeURIComponent(offerId)}`, {
        method: 'PATCH',
        token,
        body: {
          action,
          ...(action === 'counter' ? { counterAmount: Number(counterDraft[offerId]) } : {})
        }
      });
      setToast?.({ type: 'success', message: `Offer action "${action}" applied!` });
      loadStudio();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleReviewReply = async (reviewId) => {
    const reply = String(replyDraft[reviewId] || '').trim();
    if (!reply) return;
    try {
      await relovedRequest(`/reviews/${encodeURIComponent(reviewId)}/reply`, {
        method: 'PATCH',
        token,
        body: { reply }
      });
      setToast?.({ type: 'success', message: 'Reply posted!' });
      loadStudio();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  if (loading) {
    return (
      <div className="rl-container">
        <div className="rl-panel" style={{ marginTop: 22, textAlign: 'center', padding: 40 }}>
          Loading Seller Studio...
        </div>
      </div>
    );
  }

  if (!analytics?.hasSellerProfile) {
    return (
      <div className="rl-container" style={{ maxWidth: 680 }}>
        <div className="rl-panel" style={{ marginTop: 24, textAlign: 'center', padding: 36 }}>
          <h1 style={{ marginTop: 0, color: '#151C2C' }}>Activate Your ReLoved Seller Profile</h1>
          <p style={{ color: '#858585' }}>
            Complete a quick one-step seller onboarding to list items, manage buyer offers, and track views.
          </p>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved/sell')}>
            Become a ReLoved Seller
          </button>
        </div>
      </div>
    );
  }

  const { seller, stats, listings = [], topViewedListings = [], reviews = [] } = analytics;

  return (
    <div className="rl-container">
      {/* Studio Banner */}
      <div className="rl-panel" style={{ marginTop: 20, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img
            src={seller.profileImage}
            alt={seller.sellerName}
            style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '2px solid #7655D9' }}
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 22, color: '#151C2C' }}>{seller.sellerName}</h1>
              {seller.isVerified ? (
                <span className="rl-verified-chip"><ShieldCheck size={12} /> Verified Seller</span>
              ) : (
                <span className="rl-neg-pill">{seller.verificationStatus.replace('_', ' ')}</span>
              )}
            </div>
            <div style={{ fontSize: 12.5, color: '#858585' }}>
              {seller.city}, {seller.state} • {seller.sellerType === 'business' ? 'Business Store' : 'Individual'} • Rating {seller.ratingAvg || 'New'}
            </div>
          </div>
        </div>

        <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved/sell')}>
          <PlusCircle size={16} /> New Listing
        </button>
      </div>

      {/* Studio Tabs */}
      <div className="rl-tabs-bar">
        {[
          { key: 'dashboard', label: 'Overview & Analytics' },
          { key: 'listings', label: `My Listings (${listings.length})` },
          { key: 'offers', label: `Incoming Offers (${offers.length})` },
          { key: 'messages', label: 'Buyer Messages' },
          { key: 'reviews', label: `Reviews (${reviews.length})` }
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`rl-tab-btn ${tab === t.key ? 'is-active' : ''}`}
            onClick={() => {
              setTab(t.key);
              if (t.key !== 'reviews') {
                navigateReloved(`/reloved/seller/${t.key}`);
              }
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="rl-listings-grid">
            <div className="rl-panel">
              <span style={{ fontSize: 12, color: '#858585' }}>Active Listings</span>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#151C2C' }}>{stats.activeListings}</div>
              <span style={{ fontSize: 12, color: '#7655D9' }}>{stats.pendingListings} pending admin approval</span>
            </div>
            <div className="rl-panel">
              <span style={{ fontSize: 12, color: '#858585' }}>Total Listing Views</span>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#151C2C' }}>{stats.totalViews}</div>
              <span style={{ fontSize: 12, color: '#858585' }}>Across {stats.totalListings} ads</span>
            </div>
            <div className="rl-panel">
              <span style={{ fontSize: 12, color: '#858585' }}>Buyer Inquiries</span>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#151C2C' }}>{stats.totalInquiries}</div>
              <span style={{ fontSize: 12, color: '#7655D9' }}>{stats.pendingOffers} pending offers</span>
            </div>
            <div className="rl-panel">
              <span style={{ fontSize: 12, color: '#858585' }}>Completed Sales</span>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#0F9F6E' }}>{stats.completedSales}</div>
              <span style={{ fontSize: 12, color: '#858585' }}>Total {formatINR(stats.completedRevenue)}</span>
            </div>
          </div>

          <div className="rl-panel">
            <h3 style={{ margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <BarChart3 size={18} color="#7655D9" /> Top Viewed Listings
            </h3>
            {topViewedListings.length === 0 ? (
              <p style={{ color: '#858585' }}>No listings posted yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {topViewedListings.map((l) => (
                  <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingBottom: 8, borderBottom: '1px solid #EAE7F5' }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{l.title}</span>
                    <span style={{ fontSize: 13, color: '#7655D9', fontWeight: 700 }}>
                      <Eye size={13} style={{ verticalAlign: 'middle' }} /> {l.viewsCount} views • {l.favoritesCount} saves
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'listings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {listings.length === 0 ? (
            <div className="rl-panel" style={{ textAlign: 'center', padding: 34 }}>
              No listings yet. Click New Listing to start selling!
            </div>
          ) : (
            listings.map((l) => (
              <div key={l.id} className="rl-panel" style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                <img
                  src={l.coverImage}
                  alt={l.title}
                  style={{ width: 84, height: 84, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="rl-neg-pill">{l.status.replace('_', ' ').toUpperCase()}</span>
                    <span style={{ fontSize: 12, color: '#858585' }}>{l.viewsCount} views • {formatRelativeTime(l.createdAt)}</span>
                  </div>
                  <h3 style={{ margin: '5px 0', fontSize: 16, color: '#151C2C' }}>{l.title}</h3>
                  <strong style={{ color: '#151C2C' }}>{formatINR(l.sellingPrice)}</strong>
                  {l.status === 'pending_approval' && (
                    <div style={{ fontSize: 12, color: '#5B3CC4', marginTop: 4 }}>
                      Awaiting moderator approval in <strong>ReLoved Admin</strong> (<code>/reloved/admin</code>).{' '}
                      <button
                        type="button"
                        className="rl-view-all-btn"
                        style={{ fontSize: 12 }}
                        onClick={() => navigateReloved('/reloved/admin')}
                      >
                        Open Moderation Panel →
                      </button>
                    </div>
                  )}
                  {l.moderationNote && (
                    <div style={{ fontSize: 12, color: '#991B1B', marginTop: 4 }}>
                      Moderator Note: {l.moderationNote}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="rl-btn-secondary"
                    style={{ padding: '7px 12px', fontSize: 12.5 }}
                    onClick={() => navigateReloved(`/reloved/sell?edit=${encodeURIComponent(l.id)}`)}
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  {l.status === 'active' && (
                    <>
                      <button
                        type="button"
                        className="rl-btn-secondary"
                        style={{ padding: '7px 12px', fontSize: 12.5 }}
                        onClick={() => handleToggleStatus(l, 'paused')}
                      >
                        <PauseCircle size={14} /> Pause
                      </button>
                      <button
                        type="button"
                        className="rl-btn-primary"
                        style={{ padding: '7px 12px', fontSize: 12.5 }}
                        onClick={() => handleToggleStatus(l, 'sold')}
                      >
                        <CheckCircle2 size={14} /> Mark Sold
                      </button>
                    </>
                  )}
                  {l.status === 'paused' && (
                    <button
                      type="button"
                      className="rl-btn-primary"
                      style={{ padding: '7px 12px', fontSize: 12.5 }}
                      onClick={() => handleToggleStatus(l, 'active')}
                    >
                      <PlayCircle size={14} /> Resume
                    </button>
                  )}
                  <button
                    type="button"
                    className="rl-btn-secondary"
                    style={{ padding: '7px 10px', color: '#DC2626', borderColor: '#FECACA' }}
                    onClick={() => handleDeleteListing(l.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'offers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {offers.length === 0 ? (
            <div className="rl-panel" style={{ textAlign: 'center', padding: 34 }}>
              No buyer offers received yet.
            </div>
          ) : (
            offers.map((o) => (
              <div key={o.id} className="rl-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <span className="rl-neg-pill">{o.status.toUpperCase()}</span>
                  <h3 style={{ margin: '6px 0 3px', fontSize: 16 }}>{o.listingTitle}</h3>
                  <div style={{ fontSize: 13.5 }}>
                    Buyer: <strong>{o.buyerName}</strong> • Offer:{' '}
                    <strong style={{ color: '#7655D9' }}>{formatINR(o.offeredAmount)}</strong> (Listed{' '}
                    {formatINR(o.listingPrice)})
                  </div>
                  {o.counterAmount && (
                    <div style={{ fontSize: 12.5, color: '#065F46' }}>
                      Counter sent: {formatINR(o.counterAmount)}
                    </div>
                  )}
                </div>

                {o.status === 'pending' && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" className="rl-btn-primary" style={{ padding: '7px 12px', fontSize: 12.5 }} onClick={() => handleOfferRespond(o.id, 'accept')}>
                      Accept Offer
                    </button>
                    <input
                      type="number"
                      placeholder="Counter ₹"
                      value={counterDraft[o.id] || ''}
                      onChange={(e) => setCounterDraft((p) => ({ ...p, [o.id]: e.target.value }))}
                      style={{ width: 105, border: '1.5px solid #E2DFF0', borderRadius: 9, padding: '6px 8px', fontSize: 12.5 }}
                    />
                    <button type="button" className="rl-btn-secondary" style={{ padding: '7px 12px', fontSize: 12.5 }} onClick={() => handleOfferRespond(o.id, 'counter')}>
                      <Handshake size={14} /> Counter
                    </button>
                    <button type="button" className="rl-btn-secondary" style={{ padding: '7px 12px', fontSize: 12.5, color: '#DC2626' }} onClick={() => handleOfferRespond(o.id, 'reject')}>
                      Reject
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="rl-btn-outline"
                  style={{ padding: '7px 12px', fontSize: 12.5 }}
                  onClick={() => navigateReloved(`/reloved/messages?conv=${encodeURIComponent(o.conversationId)}`)}
                >
                  <MessageCircle size={14} /> Open Chat
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'messages' && <ReLovedMessagesPage roleFilter="seller" embedded />}

      {tab === 'reviews' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {reviews.length === 0 ? (
            <div className="rl-panel">No verified buyer reviews yet.</div>
          ) : (
            reviews.map((r) => (
              <div key={r.id} className="rl-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{r.buyerName}</strong>
                  <span style={{ color: '#7655D9', fontWeight: 800 }}>★ {r.rating}/5</span>
                </div>
                <p style={{ margin: '6px 0' }}>{r.comment}</p>
                {r.sellerReply ? (
                  <div style={{ background: '#F5F3FC', padding: 10, borderRadius: 10, fontSize: 13 }}>
                    <strong>Your Reply:</strong> {r.sellerReply}
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <input
                      type="text"
                      placeholder="Write a polite seller reply..."
                      value={replyDraft[r.id] || ''}
                      onChange={(e) => setReplyDraft((p) => ({ ...p, [r.id]: e.target.value }))}
                      style={{ flex: 1, border: '1.5px solid #E2DFF0', borderRadius: 9, padding: '7px 10px' }}
                    />
                    <button type="button" className="rl-btn-primary" style={{ padding: '7px 14px', fontSize: 12.5 }} onClick={() => handleReviewReply(r.id)}>
                      Reply
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
