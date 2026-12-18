import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { OrdersPage } from './OrdersPage';
import { WishlistPage } from './WishlistPage';
import { SupportPage } from './SupportPage';
import { ProfilePhotoCropModal } from './ProfilePhotoCropModal';
import { ReLovedAccountSection } from './reloved/ReLovedAccountSection';
import {
  OrderAnalyticsSection,
  ShoppingAssistantCard,
  SmartShoppingInsights
} from './AccountAnalyticsSection';
import {
  LayoutDashboard,
  User,
  Package,
  Truck,
  Heart,
  ShoppingBag,
  MapPin,
  TicketPercent,
  Clock,
  Bell,
  HelpCircle,
  Settings,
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
  Eye,
  EyeOff,
  Plus as PlusIcon,
  Minus,
  Camera,
  Loader2,
  Calendar,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Search,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Coins,
  BadgePercent,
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
 * Lightweight animated counter respecting prefers-reduced-motion.
 */
const AnimatedNumber = ({ value, prefix = '', suffix = '' }) => {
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

  return (
    <span>
      {prefix}
      {display.toLocaleString('en-IN')}
      {suffix}
    </span>
  );
};

const evaluatePasswordStrength = (pwd) => {
  if (!pwd) return { label: '', pct: 0, tone: '' };
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 10) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) score += 1;
  if (score <= 1) return { label: 'Weak', pct: 25, tone: '#ef4444' };
  if (score === 2) return { label: 'Fair', pct: 50, tone: '#3b82f6' };
  if (score === 3) return { label: 'Good', pct: 75, tone: '#8b5cf6' };
  return { label: 'Strong', pct: 100, tone: '#10b981' };
};

const getGreetingPrefix = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
};

