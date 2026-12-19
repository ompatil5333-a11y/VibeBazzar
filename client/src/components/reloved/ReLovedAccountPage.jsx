import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flag,
  Handshake,
  Heart,
  Lock,
  LogOut,
  MessageCircle,
  PlusCircle,
  ShieldCheck,
  Star,
  Store,
  User
} from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import {
  formatINR,
  formatRelativeTime,
  relovedRequest,
  showRelovedToast,
  updateRelovedSeoTags
} from '../../utils/relovedApi';

export const ReLovedAccountPage = () => {
  const {
    relovedUser,
    relovedToken,
    updateRelovedUser,
    logoutReloved,
    navigateReloved,
    setToast
  } = useShop();

  const [tab, setTab] = useState('activity');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const [profileForm, setProfileForm] = useState({
    fullName: relovedUser?.fullName || '',
    phone: relovedUser?.phone || '',
    city: relovedUser?.city || '',
    state: relovedUser?.state || ''
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPwd, setSavingPwd] = useState(false);

  const [reviewTx, setReviewTx] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  useEffect(() => {
    updateRelovedSeoTags('My ReLoved Account');
  }, []);

  useEffect(() => {
    if (relovedUser) {
      setProfileForm({
        fullName: relovedUser.fullName || '',
        phone: relovedUser.phone || '',
        city: relovedUser.city || '',
        state: relovedUser.state || ''
      });
    }
  }, [relovedUser?.id]);

  const loadSummary = () => {
    if (!relovedToken && !relovedUser) return;
    setLoading(true);
    relovedRequest('/account/summary', { token: relovedToken })
      .then((res) => setSummary(res.data || null))
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSummary();
  }, [relovedToken, relovedUser?.id]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await relovedRequest('/auth/profile', {
        method: 'PUT',
        token: relovedToken,
        body: profileForm
      });
      if (res.user) updateRelovedUser(res.user);
      showRelovedToast(setToast, {
        type: 'success',
        title: 'Profile Saved',
        message: 'Your ReLoved account details have been updated.'
      });
    } catch (err) {
      showRelovedToast(setToast, { type: 'error', message: err.message });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      return showRelovedToast(setToast, { type: 'error', message: 'New passwords do not match.' });
    }
    setSavingPwd(true);
    try {
      await relovedRequest('/auth/change-password', {
        method: 'PUT',
        token: relovedToken,
        body: {
          currentPassword: pwdForm.currentPassword,
          newPassword: pwdForm.newPassword
        }
      });
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showRelovedToast(setToast, {
        type: 'success',
        title: 'Password Updated',
        message: 'ReLoved password changed cleanly.'
      });
    } catch (err) {
      showRelovedToast(setToast, { type: 'error', message: err.message });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleMarkCompleted = async (txId) => {
    try {
      await relovedRequest(`/transactions/${encodeURIComponent(txId)}`, {
        method: 'PATCH',
        token: relovedToken,
        body: { status: 'completed' }
      });
      showRelovedToast(setToast, {
        type: 'success',
        title: 'Handover Completed',
        message: 'Transaction completed! You can now review this seller.'
      });
      loadSummary();
    } catch (err) {
      showRelovedToast(setToast, { type: 'error', message: err.message });
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewTx) return;
    try {
      await relovedRequest('/reviews', {
        method: 'POST',
        token: relovedToken,
        body: { transactionId: reviewTx.id, rating: Number(rating), comment }
      });
      setReviewTx(null);
      setComment('');
      showRelovedToast(setToast, { type: 'success', title: 'Review Posted', message: 'Verified buyer review published.' });
      loadSummary();
    } catch (err) {
      showRelovedToast(setToast, { type: 'error', message: err.message });
    }
  };

  if (!relovedUser) {
    return (
      <div className="rl-container" style={{ maxWidth: 520 }}>
        <div className="rl-panel" style={{ marginTop: 28, textAlign: 'center', padding: 36 }}>
          <h1 style={{ marginTop: 0 }}>Sign In to Your ReLoved Account</h1>
          <p style={{ color: '#858585' }}>
            ReLoved accounts are completely separate from VibeBazzar Store accounts.
          </p>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved/login')}>
            Go to ReLoved Login
          </button>
        </div>
      </div>
    );
  }

  const wishlist = summary?.wishlist || [];
  const conversations = summary?.conversations || [];
  const offers = summary?.offers || [];
  const transactions = summary?.transactions || [];
  const reports = summary?.reports || [];

  return (
    <div className="rl-container">
      {/* ReLoved Account Header Banner */}
      <div
        className="rl-panel"
        style={{
          marginTop: 20,
          marginBottom: 18,
          background: 'linear-gradient(135deg, #151C2C 0%, #3E2D79 100%)',
          color: '#FFFFFF',
          border: 'none',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img
            src={relovedUser.avatarUrl || '/assets/images/logo/vibe-3d-logo.jpg'}
            alt={relovedUser.fullName}
            style={{ width: 62, height: 62, borderRadius: '50%', objectFit: 'cover', border: '2px solid #C7BAFF' }}
          />
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#C7BAFF' }}>
              VibeBazzar ReLoved Member Account
            </span>
            <h1 style={{ margin: '2px 0 4px', fontSize: 22, color: '#FFFFFF' }}>{relovedUser.fullName}</h1>
            <div style={{ fontSize: 12.5, color: '#EAE7F5' }}>
              {relovedUser.email} {relovedUser.phone ? `• ${relovedUser.phone}` : ''} {relovedUser.city ? `• ${relovedUser.city}` : ''}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved/sell')}>
            <PlusCircle size={15} /> + Sell Product
          </button>
          <button type="button" className="rl-btn-secondary" onClick={() => navigateReloved('/reloved/seller/dashboard')}>
            <Store size={15} /> Seller Studio
          </button>
          <button
            type="button"
            className="rl-btn-secondary"
            style={{ color: '#DC2626' }}
            onClick={() => logoutReloved('/reloved')}
          >
            <LogOut size={15} /> Sign Out ReLoved
          </button>
        </div>
      </div>

      <div className="rl-tabs-bar">
        {[
          { key: 'activity', label: 'Overview & Activity' },
          { key: 'profile', label: 'My ReLoved Profile' },
          { key: 'security', label: 'Security & Password' }
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`rl-tab-btn ${tab === t.key ? 'is-active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'activity' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="rl-listings-grid">
            <div className="rl-panel" style={{ cursor: 'pointer' }} onClick={() => navigateReloved('/reloved/wishlist')}>
              <Heart size={18} color="#7655D9" />
              <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{wishlist.length}</div>
              <div style={{ fontSize: 12.5, color: '#858585' }}>ReLoved Wishlist</div>
            </div>
            <div className="rl-panel" style={{ cursor: 'pointer' }} onClick={() => navigateReloved('/reloved/messages')}>
              <MessageCircle size={18} color="#7655D9" />
              <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{conversations.length}</div>
              <div style={{ fontSize: 12.5, color: '#858585' }}>Active Chats</div>
            </div>
            <div className="rl-panel">
              <Handshake size={18} color="#7655D9" />
              <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{offers.length}</div>
              <div style={{ fontSize: 12.5, color: '#858585' }}>Price Offers Sent</div>
            </div>
            <div className="rl-panel">
              <CheckCircle2 size={18} color="#0F9F6E" />
              <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{transactions.length}</div>
              <div style={{ fontSize: 12.5, color: '#858585' }}>Pre-Loved Handovers</div>
            </div>
          </div>

          <div className="rl-panel">
            <h3 style={{ marginTop: 0 }}>Pre-Loved Handovers &amp; Purchase History</h3>
            {loading ? (
              <p style={{ color: '#858585' }}>Loading your ReLoved activity...</p>
            ) : transactions.length === 0 ? (
              <p style={{ color: '#858585', margin: 0 }}>
                No local pickup or delivery handovers arranged yet. Browse listings and send an offer to begin!
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {transactions.map((t) => (
                  <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingBottom: 10, borderBottom: '1px solid #EAE7F5' }}>
                    <div>
                      <strong>{t.listingTitle}</strong>
                      <div style={{ fontSize: 12.5, color: '#858585' }}>
                        Agreed: <strong>{formatINR(t.agreedPrice)}</strong> • <span className="rl-neg-pill">{t.status.toUpperCase()}</span> • {t.meetingLocation}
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

          {reports.length > 0 && (
            <div className="rl-panel">
              <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Flag size={16} color="#DC2626" /> Submitted Reports ({reports.length})
              </h3>
              {reports.map((r) => (
                <div key={r.id} style={{ fontSize: 13, padding: '6px 0', borderBottom: '1px solid #EAE7F5' }}>
                  <strong>{r.targetType.toUpperCase()}</strong> ({r.targetId}): {r.reason} —{' '}
                  <span className="rl-neg-pill">{r.status}</span> • {formatRelativeTime(r.createdAt)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && (
        <div className="rl-panel" style={{ maxWidth: 640 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <User size={18} color="#7655D9" /> Edit ReLoved Profile
          </h3>
          <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="rl-form-grid">
              <div className="rl-field">
                <label>Full Name *</label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>Mobile Number</label>
                <input
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>City</label>
                <input
                  type="text"
                  value={profileForm.city}
                  onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>State</label>
                <input
                  type="text"
                  value={profileForm.state}
                  onChange={(e) => setProfileForm((p) => ({ ...p, state: e.target.value }))}
                />
              </div>
            </div>
            <button type="submit" className="rl-btn-primary" disabled={savingProfile} style={{ alignSelf: 'flex-start' }}>
              {savingProfile ? 'Saving...' : 'Save ReLoved Profile'}
            </button>
          </form>
        </div>
      )}

      {tab === 'security' && (
        <div className="rl-panel" style={{ maxWidth: 520 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={18} color="#7655D9" /> Change ReLoved Password
          </h3>
          <p style={{ fontSize: 12.5, color: '#858585' }}>
            <ShieldCheck size={14} style={{ verticalAlign: 'middle' }} /> Changing this password only affects your VibeBazzar ReLoved account.
          </p>
          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="rl-field">
              <label>Current Password *</label>
              <input
                type="password"
                required
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, currentPassword: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>New Password *</label>
              <input
                type="password"
                required
                minLength={6}
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, newPassword: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>Confirm New Password *</label>
              <input
                type="password"
                required
                minLength={6}
                value={pwdForm.confirmPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              />
            </div>
            <button type="submit" className="rl-btn-primary" disabled={savingPwd} style={{ alignSelf: 'flex-start' }}>
              {savingPwd ? 'Updating...' : 'Update ReLoved Password'}
            </button>
          </form>
        </div>
      )}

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
