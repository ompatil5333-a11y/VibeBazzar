import React, { useEffect, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { OrdersPage } from './OrdersPage';
import { WishlistPage } from './WishlistPage';
import {
  User,
  Package,
  Heart,
  MapPin,
  Clock,
  Bell,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ShieldCheck,
  Mail,
  Phone
} from 'lucide-react';

const AVATAR_PRESETS = [
  '/images/products/fashion/mens-winter-bomber-jacket.webp',
  '/images/products/accessories/midnight-square-smartwatch.webp',
  '/images/products/electronics/sony-anc-headphones.webp',
  '/assets/images/logo/vibe-3d-logo.jpg'
];

export const AccountPage = ({ initialTab = 'profile' }) => {
  const {
    user,
    token,
    updateCurrentUser,
    logout,
    recentlyViewed,
    openProductPage,
    formatPrice,
    wishlistCount,
    deliveryLocation,
    setDeliveryLocation,
    setIsLocationModalOpen
  } = useShop();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    phone: (user?.phone || '').replace(/^\+91/, ''),
    profileImage: user?.profileImage || AVATAR_PRESETS[3]
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState(null);

  const [addresses, setAddresses] = useState([]);
  const [addrLoading, setAddrLoading] = useState(false);
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    fullName: user?.fullName || '',
    phone: (user?.phone || '').replace(/^\+91/, ''),
    addressLine1: '',
    addressLine2: '',
    city: deliveryLocation?.city || 'Jalgaon',
    state: 'Maharashtra',
    pincode: deliveryLocation?.pincode || '425001',
    isDefault: true
  });
  const [addrError, setAddrError] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (user) {
      setProfileForm({
        fullName: user.fullName || '',
        phone: (user.phone || '').replace(/^\+91/, ''),
        profileImage: user.profileImage || AVATAR_PRESETS[3]
      });
    }
  }, [user]);

  const fetchAddresses = async () => {
    if (!token && !user) return;
    setAddrLoading(true);
    try {
      const res = await fetch('/api/auth/addresses', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAddresses(data.data || []);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setAddrLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchAddresses();
    }
  }, [user?.id, token]);

  if (!user) return null;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileStatus(null);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(profileForm)
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        updateCurrentUser(data.user);
        setProfileStatus({ type: 'success', text: 'Profile updated successfully.' });
      } else {
        setProfileStatus({ type: 'error', text: data.message || 'Could not update profile.' });
      }
    } catch (err) {
      setProfileStatus({ type: 'error', text: 'Network error: ' + err.message });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    setAddrError('');
    try {
      const res = await fetch('/api/auth/addresses', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(addrForm)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowAddAddress(false);
        setAddrForm((prev) => ({ ...prev, addressLine1: '', addressLine2: '' }));
        fetchAddresses();
      } else {
        setAddrError(data.message || 'Could not save address.');
      }
    } catch (err) {
      setAddrError(err.message);
    }
  };

  const handleDeleteAddress = async (id) => {
    try {
      const res = await fetch(`/api/auth/addresses/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        setAddresses((prev) => prev.filter((a) => a.id !== id));
      }
    } catch {}
  };

  const TABS = [
    { key: 'profile', label: 'My Profile', Icon: User },
    { key: 'orders', label: 'My Orders', Icon: Package },
    { key: 'wishlist', label: `My Wishlist (${wishlistCount})`, Icon: Heart },
    { key: 'addresses', label: `Saved Addresses (${addresses.length})`, Icon: MapPin },
    { key: 'recent', label: `Recently Viewed (${recentlyViewed.length})`, Icon: Clock },
    { key: 'notifications', label: 'Notifications', Icon: Bell }
  ];

  return (
    <section className="vb-account-hub" aria-label="My VibeBazzar Account">
      <div className="vb-container">
        <div className="vb-account-shell">
          {/* Left Navigation Rail */}
          <aside className="vb-account-sidebar">
            <div className="vb-account-user-banner">
              <img
                src={user.profileImage || AVATAR_PRESETS[3]}
                alt={user.fullName || 'Customer Avatar'}
                className="vb-account-avatar"
              />
              <div>
                <span className="vb-account-greeting">Hello,</span>
                <strong className="vb-account-name">{user.fullName || user.username}</strong>
                {(user.email || user.phone) && (
                  <span className="vb-account-verified-phone">
                    <ShieldCheck size={12} /> {user.email || user.phone}
                  </span>
                )}
              </div>
            </div>

            <nav className="vb-account-nav">
              {TABS.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  className={`vb-account-nav-item ${activeTab === key ? 'is-active' : ''}`}
                  onClick={() => setActiveTab(key)}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              ))}
              <button
                type="button"
                className="vb-account-nav-item vb-account-logout-btn"
                onClick={logout}
              >
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </nav>
          </aside>

          {/* Main Tab Content */}
          <div className="vb-account-content">
            {activeTab === 'profile' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>My Profile</h2>
                  <p>Manage your verified email identity, delivery contact details, and profile look.</p>
                </div>

                {profileStatus && (
                  <div className={`vb-auth-alert vb-auth-alert--${profileStatus.type === 'success' ? 'success' : 'error'}`}>
                    {profileStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{profileStatus.text}</span>
                  </div>
                )}

                <form onSubmit={handleSaveProfile} className="vb-profile-form">
                  <div className="vb-profile-avatar-picker">
                    <span>Profile Picture</span>
                    <div className="vb-avatar-preset-row">
                      {AVATAR_PRESETS.map((src) => (
                        <button
                          key={src}
                          type="button"
                          className={`vb-avatar-preset ${profileForm.profileImage === src ? 'is-selected' : ''}`}
                          onClick={() => setProfileForm((p) => ({ ...p, profileImage: src }))}
                        >
                          <img src={src} alt="Avatar preset" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="vb-profile-grid">
                    <label>
                      Full Name
                      <input
                        type="text"
                        value={profileForm.fullName}
                        onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                        required
                      />
                    </label>

                    <label>
                      Verified Email Address
                      <div className="vb-readonly-phone-box">
                        <Mail size={14} />
                        <span>{user.email || 'Not linked'}</span>
                        {user.email && <span className="vb-verified-pill">Verified</span>}
                      </div>
                    </label>

                    <label>
                      Mobile Number (Optional)
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={14}
                        value={profileForm.phone}
                        placeholder="Add 10-digit mobile for courier updates"
                        onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                      />
                    </label>

                    <label>
                      Member Since
                      <input
                        type="text"
                        readOnly
                        value={user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-IN') : 'Active Member'}
                      />
                    </label>
                  </div>

                  <button type="submit" disabled={profileSaving} className="vb-auth-primary-btn" style={{ maxWidth: 220 }}>
                    {profileSaving ? 'Saving...' : 'Save Changes'}
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'orders' && <OrdersPage embedded />}

            {activeTab === 'wishlist' && <WishlistPage embedded />}

            {activeTab === 'addresses' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <h2>Saved Addresses</h2>
                    <p>Manage delivery addresses for 1-click checkout.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vb-btn-secondary-outline"
                      onClick={() => setIsLocationModalOpen(true)}
                    >
                      <MapPin size={15} /> Pick on Google Map
                    </button>
                    <button
                      type="button"
                      className="vb-auth-primary-btn"
                      style={{ width: 'auto', padding: '9px 16px' }}
                      onClick={() => setShowAddAddress((v) => !v)}
                    >
                      <Plus size={15} /> Add Address
                    </button>
                  </div>
                </div>

                {showAddAddress && (
                  <form onSubmit={handleAddAddress} className="vb-add-address-form">
                    {addrError && (
                      <div className="vb-auth-alert vb-auth-alert--error">
                        <AlertCircle size={15} />
                        <span>{addrError}</span>
                      </div>
                    )}
                    <div className="vb-profile-grid">
                      <label>
                        Label
                        <select
                          value={addrForm.label}
                          onChange={(e) => setAddrForm((a) => ({ ...a, label: e.target.value }))}
                        >
                          <option value="Home">Home</option>
                          <option value="Office">Office</option>
                          <option value="Other">Other</option>
                        </select>
                      </label>
                      <label>
                        Receiver Name
                        <input
                          type="text"
                          required
                          value={addrForm.fullName}
                          onChange={(e) => setAddrForm((a) => ({ ...a, fullName: e.target.value }))}
                        />
                      </label>
                      <label>
                        Contact Mobile (+91)
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          value={addrForm.phone}
                          onChange={(e) => setAddrForm((a) => ({ ...a, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                        />
                      </label>
                      <label>
                        PIN Code
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={addrForm.pincode}
                          onChange={(e) => setAddrForm((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                        />
                      </label>
                      <label style={{ gridColumn: '1 / -1' }}>
                        Street / Flat / Building
                        <input
                          type="text"
                          required
                          placeholder="House/Flat No, Society, Street"
                          value={addrForm.addressLine1}
                          onChange={(e) => setAddrForm((a) => ({ ...a, addressLine1: e.target.value }))}
                        />
                      </label>
                      <label>
                        City
                        <input
                          type="text"
                          required
                          value={addrForm.city}
                          onChange={(e) => setAddrForm((a) => ({ ...a, city: e.target.value }))}
                        />
                      </label>
                      <label>
                        State
                        <input
                          type="text"
                          required
                          value={addrForm.state}
                          onChange={(e) => setAddrForm((a) => ({ ...a, state: e.target.value }))}
                        />
                      </label>
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                      <button type="submit" className="vb-auth-primary-btn" style={{ width: 'auto' }}>
                        Save Address
                      </button>
                      <button type="button" className="vb-btn-secondary-outline" onClick={() => setShowAddAddress(false)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {addrLoading ? (
                  <p>Loading saved addresses...</p>
                ) : addresses.length === 0 ? (
                  <div className="vb-account-empty">
                    <MapPin size={38} />
                    <h3>No saved addresses yet</h3>
                    <p>Add your Home or Work address for faster checkout.</p>
                  </div>
                ) : (
                  <div className="vb-address-grid">
                    {addresses.map((addr) => (
                      <div key={addr.id} className="vb-address-card">
                        <div className="vb-address-card-top">
                          <span className="vb-address-label">{addr.label}</span>
                          {addr.isDefault && <span className="vb-verified-pill">Default</span>}
                          <button
                            type="button"
                            className="vb-address-del-btn"
                            onClick={() => handleDeleteAddress(addr.id)}
                            aria-label={`Remove ${addr.label} address`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <strong>{addr.fullName}</strong>
                        <p>{addr.formattedAddress || `${addr.addressLine1}${addr.addressLine2 ? `, ${addr.addressLine2}` : ''}`}</p>
                        <p>{addr.area ? `${addr.area}, ` : ''}{addr.city}, {addr.state} — {addr.pincode}</p>
                        {addr.phone && <span className="vb-address-phone">Mobile: {addr.phone}</span>}
                        <div style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="vb-btn-secondary-outline"
                            style={{ padding: '5px 10px', fontSize: 12 }}
                            onClick={() =>
                              setDeliveryLocation({
                                formattedAddress: addr.formattedAddress || `${addr.addressLine1}, ${addr.city}, ${addr.state} ${addr.pincode}`,
                                addressLine1: addr.addressLine1,
                                area: addr.area || '',
                                city: addr.city,
                                state: addr.state,
                                pincode: addr.pincode,
                                latitude: addr.latitude,
                                longitude: addr.longitude,
                                label: addr.label || 'Home',
                                deliveryAvailable: true
                              })
                            }
                          >
                            Deliver to This Address
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'recent' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>Recently Viewed</h2>
                  <p>Quickly revisit products you checked out recently.</p>
                </div>
                {recentlyViewed.length === 0 ? (
                  <div className="vb-account-empty">
                    <Clock size={38} />
                    <h3>No recently viewed items</h3>
                    <p>Browse our catalog and items you inspect will appear here.</p>
                  </div>
                ) : (
                  <div className="vb-recent-mini-grid">
                    {recentlyViewed.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="vb-recent-mini-card"
                        onClick={() => openProductPage(item)}
                      >
                        <img src={item.imageDefault} alt={item.title} />
                        <strong>{item.title}</strong>
                        <span>{formatPrice(item.price)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'notifications' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>Notifications</h2>
                  <p>Security, order updates &amp; account alerts.</p>
                </div>
                <div className="vb-notifications-list">
                  <div className="vb-notif-row">
                    <ShieldCheck size={18} color="#16a34a" />
                    <div>
                      <strong>Supabase Account Security Active</strong>
                      <p>Your account {user.email || user.username} is protected with Supabase Email &amp; Password authentication.</p>
                    </div>
                  </div>
                  <div className="vb-notif-row">
                    <Bell size={18} color="#ea580c" />
                    <div>
                      <strong>Welcome to VibeBazzar Member Pricing</strong>
                      <p>Unlock priority express delivery in {deliveryLocation?.city || 'Jalgaon'} ({deliveryLocation?.pincode || '425001'}).</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
