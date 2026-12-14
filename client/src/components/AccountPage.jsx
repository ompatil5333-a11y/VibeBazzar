import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Loader2,
  Crown,
  Calendar,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  X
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

/**
 * Lightweight count-up number component that respects prefers-reduced-motion.
 */
const AnimatedNumber = ({ value }) => {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(target);
  const prevTargetRef = useRef(0);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(target);
      prevTargetRef.current = target;
      return;
    }

    const startVal = prevTargetRef.current;
    if (startVal === target) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const duration = 520;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (elapsed < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevTargetRef.current = target;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return <span>{display}</span>;
};

const evaluatePasswordStrength = (pwd) => {
  if (!pwd) return { label: '', pct: 0, tone: '' };
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 10) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) score += 1;
  if (score <= 1) return { label: 'Weak', pct: 25, tone: '#ef4444' };
  if (score === 2) return { label: 'Fair', pct: 50, tone: '#f59e0b' };
  if (score === 3) return { label: 'Good', pct: 75, tone: '#0ea5e9' };
  return { label: 'Strong', pct: 100, tone: '#10b981' };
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
  const recentRailRef = useRef(null);
  const profileSectionRef = useRef(null);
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

  // B. Real Orders State (synced directly with /api/orders)
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);

  // C. Addresses State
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

  // Luxury Action Toast
  const [luxToast, setLuxToast] = useState(null);

  const pushToast = useCallback((type, text) => {
    setLuxToast({ type, text, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!luxToast) return;
    const t = window.setTimeout(() => setLuxToast(null), 4400);
    return () => window.clearTimeout(t);
  }, [luxToast]);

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
        profileImage: user.profileImage || DEFAULT_AVATAR
      });
      setPrefs(user.preferences || DEFAULT_PREFS);
    }
  }, [user]);

  const switchTab = (nextTab) => {
    setActiveTab(nextTab);
    setAccountTab(nextTab);
  };

  const fetchOrders = useCallback(async () => {
    if (!token && !user) {
      setOrders([]);
      setOrdersLoading(false);
      return;
    }
    setOrdersLoading(true);
    try {
      const res = await fetch('/api/orders', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.data)) {
        setOrders(data.data);
      } else {
        setOrders([]);
      }
    } catch {
      setOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  }, [token, user?.id]);

  const fetchAddresses = useCallback(async () => {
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
  }, [token, user?.id]);

  useEffect(() => {
    if (user) {
      fetchAddresses();
      fetchOrders();
    }
  }, [user?.id, fetchAddresses, fetchOrders]);

  // Compute real profile completion % strictly from authenticated fields
  const completionStats = useMemo(() => {
    if (!user) return { pct: 0, hint: '' };
    const hasName = Boolean(user.fullName && user.fullName.trim().length >= 2);
    const hasEmail = Boolean(user.email);
    const hasPhoto = Boolean(user.profileImage && user.profileImage !== DEFAULT_AVATAR);
    const hasPhoneOrAddress = Boolean((user.phone && user.phone.trim().length >= 6) || addresses.length > 0);

    const score =
      (hasEmail ? 25 : 0) +
      (hasName ? 25 : 0) +
      (hasPhoto ? 25 : 0) +
      (hasPhoneOrAddress ? 25 : 0);

    let hint = 'Your concierge profile is 100% complete';
    if (!hasPhoto) hint = 'Upload a profile photo to boost completion +25%';
    else if (!hasPhoneOrAddress) hint = 'Add a mobile number or delivery address (+25%)';
    else if (!hasName) hint = 'Complete your full name (+25%)';

    return { pct: score, hint };
  }, [user, addresses.length]);

  const handleCardSpotlight = (e) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  if (!user) return null;

  const firstName = (user.fullName || user.username || 'Shopper').split(' ')[0];
  const memberSinceText = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
    : 'Active Member';
  const hasCustomAvatar = Boolean(user?.profileImage && user.profileImage !== DEFAULT_AVATAR);
  const pwdStrength = evaluatePasswordStrength(pwdForm.newPassword);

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
        pushToast('success', 'Profile details saved cleanly.');
      } else {
        setProfileStatus({ type: 'error', text: data.message || 'Could not update profile.' });
      }
    } catch {
      setProfileStatus({ type: 'error', text: 'Network error while updating profile.' });
    } finally {
      setProfileSaving(false);
    }
  };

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
        pushToast('success', 'New profile photo synced across VibeBazzar!');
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
        pushToast('success', 'Profile photo removed.');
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
        const msg = isEdit ? 'Address updated successfully.' : 'New address saved.';
        setAddrStatus(msg);
        pushToast('success', msg);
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
        pushToast('success', 'Default delivery address updated.');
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
        pushToast('success', 'Saved address removed.');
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
        const msg = data.message || 'Password updated successfully.';
        setPwdStatus({ type: 'success', text: msg });
        pushToast('success', msg);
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
      const text =
        data.message || (res.ok ? `Password reset link sent to ${user.email}.` : 'Could not send reset email.');
      setPwdStatus({ type: res.ok ? 'success' : 'error', text });
      if (res.ok) pushToast('success', `Recovery email dispatched to ${user.email}.`);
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
        pushToast('success', 'Communication preferences updated.');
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

  const scrollRecent = (dir) => {
    if (!recentRailRef.current) return;
    recentRailRef.current.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  const TABS = [
    { key: 'profile', label: 'My Profile', shortLabel: 'Profile', Icon: User, badge: null },
    { key: 'orders', label: 'My Orders', shortLabel: 'Orders', Icon: Package, badge: ordersLoading ? null : orders.length },
    { key: 'addresses', label: 'Saved Addresses', shortLabel: 'Addresses', Icon: MapPin, badge: addresses.length },
    { key: 'wishlist', label: 'My Wishlist', shortLabel: 'Wishlist', Icon: Heart, badge: wishlistCount },
    { key: 'cart', label: 'My Cart', shortLabel: 'Cart', Icon: ShoppingBag, badge: cartCount },
    { key: 'recent', label: 'Recently Viewed', shortLabel: 'Recent', Icon: Clock, badge: recentlyViewed.length },
    { key: 'security', label: 'Change Password', shortLabel: 'Security', Icon: Lock, badge: null },
    { key: 'settings', label: 'Account Settings', shortLabel: 'Settings', Icon: Settings, badge: null }
  ];

  const OVERVIEW_CARDS = [
    {
      key: 'orders',
      label: 'Total Orders',
      value: orders.length,
      loading: ordersLoading,
      sub: orders.length > 0 ? 'Track active & past parcels' : 'No orders placed yet',
      Icon: Package,
      accent: 'amber'
    },
    {
      key: 'wishlist',
      label: 'Wishlist Items',
      value: wishlistCount,
      loading: false,
      sub: wishlistCount > 0 ? 'Saved for your next drop' : 'Save favourites to watch',
      Icon: Heart,
      accent: 'rose'
    },
    {
      key: 'cart',
      label: 'Cart Items',
      value: cartCount,
      loading: false,
      sub: cartCount > 0 ? `Subtotal ${formatPrice(cartTotal)}` : 'Ready for express bag',
      Icon: ShoppingBag,
      accent: 'emerald'
    },
    {
      key: 'addresses',
      label: 'Saved Addresses',
      value: addresses.length,
      loading: addrLoading,
      sub: deliveryLocation?.pincode ? `Pin ${deliveryLocation.pincode} active` : 'Add 1-click destinations',
      Icon: MapPin,
      accent: 'violet'
    }
  ];

  const MOBILE_DOCK_TABS = ['profile', 'orders', 'wishlist', 'cart', 'addresses'];

  return (
    <section className="vb-account-hub vb-lux-hub" aria-label="My VibeBazzar Account">
      <div className="vb-container">
        {/* 2. INTERACTIVE PROFILE WELCOME HERO SECTION */}
        <header className="vb-lux-hero">
          <div className="vb-lux-hero-ambient" aria-hidden="true">
            <span className="vb-lux-orb vb-lux-orb--one" />
            <span className="vb-lux-orb vb-lux-orb--two" />
            <span className="vb-lux-grid-sheen" />
          </div>

          <div className="vb-lux-hero-main">
            <div className="vb-lux-hero-avatar-col">
              <div className="vb-lux-hero-avatar-ring">
                <img
                  key={`hero-${user.profileImage || 'default'}`}
                  src={user.profileImage || DEFAULT_AVATAR}
                  alt={user.fullName || 'Customer Avatar'}
                  className="vb-account-avatar vb-lux-hero-avatar"
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_AVATAR;
                  }}
                />
                <button
                  type="button"
                  className="vb-lux-hero-cam-btn"
                  onClick={() => {
                    switchTab('profile');
                    handleOpenFilePicker();
                  }}
                  aria-label="Update profile photo"
                  title="Upload or change photo"
                >
                  <Camera size={14} />
                </button>
              </div>
            </div>

            <div className="vb-lux-hero-identity">
              <div className="vb-lux-hero-badges">
                <span className="vb-lux-crown-pill">
                  <Crown size={12} /> VibeBazzar Privilege
                </span>
                <span className="vb-lux-verified-tag">
                  <ShieldCheck size={12} /> Verified Account
                </span>
              </div>

              <h1 className="vb-lux-hero-title">
                Welcome back, <span className="vb-lux-name-accent">{firstName}</span>
              </h1>

              <div className="vb-lux-hero-meta">
                <span>
                  <Mail size={13} /> {user.email || user.phone || 'Verified Customer'}
                </span>
                <span>
                  <Calendar size={13} /> Member since {memberSinceText}
                </span>
                {deliveryLocation?.city && (
                  <span>
                    <MapPin size={13} /> {deliveryLocation.city} {deliveryLocation.pincode || ''}
                  </span>
                )}
              </div>
            </div>

            <div className="vb-lux-hero-actions">
              <div className="vb-lux-completion-card">
                <div className="vb-lux-completion-top">
                  <span>
                    <Sparkles size={12} /> Profile Completion
                  </span>
                  <strong>{completionStats.pct}%</strong>
                </div>
                <div className="vb-lux-progress-track" role="progressbar" aria-valuenow={completionStats.pct} aria-valuemin={0} aria-valuemax={100}>
                  <div
                    className="vb-lux-progress-fill"
                    style={{ width: `${completionStats.pct}%` }}
                  />
                </div>
                <p>{completionStats.hint}</p>
              </div>

              <button
                type="button"
                className="vb-lux-hero-edit-btn"
                onClick={() => {
                  switchTab('profile');
                  setIsEditingProfile(true);
                  setProfileStatus(null);
                  profileSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <Edit3 size={15} />
                <span>Edit Profile</span>
                <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        </header>

        {/* 4. INTERACTIVE SUMMARY OVERVIEW CARDS */}
        <div className="vb-lux-kpi-grid" role="region" aria-label="Account Overview">
          {OVERVIEW_CARDS.map(({ key, label, value, loading, sub, Icon, accent }, idx) => (
            <button
              key={key}
              type="button"
              onClick={() => switchTab(key)}
              onMouseMove={handleCardSpotlight}
              style={{ '--stagger': idx }}
              className={`vb-lux-kpi-card vb-lux-kpi-card--${accent} ${activeTab === key ? 'is-focused' : ''}`}
            >
              <div className="vb-lux-kpi-top">
                <span className="vb-lux-kpi-icon">
                  <Icon size={18} />
                </span>
                <ChevronRight size={15} className="vb-lux-kpi-arrow" />
              </div>
              <div className="vb-lux-kpi-val">
                {loading ? (
                  <span className="vb-lux-shimmer" style={{ width: '48px', height: '30px', borderRadius: '8px' }} />
                ) : (
                  <AnimatedNumber value={value} />
                )}
              </div>
              <strong className="vb-lux-kpi-label">{label}</strong>
              <span className="vb-lux-kpi-sub">{sub}</span>
            </button>
          ))}
        </div>

        {/* MAIN LUXURY DASHBOARD SHELL */}
        <div className="vb-account-shell" ref={profileSectionRef}>
          {/* 3. PREMIUM ANIMATED SIDEBAR */}
          <aside className="vb-account-sidebar vb-lux-sidebar">
            <div className="vb-account-user-banner">
              <img
                key={`sidebar-${user.profileImage || 'default'}`}
                src={user.profileImage || DEFAULT_AVATAR}
                alt={user.fullName || 'Customer Avatar'}
                className="vb-account-avatar"
                onError={(e) => {
                  e.target.src = DEFAULT_AVATAR;
                }}
              />
              <div>
                <span className="vb-account-greeting">Signed in as</span>
                <strong className="vb-account-name">{user.fullName || user.username}</strong>
                {(user.email || user.phone) && (
                  <span className="vb-account-verified-phone">
                    <ShieldCheck size={12} /> {user.email || user.phone}
                  </span>
                )}
              </div>
            </div>

            <nav className="vb-account-nav" aria-label="Account sections">
              {TABS.map(({ key, label, Icon, badge }) => (
                <button
                  key={key}
                  type="button"
                  className={`vb-account-nav-item ${activeTab === key ? 'is-active' : ''}`}
                  onClick={() => switchTab(key)}
                >
                  <span className="vb-nav-icon-wrap">
                    <Icon size={16} />
                  </span>
                  <span className="vb-nav-label-txt">{label}</span>
                  {badge !== null && (
                    <span className="vb-nav-count-badge">{badge}</span>
                  )}
                </button>
              ))}
              <button
                type="button"
                className="vb-account-nav-item vb-account-logout-btn"
                onClick={() => logout(true)}
              >
                <span className="vb-nav-icon-wrap">
                  <LogOut size={16} />
                </span>
                <span className="vb-nav-label-txt">Logout</span>
              </button>
            </nav>
          </aside>

          {/* MAIN CONTENT STAGE */}
          <div className="vb-account-content">
            {/* A. PREMIUM MY PROFILE */}
            {activeTab === 'profile' && (
              <div key="panel-profile" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-lux-kicker">PERSONAL IDENTITY</span>
                    <h2>Profile Information</h2>
                    <p>Manage your personal avatar, verified email, and courier contact details.</p>
                  </div>
                  {!isEditingProfile && (
                    <button
                      type="button"
                      className="vb-btn-secondary-outline vb-lux-outline-btn"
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
                  <div className="vb-profile-avatar-picker vb-lux-avatar-showcase">
                    <span>Profile Avatar</span>
                    <div className="vb-avatar-upload-bar">
                      <div className="vb-avatar-live-ring">
                        <img
                          key={`profile-${user.profileImage || 'default'}`}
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
                          JPG, PNG, or WEBP up to 5 MB • Interactive circular crop &amp; reposition
                        </p>
                      </div>
                    </div>

                    {isEditingProfile && (
                      <div className="vb-avatar-preset-row" style={{ marginTop: 12 }}>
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

                  <div className="vb-profile-grid vb-lux-form-grid">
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
                            profileImage: user.profileImage || DEFAULT_AVATAR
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
              <div key="panel-orders" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head">
                  <span className="vb-lux-kicker">ORDER CONCIERGE</span>
                  <h2>My Orders</h2>
                  <p>Filter orders, inspect order details, and track live delivery progress.</p>
                </div>
                <OrdersPage embedded prefetchedOrders={orders} prefetchedLoading={ordersLoading} />
              </div>
            )}

            {/* C. SAVED ADDRESSES */}
            {activeTab === 'addresses' && (
              <div key="panel-addresses" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-lux-kicker">EXPRESS DESTINATIONS</span>
                    <h2>My Address Book</h2>
                    <p>Add, edit, remove, or choose your default delivery address.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vb-btn-secondary-outline vb-lux-outline-btn"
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
                  <div className="vb-address-grid">
                    {[0, 1].map((i) => (
                      <div key={i} className="vb-lux-skeleton-card">
                        <span className="vb-lux-shimmer" style={{ width: '75px', height: '20px' }} />
                        <span className="vb-lux-shimmer" style={{ width: '60%', height: '16px' }} />
                        <span className="vb-lux-shimmer" style={{ width: '90%', height: '14px' }} />
                        <span className="vb-lux-shimmer" style={{ width: '45%', height: '28px' }} />
                      </div>
                    ))}
                  </div>
                ) : addresses.length === 0 ? (
                  <div className="vb-account-empty">
                    <MapPin size={38} />
                    <h3>No saved addresses yet</h3>
                    <p>Add your Home or Office address for faster 1-click checkout.</p>
                  </div>
                ) : (
                  <div className="vb-address-grid">
                    {addresses.map((addr) => (
                      <div key={addr.id} className={`vb-address-card vb-lux-addr-card ${addr.isDefault ? 'is-default-addr' : ''}`}>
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
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                          <button
                            type="button"
                            className="vb-btn-secondary-outline"
                            style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                            onClick={() => {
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
                              });
                              pushToast('success', `Delivering to ${addr.city} ${addr.pincode}`);
                            }}
                          >
                            Deliver Here
                          </button>
                          {!addr.isDefault && (
                            <button
                              type="button"
                              className="vb-btn-secondary-outline"
                              style={{ height: 32, padding: '0 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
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

            {/* D. WISHLIST GALLERY */}
            {activeTab === 'wishlist' && (
              <div key="panel-wishlist" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head">
                  <span className="vb-lux-kicker">CURATED GALLERY</span>
                  <h2>My Wishlist ({wishlistCount})</h2>
                  <p>Saved items synced with your account. Move items directly to your cart anytime.</p>
                </div>
                <WishlistPage embedded />
              </div>
            )}

            {/* E. MY CART SUMMARY */}
            {activeTab === 'cart' && (
              <div key="panel-cart" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-lux-kicker">EXPRESS BAG</span>
                    <h2>My Shopping Cart ({cartCount})</h2>
                    <p>Synced seamlessly across devices for instant checkout.</p>
                  </div>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      className="vb-auth-primary-btn"
                      style={{ width: 'auto', height: 42, padding: '0 18px' }}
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
                  <div className="vb-lux-cart-stack">
                    {cart.map((item) => (
                      <div key={item.id} className="vb-lux-cart-item">
                        <div
                          className="vb-lux-cart-item-info"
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
                          <div>
                            <strong>{item.title}</strong>
                            <span>{formatPrice(item.price)} each</span>
                          </div>
                        </div>

                        <div className="vb-lux-cart-item-actions">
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

                          <strong className="vb-lux-cart-line-price">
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

            {/* F. RECENTLY VIEWED CAROUSEL */}
            {activeTab === 'recent' && (
              <div key="panel-recent" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-lux-kicker">BROWSING TRAIL</span>
                    <h2>Recently Viewed</h2>
                    <p>Quickly revisit pieces you recently explored on VibeBazzar.</p>
                  </div>
                  {recentlyViewed.length > 0 && (
                    <div className="vb-lux-carousel-nav">
                      <button
                        type="button"
                        className="vb-lux-circle-nav"
                        onClick={() => scrollRecent(-1)}
                        aria-label="Scroll recently viewed left"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <button
                        type="button"
                        className="vb-lux-circle-nav"
                        onClick={() => scrollRecent(1)}
                        aria-label="Scroll recently viewed right"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}
                </div>
                {recentlyViewed.length === 0 ? (
                  <div className="vb-account-empty">
                    <Clock size={38} />
                    <h3>No recently viewed items</h3>
                    <p>Browse our catalog and items you inspect will appear here.</p>
                  </div>
                ) : (
                  <div className="vb-lux-recent-carousel" ref={recentRailRef}>
                    {recentlyViewed.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="vb-recent-mini-card vb-lux-recent-card"
                        onClick={() => openProductPage(item)}
                      >
                        <div className="vb-lux-recent-img-wrap">
                          <img
                            src={item.imageDefault || '/images/placeholder-product.svg'}
                            alt={item.title}
                            loading="lazy"
                            onError={(e) => {
                              e.target.src = '/images/placeholder-product.svg';
                            }}
                          />
                        </div>
                        <strong>{item.title}</strong>
                        <span>{formatPrice(item.price)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* G. LOGIN & SECURITY */}
            {activeTab === 'security' && (
              <div key="panel-security" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head">
                  <span className="vb-lux-kicker">SECURITY VAULT</span>
                  <h2>Login &amp; Security</h2>
                  <p>Update your password, send a recovery link, or sign out securely.</p>
                </div>

                {pwdStatus && (
                  <div className={`vb-auth-alert vb-auth-alert--${pwdStatus.type === 'success' ? 'success' : 'error'}`}>
                    {pwdStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                    <span>{pwdStatus.text}</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="vb-security-card vb-lux-security-card">
                  <div className="vb-lux-sec-head">
                    <span className="vb-lux-sec-icon"><Lock size={16} /></span>
                    <div>
                      <h3>Change Password</h3>
                      <p>Choose a strong password to protect your account and payment methods.</p>
                    </div>
                  </div>
                  <div className="vb-profile-grid" style={{ marginTop: 14 }}>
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
                      {pwdStrength.pct > 0 && (
                        <div className="vb-lux-pwd-meter">
                          <div className="vb-lux-pwd-bar">
                            <span style={{ width: `${pwdStrength.pct}%`, background: pwdStrength.tone }} />
                          </div>
                          <small style={{ color: pwdStrength.tone }}>{pwdStrength.label}</small>
                        </div>
                      )}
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
                  <div className="vb-security-mini-box vb-lux-mini-card">
                    <h4>Forgot Your Password?</h4>
                    <p>Send a Supabase password recovery link to <b>{user.email}</b>.</p>
                    <button
                      type="button"
                      disabled={resetEmailSending || !user.email}
                      className="vb-btn-secondary-outline"
                      style={{ height: 38, marginTop: 10 }}
                      onClick={handleSendPasswordReset}
                    >
                      {resetEmailSending ? 'Sending...' : 'Send Password Reset Email'}
                    </button>
                  </div>

                  <div className="vb-security-mini-box vb-lux-mini-card">
                    <h4>Sign Out of VibeBazzar</h4>
                    <p>Revoke this session cookie and log out cleanly from this device.</p>
                    <button
                      type="button"
                      className="vb-btn-secondary-outline"
                      style={{ height: 38, marginTop: 10, color: '#dc2626', borderColor: '#fecaca' }}
                      onClick={() => logout(true)}
                    >
                      Logout Now
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* H. ACCOUNT SETTINGS */}
            {activeTab === 'settings' && (
              <div key="panel-settings" className="vb-account-panel vb-panel-stage-enter">
                <div className="vb-account-panel-head">
                  <span className="vb-lux-kicker">PREFERENCES &amp; PRIVACY</span>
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
                    <label className="vb-pref-row vb-lux-pref-row">
                      <div>
                        <strong>Order &amp; Delivery Updates</strong>
                        <p>Receive email/SMS alerts for dispatch, tracking &amp; delivery confirmations.</p>
                      </div>
                      <span className="vb-lux-switch">
                        <input
                          type="checkbox"
                          disabled={prefsSaving}
                          checked={Boolean(prefs.orderUpdates)}
                          onChange={(e) => handleSavePrefs({ ...prefs, orderUpdates: e.target.checked })}
                        />
                        <span className="vb-lux-switch-track" aria-hidden="true">
                          <span className="vb-lux-switch-thumb" />
                        </span>
                      </span>
                    </label>

                    <label className="vb-pref-row vb-lux-pref-row">
                      <div>
                        <strong>Festive Deals &amp; Offers</strong>
                        <p>Get notified on VibeBazzar flash sales, coupons &amp; new collection drops.</p>
                      </div>
                      <span className="vb-lux-switch">
                        <input
                          type="checkbox"
                          disabled={prefsSaving}
                          checked={Boolean(prefs.promoEmails)}
                          onChange={(e) => handleSavePrefs({ ...prefs, promoEmails: e.target.checked })}
                        />
                        <span className="vb-lux-switch-track" aria-hidden="true">
                          <span className="vb-lux-switch-thumb" />
                        </span>
                      </span>
                    </label>

                    <label className="vb-pref-row vb-lux-pref-row">
                      <div>
                        <strong>Wishlist Price Drop Alerts</strong>
                        <p>Instant alerts whenever an item in your wishlist drops in price.</p>
                      </div>
                      <span className="vb-lux-switch">
                        <input
                          type="checkbox"
                          disabled={prefsSaving}
                          checked={Boolean(prefs.priceAlerts)}
                          onChange={(e) => handleSavePrefs({ ...prefs, priceAlerts: e.target.checked })}
                        />
                        <span className="vb-lux-switch-track" aria-hidden="true">
                          <span className="vb-lux-switch-thumb" />
                        </span>
                      </span>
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
          </div>
        </div>
      </div>

      {/* MOBILE APP-STYLE BOTTOM DOCK */}
      <nav className="vb-mobile-account-dock" aria-label="Quick Account Navigation">
        {TABS.filter((t) => MOBILE_DOCK_TABS.includes(t.key)).map(({ key, shortLabel, Icon, badge }) => (
          <button
            key={`dock-${key}`}
            type="button"
            className={`vb-mobile-dock-item ${activeTab === key ? 'is-active' : ''}`}
            onClick={() => switchTab(key)}
          >
            <span className="vb-mobile-dock-icon">
              <Icon size={18} />
              {badge > 0 && <i className="vb-mobile-dock-badge">{badge > 99 ? '99+' : badge}</i>}
            </span>
            <span>{shortLabel}</span>
          </button>
        ))}
      </nav>

      {/* FLOATING LUXURY ACTION TOAST */}
      {luxToast && (
        <div
          key={luxToast.id}
          role="status"
          className={`vb-lux-toast vb-lux-toast--${luxToast.type}`}
        >
          <CheckCircle2 size={16} />
          <span>{luxToast.text}</span>
          <button type="button" onClick={() => setLuxToast(null)} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      )}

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
