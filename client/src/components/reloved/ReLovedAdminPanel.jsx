import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Database, EyeOff, Flag, ShieldCheck, Sparkles, Users, XCircle } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { formatINR, formatRelativeTime, relovedRequest, updateRelovedSeoTags } from '../../utils/relovedApi';

export const ReLovedAdminPanel = ({ onDataChange }) => {
  const { user, token, navigateReloved, setToast } = useShop();
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [listings, setListings] = useState([]);
  const [listingStatusFilter, setListingStatusFilter] = useState('pending_approval');
  const [sellers, setSellers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [reports, setReports] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [logs, setLogs] = useState([]);
  const [noteById, setNoteById] = useState({});
  const [newCatName, setNewCatName] = useState('');
  const [accessDenied, setAccessDenied] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateRelovedSeoTags('ReLoved Marketplace Admin');
  }, []);

  const loadAll = async () => {
    if (!token && !user) return;
    setLoading(true);
    setAccessDenied('');
    try {
      const [ov, ls, sl, ct, rp, rv, dp, us, lg] = await Promise.all([
        relovedRequest('/admin/overview', { token }),
        relovedRequest(`/admin/listings?status=${encodeURIComponent(listingStatusFilter)}`, { token }),
        relovedRequest('/admin/sellers', { token }),
        relovedRequest('/admin/categories', { token }),
        relovedRequest('/admin/reports', { token }),
        relovedRequest('/admin/reviews', { token }),
        relovedRequest('/admin/disputes', { token }),
        relovedRequest('/admin/users', { token }),
        relovedRequest('/admin/logs', { token })
      ]);
      setOverview(ov.data || null);
      setListings(ls.data || []);
      setSellers(sl.data || []);
      setCategories(ct.data || []);
      setReports(rp.data || []);
      setReviews(rv.data || []);
      setDisputes(dp.data || []);
      setUsersList(us.data || []);
      setLogs(lg.data || []);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setAccessDenied('Admin privileges required. Ordinary customer and seller accounts cannot access /reloved/admin.');
      } else {
        setAccessDenied(err.message || 'Could not load ReLoved Admin.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [token, user?.id, listingStatusFilter]);

  const moderateListing = async (id, action) => {
    try {
      await relovedRequest(`/admin/listings/${encodeURIComponent(id)}/moderate`, {
        method: 'PATCH',
        token,
        body: { action, note: noteById[id] || '' }
      });
      setToast?.({ type: 'success', message: `Listing action "${action}" completed.` });
      onDataChange?.();
      loadAll();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const setSellerStatus = async (sellerId, verificationStatus) => {
    try {
      await relovedRequest(`/admin/sellers/${encodeURIComponent(sellerId)}/status`, {
        method: 'PATCH',
        token,
        body: { verificationStatus, note: noteById[sellerId] || '' }
      });
      setToast?.({ type: 'success', message: `Seller marked ${verificationStatus}` });
      onDataChange?.();
      loadAll();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const updateReport = async (reportId, status) => {
    try {
      await relovedRequest(`/admin/reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        token,
        body: { status, resolutionNote: noteById[reportId] || '' }
      });
      setToast?.({ type: 'success', message: `Report marked ${status}` });
      loadAll();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const toggleReviewHide = async (review) => {
    try {
      await relovedRequest(`/admin/reviews/${encodeURIComponent(review.id)}/visibility`, {
        method: 'PATCH',
        token,
        body: { isHidden: !review.isHidden, reason: 'Moderated by ReLoved Admin' }
      });
      setToast?.({ type: 'success', message: review.isHidden ? 'Review restored' : 'Review hidden' });
      loadAll();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await relovedRequest('/admin/categories', {
        method: 'POST',
        token,
        body: { name: newCatName.trim(), icon: 'Tag' }
      });
      setNewCatName('');
      setToast?.({ type: 'success', message: 'Category created!' });
      onDataChange?.();
      loadAll();
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  if (accessDenied) {
    return (
      <div className="rl-container" style={{ maxWidth: 660 }}>
        <div className="rl-panel" style={{ marginTop: 32, textAlign: 'center', padding: 36, borderColor: '#FECACA' }}>
          <Ban size={36} color="#DC2626" style={{ marginBottom: 10 }} />
          <h1 style={{ margin: '0 0 8px', color: '#151C2C' }}>Restricted Marketplace Admin Area</h1>
          <p style={{ color: '#858585', marginBottom: 20 }}>{accessDenied}</p>
          <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved')}>
            Return to ReLoved Marketplace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rl-container">
      <div className="rl-panel" style={{ marginTop: 20, marginBottom: 16, background: '#151C2C', color: '#FFFFFF', border: 'none' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#C7BAFF' }}>
              Dedicated Classified Moderation &amp; Governance
            </span>
            <h1 style={{ margin: '4px 0 0', fontSize: 23 }}>VibeBazzar ReLoved — Marketplace Admin</h1>
          </div>
          <button type="button" className="rl-btn-secondary" onClick={() => navigateReloved('/reloved')}>
            Back to ReLoved Frontpage
          </button>
        </div>
      </div>

      <div className="rl-tabs-bar">
        {[
          { key: 'overview', label: 'Analytics & Storage' },
          { key: 'listings', label: `Listings Queue (${overview?.metrics?.pendingApprovals || 0})` },
          { key: 'sellers', label: `Sellers & Verification (${sellers.length})` },
          { key: 'reports', label: `Reports & Safety (${overview?.metrics?.openReports || 0})` },
          { key: 'categories', label: `Categories (${categories.length})` },
          { key: 'reviews', label: `Reviews (${reviews.length})` },
          { key: 'disputes', label: `Disputes (${disputes.length})` },
          { key: 'users', label: `Users (${usersList.length})` },
          { key: 'logs', label: `Moderation Logs (${logs.length})` }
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

      {loading && !overview ? (
        <div className="rl-panel" style={{ padding: 40, textAlign: 'center' }}>Loading Marketplace Admin...</div>
      ) : (
        <>
          {tab === 'overview' && overview && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="rl-listings-grid">
                <div className="rl-panel">
                  <span style={{ fontSize: 12, color: '#858585' }}>Total / Active Listings</span>
                  <div style={{ fontSize: 28, fontWeight: 800 }}>
                    {overview.metrics.totalListings} / <span style={{ color: '#0F9F6E' }}>{overview.metrics.activeListings}</span>
                  </div>
                </div>
                <div className="rl-panel">
                  <span style={{ fontSize: 12, color: '#858585' }}>Pending Approval Queue</span>
                  <div style={{ fontSize: 28, fontWeight: 800, color: '#7655D9' }}>{overview.metrics.pendingApprovals}</div>
                </div>
                <div className="rl-panel">
                  <span style={{ fontSize: 12, color: '#858585' }}>Verified / Total Sellers</span>
                  <div style={{ fontSize: 28, fontWeight: 800 }}>
                    {overview.metrics.verifiedSellers} / {overview.metrics.totalSellers}
                  </div>
                </div>
                <div className="rl-panel">
                  <span style={{ fontSize: 12, color: '#858585' }}>Open Reports &amp; Completed Deals</span>
                  <div style={{ fontSize: 28, fontWeight: 800 }}>
                    <span style={{ color: '#DC2626' }}>{overview.metrics.openReports}</span> / {overview.metrics.completedTransactions}
                  </div>
                </div>
              </div>

              <div className="rl-panel">
                <h3 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Database size={18} color="#7655D9" /> ReLoved Infrastructure Diagnostics
                </h3>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13 }}>
                  <span>Persistence Mode: <strong>{overview.diagnostics?.persistenceMode}</strong></span>
                  <span>PostgreSQL Schema: <strong>{overview.diagnostics?.postgresqlReady ? 'Ready' : 'Run server/reloved_schema.sql'}</strong></span>
                  <span>Supabase REST Tables: <strong>{overview.diagnostics?.supabaseTablesReady ? 'Synced' : 'Fallback Active'}</strong></span>
                  <span>Storage Bucket (reloved-images): <strong>{overview.diagnostics?.storageBucketReady ? 'Active' : 'Auto-created on upload'}</strong></span>
                </div>
              </div>
            </div>
          )}

          {tab === 'listings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['pending_approval', 'active', 'rejected', 'draft', 'paused', 'sold', 'all'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`rl-cat-pill ${listingStatusFilter === st ? 'is-active' : ''}`}
                    onClick={() => setListingStatusFilter(st)}
                  >
                    {st.replace('_', ' ').toUpperCase()}
                  </button>
                ))}
              </div>

              {listings.length === 0 ? (
                <div className="rl-panel">No listings in this moderation queue.</div>
              ) : (
                listings.map((l) => (
                  <div key={l.id} className="rl-panel" style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                    <img src={l.coverImage} alt="" style={{ width: 76, height: 76, borderRadius: 12, objectFit: 'cover' }} />
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <span className="rl-neg-pill">{l.status.toUpperCase()}</span>
                      <h4 style={{ margin: '4px 0' }}>{l.title}</h4>
                      <div style={{ fontSize: 12.5, color: '#858585' }}>
                        Seller: {l.seller?.sellerName} • {formatINR(l.sellingPrice)} • {l.city}
                      </div>
                      <input
                        type="text"
                        placeholder="Moderator note / rejection reason..."
                        value={noteById[l.id] || ''}
                        onChange={(e) => setNoteById((p) => ({ ...p, [l.id]: e.target.value }))}
                        style={{ marginTop: 6, width: '100%', maxWidth: 360, padding: '5px 9px', borderRadius: 8, border: '1px solid #E2DFF0', fontSize: 12.5 }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="rl-btn-primary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => moderateListing(l.id, 'approve')}>
                        <CheckCircle2 size={14} /> Approve
                      </button>
                      <button type="button" className="rl-btn-secondary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => moderateListing(l.id, 'request_changes')}>
                        Request Changes
                      </button>
                      <button type="button" className="rl-btn-secondary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => moderateListing(l.id, 'feature')}>
                        <Sparkles size={14} /> {l.isFeatured ? 'Unfeature' : 'Feature'}
                      </button>
                      <button type="button" className="rl-btn-secondary" style={{ padding: '7px 12px', fontSize: 12, color: '#DC2626' }} onClick={() => moderateListing(l.id, 'reject')}>
                        <XCircle size={14} /> Reject / Remove
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'sellers' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {sellers.map((s) => (
                <div key={s.id} className="rl-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <strong>{s.sellerName}</strong>
                      <span className="rl-neg-pill">{s.verificationStatus.toUpperCase()}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#858585' }}>
                      {s.city}, {s.state} • {s.sellerType} • {s.mobileNumber} • Sales: {s.completedSales}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="rl-btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setSellerStatus(s.id, 'verified')}>
                      <ShieldCheck size={14} /> Verify Seller
                    </button>
                    <button type="button" className="rl-btn-secondary" style={{ padding: '6px 12px', fontSize: 12, color: '#DC2626' }} onClick={() => setSellerStatus(s.id, 'suspended')}>
                      Suspend
                    </button>
                    {s.verificationStatus === 'suspended' && (
                      <button type="button" className="rl-btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setSellerStatus(s.id, 'not_verified')}>
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'reports' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {reports.length === 0 ? (
                <div className="rl-panel">No safety reports submitted.</div>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="rl-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <span className="rl-neg-pill">{r.status.toUpperCase()}</span>
                      <div style={{ fontWeight: 700, marginTop: 4 }}>
                        <Flag size={13} color="#DC2626" style={{ verticalAlign: 'middle' }} /> {r.targetType}: {r.targetId} — {r.reason}
                      </div>
                      <div style={{ fontSize: 12.5, color: '#858585' }}>
                        By {r.reporterName} • {r.details}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="rl-btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => updateReport(r.id, 'resolved')}>
                        Resolve
                      </button>
                      <button type="button" className="rl-btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => updateReport(r.id, 'dismissed')}>
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'categories' && (
            <div className="rl-panel">
              <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
                <input
                  type="text"
                  placeholder="New category name..."
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  style={{ flex: 1, maxWidth: 320, border: '1.5px solid #E2DFF0', borderRadius: 10, padding: '8px 12px' }}
                />
                <button type="submit" className="rl-btn-primary">Add Category</button>
              </form>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                {categories.map((c) => (
                  <div key={c.slug} style={{ padding: 10, border: '1px solid #EAE7F5', borderRadius: 10 }}>
                    <strong>{c.name}</strong>
                    <div style={{ fontSize: 12, color: '#858585' }}>/{c.slug} • {c.activeCount} active</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'reviews' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {reviews.map((rv) => (
                <div key={rv.id} className="rl-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <strong>{rv.buyerName}</strong> • ★ {rv.rating}/5 {rv.isHidden && <span className="rl-neg-pill">HIDDEN</span>}
                    <p style={{ margin: '4px 0 0', fontSize: 13 }}>{rv.comment}</p>
                  </div>
                  <button type="button" className="rl-btn-secondary" style={{ fontSize: 12 }} onClick={() => toggleReviewHide(rv)}>
                    <EyeOff size={14} /> {rv.isHidden ? 'Restore' : 'Hide Review'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'disputes' && (
            <div className="rl-panel">
              {disputes.length === 0 ? 'No disputed or cancelled transactions.' : disputes.map((d) => (
                <div key={d.id} style={{ padding: '8px 0', borderBottom: '1px solid #EAE7F5' }}>
                  <strong>{d.id}</strong> — Listing {d.listingId} • {formatINR(d.agreedPrice)} • Status: {d.status}
                </div>
              ))}
            </div>
          )}

          {tab === 'users' && (
            <div className="rl-panel">
              {usersList.map((u) => (
                <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #F1EFF8', fontSize: 13 }}>
                  <span>
                    <Users size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                    <strong>{u.fullName}</strong> ({u.email})
                  </span>
                  <span>
                    {u.sellerProfile ? `Seller (${u.sellerProfile.verificationStatus})` : 'Buyer'} • {u.listingsCount} listings
                  </span>
                </div>
              ))}
            </div>
          )}

          {tab === 'logs' && (
            <div className="rl-panel">
              {logs.length === 0 ? 'No moderation actions logged yet.' : logs.map((lg) => (
                <div key={lg.id} style={{ fontSize: 12.5, padding: '7px 0', borderBottom: '1px solid #F1EFF8' }}>
                  <strong>{lg.adminName}</strong> performed <code>{lg.action}</code> on {lg.targetType} <code>{lg.targetId}</code>{' '}
                  {lg.reason ? `(${lg.reason})` : ''} — {formatRelativeTime(lg.createdAt)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
