import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Flag, Handshake, Heart, MessageCircle, Star } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { formatINR, formatRelativeTime, relovedRequest } from '../../utils/relovedApi';
import '../../styles/reloved.css';

export const ReLovedAccountSection = () => {
  const { relovedUser: user, relovedToken: token, navigateReloved, setToast } = useShop();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(Boolean(token || user));
  const [reviewTx, setReviewTx] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const loadSummary = () => {
    if (!token && !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    relovedRequest('/account/summary', { token })
      .then((res) => setSummary(res.data || null))
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSummary();
  }, [token, user?.id]);

  const handleMarkCompleted = async (txId) => {
    try {
      await relovedRequest(`/transactions/${encodeURIComponent(txId)}`, {
        method: 'PATCH',
        token,
        body: { status: 'completed' }
      });
      setToast?.({ type: 'success', message: 'Transaction marked Completed! You can now leave a verified seller review.' });
      loadSummary();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewTx) return;
    try {
      await relovedRequest('/reviews', {
        method: 'POST',
        token,
        body: {
          transactionId: reviewTx.id,
          rating: Number(rating),
          comment
        }
      });
      setToast?.({ type: 'success', message: 'Verified Seller review published!' });
      setReviewTx(null);
      setComment('');
      loadSummary();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  if (!user) {
    return (
      <div
        style={{
          background: 'linear-gradient(135deg, #151C2C 0%, #3E2D79 100%)',
          color: '#FFFFFF',
          borderRadius: 18,
          padding: 24,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14
        }}
      >
        <div>
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#C7BAFF' }}>
            Separate ReLoved Account System
          </span>
          <h3 style={{ margin: '4px 0', fontSize: 20 }}>VibeBazzar ReLoved Uses Its Own Login</h3>
          <p style={{ margin: 0, fontSize: 13, color: '#EAE7F5' }}>
            Create or sign in to your dedicated VibeBazzar ReLoved account for second-hand buying, chatting, and selling.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved/login')}>
            Sign In / Create ReLoved Account <ArrowUpRight size={15} />
          </button>
          <button type="button" className="rl-btn-secondary" onClick={() => navigateReloved('/reloved')}>
            Browse ReLoved
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return <div style={{ padding: 28, textAlign: 'center' }}>Loading your ReLoved Marketplace activity...</div>;
  }

  const wishlist = summary?.wishlist || [];
  const conversations = summary?.conversations || [];
  const offers = summary?.offers || [];
  const transactions = summary?.transactions || [];
  const reports = summary?.reports || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          background: 'linear-gradient(135deg, #151C2C 0%, #3E2D79 100%)',
          color: '#FFFFFF',
          borderRadius: 18,
          padding: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div>
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#C7BAFF' }}>
            VibeBazzar ReLoved Hub
          </span>
          <h3 style={{ margin: '4px 0', fontSize: 20 }}>Your Pre-Loved Buying &amp; Negotiation Activity</h3>
          <p style={{ margin: 0, fontSize: 13, color: '#EAE7F5' }}>
            Kept separate from your regular VibeBazzar retail orders.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved')}>
            Explore ReLoved <ArrowUpRight size={15} />
          </button>
          <button type="button" className="rl-btn-secondary" onClick={() => navigateReloved('/reloved/sell')}>
            + Sell Item
          </button>
        </div>
      </div>

      {/* Quick Counts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <div className="rl-panel" style={{ padding: 14 }}>
          <Heart size={16} color="#7655D9" />
          <div style={{ fontSize: 22, fontWeight: 800 }}>{wishlist.length}</div>
          <div style={{ fontSize: 12, color: '#858585' }}>ReLoved Wishlist</div>
        </div>
        <div className="rl-panel" style={{ padding: 14 }}>
          <MessageCircle size={16} color="#7655D9" />
          <div style={{ fontSize: 22, fontWeight: 800 }}>{conversations.length}</div>
          <div style={{ fontSize: 12, color: '#858585' }}>Buyer Inquiries</div>
        </div>
        <div className="rl-panel" style={{ padding: 14 }}>
          <Handshake size={16} color="#7655D9" />
          <div style={{ fontSize: 22, fontWeight: 800 }}>{offers.length}</div>
          <div style={{ fontSize: 12, color: '#858585' }}>Offers Made</div>
        </div>
        <div className="rl-panel" style={{ padding: 14 }}>
          <CheckCircle2 size={16} color="#0F9F6E" />
          <div style={{ fontSize: 22, fontWeight: 800 }}>{transactions.length}</div>
          <div style={{ fontSize: 12, color: '#858585' }}>ReLoved Handovers</div>
        </div>
      </div>

      {/* ReLoved Handovers / Purchase History & Verified Review Trigger */}
      <div className="rl-panel">
        <h4 style={{ margin: '0 0 12px' }}>Pre-Loved Handovers &amp; Purchase History</h4>
        {transactions.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: '#858585' }}>No local pickup or delivery handovers arranged yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {transactions.map((t) => (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingBottom: 10, borderBottom: '1px solid #EAE7F5' }}>
                <div>
                  <strong style={{ fontSize: 14 }}>{t.listingTitle}</strong>
                  <div style={{ fontSize: 12.5, color: '#858585' }}>
                    Agreed: <strong>{formatINR(t.agreedPrice)}</strong> • Status:{' '}
                    <span className="rl-neg-pill">{t.status.toUpperCase()}</span> • {t.meetingLocation}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {t.status !== 'completed' && t.status !== 'cancelled' && (
                    <button type="button" className="rl-btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => handleMarkCompleted(t.id)}>
                      Mark Completed
                    </button>
                  )}
                  {t.status === 'completed' && !t.hasReview && (
                    <button type="button" className="rl-btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setReviewTx(t)}>
                      <Star size={13} color="#7655D9" /> Review Seller
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Offers & Chats */}
      <div className="rl-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h4 style={{ margin: 0 }}>Recent Price Offers</h4>
          <button type="button" className="rl-view-all-btn" onClick={() => navigateReloved('/reloved/messages')}>
            Open Messages
          </button>
        </div>
        {offers.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: '#858585' }}>No offers submitted yet.</p>
        ) : (
          offers.slice(0, 5).map((o) => (
            <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #F1EFF8', fontSize: 13 }}>
              <span>{o.listingTitle}</span>
              <span>
                <strong>{formatINR(o.offeredAmount)}</strong> ({o.status})
              </span>
            </div>
          ))
        )}
      </div>

      {/* Reported Listings */}
      {reports.length > 0 && (
        <div className="rl-panel">
          <h4 style={{ margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flag size={15} color="#DC2626" /> Your Submitted Safety Reports ({reports.length})
          </h4>
          {reports.map((r) => (
            <div key={r.id} style={{ fontSize: 12.5, padding: '6px 0', borderBottom: '1px solid #F1EFF8' }}>
              <strong>{r.targetType.toUpperCase()}</strong> ({r.targetId}): {r.reason} —{' '}
              <span className="rl-neg-pill">{r.status}</span> • {formatRelativeTime(r.createdAt)}
            </div>
          ))}
        </div>
      )}

      {/* Leave Seller Review Modal */}
      {reviewTx && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(21,28,44,0.6)', zIndex: 130, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="rl-panel" style={{ maxWidth: 420, width: '100%' }} onSubmit={handleSubmitReview}>
            <h3 style={{ marginTop: 0 }}>Review {reviewTx.sellerName}</h3>
            <p style={{ fontSize: 12.5, color: '#858585' }}>For completed purchase: {reviewTx.listingTitle}</p>
            <div className="rl-field" style={{ marginBottom: 12 }}>
              <label>Rating (1 to 5 Stars)</label>
              <select value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value={5}>5 Stars — Excellent Experience</option>
                <option value={4}>4 Stars — Good</option>
                <option value={3}>3 Stars — Fair</option>
                <option value={2}>2 Stars — Issues Faced</option>
                <option value={1}>1 Star — Poor</option>
              </select>
            </div>
            <div className="rl-field" style={{ marginBottom: 14 }}>
              <label>Your Review</label>
              <textarea
                rows={3}
                required
                placeholder="Share item condition accuracy and pickup experience..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="rl-btn-secondary" onClick={() => setReviewTx(null)}>Cancel</button>
              <button type="submit" className="rl-btn-primary">Submit Verified Review</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
