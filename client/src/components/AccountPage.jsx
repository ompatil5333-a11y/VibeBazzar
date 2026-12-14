import React, { useEffect, useRef, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { OrdersPage } from './OrdersPage';
import { WishlistPage } from './WishlistPage';
import { ProfilePhotoCropModal } from './ProfilePhotoCropModal';
import {
  User,
  Package,
  Heart,
  MapPin,
  Clock,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Edit3,
  Star,
  ShieldCheck,
  Mail,
  Lock,
  Settings,
  Eye,
  EyeOff,
  ShoppingBag,
  Plus as PlusIcon,
  Minus,
  Camera,
  Loader2
} from 'lucide-react';

const DEFAULT_AVATAR = '/assets/images/logo/vibe-3d-logo.jpg';
const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROFILE_PHOTO_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

const AVATAR_PRESETS = [
  '/images/products/fashion/mens-winter-bomber-jacket.webp',
  '/images/products/accessories/midnight-square-smartwatch.webp',
  '/images/products/electronics/sony-anc-headphones.webp',
  DEFAULT_AVATAR
];

const DEFAULT_PREFS = {
  orderUpdates: true,
  promoEmails: true,
  priceAlerts: true
};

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
    cart,
    cartCount,
    cartTotal,
    updateQuantity,
    removeFromCart,
    openProtectedCheckout,
    setActivePage,
    deliveryLocation,
    setDeliveryLocation,
    setIsLocationModalOpen,
    accountTab,
    setAccountTab
  } = useShop();

  const resolvedInitialTab = initialTab && initialTab !== 'profile' ? initialTab : (accountTab || 'profile');
  const [activeTab, setActiveTab] = useState(resolvedInitialTab);

  // A. Profile State
  const photoInputRef = useRef(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    phone: (user?.phone || '').replace(/^\+91/, ''),
    profileImage: user?.profileImage || DEFAULT_AVATAR
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState(null);
  const [pendingPhotoSrc, setPendingPhotoSrc] = useState('');
  const [pendingPhotoName, setPendingPhotoName] = useState('');
  const [showCropModal, setShowCropModal] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoRemoving, setPhotoRemoving] = useState(false);
  const [photoError, setPhotoError] = useState('');

  // C. Address Book State
  const [addresses, setAddresses] = useState([]);
  const [addrLoading, setAddrLoading] = useState(false);
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    fullName: user?.fullName || '',
    phone: (user?.phone || '').replace(/^\+91/, ''),
    addressLine1: '',
    addressLine2: '',
    area: '',
    city: deliveryLocation?.city || 'Jalgaon',
    state: 'Maharashtra',
    pincode: deliveryLocation?.pincode || '425001',
    isDefault: true
  });
  const [addrError, setAddrError] = useState('');
  const [addrStatus, setAddrStatus] = useState('');

  // E. Security State (Change Password & Reset Password)
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showCurPwd, setShowCurPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdStatus, setPwdStatus] = useState(null);
  const [resetEmailSending, setResetEmailSending] = useState(false);

  // F. Settings State (Communication Preferences + Delete Account)
  const [prefs, setPrefs] = useState(user?.preferences || DEFAULT_PREFS);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsStatus, setPrefsStatus] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (initialTab && initialTab !== 'profile') {
      setActiveTab(initialTab);
    } else if (accountTab) {
      setActiveTab(accountTab);
    }
  }, [initialTab, accountTab]);

  useEffect(() => {
    if (user) {
      setProfileForm({
        fullName: user.fullName || '',
        phone: (user.phone || '').replace(/^\+91/, ''),
        profileImage: user.profileImage || AVATAR_PRESETS[3]
      });
      setPrefs(user.preferences || DEFAULT_PREFS);
    }
  }, [user]);

  const switchTab = (nextTab) => {
    setActiveTab(nextTab);
    setAccountTab(nextTab);
  };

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

  // Profile Handlers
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
        setIsEditingProfile(false);
        setProfileStatus({ type: 'success', text: 'Profile updated successfully.' });
      } else {
        setProfileStatus({ type: 'error', text: data.message || 'Could not update profile.' });
      }
    } catch {
      setProfileStatus({ type: 'error', text: 'Network error while updating profile.' });
    } finally {
      setProfileSaving(false);
    }
  };

  const hasCustomAvatar = Boolean(user?.profileImage && user.profileImage !== DEFAULT_AVATAR);

  const handleOpenFilePicker = () => {
    setPhotoError('');
    setProfileStatus(null);
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
      photoInputRef.current.click();
    }
  };

  const handlePhotoFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const mime = String(file.type || '').toLowerCase();
    const extMatch = /\.(jpe?g|png|webp)$/i.test(file.name || '');
    if ((!mime && !extMatch) || (mime && !ALLOWED_PROFILE_PHOTO_TYPES.has(mime))) {
      setProfileStatus({
        type: 'error',
        text: 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WEBP file.'
      });
      return;
    }

    if (file.size > MAX_PROFILE_PHOTO_BYTES) {
      setProfileStatus({
        type: 'error',
        text: 'Image file is larger than 5 MB. Please select a photo under 5 MB.'
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setPendingPhotoSrc(reader.result);
        setPendingPhotoName(file.name || 'profile-photo');
        setPhotoError('');
        setShowCropModal(true);
      } else {
        setProfileStatus({ type: 'error', text: 'Could not read the selected image file.' });
      }
    };
    reader.onerror = () => {
      setProfileStatus({ type: 'error', text: 'Failed to load image preview. Please try another file.' });
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmCroppedPhoto = async (croppedDataUrl) => {
    setPhotoUploading(true);
    setPhotoError('');
    setProfileStatus(null);
    try {
      const res = await fetch('/api/auth/profile-photo', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ imageData: croppedDataUrl })
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        updateCurrentUser(data.user);
        setProfileForm((prev) => ({
          ...prev,
          profileImage: data.user.profileImage || DEFAULT_AVATAR
        }));
        setShowCropModal(false);
        setPendingPhotoSrc('');
        setProfileStatus({
          type: 'success',
          text: 'Profile photo uploaded and updated across your VibeBazzar account.'
        });
      } else {
        setPhotoError(data.message || 'Unable to upload profile photo. Please try again.');
      }
    } catch {
      setPhotoError('Network error while uploading profile photo. Please try again.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoRemoving(true);
    setProfileStatus(null);
    try {
      const res = await fetch('/api/auth/profile-photo', {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        updateCurrentUser(data.user);
        setProfileForm((prev) => ({ ...prev, profileImage: DEFAULT_AVATAR }));
        setProfileStatus({
          type: 'success',
          text: 'Profile photo removed. Default VibeBazzar avatar restored.'
        });
      } else {
        setProfileStatus({
          type: 'error',
          text: data.message || 'Could not remove profile photo right now.'
        });
      }
    } catch {
      setProfileStatus({
        type: 'error',
        text: 'Network error while removing profile photo.'
      });
    } finally {
      setPhotoRemoving(false);
    }
  };

  // Address Handlers
  const resetAddressForm = () => {
    setEditingAddressId(null);
    setAddrError('');
    setAddrForm({
      label: 'Home',
      fullName: user?.fullName || '',
      phone: (user?.phone || '').replace(/^\+91/, ''),
      addressLine1: '',
      addressLine2: '',
      area: '',
      city: deliveryLocation?.city || 'Jalgaon',
      state: 'Maharashtra',
      pincode: deliveryLocation?.pincode || '425001',
      isDefault: addresses.length === 0
    });
  };

  const handleEditAddressClick = (addr) => {
    setEditingAddressId(addr.id);
    setShowAddAddress(true);
    setAddrError('');
    setAddrForm({
      label: addr.label || 'Home',
      fullName: addr.fullName || user?.fullName || '',
      phone: addr.phone || '',
      addressLine1: addr.addressLine1 || '',
      addressLine2: addr.addressLine2 || '',
      area: addr.area || '',
      city: addr.city || 'Jalgaon',
      state: addr.state || 'Maharashtra',
      pincode: addr.pincode || '425001',
      isDefault: Boolean(addr.isDefault)
    });
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    setAddrError('');
    setAddrStatus('');
    const isEdit = Boolean(editingAddressId);
    const endpoint = isEdit ? `/api/auth/addresses/${editingAddressId}` : '/api/auth/addresses';

    try {
      const res = await fetch(endpoint, {
        method: isEdit ? 'PUT' : 'POST',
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
        resetAddressForm();
        setAddrStatus(isEdit ? 'Address updated successfully.' : 'New address saved.');
        fetchAddresses();
      } else {
        setAddrError(data.message || 'Could not save address.');
      }
    } catch {
      setAddrError('Network error while saving address.');
    }
  };

  const handleSetDefaultAddress = async (id) => {
    setAddrStatus('');
    try {
      const res = await fetch(`/api/auth/addresses/${id}/default`, {
        method: 'PATCH',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        setAddrStatus('Default delivery address updated.');
        fetchAddresses();
      }
    } catch {}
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

  // Security Handlers
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdStatus(null);
    if (pwdForm.newPassword.length < 6) {
      setPwdStatus({ type: 'error', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdStatus({ type: 'error', text: 'New password and Confirm Password do not match.' });
      return;
    }
    setPwdSaving(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(pwdForm)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setPwdStatus({ type: 'success', text: data.message || 'Password updated successfully.' });
      } else {
        setPwdStatus({ type: 'error', text: data.message || 'Could not change password.' });
      }
    } catch {
      setPwdStatus({ type: 'error', text: 'Network error while updating password.' });
    } finally {
      setPwdSaving(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user.email) return;
    setResetEmailSending(true);
    setPwdStatus(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email })
      });
      const data = await res.json();
      setPwdStatus({
        type: res.ok ? 'success' : 'error',
        text: data.message || (res.ok ? `Password reset link sent to ${user.email}.` : 'Could not send reset email.')
      });
    } catch {
      setPwdStatus({ type: 'error', text: 'Unable to send reset link right now.' });
    } finally {
      setResetEmailSending(false);
    }
  };

  // Settings Handlers
  const handleSavePrefs = async (nextPrefs) => {
    setPrefs(nextPrefs);
    setPrefsSaving(true);
    setPrefsStatus(null);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ preferences: nextPrefs })
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        updateCurrentUser(data.user);
        setPrefsStatus({ type: 'success', text: 'Communication preferences saved.' });
      } else {
        setPrefsStatus({ type: 'error', text: data.message || 'Could not save preferences.' });
      }
    } catch {
      setPrefsStatus({ type: 'error', text: 'Network error saving preferences.' });
    } finally {
      setPrefsSaving(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDeleteError('');
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE to confirm account deletion.');
      return;
    }
    setDeleteLoading(true);
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ confirmText: deleteConfirmText })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        logout(true);
      } else {
        setDeleteError(data.message || 'Could not delete account right now.');
      }
    } catch {
      setDeleteError('Network error while deleting account.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const TABS = [
    { key: 'profile', label: 'My Profile', Icon: User },
    { key: 'orders', label: 'My Orders', Icon: Package },
    { key: 'addresses', label: `Saved Addresses (${addresses.length})`, Icon: MapPin },
    { key: 'wishlist', label: `My Wishlist (${wishlistCount})`, Icon: Heart },
    { key: 'cart', label: `My Cart (${cartCount})`, Icon: ShoppingBag },
    { key: 'security', label: 'Change Password', Icon: Lock },
    { key: 'settings', label: 'Account Settings', Icon: Settings },
    { key: 'recent', label: `Recently Viewed (${recentlyViewed.length})`, Icon: Clock }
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
                onError={(e) => {
                  e.target.src = AVATAR_PRESETS[3];
                }}
              />
              <div style={{ minWidth: 0 }}>
                <span className="vb-account-greeting">Hello,</span>
                <strong className="vb-account-name">{user.fullName || user.username}</strong>
                {(user.email || user.phone) && (
                  <span className="vb-account-verified-phone" style={{ wordBreak: 'break-word' }}>
                    <ShieldCheck size={12} /> {user.email || user.phone}
                  </span>
                )}
              </div>
            </div>

            <nav className="vb-account-nav" aria-label="Account sections">
              {TABS.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  className={`vb-account-nav-item ${activeTab === key ? 'is-active' : ''}`}
                  onClick={() => switchTab(key)}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              ))}
              <button
                type="button"
                className="vb-account-nav-item vb-account-logout-btn"
                onClick={() => logout(true)}
              >
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </nav>
          </aside>

          {/* Main Tab Content */}
          <div className="vb-account-content">
            {/* A. PROFILE INFORMATION */}
            {activeTab === 'profile' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <h2>Profile Information</h2>
                    <p>Manage your personal profile, verified email, and delivery contact details.</p>
                  </div>
                  {!isEditingProfile && (
                    <button
                      type="button"
                      className="vb-btn-secondary-outline"
                      style={{ height: 38, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={() => {
                        setIsEditingProfile(true);
                        setProfileStatus(null);
                      }}
                    >
                      <Edit3 size={14} /> Edit Profile
                    </button>
                  )}
                </div>

                {profileStatus && (
                  <div className={`vb-auth-alert vb-auth-alert--${profileStatus.type === 'success' ? 'success' : 'error'}`}>
                    {profileStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{profileStatus.text}</span>
                  </div>
                )}

                <form onSubmit={handleSaveProfile} className="vb-profile-form">
                  <div className="vb-profile-avatar-picker">
                    <span>Profile Avatar</span>
                    <div className="vb-avatar-upload-bar">
                      <div className="vb-avatar-live-ring">
                        <img
                          src={user.profileImage || DEFAULT_AVATAR}
                          alt={user.fullName || 'Customer Profile Avatar'}
                          className="vb-profile-avatar-live"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                        />
                        {photoUploading && (
                          <div className="vb-avatar-uploading-overlay" aria-label="Uploading photo">
                            <Loader2 size={20} className="vb-spin" />
                          </div>
                        )}
                      </div>

                      <div className="vb-avatar-upload-controls">
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp"
                          onChange={handlePhotoFileSelected}
                          className="vb-sr-only"
                          aria-label="Select profile photo from device"
                        />
                        <div className="vb-avatar-action-buttons">
                          <button
                            type="button"
                            className="vb-avatar-upload-btn"
                            onClick={handleOpenFilePicker}
                            disabled={photoUploading || photoRemoving}
                          >
                            <Camera size={14} />
                            <span>{hasCustomAvatar ? 'Change Photo' : 'Upload Photo'}</span>
                          </button>
                          {hasCustomAvatar && (
                            <button
                              type="button"
                              className="vb-avatar-remove-btn"
                              onClick={handleRemovePhoto}
                              disabled={photoUploading || photoRemoving}
                            >
                              {photoRemoving ? (
                                <Loader2 size={14} className="vb-spin" />
                              ) : (
                                <Trash2 size={14} />
                              )}
                              <span>{photoRemoving ? 'Removing...' : 'Remove Photo'}</span>
                            </button>
                          )}
                        </div>
                        <p className="vb-avatar-helper-text">
                          JPG, PNG, or WEBP up to 5 MB • Crop &amp; reposition before saving
                        </p>
                      </div>
                    </div>

                    {isEditingProfile && (
                      <div className="vb-avatar-preset-row" style={{ marginTop: 10 }}>
                        {AVATAR_PRESETS.map((src) => (
                          <button
                            key={src}
                            type="button"
                            className={`vb-avatar-preset ${profileForm.profileImage === src ? 'is-selected' : ''}`}
                            onClick={() => setProfileForm((p) => ({ ...p, profileImage: src }))}
                            title="Quick avatar option"
                          >
                            <img src={src} alt="Avatar preset" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="vb-profile-grid">
                    <label>
                      Full Name
                      <input
                        type="text"
                        readOnly={!isEditingProfile}
                        value={profileForm.fullName}
                        onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                        required
                      />
                    </label>

                    <label>
                      Verified Email Address
                      <div className="vb-readonly-phone-box">
                        <Mail size={14} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {user.email || 'Not linked'}
                        </span>
                        {user.email && <span className="vb-verified-pill">Verified</span>}
                      </div>
                    </label>

                    <label>
                      Mobile Number
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={14}
                        readOnly={!isEditingProfile}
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

                  {isEditingProfile && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button type="submit" disabled={profileSaving} className="vb-auth-primary-btn" style={{ maxWidth: 200 }}>
                        {profileSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        className="vb-btn-secondary-outline"
                        onClick={() => {
                          setIsEditingProfile(false);
                          setProfileForm({
                            fullName: user.fullName || '',
                            phone: (user.phone || '').replace(/^\+91/, ''),
                            profileImage: user.profileImage || AVATAR_PRESETS[3]
                          });
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </form>
              </div>
            )}

            {/* B. MY ORDERS */}
            {activeTab === 'orders' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>My Orders</h2>
                  <p>Filter orders, inspect order details, and track live delivery progress.</p>
                </div>
                <OrdersPage embedded />
              </div>
            )}

            {/* C. MY ADDRESS BOOK */}
            {activeTab === 'addresses' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <h2>My Address Book</h2>
                    <p>Add, edit, remove, or choose your default delivery address.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vb-btn-secondary-outline"
                      style={{ height: 40, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={() => setIsLocationModalOpen(true)}
                    >
                      <MapPin size={15} /> Pick on Google Map
                    </button>
                    <button
                      type="button"
                      className="vb-auth-primary-btn"
                      style={{ width: 'auto', height: 40, padding: '0 16px' }}
                      onClick={() => {
                        if (showAddAddress && !editingAddressId) {
                          setShowAddAddress(false);
                        } else {
                          resetAddressForm();
                          setShowAddAddress(true);
                        }
                      }}
                    >
                      <Plus size={15} /> Add New Address
                    </button>
                  </div>
                </div>

                {addrStatus && (
                  <div className="vb-auth-alert vb-auth-alert--success">
                    <CheckCircle2 size={15} />
                    <span>{addrStatus}</span>
                  </div>
                )}

                {showAddAddress && (
                  <form onSubmit={handleSaveAddress} className="vb-add-address-form">
                    <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
                      {editingAddressId ? 'Edit Saved Address' : 'Add New Delivery Address'}
                    </h3>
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

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(addrForm.isDefault)}
                        onChange={(e) => setAddrForm((a) => ({ ...a, isDefault: e.target.checked }))}
                      />
                      <span>Set as my Default delivery address</span>
                    </label>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="submit" className="vb-auth-primary-btn" style={{ width: 'auto', padding: '0 20px' }}>
                        {editingAddressId ? 'Update Address' : 'Save Address'}
                      </button>
                      <button
                        type="button"
                        className="vb-btn-secondary-outline"
                        onClick={() => {
                          setShowAddAddress(false);
                          resetAddressForm();
                        }}
                      >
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
                    <p>Add your Home or Office address for faster 1-click checkout.</p>
                  </div>
                ) : (
                  <div className="vb-address-grid">
                    {addresses.map((addr) => (
                      <div key={addr.id} className="vb-address-card">
                        <div className="vb-address-card-top">
                          <span className="vb-address-label">{addr.label}</span>
                          {addr.isDefault && <span className="vb-verified-pill">Default</span>}
                          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                            <button
                              type="button"
                              className="vb-address-icon-btn"
                              onClick={() => handleEditAddressClick(addr)}
                              aria-label={`Edit ${addr.label} address`}
                              title="Edit Address"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="vb-address-del-btn"
                              onClick={() => handleDeleteAddress(addr.id)}
                              aria-label={`Remove ${addr.label} address`}
                              title="Delete Address"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                        <strong>{addr.fullName}</strong>
                        <p>{addr.formattedAddress || `${addr.addressLine1}${addr.addressLine2 ? `, ${addr.addressLine2}` : ''}`}</p>
                        <p>{addr.area ? `${addr.area}, ` : ''}{addr.city}, {addr.state} — {addr.pincode}</p>
                        {addr.phone && <span className="vb-address-phone">Mobile: {addr.phone}</span>}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                          <button
                            type="button"
                            className="vb-btn-secondary-outline"
                            style={{ height: 32, padding: '0 10px', fontSize: 12 }}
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
                            Deliver Here
                          </button>
                          {!addr.isDefault && (
                            <button
                              type="button"
                              className="vb-btn-secondary-outline"
                              style={{ height: 32, padding: '0 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => handleSetDefaultAddress(addr.id)}
                            >
                              <Star size={12} /> Set Default
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* D. WISHLIST */}
            {activeTab === 'wishlist' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>My Wishlist ({wishlistCount})</h2>
                  <p>Saved items synced with your account. Move items directly to your cart anytime.</p>
                </div>
                <WishlistPage embedded />
              </div>
            )}

            {/* D2. MY CART */}
            {activeTab === 'cart' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <h2>My Shopping Cart ({cartCount})</h2>
                    <p>Synced to your account across sessions &amp; devices.</p>
                  </div>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      className="vb-auth-primary-btn"
                      style={{ width: 'auto', height: 40, padding: '0 18px' }}
                      onClick={openProtectedCheckout}
                    >
                      Proceed to Checkout ({formatPrice(cartTotal)})
                    </button>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="vb-account-empty">
                    <ShoppingBag size={42} />
                    <h3>Your shopping cart is empty</h3>
                    <p>Explore today&apos;s top offers and add items directly to your cart.</p>
                    <button
                      type="button"
                      className="vb-auth-primary-btn"
                      style={{ maxWidth: 200, margin: '12px auto 0' }}
                      onClick={() => setActivePage('home')}
                    >
                      Explore Deals
                    </button>
                  </div>
                ) : (
                  <div className="vb-account-cart-list" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {cart.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 14,
                          padding: 12,
                          borderRadius: 12,
                          border: '1px solid var(--vb-card-border)',
                          flexWrap: 'wrap'
                        }}
                      >
                        <div
                          style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 200, flex: 1, cursor: 'pointer' }}
                          onClick={() => openProductPage(item)}
                        >
                          <img
                            src={item.imageDefault || '/images/placeholder-product.svg'}
                            alt={item.title}
                            loading="lazy"
                            style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                            onError={(e) => {
                              e.target.src = '/images/placeholder-product.svg';
                            }}
                          />
                          <div>
                            <strong style={{ fontSize: 14, display: 'block' }}>{item.title}</strong>
                            <span style={{ fontSize: 12.5, color: 'var(--vb-text-muted)' }}>
                              {formatPrice(item.price)} each
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div className="qty-box">
                            <button
                              type="button"
                              className="qty-btn-mini"
                              onClick={() => updateQuantity(item.id, -1)}
                              aria-label="Decrease quantity"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="qty-num">{item.quantity}</span>
                            <button
                              type="button"
                              className="qty-btn-mini"
                              onClick={() => updateQuantity(item.id, 1)}
                              aria-label="Increase quantity"
                            >
                              <PlusIcon size={12} />
                            </button>
                          </div>

                          <strong style={{ minWidth: 74, textAlign: 'right', fontSize: 14 }}>
                            {formatPrice(item.price * item.quantity)}
                          </strong>

                          <button
                            type="button"
                            className="vb-address-del-btn"
                            onClick={() => removeFromCart(item.id)}
                            aria-label={`Remove ${item.title} from cart`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* E. SECURITY */}
            {activeTab === 'security' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>Login &amp; Security</h2>
                  <p>Update your password, send a recovery link, or sign out securely.</p>
                </div>

                {pwdStatus && (
                  <div className={`vb-auth-alert vb-auth-alert--${pwdStatus.type === 'success' ? 'success' : 'error'}`}>
                    {pwdStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{pwdStatus.text}</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="vb-security-card">
                  <h3>Change Password</h3>
                  <div className="vb-profile-grid" style={{ marginTop: 12 }}>
                    <label style={{ gridColumn: '1 / -1' }}>
                      Current Password
                      <div className="vb-auth-input-wrap vb-auth-password-wrap">
                        <Lock size={15} className="vb-auth-input-icon" />
                        <input
                          type={showCurPwd ? 'text' : 'password'}
                          required
                          placeholder="Enter current password"
                          value={pwdForm.currentPassword}
                          onChange={(e) => setPwdForm((p) => ({ ...p, currentPassword: e.target.value }))}
                        />
                        <button
                          type="button"
                          className="vb-auth-eye-btn"
                          onClick={() => setShowCurPwd((v) => !v)}
                          aria-label={showCurPwd ? 'Hide current password' : 'Show current password'}
                        >
                          {showCurPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </label>

                    <label>
                      New Password
                      <div className="vb-auth-input-wrap vb-auth-password-wrap">
                        <Lock size={15} className="vb-auth-input-icon" />
                        <input
                          type={showNewPwd ? 'text' : 'password'}
                          required
                          placeholder="Minimum 6 characters"
                          value={pwdForm.newPassword}
                          onChange={(e) => setPwdForm((p) => ({ ...p, newPassword: e.target.value }))}
                        />
                        <button
                          type="button"
                          className="vb-auth-eye-btn"
                          onClick={() => setShowNewPwd((v) => !v)}
                          aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                        >
                          {showNewPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </label>

                    <label>
                      Confirm New Password
                      <input
                        type="password"
                        required
                        placeholder="Re-enter new password"
                        value={pwdForm.confirmPassword}
                        onChange={(e) => setPwdForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      />
                    </label>
                  </div>

                  <button type="submit" disabled={pwdSaving} className="vb-auth-primary-btn" style={{ maxWidth: 220 }}>
                    {pwdSaving ? 'Updating...' : 'Update Password'}
                  </button>
                </form>

                <div className="vb-security-actions-row">
                  <div className="vb-security-mini-box">
                    <h4>Forgot Your Password?</h4>
                    <p>Send a Supabase password recovery link to <b>{user.email}</b>.</p>
                    <button
                      type="button"
                      disabled={resetEmailSending || !user.email}
                      className="vb-btn-secondary-outline"
                      style={{ height: 38, marginTop: 8 }}
                      onClick={handleSendPasswordReset}
                    >
                      {resetEmailSending ? 'Sending...' : 'Send Password Reset Email'}
                    </button>
                  </div>

                  <div className="vb-security-mini-box">
                    <h4>Sign Out of VibeBazzar</h4>
                    <p>Revoke this session cookie and log out cleanly from this device.</p>
                    <button
                      type="button"
                      className="vb-btn-secondary-outline"
                      style={{ height: 38, marginTop: 8, color: '#dc2626', borderColor: '#fecaca' }}
                      onClick={() => logout(true)}
                    >
                      Logout Now
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* F. ACCOUNT SETTINGS */}
            {activeTab === 'settings' && (
              <div className="vb-account-panel">
                <div className="vb-account-panel-head">
                  <h2>Account Settings</h2>
                  <p>Review personal info, control communication alerts, or manage account removal.</p>
                </div>

                {prefsStatus && (
                  <div className={`vb-auth-alert vb-auth-alert--${prefsStatus.type === 'success' ? 'success' : 'error'}`}>
                    {prefsStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{prefsStatus.text}</span>
                  </div>
                )}

                <div className="vb-settings-section">
                  <h3>Personal Information Summary</h3>
                  <div className="vb-settings-summary-grid">
                    <div><span>Full Name</span><strong>{user.fullName || user.username}</strong></div>
                    <div><span>Email Address</span><strong>{user.email || '—'}</strong></div>
                    <div><span>Mobile</span><strong>{user.phone || 'Not added'}</strong></div>
                    <div><span>Account Status</span><strong style={{ color: '#16a34a' }}>Active • Verified</strong></div>
                  </div>
                </div>

                <div className="vb-settings-section" style={{ marginTop: 18 }}>
                  <h3>Communication Preferences</h3>
                  <div className="vb-pref-list">
                    <label className="vb-pref-row">
                      <div>
                        <strong>Order &amp; Delivery Updates</strong>
                        <p>Receive email/SMS alerts for dispatch, tracking &amp; delivery confirmations.</p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={prefsSaving}
                        checked={Boolean(prefs.orderUpdates)}
                        onChange={(e) => handleSavePrefs({ ...prefs, orderUpdates: e.target.checked })}
                      />
                    </label>

                    <label className="vb-pref-row">
                      <div>
                        <strong>Festive Deals &amp; Offers</strong>
                        <p>Get notified on VibeBazzar flash sales, coupons &amp; new collection drops.</p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={prefsSaving}
                        checked={Boolean(prefs.promoEmails)}
                        onChange={(e) => handleSavePrefs({ ...prefs, promoEmails: e.target.checked })}
                      />
                    </label>

                    <label className="vb-pref-row">
                      <div>
                        <strong>Wishlist Price Drop Alerts</strong>
                        <p>Instant alerts whenever an item in your wishlist drops in price.</p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={prefsSaving}
                        checked={Boolean(prefs.priceAlerts)}
                        onChange={(e) => handleSavePrefs({ ...prefs, priceAlerts: e.target.checked })}
                      />
                    </label>
                  </div>
                </div>

                <div className="vb-danger-box">
                  <div>
                    <h4>Delete Your VibeBazzar Account</h4>
                    <p>
                      Permanently remove your profile, saved addresses, cart, and wishlist from VibeBazzar. This action cannot be undone.
                    </p>
                  </div>
                  {!showDeleteConfirm ? (
                    <button
                      type="button"
                      className="vb-danger-btn"
                      onClick={() => setShowDeleteConfirm(true)}
                    >
                      Delete Account
                    </button>
                  ) : (
                    <form onSubmit={handleDeleteAccount} className="vb-danger-confirm-form">
                      {deleteError && (
                        <div className="vb-auth-alert vb-auth-alert--error">
                          <AlertCircle size={15} />
                          <span>{deleteError}</span>
                        </div>
                      )}
                      <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                        Type <code>DELETE</code> below to confirm permanent removal:
                      </label>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          placeholder="Type DELETE"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          className="vb-danger-input"
                          required
                        />
                        <button type="submit" disabled={deleteLoading} className="vb-danger-btn">
                          {deleteLoading ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          className="vb-btn-secondary-outline"
                          style={{ height: 38 }}
                          onClick={() => {
                            setShowDeleteConfirm(false);
                            setDeleteConfirmText('');
                            setDeleteError('');
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* Recently Viewed */}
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
                        <img
                          src={item.imageDefault || '/images/placeholder-product.svg'}
                          alt={item.title}
                          loading="lazy"
                          onError={(e) => {
                            e.target.src = '/images/placeholder-product.svg';
                          }}
                        />
                        <strong>{item.title}</strong>
                        <span>{formatPrice(item.price)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showCropModal && pendingPhotoSrc && (
        <ProfilePhotoCropModal
          imageSrc={pendingPhotoSrc}
          initialFileName={pendingPhotoName}
          uploading={photoUploading}
          errorMessage={photoError}
          onClose={() => {
            if (!photoUploading) {
              setShowCropModal(false);
              setPendingPhotoSrc('');
              setPhotoError('');
            }
          }}
          onConfirmUpload={handleConfirmCroppedPhoto}
        />
      )}
    </section>
  );
};
