import React, { useState, useEffect, useCallback } from 'react';
import { useShop } from '../context/ShopContext';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Store,
  FolderTree,
  Percent,
  Warehouse,
  ShieldCheck,
  LogOut,
  RefreshCw,
  Search,
  Plus,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  Truck,
  Eye,
  EyeOff,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  IndianRupee,
  AlertTriangle,
  KeyRound,
  ArrowLeft
} from 'lucide-react';

const STUDIO_TOKEN_KEY = 'vibe_admin_token';
const STUDIO_USER_KEY = 'vibe_admin_user';

const readStoredStudioToken = () => {
  try {
    return localStorage.getItem(STUDIO_TOKEN_KEY) || sessionStorage.getItem(STUDIO_TOKEN_KEY) || null;
  } catch {
    return null;
  }
};

const readStoredStudioUser = () => {
  try {
    const raw = localStorage.getItem(STUDIO_USER_KEY) || sessionStorage.getItem(STUDIO_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const saveStudioSession = (token, user, rememberMe = true) => {
  try {
    localStorage.removeItem(STUDIO_TOKEN_KEY);
    localStorage.removeItem(STUDIO_USER_KEY);
    sessionStorage.removeItem(STUDIO_TOKEN_KEY);
    sessionStorage.removeItem(STUDIO_USER_KEY);
    const storage = rememberMe ? localStorage : sessionStorage;
    if (token) storage.setItem(STUDIO_TOKEN_KEY, token);
    if (user) storage.setItem(STUDIO_USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
};

const clearStudioSession = () => {
  try {
    localStorage.removeItem(STUDIO_TOKEN_KEY);
    localStorage.removeItem(STUDIO_USER_KEY);
    sessionStorage.removeItem(STUDIO_TOKEN_KEY);
    sessionStorage.removeItem(STUDIO_USER_KEY);
  } catch {
    // Ignore
  }
};

const STUDIO_ROLES = ['super_admin', 'admin', 'merchant'];

const ROLE_LABELS = {
  super_admin: { label: 'Super Admin', bg: '#EDE9FE', color: '#6D28D9' },
  admin: { label: 'Administrator', bg: '#DBEAFE', color: '#1D4ED8' },
  merchant: { label: 'Merchant Partner', bg: '#D1FAE5', color: '#047857' },
  customer: { label: 'Customer', bg: '#F1F5F9', color: '#475569' }
};

const ORDER_BADGES = {
  pending: { bg: '#FEF3C7', color: '#B45309', label: 'Pending' },
  accepted: { bg: '#DBEAFE', color: '#1D4ED8', label: 'Accepted' },
  processing: { bg: '#EDE9FE', color: '#6D28D9', label: 'Processing' },
  shipped: { bg: '#E0F2FE', color: '#0369A1', label: 'Shipped' },
  delivered: { bg: '#D1FAE5', color: '#047857', label: 'Delivered' },
  cancelled: { bg: '#FEE2E2', color: '#B91C1C', label: 'Cancelled' },
  rejected: { bg: '#FEE2E2', color: '#B91C1C', label: 'Rejected' }
};

export const AdminPanel = () => {
  const { formatPrice, setActivePage, navigateReloved } = useShop();

  // Authentication & Session Persistence
  const [adminToken, setAdminToken] = useState(() => readStoredStudioToken());
  const [studioUser, setStudioUser] = useState(() => readStoredStudioUser());
  const [sessionVerifying, setSessionVerifying] = useState(() => Boolean(readStoredStudioToken()));

  // Auth Views: 'login' | 'forgot' | 'setup'
  const [authView, setAuthView] = useState('login');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Forgot Password State
  const [forgotEmail, setForgotEmail] = useState('');

  // First Super Admin Setup Status & Form
  const [setupStatus, setSetupStatus] = useState({
    hasSuperAdmin: true,
    hasEnvAdmin: true,
    setupTokenConfigured: false,
    canBootstrap: false
  });
  const [setupForm, setSetupForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    setupToken: ''
  });

  // Dashboard Layout & Navigation
  const [activeTab, setActiveTab] = useState('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // Real Database Data
  const [stats, setStats] = useState({
    totalProducts: 0,
    totalOrders: 0,
    totalSales: 0,
    totalRevenue: 0,
    totalCustomers: 0,
    totalMerchants: 0,
    lowStockProducts: 0,
    outOfStockProducts: 0,
    activeCoupons: 0,
    pendingOrders: 0,
    acceptedOrders: 0,
    processingOrders: 0,
    shippedOrders: 0,
    deliveredOrders: 0,
    rejectedOrders: 0,
    cancelledOrders: 0,
    statusDistribution: {},
    monthlyRevenue: [],
    categoryBreakdown: [],
    recentOrders: [],
    dbConnected: false
  });
  const [products, setProducts] = useState([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsPage, setProductsPage] = useState(1);
  const [productsTotalPages, setProductsTotalPages] = useState(1);
  const [productSearch, setProductSearch] = useState('');
  const [productCatFilter, setProductCatFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');

  const [orders, setOrders] = useState([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [studioUsers, setStudioUsers] = useState([]);
  const [coupons, setCoupons] = useState([]);

  // Modals
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({
    title: '',
    brand: 'VibeBazzar',
    category: 'electronics',
    subcategory: '',
    price: '',
    costPrice: '',
    originalPrice: '',
    stock: 40,
    sku: '',
    imageDefault: '/images/products/electronics/sony-wh-1000xm5-headphones.webp',
    imageHover: '/images/products/electronics/sony-wh-1000xm5-headphones.webp',
    badge: '',
    isDealOfDay: false,
    isTrending: true,
    isNew: false,
    isTopRated: false,
    description: ''
  });

  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', slug: '', icon: 'tag' });

  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    storeName: '',
    phone: '',
    password: '',
    role: 'merchant'
  });

  const [isCouponModalOpen, setIsCouponModalOpen] = useState(false);
  const [couponForm, setCouponForm] = useState({
    code: '',
    description: '',
    discountType: 'percent',
    discountValue: 15,
    minOrderAmount: 499,
    maxDiscount: '',
    usageLimit: 500
  });

  const userRole = String(studioUser?.role || '').toLowerCase();
  const isAuthenticated = Boolean(adminToken && studioUser && STUDIO_ROLES.includes(userRole));
  const isSuperAdmin = userRole === 'super_admin';
  const isAdmin = userRole === 'super_admin' || userRole === 'admin';
  const isMerchant = userRole === 'merchant';

  const showToast = useCallback((type, msg) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const authHeaders = useCallback(
    (includeJson = false) => {
      const h = {};
      if (includeJson) h['Content-Type'] = 'application/json';
      if (adminToken) h.Authorization = `Bearer ${adminToken}`;
      return h;
    },
    [adminToken]
  );

  // Verify stored token with `/api/auth/me` on mount & check setup-status when logged out
  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!adminToken) {
        setSessionVerifying(false);
        try {
          const stRes = await fetch('/api/auth/admin/setup-status');
          const stJson = await stRes.json();
          if (active && stJson?.success && stJson.data) {
            setSetupStatus(stJson.data);
          }
        } catch {
          // Keep defaults
        }
        return;
      }

      try {
        const meRes = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${adminToken}` },
          credentials: 'include'
        });
        const meJson = await meRes.json();
        if (active && meRes.ok && meJson?.success && meJson.user && STUDIO_ROLES.includes(String(meJson.user.role || '').toLowerCase())) {
          setStudioUser(meJson.user);
          saveStudioSession(adminToken, meJson.user, Boolean(localStorage.getItem(STUDIO_TOKEN_KEY)));
        } else if (active) {
          clearStudioSession();
          setAdminToken(null);
          setStudioUser(null);
          if (meRes.status === 403 || (meJson?.user && !STUDIO_ROLES.includes(String(meJson.user.role || '').toLowerCase()))) {
            setAuthError('Insufficient privileges for Admin & Merchant Studio.');
          }
        }
      } catch {
        // Keep optimistic cached user if offline temporarily
      } finally {
        if (active) setSessionVerifying(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [adminToken]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: authHeaders(true),
        credentials: 'include'
      });
    } catch {
      // Ignore network errors during logout cleanup
    }
    clearStudioSession();
    setAdminToken(null);
    setStudioUser(null);
    setOrders([]);
    setProducts([]);
    setCustomers([]);
    setStudioUsers([]);
    setActiveTab('overview');
    setAuthError('');
    setAuthSuccess('Signed out of Studio securely.');
  };

  const fetchStudioProducts = useCallback(async (pageNum = productsPage, q = productSearch, cat = productCatFilter, stk = stockFilter) => {
    if (!adminToken) return;
    try {
      const sp = new URLSearchParams({ page: String(pageNum), limit: '24' });
      if (q.trim()) sp.set('q', q.trim());
      if (cat && cat !== 'all') sp.set('category', cat);
      if (stk && stk !== 'all') sp.set('stock', stk);
      const res = await fetch(`/api/admin/products?${sp.toString()}`, { headers: authHeaders() });
      const data = await res.json();
      if (data?.success) {
        setProducts(data.data || []);
        setProductsTotal(data.total || 0);
        setProductsPage(data.page || 1);
        setProductsTotalPages(data.totalPages || 1);
      }
    } catch (err) {
      console.error('Failed to fetch studio products:', err);
    }
  }, [adminToken, authHeaders, productsPage, productSearch, productCatFilter, stockFilter]);

  const fetchDashboardData = useCallback(async () => {
    if (!adminToken || !studioUser || !STUDIO_ROLES.includes(String(studioUser.role || '').toLowerCase())) return;
    setLoading(true);
    try {
      const baseRequests = [
        fetch('/api/admin/stats', { headers: authHeaders() }),
        fetch('/api/orders', { headers: authHeaders() }),
        fetch('/api/admin/categories', { headers: authHeaders() }),
        fetch('/api/admin/coupons', { headers: authHeaders() })
      ];
      if (isAdmin) {
        baseRequests.push(fetch('/api/admin/customers', { headers: authHeaders() }));
        baseRequests.push(fetch('/api/admin/users', { headers: authHeaders() }));
      }

      const responses = await Promise.all(baseRequests);
      if (responses[0].status === 401 || responses[0].status === 403) {
        await handleLogout();
        setAuthError('Session expired or insufficient privileges. Please sign in again.');
        return;
      }

      const jsons = await Promise.all(responses.map((r) => r.json().catch(() => null)));
      if (jsons[0]?.success && jsons[0].data) setStats(jsons[0].data);
      if (jsons[1]?.success && jsons[1].data) setOrders(jsons[1].data);
      if (jsons[2]?.success && jsons[2].data) setCategories(jsons[2].data);
      if (jsons[3]?.success && jsons[3].data) setCoupons(jsons[3].data);
      if (isAdmin && jsons[4]?.success && jsons[4].data) setCustomers(jsons[4].data);
      if (isAdmin && jsons[5]?.success && jsons[5].data) setStudioUsers(jsons[5].data);

      await fetchStudioProducts(1, productSearch, productCatFilter, stockFilter);
    } catch (err) {
      showToast('error', `Failed to load dashboard data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [adminToken, studioUser, isAdmin, authHeaders, fetchStudioProducts, productSearch, productCatFilter, stockFilter, showToast]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchDashboardData();
    }
  }, [isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch products when filters/page change inside Products / Inventory tabs
  useEffect(() => {
    if (isAuthenticated) {
      const t = setTimeout(() => {
        fetchStudioProducts(productsPage, productSearch, productCatFilter, stockFilter);
      }, 220);
      return () => clearTimeout(t);
    }
  }, [productsPage, productSearch, productCatFilter, stockFilter, isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handlers: Login / Forgot Password / Setup Super Admin
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          loginId: loginId.trim(),
          password,
          rememberMe
        })
      });
      const data = await res.json();
      const returnedRole = String(data.user?.role || '').toLowerCase();
      if (res.ok && data.success && data.token && STUDIO_ROLES.includes(returnedRole)) {
        saveStudioSession(data.token, data.user, rememberMe);
        setAdminToken(data.token);
        setStudioUser(data.user);
        setPassword('');
        setActiveTab('overview');
      } else {
        setAuthError(data.message || 'Invalid credentials or insufficient privileges.');
      }
    } catch {
      setAuthError('Unable to reach authentication server. Please verify your connection.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAuthSuccess(data.message || 'Password reset email sent if an account exists.');
      } else {
        setAuthError(data.message || 'Could not process password reset.');
      }
    } catch {
      setAuthError('Network error while requesting password reset.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSetupSuperAdmin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/admin/setup-super-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(setupForm)
      });
      const data = await res.json();
      if (res.ok && data.success && data.token && data.user) {
        saveStudioSession(data.token, data.user, true);
        setAdminToken(data.token);
        setStudioUser(data.user);
        setActiveTab('overview');
      } else {
        setAuthError(data.message || 'Failed to initialize Super Admin.');
      }
    } catch {
      setAuthError('Network error while initializing Super Admin.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Product CRUD
  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductForm({
      title: '',
      brand: studioUser?.storeName || 'VibeBazzar',
      category: categories[0]?.slug || 'electronics',
      subcategory: '',
      price: '',
      costPrice: '',
      originalPrice: '',
      stock: 40,
      sku: '',
      imageDefault: '/images/products/electronics/sony-wh-1000xm5-headphones.webp',
      imageHover: '/images/products/electronics/sony-wh-1000xm5-headphones.webp',
      badge: '',
      isDealOfDay: false,
      isTrending: true,
      isNew: true,
      isTopRated: false,
      description: ''
    });
    setIsProductModalOpen(true);
  };

  const openEditProduct = (p) => {
    setEditingProduct(p);
    setProductForm({
      title: p.title || '',
      brand: p.brand || 'VibeBazzar',
      category: p.category || 'electronics',
      subcategory: p.subcategory || '',
      price: p.price ?? '',
      costPrice: p.costPrice ?? '',
      originalPrice: p.originalPrice ?? '',
      stock: p.stock ?? 0,
      sku: p.sku || '',
      imageDefault: p.imageDefault || '/images/products/electronics/sony-wh-1000xm5-headphones.webp',
      imageHover: p.imageHover || p.imageDefault || '',
      badge: p.badge || '',
      isDealOfDay: Boolean(p.isDealOfDay),
      isTrending: Boolean(p.isTrending),
      isNew: Boolean(p.isNew),
      isTopRated: Boolean(p.isTopRated),
      description: p.description || ''
    });
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...productForm,
        price: parseFloat(productForm.price),
        costPrice: productForm.costPrice !== '' ? parseFloat(productForm.costPrice) : Number((parseFloat(productForm.price) * 0.6).toFixed(2)),
        originalPrice: productForm.originalPrice !== '' ? parseFloat(productForm.originalPrice) : parseFloat(productForm.price),
        stock: parseInt(productForm.stock, 10) || 0
      };
      const url = editingProduct ? `/api/products/${editingProduct.id}` : '/api/products';
      const method = editingProduct ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authHeaders(true),
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', editingProduct ? 'Product updated successfully.' : 'Product created successfully.');
        setIsProductModalOpen(false);
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Could not save product.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleDeleteProduct = async (p) => {
    if (!window.confirm(`Delete "${p.title}" (#${p.id})?`)) return;
    try {
      const res = await fetch(`/api/products/${p.id}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.success) {
        showToast('success', 'Product deleted.');
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Delete failed.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleQuickStock = async (p, delta) => {
    const nextStock = Math.max(0, (parseInt(p.stock, 10) || 0) + delta);
    try {
      const res = await fetch(`/api/products/${p.id}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({ stock: nextStock })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setProducts((prev) => prev.map((it) => (it.id === p.id ? { ...it, stock: nextStock } : it)));
        showToast('success', `Stock updated to ${nextStock} units.`);
      } else {
        showToast('error', data.message || 'Failed to update stock.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Order Fulfillment
  const handleOrderStatusChange = async (orderId, nextStatus) => {
    let adminNotes = '';
    if (nextStatus === 'rejected') {
      const reason = window.prompt('Reason for order rejection:', 'Item out of stock at fulfillment center');
      if (reason === null) return;
      adminNotes = reason;
    }
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: authHeaders(true),
        body: JSON.stringify({ status: nextStatus, ...(adminNotes ? { adminNotes } : {}) })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', `Order #${orderId} updated to ${nextStatus}.`);
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Order status update failed.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Category CRUD
  const handleSaveCategory = async (e) => {
    e.preventDefault();
    try {
      const url = editingCategory ? `/api/admin/categories/${editingCategory.id}` : '/api/admin/categories';
      const method = editingCategory ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authHeaders(true),
        body: JSON.stringify(catForm)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', editingCategory ? 'Category updated.' : 'Category created.');
        setIsCategoryModalOpen(false);
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Failed to save category.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    try {
      const res = await fetch(`/api/admin/categories/${cat.id}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', 'Category removed.');
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Delete failed.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Staff / Merchant Creation & Role Updates
  const handleCreateStaff = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(staffForm)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', data.message || 'Studio account created.');
        setIsStaffModalOpen(false);
        setStaffForm({ fullName: '', email: '', storeName: '', phone: '', password: '', role: 'merchant' });
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Could not create studio account.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleRoleChange = async (userId, nextRole) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: authHeaders(true),
        body: JSON.stringify({ role: nextRole })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', `Updated role to ${nextRole}.`);
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Role update failed.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Coupon CRUD
  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(couponForm)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', `Coupon ${data.data.code} created.`);
        setIsCouponModalOpen(false);
        setCouponForm({ code: '', description: '', discountType: 'percent', discountValue: 15, minOrderAmount: 499, maxDiscount: '', usageLimit: 500 });
        fetchDashboardData();
      } else {
        showToast('error', data.message || 'Failed to create coupon.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleToggleCoupon = async (coupon) => {
    try {
      const res = await fetch(`/api/admin/coupons/${coupon.id}`, {
        method: 'PATCH',
        headers: authHeaders(true),
        body: JSON.stringify({ active: !coupon.active })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, active: !coupon.active } : c)));
      } else {
        showToast('error', data.message || 'Failed to toggle coupon.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleDeleteCoupon = async (coupon) => {
    if (!window.confirm(`Delete coupon "${coupon.code}"?`)) return;
    try {
      const res = await fetch(`/api/admin/coupons/${coupon.id}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
        showToast('success', 'Coupon deleted.');
      } else {
        showToast('error', data.message || 'Failed to delete coupon.');
      }
    } catch (err) {
      showToast('error', err.message);
    }
  };

  // Loading Splash during session validation
  if (sessionVerifying) {
    return (
      <div className="vb-adm-auth-shell">
        <div className="vb-adm-auth-card" style={{ textAlign: 'center', padding: 42 }}>
          <RefreshCw size={28} style={{ color: '#2563EB', margin: '0 auto 12px' }} />
          <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Verifying Studio Session...</h2>
          <p style={{ margin: 0, fontSize: 13, color: '#64748B' }}>Validating role permissions with backend authentication.</p>
        </div>
      </div>
    );
  }

  // Unauthenticated Portal View (Login + Forgot Password + One-time Super Admin Bootstrap when allowed)
  if (!isAuthenticated) {
    return (
      <div className="vb-adm-auth-shell">
        <div className="vb-adm-auth-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="vb-adm-auth-badge">
              <ShieldCheck size={15} />
              RBAC Studio Security
            </span>
            <button
              type="button"
              onClick={() => setActivePage('home')}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#64748B',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              <ArrowLeft size={14} /> Storefront
            </button>
          </div>

          <h1 style={{ margin: '0 0 6px', fontSize: 23, fontWeight: 800, color: '#0F172A' }}>
            {authView === 'login' && 'Admin & Merchant Studio'}
            {authView === 'forgot' && 'Reset Studio Password'}
            {authView === 'setup' && 'Initialize First Super Admin'}
          </h1>
          <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#64748B', lineHeight: 1.5 }}>
            {authView === 'login' && 'Sign in with your Super Admin, Administrator, or Merchant credentials.'}
            {authView === 'forgot' && 'Enter your registered studio email to receive a password recovery link.'}
            {authView === 'setup' && 'One-time bootstrap secured by your server ADMIN_SETUP_TOKEN environment variable.'}
          </p>

          {authError && (
            <div
              role="alert"
              style={{
                padding: '10px 13px',
                borderRadius: 10,
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#B91C1C',
                fontSize: 13,
                fontWeight: 500,
                marginBottom: 14
              }}
            >
              {authError}
            </div>
          )}

          {authSuccess && (
            <div
              role="status"
              style={{
                padding: '10px 13px',
                borderRadius: 10,
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#047857',
                fontSize: 13,
                fontWeight: 500,
                marginBottom: 14
              }}
            >
              {authSuccess}
            </div>
          )}

          {authView === 'login' && (
            <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label htmlFor="vb-studio-login-id" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Email or Username
                </label>
                <input
                  id="vb-studio-login-id"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="admin@vibebazzar.com or merchant email"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  className="vb-adm-input"
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label htmlFor="vb-studio-password" style={{ fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError('');
                      setAuthSuccess('');
                      setAuthView('forgot');
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#2563EB',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="vb-adm-input-wrap">
                  <input
                    id="vb-studio-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your studio password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="vb-adm-input"
                    style={{ paddingRight: 42 }}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 10,
                      border: 'none',
                      background: 'transparent',
                      color: '#64748B',
                      cursor: 'pointer',
                      display: 'flex'
                    }}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#475569', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  style={{ width: 16, height: 16, margin: 0, flexShrink: 0, accentColor: '#2563EB', cursor: 'pointer' }}
                />
                <span>Keep me signed in on this browser</span>
              </label>

              <button
                type="submit"
                disabled={authLoading}
                className="vb-adm-btn-primary"
                style={{ width: '100%', padding: '12px 16px', fontSize: 14, marginTop: 4 }}
              >
                {authLoading ? 'Authenticating...' : 'Sign In to Studio'}
              </button>
            </form>
          )}

          {authView === 'forgot' && (
            <form onSubmit={handleForgotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label htmlFor="vb-studio-forgot-email" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Studio Email Address
                </label>
                <input
                  id="vb-studio-forgot-email"
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="vb-adm-input"
                />
              </div>
              <button type="submit" disabled={authLoading} className="vb-adm-btn-primary" style={{ width: '100%' }}>
                {authLoading ? 'Sending Reset Email...' : 'Send Recovery Link'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthSuccess('');
                  setAuthView('login');
                }}
                className="vb-adm-btn-secondary"
                style={{ width: '100%' }}
              >
                Back to Studio Sign In
              </button>
            </form>
          )}

          {authView === 'setup' && (
            <form onSubmit={handleSetupSuperAdmin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                type="text"
                required
                placeholder="Super Admin Full Name"
                value={setupForm.fullName}
                onChange={(e) => setSetupForm({ ...setupForm, fullName: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="email"
                required
                placeholder="Super Admin Email"
                value={setupForm.email}
                onChange={(e) => setSetupForm({ ...setupForm, email: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="password"
                required
                placeholder="Strong Password (min 8 chars + letters & numbers)"
                value={setupForm.password}
                onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="password"
                required
                placeholder="Confirm Password"
                value={setupForm.confirmPassword}
                onChange={(e) => setSetupForm({ ...setupForm, confirmPassword: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="password"
                required
                placeholder="Server ADMIN_SETUP_TOKEN"
                value={setupForm.setupToken}
                onChange={(e) => setSetupForm({ ...setupForm, setupToken: e.target.value })}
                className="vb-adm-input"
              />
              <button type="submit" disabled={authLoading} className="vb-adm-btn-primary" style={{ width: '100%' }}>
                {authLoading ? 'Creating Super Admin...' : 'Initialize Super Admin Account'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthView('login');
                }}
                className="vb-adm-btn-secondary"
                style={{ width: '100%' }}
              >
                Back to Sign In
              </button>
            </form>
          )}

          {authView === 'login' && setupStatus.canBootstrap && (
            <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid #E2E8F0', textAlign: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthSuccess('');
                  setAuthView('setup');
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#4F46E5',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                <KeyRound size={14} />
                First-time deployment? Initialize Super Admin
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Role-filtered Sidebar Menu
  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'products', label: isMerchant ? 'My Products' : 'Products', icon: Package },
    { id: 'inventory', label: 'Inventory', icon: Warehouse },
    { id: 'orders', label: isMerchant ? 'My Orders' : 'Orders', icon: ShoppingCart },
    ...(isAdmin
      ? [
          { id: 'categories', label: 'Categories', icon: FolderTree },
          { id: 'customers', label: 'Customers', icon: Users },
          { id: 'merchants', label: isSuperAdmin ? 'Merchants & Roles' : 'Merchants', icon: Store }
        ]
      : []),
    { id: 'coupons', label: 'Coupons & Deals', icon: Percent }
  ];

  const roleStyle = ROLE_LABELS[userRole] || ROLE_LABELS.admin;
  const maxMonthlyRevenue = Math.max(1, ...(stats.monthlyRevenue || []).map((m) => m.revenue || 0));
  const filteredOrders = orders.filter((o) =>
    orderStatusFilter === 'all' ? true : String(o.orderStatus || '').toLowerCase() === orderStatusFilter
  );
  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.fullName || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.username || '').toLowerCase().includes(q)
    );
  });

  const merchantsOnly = studioUsers.filter((u) => u.role === 'merchant');

  return (
    <div className="vb-adm-shell">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: 22,
            right: 22,
            zIndex: 1400,
            padding: '12px 18px',
            borderRadius: 12,
            background: toast.type === 'error' ? '#991B1B' : '#0F172A',
            color: '#FFFFFF',
            fontSize: 13.5,
            fontWeight: 600,
            boxShadow: '0 12px 32px rgba(15, 23, 42, 0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          {toast.type === 'error' ? <XCircle size={16} /> : <CheckCircle size={16} color="#10B981" />}
          {toast.msg}
        </div>
      )}

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            zIndex: 35
          }}
        />
      )}

      {/* Dark Navy Velqor-Inspired Sidebar */}
      <aside className={`vb-adm-sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, padding: '0 4px' }}>
          {!sidebarCollapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #3B82F6, #8B5CF6)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontWeight: 800
                }}
              >
                VB
              </div>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FFFFFF' }}>VibeStudio</div>
                <div style={{ fontSize: 11, color: '#94A3B8' }}>
                  {isSuperAdmin ? 'Super Admin' : isMerchant ? 'Merchant Portal' : 'Operations'}
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            style={{
              border: '1px solid #1E293B',
              background: '#1E293B',
              color: '#CBD5E1',
              width: 30,
              height: 30,
              borderRadius: 8,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        <nav style={{ flex: 1, overflowY: 'auto' }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isAct = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`vb-adm-nav-btn ${isAct ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                title={item.label}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div style={{ borderTop: '1px solid #1E293B', paddingTop: 14, marginTop: 12 }}>
          {!sidebarCollapsed && (
            <div style={{ padding: '8px 10px', borderRadius: 10, background: '#1E293B', marginBottom: 10 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#F8FAFC', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {studioUser?.fullName || studioUser?.username}
              </div>
              <div style={{ fontSize: 11, color: '#94A3B8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {studioUser?.email}
              </div>
            </div>
          )}

          {(isSuperAdmin || isAdminOnly) && (
            <button
              type="button"
              onClick={() => navigateReloved('/reloved/admin')}
              className="vb-adm-nav-btn"
              style={{ color: '#C4B5FD' }}
              title="Open ReLoved Marketplace Admin & Listing Approvals"
            >
              <ShieldCheck size={17} />
              {!sidebarCollapsed && <span>ReLoved Moderation</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePage('home')}
            className="vb-adm-nav-btn"
            title="Back to Storefront"
          >
            <ArrowLeft size={17} />
            {!sidebarCollapsed && <span>Storefront</span>}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="vb-adm-nav-btn"
            style={{ color: '#FCA5A5' }}
            title="Sign Out"
          >
            <LogOut size={17} />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="vb-adm-main">
        <header className="vb-adm-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="vb-adm-btn-secondary vb-adm-mobile-menu-btn"
              aria-label="Open Studio Navigation"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: '#0F172A' }}>
                {navItems.find((n) => n.id === activeTab)?.label || 'Studio Dashboard'}
              </h1>
              <div style={{ fontSize: 12.5, color: '#64748B' }}>
                Signed in as <strong>{studioUser?.fullName || studioUser?.username}</strong>
                {studioUser?.storeName ? ` • ${studioUser.storeName}` : ''}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="vb-adm-badge" style={{ background: roleStyle.bg, color: roleStyle.color }}>
              <ShieldCheck size={13} />
              {roleStyle.label}
            </span>
            <button
              type="button"
              onClick={fetchDashboardData}
              className="vb-adm-btn-secondary"
              disabled={loading}
            >
              <RefreshCw size={14} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            {(activeTab === 'products' || activeTab === 'overview') && (
              <button type="button" onClick={openCreateProduct} className="vb-adm-btn-primary">
                <Plus size={15} /> Add Product
              </button>
            )}
          </div>
        </header>

        <main className="vb-adm-content">
          {/* TAB 1: OVERVIEW & REVENUE ANALYTICS */}
          {activeTab === 'overview' && (
            <>
              <div className="vb-adm-kpi-grid">
                <div className="vb-adm-card vb-adm-kpi-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>Total Sales</span>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: '#DBEAFE', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <IndianRupee size={18} />
                    </div>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#0F172A' }}>{formatPrice(stats.totalSales || 0)}</div>
                  <div style={{ fontSize: 12, color: '#10B981', marginTop: 4, fontWeight: 600 }}>
                    From {stats.totalOrders || 0} {isMerchant ? 'merchant' : 'platform'} orders
                  </div>
                </div>

                <div className="vb-adm-card vb-adm-kpi-card" onClick={() => setActiveTab('orders')} style={{ cursor: 'pointer' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>Total Orders</span>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: '#EDE9FE', color: '#7C3AED', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ShoppingCart size={18} />
                    </div>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#0F172A' }}>{stats.totalOrders || 0}</div>
                  <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
                    {stats.pendingOrders || 0} pending • {stats.deliveredOrders || 0} delivered
                  </div>
                </div>

                <div
                  className="vb-adm-card vb-adm-kpi-card"
                  onClick={() => isAdmin && setActiveTab('customers')}
                  style={{ cursor: isAdmin ? 'pointer' : 'default' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>
                      {isMerchant ? 'Unique Buyers' : 'Total Customers'}
                    </span>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: '#D1FAE5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Users size={18} />
                    </div>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#0F172A' }}>{stats.totalCustomers || 0}</div>
                  <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
                    {isAdmin ? `${stats.totalMerchants || 0} active merchants` : 'Verified buyers for your catalog'}
                  </div>
                </div>

                <div className="vb-adm-card vb-adm-kpi-card" onClick={() => setActiveTab('products')} style={{ cursor: 'pointer' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748B' }}>
                      {isMerchant ? 'My Listed Products' : 'Total Products'}
                    </span>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: '#E0F2FE', color: '#0284C7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Package size={18} />
                    </div>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#0F172A' }}>{stats.totalProducts || 0}</div>
                  <div style={{ fontSize: 12, color: stats.lowStockProducts > 0 ? '#B45309' : '#10B981', marginTop: 4, fontWeight: 600 }}>
                    {stats.lowStockProducts || 0} low stock • {stats.outOfStockProducts || 0} out
                  </div>
                </div>
              </div>

              <div className="vb-adm-two-col">
                {/* Real Revenue Chart from DB Orders */}
                <div className="vb-adm-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Revenue Analytics (Last 6 Months)</h2>
                      <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748B' }}>
                        Computed directly from database order totals
                      </p>
                    </div>
                    <span className="vb-adm-badge" style={{ background: '#EFF6FF', color: '#1D4ED8' }}>
                      <TrendingUp size={13} /> Live DB Metrics
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 190, padding: '16px 8px 4px', borderBottom: '1px solid #E2E8F0' }}>
                    {(stats.monthlyRevenue || []).map((m) => {
                      const pct = Math.max(6, Math.round(((m.revenue || 0) / maxMonthlyRevenue) * 100));
                      return (
                        <div key={m.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#334155' }}>
                            {m.revenue > 0 ? formatPrice(m.revenue) : '₹0'}
                          </span>
                          <div
                            title={`${m.label}: ${formatPrice(m.revenue)} (${m.orders} orders)`}
                            style={{
                              width: '100%',
                              maxWidth: 46,
                              height: `${pct}%`,
                              borderRadius: '8px 8px 2px 2px',
                              background: 'linear-gradient(180deg, #3B82F6 0%, #6366F1 100%)',
                              transition: 'height 0.4s ease'
                            }}
                          />
                          <span style={{ fontSize: 12, fontWeight: 600, color: '#64748B' }}>{m.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Order Status Breakdown */}
                <div className="vb-adm-card">
                  <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700 }}>Order Fulfillment Breakdown</h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                      { key: 'pending', label: 'Pending Review', val: stats.pendingOrders, color: '#64748B' },
                      { key: 'accepted', label: 'Accepted', val: stats.acceptedOrders, color: '#3B82F6' },
                      { key: 'processing', label: 'Processing', val: stats.processingOrders, color: '#8B5CF6' },
                      { key: 'shipped', label: 'Shipped', val: stats.shippedOrders, color: '#0284C7' },
                      { key: 'delivered', label: 'Delivered', val: stats.deliveredOrders, color: '#10B981' },
                      { key: 'cancelled', label: 'Cancelled / Rejected', val: (stats.cancelledOrders || 0) + (stats.rejectedOrders || 0), color: '#EF4444' }
                    ].map((row) => {
                      const pct = stats.totalOrders > 0 ? Math.round(((row.val || 0) / stats.totalOrders) * 100) : 0;
                      return (
                        <div key={row.key}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                            <span style={{ fontWeight: 600, color: '#334155' }}>{row.label}</span>
                            <span style={{ color: '#64748B' }}>{row.val || 0} ({pct}%)</span>
                          </div>
                          <div style={{ height: 7, borderRadius: 999, background: '#F1F5F9', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: row.color, borderRadius: 999 }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Recent Orders Table */}
              <div className="vb-adm-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Recent Orders</h2>
                  <button type="button" onClick={() => setActiveTab('orders')} className="vb-adm-btn-secondary">
                    Manage All Orders
                  </button>
                </div>
                <div className="vb-adm-table-wrap">
                  <table className="vb-adm-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(stats.recentOrders || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'center', color: '#64748B', padding: 24 }}>
                            No orders recorded yet.
                          </td>
                        </tr>
                      ) : (
                        (stats.recentOrders || []).map((o) => {
                          const badge = ORDER_BADGES[String(o.orderStatus || 'pending').toLowerCase()] || ORDER_BADGES.pending;
                          return (
                            <tr key={o.id}>
                              <td style={{ fontWeight: 700 }}>{o.id}</td>
                              <td>{o.customerName}</td>
                              <td>{(o.items || []).length} items</td>
                              <td style={{ fontWeight: 700 }}>{formatPrice(o.totalAmount || 0)}</td>
                              <td>
                                <span className="vb-adm-badge" style={{ background: badge.bg, color: badge.color }}>
                                  {badge.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: PRODUCT MANAGEMENT */}
          {activeTab === 'products' && (
            <div className="vb-adm-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1 }}>
                  <div className="vb-adm-input-wrap" style={{ minWidth: 230, flex: '1 1 240px' }}>
                    <Search size={15} style={{ position: 'absolute', left: 12, color: '#64748B' }} />
                    <input
                      type="text"
                      placeholder="Search by title, brand, SKU..."
                      value={productSearch}
                      onChange={(e) => {
                        setProductsPage(1);
                        setProductSearch(e.target.value);
                      }}
                      className="vb-adm-input"
                      style={{ paddingLeft: 36 }}
                    />
                  </div>
                  <select
                    value={productCatFilter}
                    onChange={(e) => {
                      setProductsPage(1);
                      setProductCatFilter(e.target.value);
                    }}
                    className="vb-adm-input"
                    style={{ width: 200 }}
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#64748B' }}>
                  {productsTotal} {isMerchant ? 'merchant products' : 'catalog items'}
                </span>
              </div>

              <div className="vb-adm-table-wrap">
                <table className="vb-adm-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: 28, color: '#64748B' }}>
                          {isMerchant
                            ? 'No products listed under your merchant account yet. Click "+ Add Product" to publish your first item.'
                            : 'No matching products found.'}
                        </td>
                      </tr>
                    ) : (
                      products.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <img
                                src={p.imageDefault}
                                alt={p.title}
                                style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 8, border: '1px solid #E2E8F0' }}
                                onError={(e) => { e.currentTarget.style.opacity = '0.25'; }}
                              />
                              <div>
                                <div style={{ fontWeight: 700, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {p.title}
                                </div>
                                <div style={{ fontSize: 11.5, color: '#64748B' }}>
                                  {p.brand} • SKU: {p.sku}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ textTransform: 'capitalize' }}>{p.category}</td>
                          <td style={{ fontWeight: 700 }}>{formatPrice(p.price || 0)}</td>
                          <td>
                            <span
                              className="vb-adm-badge"
                              style={{
                                background: p.stock <= 0 ? '#FEE2E2' : p.stock < 15 ? '#FEF3C7' : '#D1FAE5',
                                color: p.stock <= 0 ? '#B91C1C' : p.stock < 15 ? '#B45309' : '#047857'
                              }}
                            >
                              {p.stock ?? 0} in stock
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button type="button" onClick={() => openEditProduct(p)} className="vb-adm-btn-secondary" style={{ padding: '6px 10px' }} title="Edit Product">
                                <Edit2 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p)}
                                className="vb-adm-btn-secondary"
                                style={{ padding: '6px 10px', color: '#DC2626', borderColor: '#FECACA' }}
                                title="Delete Product"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {productsTotalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                  <span style={{ fontSize: 12.5, color: '#64748B' }}>
                    Page {productsPage} of {productsTotalPages}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      disabled={productsPage <= 1}
                      onClick={() => setProductsPage((p) => Math.max(1, p - 1))}
                      className="vb-adm-btn-secondary"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={productsPage >= productsTotalPages}
                      onClick={() => setProductsPage((p) => Math.min(productsTotalPages, p + 1))}
                      className="vb-adm-btn-secondary"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: INVENTORY MANAGEMENT */}
          {activeTab === 'inventory' && (
            <div className="vb-adm-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[
                    { id: 'all', label: 'All Stock' },
                    { id: 'low', label: `Low Stock (${stats.lowStockProducts || 0})` },
                    { id: 'out', label: `Out of Stock (${stats.outOfStockProducts || 0})` },
                    { id: 'in', label: 'Healthy (15+)' }
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setProductsPage(1);
                        setStockFilter(f.id);
                      }}
                      className={stockFilter === f.id ? 'vb-adm-btn-primary' : 'vb-adm-btn-secondary'}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="vb-adm-input-wrap" style={{ width: 240 }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, color: '#64748B' }} />
                  <input
                    type="text"
                    placeholder="Filter SKU / item..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="vb-adm-input"
                    style={{ paddingLeft: 32 }}
                  />
                </div>
              </div>

              <div className="vb-adm-table-wrap">
                <table className="vb-adm-table">
                  <thead>
                    <tr>
                      <th>SKU &amp; Item</th>
                      <th>Selling Price</th>
                      <th>Cost Price</th>
                      <th>Stock Level</th>
                      <th>Quick Adjust</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{p.title}</div>
                          <div style={{ fontSize: 11.5, color: '#64748B' }}>{p.sku}</div>
                        </td>
                        <td style={{ fontWeight: 700 }}>{formatPrice(p.price || 0)}</td>
                        <td>{formatPrice(p.costPrice || 0)}</td>
                        <td>
                          <span
                            className="vb-adm-badge"
                            style={{
                              background: p.stock <= 0 ? '#FEE2E2' : p.stock < 15 ? '#FEF3C7' : '#D1FAE5',
                              color: p.stock <= 0 ? '#B91C1C' : p.stock < 15 ? '#B45309' : '#047857'
                            }}
                          >
                            {p.stock <= 0 && <AlertTriangle size={12} />}
                            {p.stock ?? 0} units
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" onClick={() => handleQuickStock(p, -5)} className="vb-adm-btn-secondary" style={{ padding: '5px 9px' }}>-5</button>
                            <button type="button" onClick={() => handleQuickStock(p, 5)} className="vb-adm-btn-secondary" style={{ padding: '5px 9px' }}>+5</button>
                            <button type="button" onClick={() => handleQuickStock(p, 25)} className="vb-adm-btn-primary" style={{ padding: '5px 10px', fontSize: 12 }}>+25 Restock</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: ORDER MANAGEMENT */}
          {activeTab === 'orders' && (
            <div className="vb-adm-card">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                {['all', 'pending', 'accepted', 'processing', 'shipped', 'delivered', 'cancelled', 'rejected'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={orderStatusFilter === st ? 'vb-adm-btn-primary' : 'vb-adm-btn-secondary'}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="vb-adm-table-wrap">
                <table className="vb-adm-table">
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Customer</th>
                      <th>Payment</th>
                      <th>Total</th>
                      <th>Status</th>
                      <th>Fulfillment Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: '#64748B' }}>
                          No orders match the selected filter.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((o) => {
                        const badge = ORDER_BADGES[String(o.orderStatus || 'pending').toLowerCase()] || ORDER_BADGES.pending;
                        return (
                          <tr key={o.id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{o.id}</div>
                              <div style={{ fontSize: 11.5, color: '#64748B' }}>
                                {(o.items || []).map((i) => `${i.title} x${i.quantity}`).join(', ')}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{o.customerName}</div>
                              <div style={{ fontSize: 11.5, color: '#64748B' }}>{o.customerEmail}</div>
                            </td>
                            <td style={{ textTransform: 'uppercase', fontSize: 11.5, fontWeight: 600 }}>
                              {o.paymentMethod} • {o.paymentStatus}
                            </td>
                            <td style={{ fontWeight: 700 }}>{formatPrice(o.totalAmount || 0)}</td>
                            <td>
                              <span className="vb-adm-badge" style={{ background: badge.bg, color: badge.color }}>
                                {badge.label}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {o.orderStatus === 'pending' && (
                                  <>
                                    <button type="button" onClick={() => handleOrderStatusChange(o.id, 'accepted')} className="vb-adm-btn-primary" style={{ padding: '5px 10px', fontSize: 12 }}>
                                      Accept
                                    </button>
                                    <button type="button" onClick={() => handleOrderStatusChange(o.id, 'rejected')} className="vb-adm-btn-secondary" style={{ padding: '5px 10px', fontSize: 12, color: '#DC2626' }}>
                                      Reject
                                    </button>
                                  </>
                                )}
                                {o.orderStatus === 'accepted' && (
                                  <button type="button" onClick={() => handleOrderStatusChange(o.id, 'shipped')} className="vb-adm-btn-primary" style={{ padding: '5px 10px', fontSize: 12 }}>
                                    <Truck size={13} /> Ship
                                  </button>
                                )}
                                {(o.orderStatus === 'processing' || o.orderStatus === 'shipped') && (
                                  <button type="button" onClick={() => handleOrderStatusChange(o.id, 'delivered')} className="vb-adm-btn-primary" style={{ padding: '5px 10px', fontSize: 12, background: '#059669' }}>
                                    Mark Delivered
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: CATEGORY MANAGEMENT (Admin / Super Admin) */}
          {activeTab === 'categories' && isAdmin && (
            <div className="vb-adm-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Storefront Categories ({categories.length})</h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCatForm({ name: '', slug: '', icon: 'tag' });
                    setIsCategoryModalOpen(true);
                  }}
                  className="vb-adm-btn-primary"
                >
                  <Plus size={15} /> Add Category
                </button>
              </div>
              <div className="vb-adm-table-wrap">
                <table className="vb-adm-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Slug</th>
                      <th>Products Count</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((c) => (
                      <tr key={c.slug}>
                        <td style={{ fontWeight: 700 }}>{c.name}</td>
                        <td><code>{c.slug}</code></td>
                        <td>{c.count ?? 0}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCategory(c);
                                setCatForm({ name: c.name, slug: c.slug, icon: c.icon || 'tag' });
                                setIsCategoryModalOpen(true);
                              }}
                              className="vb-adm-btn-secondary"
                              style={{ padding: '5px 9px' }}
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(c)}
                              className="vb-adm-btn-secondary"
                              style={{ padding: '5px 9px', color: '#DC2626' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: CUSTOMER MANAGEMENT (Admin / Super Admin) */}
          {activeTab === 'customers' && isAdmin && (
            <div className="vb-adm-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Registered Customers ({customers.length})</h2>
                <div className="vb-adm-input-wrap" style={{ width: 260 }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, color: '#64748B' }} />
                  <input
                    type="text"
                    placeholder="Search customer email or name..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="vb-adm-input"
                    style={{ paddingLeft: 32 }}
                  />
                </div>
              </div>
              <div className="vb-adm-table-wrap">
                <table className="vb-adm-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Email</th>
                      <th>Orders</th>
                      <th>Total Spent</th>
                      <th>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomers.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 700 }}>{c.fullName || c.username}</td>
                        <td>{c.email}</td>
                        <td>{c.orderCount ?? 0}</td>
                        <td style={{ fontWeight: 700 }}>{formatPrice(c.totalSpent || 0)}</td>
                        <td>
                          {isSuperAdmin ? (
                            <select
                              value={c.role}
                              onChange={(e) => handleRoleChange(c.id, e.target.value)}
                              className="vb-adm-input"
                              style={{ padding: '5px 8px', fontSize: 12, width: 'auto' }}
                            >
                              <option value="customer">customer</option>
                              <option value="merchant">merchant</option>
                              <option value="admin">admin</option>
                              <option value="super_admin">super_admin</option>
                            </select>
                          ) : (
                            <span className="vb-adm-badge" style={{ background: ROLE_LABELS.customer.bg, color: ROLE_LABELS.customer.color }}>
                              Customer
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: MERCHANT & ROLE MANAGEMENT (Admin / Super Admin) */}
          {activeTab === 'merchants' && isAdmin && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="vb-adm-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                      {isSuperAdmin ? 'Merchant & Role Governance' : 'Registered Merchant Partners'}
                    </h2>
                    <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748B' }}>
                      Merchants have isolated Studio access to manage only their own products, coupons &amp; fulfillment.
                    </p>
                  </div>
                  <button type="button" onClick={() => setIsStaffModalOpen(true)} className="vb-adm-btn-primary">
                    <Plus size={15} /> {isSuperAdmin ? 'Create Merchant / Staff' : 'Onboard Merchant'}
                  </button>
                </div>

                <div className="vb-adm-table-wrap">
                  <table className="vb-adm-table">
                    <thead>
                      <tr>
                        <th>Name / Store</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Products</th>
                        <th>Sales Volume</th>
                        {isSuperAdmin && <th>Change Role</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {(isSuperAdmin ? studioUsers : merchantsOnly).map((u) => {
                        const rBadge = ROLE_LABELS[u.role] || ROLE_LABELS.customer;
                        return (
                          <tr key={u.id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{u.fullName || u.username}</div>
                              {u.storeName && <div style={{ fontSize: 11.5, color: '#64748B' }}>{u.storeName}</div>}
                            </td>
                            <td>{u.email}</td>
                            <td>
                              <span className="vb-adm-badge" style={{ background: rBadge.bg, color: rBadge.color }}>
                                {rBadge.label}
                              </span>
                            </td>
                            <td>{u.productCount ?? 0}</td>
                            <td style={{ fontWeight: 700 }}>{formatPrice(u.merchantSales || 0)}</td>
                            {isSuperAdmin && (
                              <td>
                                <select
                                  value={u.role}
                                  disabled={Number(u.id) === Number(studioUser?.id)}
                                  onChange={(e) => handleRoleChange(u.id, e.target.value)}
                                  className="vb-adm-input"
                                  style={{ padding: '5px 8px', fontSize: 12, width: 'auto' }}
                                >
                                  <option value="customer">customer</option>
                                  <option value="merchant">merchant</option>
                                  <option value="admin">admin</option>
                                  <option value="super_admin">super_admin</option>
                                </select>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: COUPONS & DISCOUNTS */}
          {activeTab === 'coupons' && (
            <div className="vb-adm-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Coupons &amp; Promotional Codes ({coupons.length})</h2>
                  <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748B' }}>
                    Create and control discount campaigns backed by database records.
                  </p>
                </div>
                <button type="button" onClick={() => setIsCouponModalOpen(true)} className="vb-adm-btn-primary">
                  <Plus size={15} /> Create Coupon
                </button>
              </div>
              <div className="vb-adm-table-wrap">
                <table className="vb-adm-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Discount</th>
                      <th>Min Order</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coupons.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: 28, color: '#64748B' }}>
                          No coupons created yet. Click &quot;+ Create Coupon&quot; to add one.
                        </td>
                      </tr>
                    ) : (
                      coupons.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <div style={{ fontWeight: 800, color: '#1D4ED8' }}>{c.code}</div>
                            {c.description && <div style={{ fontSize: 11.5, color: '#64748B' }}>{c.description}</div>}
                          </td>
                          <td style={{ fontWeight: 700 }}>
                            {c.discountType === 'fixed' ? formatPrice(c.discountValue) : `${c.discountValue}% OFF`}
                          </td>
                          <td>{formatPrice(c.minOrderAmount || 0)}</td>
                          <td>
                            <span
                              className="vb-adm-badge"
                              style={{
                                background: c.active ? '#D1FAE5' : '#F1F5F9',
                                color: c.active ? '#047857' : '#64748B'
                              }}
                            >
                              {c.active ? 'Active' : 'Paused'}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button type="button" onClick={() => handleToggleCoupon(c)} className="vb-adm-btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }}>
                                {c.active ? 'Pause' : 'Activate'}
                              </button>
                              <button type="button" onClick={() => handleDeleteCoupon(c)} className="vb-adm-btn-secondary" style={{ padding: '5px 10px', color: '#DC2626' }}>
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* PRODUCT CREATE/EDIT MODAL */}
      {isProductModalOpen && (
        <div className="vb-adm-modal-backdrop" onClick={() => setIsProductModalOpen(false)}>
          <div className="vb-adm-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 800 }}>
              {editingProduct ? `Edit Product #${editingProduct.id}` : 'Add New Catalog Product'}
            </h3>
            <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                type="text"
                required
                placeholder="Product Title"
                value={productForm.title}
                onChange={(e) => setProductForm({ ...productForm, title: e.target.value })}
                className="vb-adm-input"
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <input
                  type="text"
                  placeholder="Brand"
                  value={productForm.brand}
                  onChange={(e) => setProductForm({ ...productForm, brand: e.target.value })}
                  className="vb-adm-input"
                />
                <input
                  type="text"
                  required
                  placeholder="Category slug (e.g. electronics)"
                  value={productForm.category}
                  onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                  className="vb-adm-input"
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Selling Price"
                  value={productForm.price}
                  onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                  className="vb-adm-input"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="MRP / Original"
                  value={productForm.originalPrice}
                  onChange={(e) => setProductForm({ ...productForm, originalPrice: e.target.value })}
                  className="vb-adm-input"
                />
                <input
                  type="number"
                  required
                  placeholder="Stock Qty"
                  value={productForm.stock}
                  onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })}
                  className="vb-adm-input"
                />
              </div>
              <input
                type="text"
                placeholder="Product Image URL (/images/products/...)"
                value={productForm.imageDefault}
                onChange={(e) => setProductForm({ ...productForm, imageDefault: e.target.value, imageHover: e.target.value })}
                className="vb-adm-input"
              />
              <textarea
                rows={3}
                placeholder="Product description..."
                value={productForm.description}
                onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                className="vb-adm-input"
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" onClick={() => setIsProductModalOpen(false)} className="vb-adm-btn-secondary">Cancel</button>
                <button type="submit" className="vb-adm-btn-primary">
                  {editingProduct ? 'Save Changes' : 'Publish Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CATEGORY MODAL */}
      {isCategoryModalOpen && (
        <div className="vb-adm-modal-backdrop" onClick={() => setIsCategoryModalOpen(false)}>
          <div className="vb-adm-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 800 }}>
              {editingCategory ? 'Edit Category' : 'Add Storefront Category'}
            </h3>
            <form onSubmit={handleSaveCategory} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                type="text"
                required
                placeholder="Category Name (e.g. Smart Home)"
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                className="vb-adm-input"
              />
              {!editingCategory && (
                <input
                  type="text"
                  placeholder="Slug (auto-generated if empty)"
                  value={catForm.slug}
                  onChange={(e) => setCatForm({ ...catForm, slug: e.target.value })}
                  className="vb-adm-input"
                />
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" onClick={() => setIsCategoryModalOpen(false)} className="vb-adm-btn-secondary">Cancel</button>
                <button type="submit" className="vb-adm-btn-primary">Save Category</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MERCHANT / STAFF MODAL */}
      {isStaffModalOpen && (
        <div className="vb-adm-modal-backdrop" onClick={() => setIsStaffModalOpen(false)}>
          <div className="vb-adm-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 800 }}>
              Create Merchant / Studio Account
            </h3>
            <form onSubmit={handleCreateStaff} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                type="text"
                required
                placeholder="Full Name"
                value={staffForm.fullName}
                onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="email"
                required
                placeholder="Work Email Address"
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="text"
                placeholder="Store / Brand Name (for Merchants)"
                value={staffForm.storeName}
                onChange={(e) => setStaffForm({ ...staffForm, storeName: e.target.value })}
                className="vb-adm-input"
              />
              <input
                type="password"
                required
                placeholder="Strong Password (min 8 chars + letters & numbers)"
                value={staffForm.password}
                onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                className="vb-adm-input"
              />
              {isSuperAdmin && (
                <select
                  value={staffForm.role}
                  onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                  className="vb-adm-input"
                >
                  <option value="merchant">Merchant Partner</option>
                  <option value="admin">Administrator</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" onClick={() => setIsStaffModalOpen(false)} className="vb-adm-btn-secondary">Cancel</button>
                <button type="submit" className="vb-adm-btn-primary">Create Account</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COUPON MODAL */}
      {isCouponModalOpen && (
        <div className="vb-adm-modal-backdrop" onClick={() => setIsCouponModalOpen(false)}>
          <div className="vb-adm-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 800 }}>Create Discount Coupon</h3>
            <form onSubmit={handleCreateCoupon} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                type="text"
                required
                placeholder="Coupon Code (e.g. VIBE20)"
                value={couponForm.code}
                onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
                className="vb-adm-input"
              />
              <input
                type="text"
                placeholder="Short Description"
                value={couponForm.description}
                onChange={(e) => setCouponForm({ ...couponForm, description: e.target.value })}
                className="vb-adm-input"
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <select
                  value={couponForm.discountType}
                  onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value })}
                  className="vb-adm-input"
                >
                  <option value="percent">Percent (%)</option>
                  <option value="fixed">Fixed INR (₹)</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Value"
                  value={couponForm.discountValue}
                  onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })}
                  className="vb-adm-input"
                />
              </div>
              <input
                type="number"
                min={0}
                placeholder="Minimum Order Amount (₹)"
                value={couponForm.minOrderAmount}
                onChange={(e) => setCouponForm({ ...couponForm, minOrderAmount: e.target.value })}
                className="vb-adm-input"
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" onClick={() => setIsCouponModalOpen(false)} className="vb-adm-btn-secondary">Cancel</button>
                <button type="submit" className="vb-adm-btn-primary">Save Coupon</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