export const AccountPage = ({ initialTab = 'overview', products = [], loadingProducts = false }) => {
  const {
    user,
    token,
    updateCurrentUser,
    logout,
    recentlyViewed,
    openProductPage,
    openCategoryPage,
    openSearchPage,
    formatPrice,
    wishlist,
    wishlistCount,
    cart,
    cartCount,
    cartTotal,
    addToCart,
    updateQuantity,
    removeFromCart,
    openProtectedCheckout,
    setActivePage,
    deliveryLocation,
    setDeliveryLocation,
    setIsLocationModalOpen,
    accountTab,
    setAccountTab,
    theme,
    toggleTheme
  } = useShop();

  const resolvedInitialTab = initialTab && initialTab !== 'overview' ? initialTab : (accountTab || 'overview');
  const [activeTab, setActiveTab] = useState(resolvedInitialTab);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [topSearchInput, setTopSearchInput] = useState('');
  const [avatarDropdownOpen, setAvatarDropdownOpen] = useState(false);
  const [readNotifications, setReadNotifications] = useState(false);

  // Fallback products fetch if parent did not pass catalog yet
  const [localProducts, setLocalProducts] = useState(products);
  useEffect(() => {
    if (Array.isArray(products) && products.length > 0) {
      setLocalProducts(products);
      return;
    }
    let mounted = true;
    fetch('/api/products?limit=60')
      .then((r) => r.json())
      .then((d) => {
        if (mounted && d?.success && Array.isArray(d.data)) {
          setLocalProducts(d.data);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [products]);

  // A. Profile State
  const photoInputRef = useRef(null);
  const recentRailRef = useRef(null);
  const dropdownRef = useRef(null);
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

  // B. Real Orders State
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

  // E. Security State
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showCurPwd, setShowCurPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdStatus, setPwdStatus] = useState(null);
  const [resetEmailSending, setResetEmailSending] = useState(false);

  // F. Settings State
  const [prefs, setPrefs] = useState(user?.preferences || DEFAULT_PREFS);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsStatus, setPrefsStatus] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Action Toast
  const [dashToast, setDashToast] = useState(null);

  const pushToast = useCallback((type, text) => {
    setDashToast({ type, text, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!dashToast) return;
    const t = window.setTimeout(() => setDashToast(null), 4400);
    return () => window.clearTimeout(t);
  }, [dashToast]);

  useEffect(() => {
    const onOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setAvatarDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (initialTab && initialTab !== 'overview') {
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
    setAvatarDropdownOpen(false);
    if (nextTab === 'notifications') {
      setReadNotifications(true);
    }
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
      // Ignore transient error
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

  // Real calculated Profile Completion %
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

    let hint = 'Account 100% Complete';
    if (!hasPhoto) hint = 'Upload a profile photo (+25%)';
    else if (!hasPhoneOrAddress) hint = 'Add mobile or address (+25%)';
    else if (!hasName) hint = 'Complete full name (+25%)';

    return { pct: score, hint };
  }, [user, addresses.length]);

  // Real calculated Total Savings & Rewards Points
  const realStats = useMemo(() => {
    let mrpSavings = 0;
    for (const item of cart) {
      const orig = Number(item.originalPrice || item.mrp || 0);
      const sell = Number(item.price || 0);
      if (orig > sell) {
        mrpSavings += (orig - sell) * (Number(item.quantity) || 1);
      }
    }
    for (const item of wishlist) {
      const orig = Number(item.originalPrice || item.mrp || 0);
      const sell = Number(item.price || 0);
      if (orig > sell && !cart.some((c) => c.id === item.id)) {
        mrpSavings += orig - sell;
      }
    }

    const totalSpent = orders.reduce(
      (sum, o) => sum + Number(o.totalAmount ?? o.total_amount ?? 0),
      0
    );
    const orderPoints = Math.floor(totalSpent / 100) * 10;
    const completionBonus = completionStats.pct === 100 ? 50 : 0;
    const rewardPoints = orderPoints + completionBonus;

    return {
      mrpSavings: Math.round(mrpSavings),
      totalSpent,
      rewardPoints,
      orderPoints,
      completionBonus
    };
  }, [cart, wishlist, orders, completionStats.pct]);

  // Real computed notifications list
  const notificationsFeed = useMemo(() => {
    const items = [];
    for (const ord of orders.slice(0, 4)) {
      const st = String(ord.orderStatus || ord.order_status || 'pending');
      items.push({
        id: `ord-${ord.id}`,
        title: `Order #${ord.id} is ${st}`,
        desc: `Total ${formatPrice(ord.totalAmount ?? ord.total_amount ?? 0)} • ${ord.shippingAddress || ord.shipping_address || 'Delivery queued'}`,
        time: new Date(ord.createdAt || ord.created_at || Date.now()).toLocaleDateString('en-IN'),
        tone: st.toLowerCase() === 'delivered' ? 'emerald' : 'blue',
        action: () => switchTab('track')
      });
    }
    for (const w of wishlist.filter((p) => Number(p.discountPercent || 0) >= 10).slice(0, 3)) {
      items.push({
        id: `wish-${w.id}`,
        title: `Price Drop Alert: ${w.title}`,
        desc: `Now ${formatPrice(w.price)} (${w.discountPercent}% OFF) in your wishlist.`,
        time: 'Live Price',
        tone: 'violet',
        action: () => openProductPage(w)
      });
    }
    items.push({
      id: 'sec-verified',
      title: 'Supabase Account Verified',
      desc: `Signed in securely as ${user?.email || user?.username || 'Customer'}.`,
      time: 'Security',
      tone: 'emerald',
      action: () => switchTab('profile')
    });
    return items;
  }, [orders, wishlist, user, formatPrice]);

  const unreadCount = readNotifications ? 0 : notificationsFeed.length;

  const dealHighlights = useMemo(() => {
    return [...localProducts]
      .filter((p) => Number(p.originalPrice || 0) > Number(p.price || 0) && p.stock !== 0)
      .sort((a, b) => Number(b.discountPercent || 0) - Number(a.discountPercent || 0))
      .slice(0, 6);
  }, [localProducts]);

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

  const handleDashSearchSubmit = (e) => {
    e.preventDefault();
    if (!topSearchInput.trim()) return;
    openSearchPage(topSearchInput.trim());
  };

  const scrollRecent = (dir) => {
    if (!recentRailRef.current) return;
    recentRailRef.current.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  const SIDEBAR_GROUPS = [
    {
      title: 'MAIN',
      items: [
        { key: 'overview', label: 'Overview', Icon: LayoutDashboard, badge: null },
        { key: 'profile', label: 'My Profile', Icon: User, badge: null },
        { key: 'orders', label: 'My Orders', Icon: Package, badge: ordersLoading ? null : orders.length },
        { key: 'track', label: 'Track Orders', Icon: Truck, badge: null }
      ]
    },
    {
      title: 'SHOPPING',
      items: [
        { key: 'wishlist', label: 'My Wishlist', Icon: Heart, badge: wishlistCount },
        { key: 'cart', label: 'My Cart', Icon: ShoppingBag, badge: cartCount },
        { key: 'addresses', label: 'Saved Addresses', Icon: MapPin, badge: addresses.length },
        { key: 'coupons', label: 'My Coupons & Rewards', Icon: TicketPercent, badge: null },
        { key: 'recent', label: 'Recently Viewed', Icon: Clock, badge: recentlyViewed.length },
        { key: 'reloved', label: 'ReLoved Activity', Icon: Sparkles, badge: null }
      ]
    },
    {
      title: 'PREFERENCES',
      items: [
        { key: 'notifications', label: 'Notifications', Icon: Bell, badge: unreadCount || null },
        { key: 'support', label: 'Help & Support', Icon: HelpCircle, badge: null },
        { key: 'settings', label: 'Account Settings', Icon: Settings, badge: null }
      ]
    }
  ];

  const ALL_TABS = SIDEBAR_GROUPS.flatMap((g) => g.items);
  const currentTabMeta =
    ALL_TABS.find((t) => t.key === activeTab) ||
    (activeTab === 'security' ? { key: 'settings', label: 'Account Settings' } : ALL_TABS[0]);

  const KPI_CARDS = [
    {
      key: 'orders',
      label: 'Total Orders',
      value: orders.length,
      loading: ordersLoading,
      sub: orders.length > 0 ? 'Live synced parcels' : 'No purchases yet',
      Icon: Package,
      tone: 'blue'
    },
    {
      key: 'wishlist',
      label: 'Wishlist Items',
      value: wishlistCount,
      loading: false,
      sub: wishlistCount > 0 ? 'Saved for your next drop' : 'Save items to monitor prices',
      Icon: Heart,
      tone: 'violet'
    },
    {
      key: 'cart',
      label: 'Cart Items',
      value: cartCount,
      loading: false,
      sub: cartCount > 0 ? `Subtotal ${formatPrice(cartTotal)}` : 'Ready for express checkout',
      Icon: ShoppingBag,
      tone: 'emerald'
    },
    {
      key: 'addresses',
      label: 'Saved Addresses',
      value: addresses.length,
      loading: addrLoading,
      sub: deliveryLocation?.pincode ? `PIN ${deliveryLocation.pincode} active` : 'Add 1-click destinations',
      Icon: MapPin,
      tone: 'indigo'
    },
    {
      key: 'coupons',
      label: 'Total Savings',
      value: realStats.mrpSavings,
      prefix: '₹',
      loading: false,
      sub: realStats.mrpSavings > 0 ? 'Active cart & wishlist MRP drops' : 'Explore deals for savings',
      Icon: BadgePercent,
      tone: 'emerald'
    },
    {
      key: 'coupons',
      label: 'VibeBazzar Rewards Points',
      value: realStats.rewardPoints,
      loading: ordersLoading,
      sub: `${realStats.orderPoints} order pts + ${realStats.completionBonus} profile pts`,
      Icon: Coins,
      tone: 'blue'
    }
  ];

  const MOBILE_DOCK_TABS = [
    { key: 'overview', label: 'Overview', Icon: LayoutDashboard, badge: 0 },
    { key: 'orders', label: 'Orders', Icon: Package, badge: orders.length },
    { key: 'wishlist', label: 'Wishlist', Icon: Heart, badge: wishlistCount },
    { key: 'cart', label: 'Cart', Icon: ShoppingBag, badge: cartCount },
    { key: 'profile', label: 'Profile', Icon: User, badge: 0 }
  ];

  const greetingLabel = `${getGreetingPrefix()}, ${firstName}!`;

  return (
    <section
      className="vb-account-hub vb-vd-hub"
      aria-label="My VibeBazzar Account Dashboard"
    >
      <div className={`vb-vd-shell ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
        {/* 2. LEFT FIXED / COLLAPSIBLE SAAS SIDEBAR */}
        <aside className="vb-account-sidebar vb-vd-sidebar">
          <div className="vb-vd-sidebar-head">
            <button
              type="button"
              className="vb-vd-brand-btn"
              onClick={() => switchTab('overview')}
              title="VibeBazzar Account"
            >
              <img src={DEFAULT_AVATAR} alt="VibeBazzar" className="vb-vd-brand-logo" />
              {!sidebarCollapsed && (
                <span className="vb-vd-brand-name">
                  Vibe<span>Bazzar</span>
                </span>
              )}
            </button>

            <button
              type="button"
              className="vb-vd-collapse-btn"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          </div>

          <nav className="vb-account-nav vb-vd-nav" aria-label="Account sections">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.title} className="vb-vd-nav-group">
                {!sidebarCollapsed && <span className="vb-vd-nav-group-title">{group.title}</span>}
                {group.items.map(({ key, label, Icon, badge }) => {
                  const isAct = activeTab === key || (activeTab === 'security' && key === 'settings');
                  return (
                    <button
                      key={key}
                      type="button"
                      title={label}
                      className={`vb-account-nav-item vb-vd-nav-item ${isAct ? 'is-active' : ''}`}
                      onClick={() => switchTab(key)}
                    >
                      <span className="vb-vd-nav-icon">
                        <Icon size={17} />
                      </span>
                      {!sidebarCollapsed && (
                        <>
                          <span className="vb-vd-nav-text">{label}</span>
                          {badge !== null && badge !== undefined && (
                            <span className="vb-vd-nav-badge">{badge}</span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}

            <button
              type="button"
              title="Logout"
              className="vb-account-nav-item vb-vd-nav-item vb-account-logout-btn vb-vd-logout"
              onClick={() => logout(true)}
            >
              <span className="vb-vd-nav-icon">
                <LogOut size={17} />
              </span>
              {!sidebarCollapsed && <span className="vb-vd-nav-text">Logout</span>}
            </button>
          </nav>

          {/* Bottom User Mini-Card */}
          <div className="vb-vd-sidebar-footer">
            <img
              key={`sb-${user.profileImage || 'default'}`}
              src={user.profileImage || DEFAULT_AVATAR}
              alt={user.fullName || 'User'}
              className="vb-account-avatar vb-vd-mini-avatar"
              onError={(e) => {
                e.currentTarget.src = DEFAULT_AVATAR;
              }}
            />
            {!sidebarCollapsed && (
              <div className="vb-vd-mini-info">
                <strong>{user.fullName || user.username}</strong>
                <span>
                  <ShieldCheck size={11} /> Verified Member
                </span>
              </div>
            )}
          </div>
        </aside>

        {/* MAIN CONTENT WORKSPACE */}
        <div className="vb-vd-main">
          {/* 3. DASHBOARD TOP NAVIGATION BAR */}
          <header className="vb-vd-topbar">
            <div className="vb-vd-topbar-left">
              <nav className="vb-vd-breadcrumb" aria-label="Breadcrumb">
                <button type="button" onClick={() => setActivePage('home')}>Storefront</button>
                <span>/</span>
                <button type="button" onClick={() => switchTab('overview')}>My Account</button>
                <span>/</span>
                <span className="is-current">{currentTabMeta?.label}</span>
              </nav>
              <h2 className="vb-vd-greeting">{greetingLabel}</h2>
            </div>

            <div className="vb-vd-topbar-actions">
              <form onSubmit={handleDashSearchSubmit} className="vb-vd-search-box">
                <Search size={15} />
                <input
                  type="text"
                  value={topSearchInput}
                  onChange={(e) => setTopSearchInput(e.target.value)}
                  placeholder="Search VibeBazzar catalog..."
                  aria-label="Global catalog search"
                />
              </form>

              <button
                type="button"
                className="vb-vd-top-icon-btn"
                onClick={() => switchTab('notifications')}
                aria-label={`Notifications (${unreadCount} unread)`}
                title="Notifications"
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span className="vb-vd-bell-dot">{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </button>

              <button
                type="button"
                className="vb-vd-top-icon-btn"
                onClick={() => switchTab('support')}
                aria-label="Help & Support"
                title="Help & Support"
              >
                <HelpCircle size={17} />
              </button>

              <button
                type="button"
                className="vb-vd-top-icon-btn"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title="Switch Light / Dark theme"
              >
                {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>

              <div className="vb-vd-avatar-menu" ref={dropdownRef}>
                <button
                  type="button"
                  className="vb-vd-avatar-trigger"
                  onClick={() => setAvatarDropdownOpen((o) => !o)}
                  aria-expanded={avatarDropdownOpen}
                >
                  <img
                    key={`top-${user.profileImage || 'default'}`}
                    src={user.profileImage || DEFAULT_AVATAR}
                    alt={user.fullName || 'Avatar'}
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_AVATAR;
                    }}
                  />
                  <ChevronDown size={14} />
                </button>

                {avatarDropdownOpen && (
                  <div className="vb-vd-dropdown">
                    <div className="vb-vd-dropdown-head">
                      <strong>{user.fullName || user.username}</strong>
                      <span>{user.email || user.phone}</span>
                    </div>
                    <button type="button" onClick={() => switchTab('overview')}>
                      <LayoutDashboard size={14} /> Overview
                    </button>
                    <button type="button" onClick={() => switchTab('profile')}>
                      <User size={14} /> My Profile
                    </button>
                    <button type="button" onClick={() => switchTab('orders')}>
                      <Package size={14} /> My Orders
                    </button>
                    <button type="button" onClick={() => switchTab('settings')}>
                      <Settings size={14} /> Account Settings
                    </button>
                    <button
                      type="button"
                      className="is-danger"
                      onClick={() => logout(true)}
                    >
                      <LogOut size={14} /> Logout
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* MOBILE HORIZONTAL QUICK PILLS (visible <= 900px) */}
          <div className="vb-vd-mobile-pills" role="tablist" aria-label="Account sections">
            {ALL_TABS.map(({ key, label, Icon }) => (
              <button
                key={`mob-${key}`}
                type="button"
                className={`vb-vd-mob-pill ${activeTab === key ? 'is-active' : ''}`}
                onClick={() => switchTab(key)}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* CONTENT STAGE */}
          <div className="vb-vd-stage">
            {/* =====================================================
                OVERVIEW DASHBOARD
               ===================================================== */}
            {activeTab === 'overview' && (
              <div key="tab-overview" className="vb-vd-stage-anim">
                {/* 4. PREMIUM WELCOME SECTION (Navy / Blue Gradient — Zero Orange) */}
                <section className="vb-vd-welcome" aria-label="Customer Welcome Overview">
                  <div className="vb-vd-welcome-particles" aria-hidden="true">
                    <span className="vb-vd-orb vb-vd-orb--1" />
                    <span className="vb-vd-orb vb-vd-orb--2" />
                    <span className="vb-vd-orb vb-vd-orb--3" />
                  </div>

                  <div className="vb-vd-welcome-inner">
                    <div className="vb-vd-welcome-left">
                      <div className="vb-vd-welcome-avatar-ring">
                        <img
                          key={`hero-${user.profileImage || 'default'}`}
                          src={user.profileImage || DEFAULT_AVATAR}
                          alt={user.fullName || 'Customer Avatar'}
                          className="vb-vd-welcome-avatar"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                        />
                        <button
                          type="button"
                          className="vb-vd-cam-badge"
                          onClick={() => {
                            switchTab('profile');
                            handleOpenFilePicker();
                          }}
                          aria-label="Update profile photo"
                          title="Change photo"
                        >
                          <Camera size={14} />
                        </button>
                      </div>

                      <div className="vb-vd-welcome-copy">
                        <span className="vb-vd-verified-chip">
                          <ShieldCheck size={12} /> Verified Account
                        </span>
                        <h1 className="vb-vd-welcome-title">
                          Welcome back, <span>{user.fullName || firstName}</span>
                        </h1>
                        <div className="vb-vd-welcome-meta">
                          <span><Mail size={13} /> {user.email || user.phone || 'Verified Customer'}</span>
                          <span><Calendar size={13} /> Member since {memberSinceText}</span>
                          {deliveryLocation?.city && (
                            <span><MapPin size={13} /> {deliveryLocation.city} {deliveryLocation.pincode || ''}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="vb-vd-welcome-right">
                      <div className="vb-vd-completion-box">
                        <div className="vb-vd-completion-head">
                          <span><Sparkles size={12} /> Profile Completion</span>
                          <strong>{completionStats.pct}%</strong>
                        </div>
                        <div
                          className="vb-vd-completion-track"
                          role="progressbar"
                          aria-valuenow={completionStats.pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="vb-vd-completion-fill"
                            style={{ width: `${completionStats.pct}%` }}
                          />
                        </div>
                        <small>{completionStats.hint}</small>
                      </div>

                      <button
                        type="button"
                        className="vb-vd-welcome-edit-btn"
                        onClick={() => {
                          switchTab('profile');
                          setIsEditingProfile(true);
                          setProfileStatus(null);
                        }}
                      >
                        <Edit3 size={14} /> Edit Profile
                      </button>
                    </div>
                  </div>
                </section>

                {/* 5. SIX INTERACTIVE E-COMMERCE ANALYTICS CARDS */}
                <section className="vb-vd-kpi-grid" aria-label="E-Commerce Analytics Summary">
                  {KPI_CARDS.map(({ key, label, value, prefix, loading, sub, Icon, tone }, idx) => (
                    <button
                      key={`${label}-${idx}`}
                      type="button"
                      onClick={() => switchTab(key)}
                      style={{ '--stagger': idx }}
                      className={`vb-vd-kpi-card vb-vd-kpi-card--${tone}`}
                    >
                      <div className="vb-vd-kpi-head">
                        <span className="vb-vd-kpi-icon">
                          <Icon size={18} />
                        </span>
                        <ChevronRight size={15} className="vb-vd-kpi-arrow" />
                      </div>
                      <div className="vb-vd-kpi-num">
                        {loading ? (
                          <span className="vb-vd-shimmer" style={{ width: '56px', height: '28px', borderRadius: '8px' }} />
                        ) : (
                          <AnimatedNumber value={value} prefix={prefix || ''} />
                        )}
                      </div>
                      <strong className="vb-vd-kpi-title">{label}</strong>
                      <span className="vb-vd-kpi-sub">{sub}</span>
                    </button>
                  ))}
                </section>

                {/* 6. ORDER ANALYTICS SECTION */}
                <OrderAnalyticsSection
                  orders={orders}
                  ordersLoading={ordersLoading}
                  formatPrice={formatPrice}
                  onTrackOrder={() => switchTab('track')}
                  onViewAllOrders={() => switchTab('orders')}
                />

                {/* 8. CREATIVE INTERACTIVE SHOPPING ASSISTANT */}
                <ShoppingAssistantCard
                  orders={orders}
                  products={localProducts}
                  recentlyViewed={recentlyViewed}
                  wishlist={wishlist}
                  formatPrice={formatPrice}
                  onTrackOrders={() => switchTab('track')}
                  openProductPage={openProductPage}
                  addToCart={addToCart}
                  setActivePage={setActivePage}
                />

                {/* 7. SMART SHOPPING INSIGHTS */}
                <SmartShoppingInsights
                  products={localProducts}
                  loadingProducts={loadingProducts}
                  recentlyViewed={recentlyViewed}
                  wishlist={wishlist}
                  cart={cart}
                  formatPrice={formatPrice}
                  openProductPage={openProductPage}
                  openCategoryPage={openCategoryPage}
                  openSearchPage={openSearchPage}
                  addToCart={addToCart}
                />
              </div>
            )}

            {/* =====================================================
                MY PROFILE
               ===================================================== */}
            {activeTab === 'profile' && (
              <div key="tab-profile" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-vd-eyebrow">PERSONAL IDENTITY</span>
                    <h2>Profile Information</h2>
                    <p>Manage your personal avatar, verified email, and courier contact details.</p>
                  </div>
                  {!isEditingProfile && (
                    <button
                      type="button"
                      className="vb-vd-secondary-btn"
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
                  <div className="vb-profile-avatar-picker vb-vd-avatar-card">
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
                      <button type="submit" disabled={profileSaving} className="vb-vd-primary-btn">
                        {profileSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        className="vb-vd-secondary-btn"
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

            {/* =====================================================
                MY ORDERS
               ===================================================== */}
            {activeTab === 'orders' && (
              <div key="tab-orders" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head">
                  <span className="vb-vd-eyebrow">ORDER HISTORY</span>
                  <h2>My Orders</h2>
                  <p>Filter orders, inspect order details, and track live delivery progress.</p>
                </div>
                <OrdersPage embedded prefetchedOrders={orders} prefetchedLoading={ordersLoading} />
              </div>
            )}

            {/* =====================================================
                TRACK ORDERS
               ===================================================== */}
            {activeTab === 'track' && (
              <div key="tab-track" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head">
                  <span className="vb-vd-eyebrow">LIVE FULFILLMENT</span>
                  <h2>Track Orders</h2>
                  <p>Follow real-time dispatch stages, courier status, and delivery receipts.</p>
                </div>
                <OrdersPage embedded prefetchedOrders={orders} prefetchedLoading={ordersLoading} />
              </div>
            )}

            {activeTab === 'reloved' && (
              <div key="tab-reloved" className="vb-vd-card vb-vd-stage-anim">
                <ReLovedAccountSection />
              </div>
            )}

            {/* =====================================================
                MY WISHLIST
               ===================================================== */}
            {activeTab === 'wishlist' && (
              <div key="tab-wishlist" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head">
                  <span className="vb-vd-eyebrow">SAVED GALLERY</span>
                  <h2>My Wishlist ({wishlistCount})</h2>
                  <p>Saved items synced with your account. Move items directly to your cart anytime.</p>
                </div>
                <WishlistPage embedded />
              </div>
            )}

            {/* =====================================================
                MY CART
               ===================================================== */}
            {activeTab === 'cart' && (
              <div key="tab-cart" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-vd-eyebrow">EXPRESS BAG</span>
                    <h2>My Shopping Cart ({cartCount})</h2>
                    <p>Synced cleanly across your devices for 1-click checkout.</p>
                  </div>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      className="vb-vd-primary-btn"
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
                      className="vb-vd-primary-btn"
                      style={{ margin: '12px auto 0' }}
                      onClick={() => setActivePage('home')}
                    >
                      Explore Deals
                    </button>
                  </div>
                ) : (
                  <div className="vb-vd-cart-stack">
                    {cart.map((item) => (
                      <div key={item.id} className="vb-vd-cart-row">
                        <div className="vb-vd-cart-info" onClick={() => openProductPage(item)}>
                          <img
                            src={item.imageDefault || '/images/placeholder-product.svg'}
                            alt={item.title}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = '/images/placeholder-product.svg';
                            }}
                          />
                          <div>
                            <strong>{item.title}</strong>
                            <span>{formatPrice(item.price)} each</span>
                          </div>
                        </div>

                        <div className="vb-vd-cart-controls">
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

                          <strong className="vb-vd-cart-subtotal">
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

            {/* =====================================================
                SAVED ADDRESSES
               ===================================================== */}
            {activeTab === 'addresses' && (
              <div key="tab-addresses" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-vd-eyebrow">DELIVERY BOOK</span>
                    <h2>My Address Book</h2>
                    <p>Add, edit, remove, or choose your default delivery destination.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vb-vd-secondary-btn"
                      onClick={() => setIsLocationModalOpen(true)}
                    >
                      <MapPin size={15} /> Pick on Google Map
                    </button>
                    <button
                      type="button"
                      className="vb-vd-primary-btn"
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
                  <form onSubmit={handleSaveAddress} className="vb-add-address-form vb-vd-addr-form">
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
                      <button type="submit" className="vb-vd-primary-btn">
                        {editingAddressId ? 'Update Address' : 'Save Address'}
                      </button>
                      <button
                        type="button"
                        className="vb-vd-secondary-btn"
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
                      <div key={i} className="vb-vd-shimmer" style={{ height: 150, borderRadius: 16 }} />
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
                      <div key={addr.id} className={`vb-address-card vb-vd-addr-card ${addr.isDefault ? 'is-default-addr' : ''}`}>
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
                            className="vb-vd-secondary-btn"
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
                              className="vb-vd-secondary-btn"
                              style={{ height: 32, padding: '0 12px', fontSize: 12 }}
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

            {/* =====================================================
                MY COUPONS & REWARDS (Real Points & Live Catalog Deals)
               ===================================================== */}
            {activeTab === 'coupons' && (
              <div key="tab-coupons" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head">
                  <span className="vb-vd-eyebrow">LOYALTY &amp; SAVINGS</span>
                  <h2>My Coupons &amp; Rewards</h2>
                  <p>Real rewards calculated from your completed orders and verified profile milestones.</p>
                </div>

                <div className="vb-vd-rewards-banner">
                  <div className="vb-vd-reward-metric">
                    <span><Coins size={16} /> Rewards Points Balance</span>
                    <strong>{realStats.rewardPoints.toLocaleString('en-IN')} pts</strong>
                    <small>{realStats.orderPoints} pts from orders + {realStats.completionBonus} pts from profile completion</small>
                  </div>
                  <div className="vb-vd-reward-metric">
                    <span><BadgePercent size={16} /> Active MRP Savings</span>
                    <strong>{formatPrice(realStats.mrpSavings)}</strong>
                    <small>Live discount difference across your current cart &amp; wishlist items</small>
                  </div>
                </div>

                <div style={{ marginTop: 22 }}>
                  <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Live Storefront Price Drops You Can Claim Now</h3>
                  {dealHighlights.length === 0 ? (
                    <p style={{ color: 'var(--vb-text-muted)', fontSize: 13 }}>Explore Deals to find markdown offers.</p>
                  ) : (
                    <div className="vb-vd-insights-prod-grid">
                      {dealHighlights.map((item) => (
                        <div key={`deal-${item.id}`} className="vb-vd-insight-item">
                          <div className="vb-vd-insight-thumb" onClick={() => openProductPage(item)}>
                            <img
                              src={item.imageDefault || '/images/placeholder-product.svg'}
                              alt={item.title}
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.src = '/images/placeholder-product.svg';
                              }}
                            />
                            <span className="vb-vd-disc-tag">{item.discountPercent}% OFF</span>
                          </div>
                          <div className="vb-vd-insight-body">
                            <span className="vb-vd-insight-cat">{item.brand || item.category}</span>
                            <strong onClick={() => openProductPage(item)}>{item.title}</strong>
                            <div className="vb-vd-insight-footer">
                              <span className="vb-vd-insight-price">{formatPrice(item.price)}</span>
                              <button
                                type="button"
                                className="vb-vd-insight-add"
                                onClick={() => addToCart(item)}
                              >
                                <ShoppingBag size={13} /> Add
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =====================================================
                RECENTLY VIEWED
               ===================================================== */}
            {activeTab === 'recent' && (
              <div key="tab-recent" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-vd-eyebrow">BROWSING TRAIL</span>
                    <h2>Recently Viewed ({recentlyViewed.length})</h2>
                    <p>Quickly revisit items you recently explored across VibeBazzar.</p>
                  </div>
                  {recentlyViewed.length > 0 && (
                    <div className="vb-vd-carousel-btns">
                      <button type="button" onClick={() => scrollRecent(-1)} aria-label="Scroll left">
                        <ChevronLeft size={16} />
                      </button>
                      <button type="button" onClick={() => scrollRecent(1)} aria-label="Scroll right">
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}
                </div>

                {recentlyViewed.length === 0 ? (
                  <div className="vb-account-empty">
                    <Clock size={38} />
                    <h3>No recently viewed items</h3>
                    <p>Browse our catalog and products you open will appear here.</p>
                  </div>
                ) : (
                  <div className="vb-vd-recent-rail" ref={recentRailRef}>
                    {recentlyViewed.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="vb-recent-mini-card vb-vd-recent-card"
                        onClick={() => openProductPage(item)}
                      >
                        <div className="vb-vd-recent-img">
                          <img
                            src={item.imageDefault || '/images/placeholder-product.svg'}
                            alt={item.title}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = '/images/placeholder-product.svg';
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

            {/* =====================================================
                NOTIFICATIONS
               ===================================================== */}
            {activeTab === 'notifications' && (
              <div key="tab-notifications" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head vb-panel-head-row">
                  <div>
                    <span className="vb-vd-eyebrow">ACTIVITY STREAM</span>
                    <h2>Notifications</h2>
                    <p>Real-time updates on your account security, shipments, and wishlist markdowns.</p>
                  </div>
                  <button
                    type="button"
                    className="vb-vd-secondary-btn"
                    onClick={() => {
                      setReadNotifications(true);
                      pushToast('success', 'All notifications marked as read.');
                    }}
                  >
                    <CheckCircle2 size={14} /> Mark all as read
                  </button>
                </div>

                <div className="vb-vd-notif-list">
                  {notificationsFeed.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`vb-vd-notif-card ${readNotifications ? 'is-read' : ''}`}
                      onClick={n.action}
                    >
                      <span className={`vb-vd-notif-dot vb-vd-notif-dot--${n.tone}`}>
                        <Bell size={15} />
                      </span>
                      <div className="vb-vd-notif-body">
                        <strong>{n.title}</strong>
                        <p>{n.desc}</p>
                      </div>
                      <span className="vb-vd-notif-time">{n.time}</span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* =====================================================
                HELP & SUPPORT
               ===================================================== */}
            {activeTab === 'support' && (
              <div key="tab-support" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head">
                  <span className="vb-vd-eyebrow">CONCIERGE DESK</span>
                  <h2>Help &amp; Support</h2>
                  <p>Track deliveries, review return policy, or reach our 24x7 helpline.</p>
                </div>
                <SupportPage embedded onOpenOrders={() => switchTab('track')} />
              </div>
            )}

            {/* =====================================================
                ACCOUNT SETTINGS & PASSWORD MANAGEMENT
               ===================================================== */}
            {(activeTab === 'settings' || activeTab === 'security') && (
              <div key="tab-settings" className="vb-vd-card vb-vd-stage-anim">
                <div className="vb-account-panel-head">
                  <span className="vb-vd-eyebrow">SECURITY &amp; PREFERENCES</span>
                  <h2>Account Settings</h2>
                  <p>Manage password protection, alert toggles, or account lifecycle.</p>
                </div>

                <div className="vb-settings-section">
                  <h3>Personal Information Summary</h3>
                  <div className="vb-settings-summary-grid">
                    <div><span>Full Name</span><strong>{user.fullName || user.username}</strong></div>
                    <div><span>Email Address</span><strong>{user.email || '—'}</strong></div>
                    <div><span>Mobile</span><strong>{user.phone || 'Not added'}</strong></div>
                    <div><span>Account Status</span><strong style={{ color: '#10b981' }}>Active • Verified</strong></div>
                  </div>
                </div>

                {/* Password Management */}
                <div className="vb-settings-section" style={{ marginTop: 18 }}>
                  {pwdStatus && (
                    <div className={`vb-auth-alert vb-auth-alert--${pwdStatus.type === 'success' ? 'success' : 'error'}`}>
                      {pwdStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                      <span>{pwdStatus.text}</span>
                    </div>
                  )}

                  <form onSubmit={handleChangePassword}>
                    <div className="vb-vd-sec-head">
                      <span className="vb-vd-sec-icon"><Lock size={16} /></span>
                      <div>
                        <h3>Password Management</h3>
                        <p>Update your password or send a Supabase recovery link to {user.email}.</p>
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
                          <div className="vb-vd-pwd-meter">
                            <div className="vb-vd-pwd-bar">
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

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button type="submit" disabled={pwdSaving} className="vb-vd-primary-btn">
                        {pwdSaving ? 'Updating...' : 'Update Password'}
                      </button>
                      <button
                        type="button"
                        disabled={resetEmailSending || !user.email}
                        className="vb-vd-secondary-btn"
                        onClick={handleSendPasswordReset}
                      >
                        {resetEmailSending ? 'Sending...' : 'Send Reset Email'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Preferences */}
                <div className="vb-settings-section" style={{ marginTop: 18 }}>
                  {prefsStatus && (
                    <div className={`vb-auth-alert vb-auth-alert--${prefsStatus.type === 'success' ? 'success' : 'error'}`}>
                      {prefsStatus.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                      <span>{prefsStatus.text}</span>
                    </div>
                  )}
                  <h3>Communication Preferences</h3>
                  <div className="vb-pref-list">
                    <label className="vb-pref-row vb-vd-pref-row">
                      <div>
                        <strong>Order &amp; Delivery Updates</strong>
                        <p>Receive email alerts for dispatch, tracking &amp; delivery confirmations.</p>
                      </div>
                      <span className="vb-vd-switch">
                        <input
                          type="checkbox"
                          disabled={prefsSaving}
                          checked={Boolean(prefs.orderUpdates)}
                          onChange={(e) => handleSavePrefs({ ...prefs, orderUpdates: e.target.checked })}
                        />
                        <span className="vb-vd-switch-track" aria-hidden="true">
                          <span className="vb-vd-switch-thumb" />
                        </span>
                      </span>
                    </label>

                    <label className="vb-pref-row vb-vd-pref-row">
                      <div>
                        <strong>Exclusive Deals &amp; Drops</strong>
                        <p>Get notified on VibeBazzar flash sales &amp; seasonal curated collections.</p>
                      </div>
                      <span className="vb-vd-switch">
                        <input
                          type="checkbox"
                          disabled={prefsSaving}
                          checked={Boolean(prefs.promoEmails)}
                          onChange={(e) => handleSavePrefs({ ...prefs, promoEmails: e.target.checked })}
                        />
                        <span className="vb-vd-switch-track" aria-hidden="true">
                          <span className="vb-vd-switch-thumb" />
                        </span>
                      </span>
                    </label>

                    <label className="vb-pref-row vb-vd-pref-row">
                      <div>
                        <strong>Wishlist Price Drop Alerts</strong>
                        <p>Instant notifications whenever an item in your wishlist drops in price.</p>
                      </div>
                      <span className="vb-vd-switch">
                        <input
                          type="checkbox"
                          disabled={prefsSaving}
                          checked={Boolean(prefs.priceAlerts)}
                          onChange={(e) => handleSavePrefs({ ...prefs, priceAlerts: e.target.checked })}
                        />
                        <span className="vb-vd-switch-track" aria-hidden="true">
                          <span className="vb-vd-switch-thumb" />
                        </span>
                      </span>
                    </label>
                  </div>
                </div>

                {/* Danger Zone */}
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
                          className="vb-vd-secondary-btn"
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

      {/* MOBILE BOTTOM APP NAVIGATION */}
      <nav className="vb-vd-mobile-dock" aria-label="Mobile Quick Account Navigation">
        {MOBILE_DOCK_TABS.map(({ key, label, Icon, badge }) => (
          <button
            key={`dock-${key}`}
            type="button"
            className={`vb-vd-dock-btn ${activeTab === key ? 'is-active' : ''}`}
            onClick={() => switchTab(key)}
          >
            <span className="vb-vd-dock-icon">
              <Icon size={18} />
              {badge > 0 && <i className="vb-vd-dock-badge">{badge > 99 ? '99+' : badge}</i>}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* FLOATING ACTION TOAST */}
      {dashToast && (
        <div key={dashToast.id} role="status" className={`vb-vd-toast vb-vd-toast--${dashToast.type}`}>
          <CheckCircle2 size={16} />
          <span>{dashToast.text}</span>
          <button type="button" onClick={() => setDashToast(null)} aria-label="Dismiss notification">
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
