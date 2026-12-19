import React, { createContext, useContext, useState, useEffect } from 'react';

const ShopContext = createContext();

const readStoredItem = (key) => {
  try {
    return localStorage.getItem(key) || sessionStorage.getItem(key) || null;
  } catch {
    return null;
  }
};

export const ShopProvider = ({ children }) => {
  // 1. Auth & JWT State
  const [user, setUser] = useState(() => {
    try {
      const saved = readStoredItem('vibe_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState(() => readStoredItem('vibe_token'));

  // 1b. Completely Separate VibeBazzar ReLoved User Auth & Session State
  const [relovedUser, setRelovedUser] = useState(() => {
    try {
      const saved = readStoredItem('reloved_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [relovedToken, setRelovedToken] = useState(() => readStoredItem('reloved_token'));
  const [relovedAuthPrompt, setRelovedAuthPrompt] = useState('');
  const [pendingRelovedRedirect, setPendingRelovedRedirect] = useState(null);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState(() => {
    try {
      const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      return p === '/signup' || p === '/register' ? 'register' : 'login';
    } catch {
      return 'login';
    }
  }); // 'login' | 'register' | 'forgot' | 'reset'
  const [recoverySession, setRecoverySession] = useState(null);
  const [pendingAuthRedirect, setPendingAuthRedirect] = useState(null);
  const [authPromptMessage, setAuthPromptMessage] = useState('');
  const [accountTab, setAccountTab] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return sp.get('tab') || 'overview';
    } catch {
      return 'overview';
    }
  });

  const PROTECTED_PAGES = ['account', 'orders', 'wishlist', 'addresses'];
  const isRelovedProtectedPath = (pathStr) => {
    const clean = String(pathStr || '').toLowerCase().split('?')[0].replace(/\/+$/, '');
    if (
      clean === '/reloved/sell' ||
      clean === '/reloved/messages' ||
      clean === '/reloved/wishlist' ||
      clean === '/reloved/account'
    ) {
      return true;
    }
    return [
      '/reloved/seller/dashboard',
      '/reloved/seller/listings',
      '/reloved/seller/messages',
      '/reloved/seller/offers'
    ].some((p) => clean === p || clean.startsWith(`${p}/`));
  };

  // Helper to parse current browser URL route (/category/:slug, /search?q=..., /product/:id, /reloved/*)
  const parseLocationRoute = () => {
    try {
      const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
      const lower = rawPath.toLowerCase();
      const params = new URLSearchParams(window.location.search);

      if (lower === '/reloved' || lower.startsWith('/reloved/')) {
        return {
          page: 'reloved',
          relovedPath: rawPath,
          relovedQuery: window.location.search || '',
          categorySlug: 'all',
          productId: null,
          query: ''
        };
      }
      if (lower.startsWith('/category/')) {
        const slug = decodeURIComponent(lower.slice('/category/'.length)) || 'all';
        return { page: 'category', relovedPath: '/reloved', relovedQuery: '', categorySlug: slug, productId: null, query: '' };
      }
      if (lower.startsWith('/product/')) {
        const rawKey = decodeURIComponent(rawPath.slice('/product/'.length)).split('/')[0];
        const pid = /^\d+$/.test(rawKey) ? parseInt(rawKey, 10) : rawKey;
        return { page: pid ? 'product' : 'home', relovedPath: '/reloved', relovedQuery: '', categorySlug: 'all', productId: pid || null, query: '' };
      }
      if (lower === '/search') {
        return {
          page: 'search',
          relovedPath: '/reloved',
          relovedQuery: '',
          categorySlug: (params.get('category') || 'all').toLowerCase(),
          productId: null,
          query: params.get('q') || ''
        };
      }

      const clean = lower.replace(/^\//, '');
      if (clean === 'signup' || clean === 'register') {
        return { page: 'login', relovedPath: '/reloved', relovedQuery: '', categorySlug: 'all', productId: null, query: '' };
      }
      if (['login', 'admin', 'deals', 'orders', 'wishlist', 'support', 'account', 'addresses'].includes(clean)) {
        return { page: clean, relovedPath: '/reloved', relovedQuery: '', categorySlug: 'all', productId: null, query: '' };
      }
      return { page: 'home', relovedPath: '/reloved', relovedQuery: '', categorySlug: 'all', productId: null, query: '' };
    } catch {
      return { page: 'home', relovedPath: '/reloved', relovedQuery: '', categorySlug: 'all', productId: null, query: '' };
    }
  };

  const initialRoute = parseLocationRoute();

  // 4. Navigation View / Pages with URL Synchronization
  const [activePage, setActivePageState] = useState(() => {
    if (!user && !token && PROTECTED_PAGES.includes(initialRoute.page)) {
      return 'login';
    }
    return initialRoute.page;
  });
  const [relovedPath, setRelovedPath] = useState(() => {
    if (initialRoute.page === 'reloved' && !relovedUser && !relovedToken && isRelovedProtectedPath(initialRoute.relovedPath)) {
      return '/reloved/login';
    }
    return initialRoute.relovedPath || '/reloved';
  });
  const [relovedQuery, setRelovedQuery] = useState(initialRoute.relovedQuery || '');
  const [activeCategorySlug, setActiveCategorySlug] = useState(initialRoute.categorySlug);
  const [activeProductId, setActiveProductId] = useState(initialRoute.productId);
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState(initialRoute.query);

  // Save initial protected deep-link redirect target & handle Supabase email confirmation / password recovery callbacks
  useEffect(() => {
    if (!user && !token && PROTECTED_PAGES.includes(initialRoute.page)) {
      setPendingAuthRedirect({ type: 'page', page: initialRoute.page });
      setAuthPromptMessage('Please login with your email and password to view your account.');
      if (typeof window !== 'undefined') {
        window.history.replaceState({ page: 'login' }, '', '/login');
      }
    } else if (
      initialRoute.page === 'reloved' &&
      !relovedUser &&
      !relovedToken &&
      isRelovedProtectedPath(initialRoute.relovedPath)
    ) {
      setPendingRelovedRedirect(`${initialRoute.relovedPath}${initialRoute.relovedQuery || ''}`);
      setRelovedAuthPrompt('Please sign in or create your separate ReLoved account to continue.');
      if (typeof window !== 'undefined') {
        window.history.replaceState({ page: 'reloved', relovedUrl: '/reloved/login' }, '', '/reloved/login');
      }
    }

    if (typeof window === 'undefined') return;
    const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
    const hashParams = new URLSearchParams(rawHash);
    const searchParams = new URLSearchParams(window.location.search);

    const accessToken = hashParams.get('access_token') || '';
    const authCode = searchParams.get('code') || '';
    const tokenHash = searchParams.get('token_hash') || hashParams.get('token_hash') || '';
    const linkType = String(hashParams.get('type') || searchParams.get('type') || 'signup').toLowerCase();
    const linkErr = hashParams.get('error_description') || searchParams.get('error_description') || '';

    if (linkErr) {
      window.history.replaceState(null, '', '/login');
      setAuthPromptMessage(linkErr);
      setActivePageState('login');
      return;
    }

    if (accessToken || authCode || tokenHash) {
      window.history.replaceState(null, '', '/login');

      if (linkType === 'recovery') {
        setRecoverySession({ accessToken, code: authCode, tokenHash, type: 'recovery' });
        setAuthMode('reset');
        setAuthPromptMessage('');
        setActivePageState('login');
        return;
      }

      fetch('/api/auth/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ accessToken, code: authCode, tokenHash, type: linkType })
      })
        .then(async (res) => ({ ok: res.ok, data: await res.json() }))
        .then(({ ok, data }) => {
          if (ok && data?.success && data?.user) {
            loginUser(data.user, data.token, true);
          } else {
            setAuthPromptMessage(
              data?.message || data?.error || 'Email verification link has expired. Please login or sign up again.'
            );
            setActivePageState('login');
          }
        })
        .catch(() => {
          setAuthPromptMessage('Could not verify confirmation link. Please sign in below.');
          setActivePageState('login');
        });
    }
  }, []);

  const navigateReloved = (targetUrl = '/reloved', customAuthMsg = '') => {
    const raw = String(targetUrl || '/reloved');
    const [rawPathOnly, rawSearch = ''] = raw.split('?');
    const cleanPath = rawPathOnly.replace(/\/+$/, '') || '/reloved';
    const fullUrl = rawSearch ? `${cleanPath}?${rawSearch}` : cleanPath;

    if (isRelovedProtectedPath(cleanPath) && !relovedUser) {
      setPendingRelovedRedirect(fullUrl);
      setRelovedAuthPrompt(
        customAuthMsg || 'Please sign in or create your separate VibeBazzar ReLoved account to continue.'
      );
      setRelovedPath('/reloved/login');
      setRelovedQuery('');
      setActivePageState('reloved');
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: 'reloved', relovedUrl: '/reloved/login' }, '', '/reloved/login');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }

    setRelovedPath(cleanPath);
    setRelovedQuery(rawSearch ? `?${rawSearch}` : '');
    setActivePageState('reloved');
    setRelovedAuthPrompt('');
    if (typeof window !== 'undefined') {
      if (`${window.location.pathname}${window.location.search}` !== fullUrl) {
        window.history.pushState({ page: 'reloved', relovedUrl: fullUrl }, '', fullUrl);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  };

  const setActivePage = (page, updateUrl = true) => {
    if (PROTECTED_PAGES.includes(page) && !user) {
      setPendingAuthRedirect({ type: 'page', page });
      setAuthPromptMessage('Please login with your email to continue.');
      setActivePageState('login');
      if (updateUrl && typeof window !== 'undefined') {
        window.history.pushState({ page: 'login' }, '', '/login');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setActivePageState(page);
    if (page !== 'login') {
      setAuthPromptMessage('');
    }
    if (updateUrl && typeof window !== 'undefined') {
      const newPath = page === 'home' ? '/' : `/${page}`;
      if (window.location.pathname !== newPath || window.location.search) {
        window.history.pushState({ page }, '', newPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const requireAuthForPage = (pageName, customMsg = '') => {
    if (user) {
      setActivePage(pageName);
      return true;
    }
    setPendingAuthRedirect({ type: 'page', page: pageName });
    setAuthPromptMessage(customMsg || 'Please login with your email to access this section.');
    setActivePageState('login');
    if (typeof window !== 'undefined') {
      window.history.pushState({ page: 'login' }, '', '/login');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return false;
  };

  const openCategoryPage = (slug) => {
    if (!slug || slug === 'all') {
      setSelectedCategory('all');
      setActiveCategorySlug('all');
      setActivePage('home');
      return;
    }
    const clean = String(slug).toLowerCase();
    setSelectedCategory(clean);
    setActiveCategorySlug(clean);
    setActivePageState('category');
    if (typeof window !== 'undefined') {
      const url = `/category/${encodeURIComponent(clean)}`;
      if (window.location.pathname !== url) {
        window.history.pushState({ page: 'category', slug: clean }, '', url);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSearchPage = (q, cat = 'all') => {
    const cleanQ = String(q || '').trim();
    const cleanCat = String(cat || 'all').toLowerCase();
    setSearchQuery(cleanQ);
    setSubmittedSearchQuery(cleanQ);
    setSelectedCategory(cleanCat);
    setActiveCategorySlug(cleanCat);
    setActivePageState('search');
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams();
      if (cleanQ) sp.set('q', cleanQ);
      if (cleanCat && cleanCat !== 'all') sp.set('category', cleanCat);
      const url = `/search${sp.toString() ? `?${sp.toString()}` : ''}`;
      window.history.pushState({ page: 'search', q: cleanQ, cat: cleanCat }, '', url);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handlePopState = () => {
      const next = parseLocationRoute();
      if (PROTECTED_PAGES.includes(next.page) && !user) {
        setPendingAuthRedirect({ type: 'page', page: next.page });
        setAuthPromptMessage('Please login with your email to continue.');
        setActivePageState('login');
        return;
      }
      if (next.page === 'reloved' && isRelovedProtectedPath(next.relovedPath) && !relovedUser) {
        setPendingRelovedRedirect(`${next.relovedPath}${next.relovedQuery || ''}`);
        setRelovedAuthPrompt('Please sign in with your ReLoved account to continue.');
        setRelovedPath('/reloved/login');
        setRelovedQuery('');
        setActivePageState('reloved');
        return;
      }
      setActivePageState(next.page);
      if (next.page === 'reloved') {
        setRelovedPath(next.relovedPath || '/reloved');
        setRelovedQuery(next.relovedQuery || '');
      }
      setActiveCategorySlug(next.categorySlug);
      setActiveProductId(next.productId);
      setSubmittedSearchQuery(next.query);
      if (next.page === 'search') {
        setSearchQuery(next.query);
      }
      if (next.categorySlug) {
        setSelectedCategory(next.categorySlug);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user, relovedUser]);

  // Verify separate ReLoved session via reloved_token OR vb_reloved_session cookie (NEVER Storefront vb_session)
  useEffect(() => {
    const headers = relovedToken ? { Authorization: `Bearer ${relovedToken}` } : {};
    fetch('/api/reloved/auth/me', {
      credentials: 'include',
      headers
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && data.user) {
          setRelovedUser(data.user);
          try {
            if (sessionStorage.getItem('reloved_token') && !localStorage.getItem('reloved_token')) {
              sessionStorage.setItem('reloved_user', JSON.stringify(data.user));
            } else {
              localStorage.setItem('reloved_user', JSON.stringify(data.user));
            }
          } catch {}
        } else if (relovedUser || relovedToken) {
          setRelovedUser(null);
          setRelovedToken(null);
          try {
            localStorage.removeItem('reloved_user');
            localStorage.removeItem('reloved_token');
            sessionStorage.removeItem('reloved_user');
            sessionStorage.removeItem('reloved_token');
          } catch {}
        }
      })
      .catch(() => {});
  }, [relovedToken]);

  const loginReloved = (userData, authTok, rememberMe = true) => {
    setRelovedUser(userData);
    setRelovedToken(authTok);
    setRelovedAuthPrompt('');
    try {
      localStorage.removeItem('reloved_user');
      localStorage.removeItem('reloved_token');
      sessionStorage.removeItem('reloved_user');
      sessionStorage.removeItem('reloved_token');
      const targetStorage = rememberMe ? localStorage : sessionStorage;
      targetStorage.setItem('reloved_user', JSON.stringify(userData));
      if (authTok) targetStorage.setItem('reloved_token', authTok);
    } catch {}

    const dest = pendingRelovedRedirect || '/reloved/account';
    setPendingRelovedRedirect(null);
    const [pOnly, sOnly = ''] = String(dest).split('?');
    setRelovedPath(pOnly || '/reloved/account');
    setRelovedQuery(sOnly ? `?${sOnly}` : '');
    setActivePageState('reloved');
    if (typeof window !== 'undefined') {
      window.history.pushState({ page: 'reloved', relovedUrl: dest }, '', dest);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateRelovedUser = (nextUser) => {
    setRelovedUser(nextUser);
    try {
      if (sessionStorage.getItem('reloved_user') && !localStorage.getItem('reloved_user')) {
        sessionStorage.setItem('reloved_user', JSON.stringify(nextUser));
      } else {
        localStorage.setItem('reloved_user', JSON.stringify(nextUser));
      }
    } catch {}
  };

  const logoutReloved = (redirectUrl = '/reloved') => {
    const activeTok = relovedToken;
    fetch('/api/reloved/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: activeTok ? { Authorization: `Bearer ${activeTok}` } : {}
    }).catch(() => {});
    setRelovedUser(null);
    setRelovedToken(null);
    try {
      localStorage.removeItem('reloved_user');
      localStorage.removeItem('reloved_token');
      sessionStorage.removeItem('reloved_user');
      sessionStorage.removeItem('reloved_token');
    } catch {}
    if (redirectUrl) {
      setRelovedPath(redirectUrl);
      setRelovedQuery('');
      setActivePageState('reloved');
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: 'reloved', relovedUrl: redirectUrl }, '', redirectUrl);
      }
    }
  };

  const persistUserToActiveStorage = (nextUser) => {
    try {
      if (sessionStorage.getItem('vibe_token') || (sessionStorage.getItem('vibe_user') && !localStorage.getItem('vibe_user'))) {
        sessionStorage.setItem('vibe_user', JSON.stringify(nextUser));
      } else {
        localStorage.setItem('vibe_user', JSON.stringify(nextUser));
      }
    } catch {}
  };

  // Verify session & hydrate persisted cart + wishlist via Bearer token OR HttpOnly cookie
  useEffect(() => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    fetch('/api/auth/me', {
      credentials: 'include',
      headers
    })
      .then((res) => {
        if (res.status === 401) {
          if (user || token) logout(false);
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data && data.success && data.user) {
          setUser(data.user);
          persistUserToActiveStorage(data.user);

          fetch('/api/cart', { credentials: 'include', headers })
            .then((r) => (r.ok ? r.json() : null))
            .then((cData) => {
              if (cData?.success && Array.isArray(cData.data) && cData.data.length > 0) {
                setCart(cData.data);
              }
            })
            .catch(() => {});

          fetch('/api/auth/wishlist', { credentials: 'include', headers })
            .then((r) => (r.ok ? r.json() : null))
            .then((wData) => {
              if (wData?.success && Array.isArray(wData.data) && wData.data.length > 0) {
                setWishlist(wData.data);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [token]);

  const updateCurrentUser = (nextUser) => {
    setUser(nextUser);
    try {
      if (sessionStorage.getItem('vibe_user') && !localStorage.getItem('vibe_user')) {
        sessionStorage.setItem('vibe_user', JSON.stringify(nextUser));
      } else {
        localStorage.setItem('vibe_user', JSON.stringify(nextUser));
      }
    } catch {}
  };

  const loginUser = async (userData, userToken, rememberMe = true) => {
    setUser(userData);
    setToken(userToken);
    try {
      localStorage.removeItem('vibe_user');
      localStorage.removeItem('vibe_token');
      sessionStorage.removeItem('vibe_user');
      sessionStorage.removeItem('vibe_token');
      const targetStorage = rememberMe ? localStorage : sessionStorage;
      targetStorage.setItem('vibe_user', JSON.stringify(userData));
      if (userToken) {
        targetStorage.setItem('vibe_token', userToken);
      }
    } catch {}
    setIsAuthModalOpen(false);
    setAuthPromptMessage('');
    setRecoverySession(null);

    const guestCartSnapshot = [...cart];
    const guestWishlistSnapshot = [...wishlist];
    const authHeaders = {
      'Content-Type': 'application/json',
      ...(userToken ? { Authorization: `Bearer ${userToken}` } : {})
    };

    // Sync guest cart & wishlist without blocking instant UI redirect
    (async () => {
      try {
        if (guestCartSnapshot.length > 0) {
          const syncRes = await fetch('/api/cart/sync', {
            method: 'POST',
            credentials: 'include',
            headers: authHeaders,
            body: JSON.stringify({ items: guestCartSnapshot, mergeGuest: true })
          });
          const syncData = await syncRes.json();
          if (syncData?.success && Array.isArray(syncData.data) && syncData.data.length > 0) {
            setCart(syncData.data);
            return;
          }
        }
        const cartRes = await fetch('/api/cart', {
          credentials: 'include',
          headers: userToken ? { Authorization: `Bearer ${userToken}` } : {}
        });
        const cartData = await cartRes.json();
        if (cartData?.success && Array.isArray(cartData.data) && cartData.data.length > 0) {
          setCart(cartData.data);
        }
      } catch {}
    })();

    (async () => {
      try {
        const wlRes = await fetch('/api/auth/wishlist/sync', {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders,
          body: JSON.stringify({ items: guestWishlistSnapshot })
        });
        const wlData = await wlRes.json();
        if (wlData?.success && Array.isArray(wlData.data) && wlData.data.length > 0) {
          setWishlist(wlData.data);
        }
      } catch {}
    })();

    // Consume protected redirect target cleanly
    const target = pendingAuthRedirect;
    setPendingAuthRedirect(null);

    if (target?.type === 'checkout') {
      const destPage = target.returnPage && target.returnPage !== 'login' ? target.returnPage : 'home';
      setActivePageState(destPage);
      if (typeof window !== 'undefined') {
        const destUrl = target.returnPath && target.returnPath !== '/login' ? target.returnPath : '/';
        window.history.pushState({ page: destPage }, '', destUrl);
      }
      setIsCheckoutOpen(true);
      return;
    }

    if (target?.type === 'reloved' && target.relovedUrl) {
      const raw = String(target.relovedUrl);
      const [pOnly, sOnly = ''] = raw.split('?');
      setRelovedPath(pOnly || '/reloved');
      setRelovedQuery(sOnly ? `?${sOnly}` : '');
      setActivePageState('reloved');
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: 'reloved', relovedUrl: raw }, '', raw);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (target?.type === 'page' && target.page) {
      setActivePageState(target.page);
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: target.page }, '', `/${target.page}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (activePage === 'login') {
      setActivePageState('home');
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: 'home' }, '', '/');
      }
    }
  };

  const logout = (redirectHome = true) => {
    const activeToken = token;
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {}
    }).catch(() => {});

    setUser(null);
    setToken(null);
    setIsCheckoutOpen(false);
    localStorage.removeItem('vibe_user');
    localStorage.removeItem('vibe_token');
    try {
      sessionStorage.removeItem('vibe_user');
      sessionStorage.removeItem('vibe_token');
    } catch {}

    if (redirectHome && PROTECTED_PAGES.includes(activePage)) {
      setActivePageState('home');
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: 'home' }, '', '/');
      }
    }
  };

  // 2. Theme State (Light / Dark)
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('vibe_theme') || 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('vibe_theme', theme);
    } catch {}
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  // 3. Currency State (Default INR ₹)
  const [currency, setCurrency] = useState(() => {
    try {
      return localStorage.getItem('vibe_currency') || 'INR';
    } catch {
      return 'INR';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('vibe_currency', currency);
    } catch {}
  }, [currency]);

  const formatPrice = (amount) => {
    const val = Number(amount) || 0;
    if (currency === 'INR') {
      return `₹${val.toLocaleString('en-IN')}`;
    } else if (currency === 'USD') {
      return `$${(val / 86).toFixed(2)}`;
    } else if (currency === 'EUR') {
      return `€${(val / 92).toFixed(2)}`;
    }
    return `₹${val.toLocaleString('en-IN')}`;
  };

  const currencySymbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';


  // 5. Cart State
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('vibe_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // 6. Wishlist State
  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = localStorage.getItem('vibe_wishlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // 6b. Recently Viewed State (persisted locally)
  const [recentlyViewed, setRecentlyViewed] = useState(() => {
    try {
      const saved = localStorage.getItem('vibe_recently_viewed');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [deliveryLocation, setDeliveryLocationState] = useState(() => {
    const fallback = {
      formattedAddress: 'Navi Peth, Jalgaon, Maharashtra 425001',
      addressLine1: 'Navi Peth',
      area: 'Navi Peth',
      city: 'Jalgaon',
      state: 'Maharashtra',
      pincode: '425001',
      latitude: 21.0077,
      longitude: 75.5626,
      label: 'Home',
      deliveryAvailable: true,
      estimatedDelivery: 'Express Delivery by Tomorrow',
      codAvailable: true
    };
    try {
      const saved = localStorage.getItem('vibe_delivery_location');
      return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
    } catch {
      return fallback;
    }
  });

  const setDeliveryLocation = (nextLocation) => {
    setDeliveryLocationState((prev) => {
      const updated = typeof nextLocation === 'function' ? nextLocation(prev) : { ...prev, ...nextLocation };
      try {
        localStorage.setItem('vibe_delivery_location', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // 7. Global Modals & Controls
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [isNewsletterOpen, setIsNewsletterOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialRoute.query || '');
  const [selectedCategory, setSelectedCategory] = useState(initialRoute.categorySlug || 'all');
  const [toast, setToast] = useState({
    visible: true,
    title: 'Vibe Pulse AMOLED Fitness Smartwatch',
    message: 'Someone in Bengaluru just bought',
    time: 'Just now',
    image: '/images/products/accessories/amoled-bluetooth-smartwatch.webp'
  });

  useEffect(() => {
    localStorage.setItem('vibe_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('vibe_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    try {
      localStorage.setItem('vibe_recently_viewed', JSON.stringify(recentlyViewed));
    } catch {}
  }, [recentlyViewed]);

  const trackRecentlyViewed = (product) => {
    if (!product || !product.id) return;
    setRecentlyViewed((prev) => {
      const filtered = prev.filter((item) => item.id !== product.id);
      return [product, ...filtered].slice(0, 8);
    });
  };

  // Cart operations
  const addToCart = (product, quantity = 1) => {
    trackRecentlyViewed(product);
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === product.id);
      if (existing) {
        return prevCart.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [...prevCart, { ...product, quantity }];
    });

    // If authenticated, sync with Supabase PostgreSQL
    if (token) {
      fetch('/api/cart/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ productId: product.id, quantity })
      }).catch(() => {});
    }

    setToast({
      visible: true,
      title: product.title,
      message: 'Item added to Cart',
      time: 'Just now',
      image: product.imageDefault || '/images/products/fashion/mens-winter-bomber-jacket.webp'
    });
  };

  const openProtectedCheckout = () => {
    setIsCartOpen(false);
    if (!user) {
      setPendingAuthRedirect({
        type: 'checkout',
        returnPage: activePage,
        returnPath: typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/'
      });
      setAuthPromptMessage('Login with your email to proceed to secure Checkout.');
      setActivePageState('login');
      if (typeof window !== 'undefined') {
        window.history.pushState({ page: 'login' }, '', '/login');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setIsCheckoutOpen(true);
  };

  // Immediate "Buy Now" flow (preserves cart and redirects guest cleanly through Login -> Checkout)
  const buyNow = (product, quantity = 1) => {
    addToCart(product, quantity);
    openProtectedCheckout();
  };

  const removeFromCart = (productId) => {
    setCart((prev) => prev.filter((item) => item.id !== productId));
    if (token) {
      fetch(`/api/cart/${productId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => {});
    }
  };

  const updateQuantity = (productId, delta) => {
    const targetItem = cart.find((item) => item.id === productId);
    if (!targetItem) return;

    const maxStock = targetItem.stock !== undefined && targetItem.stock !== null ? targetItem.stock : 100;
    const rawNextQty = targetItem.quantity + delta;
    const nextQty = delta > 0 ? Math.min(rawNextQty, maxStock) : rawNextQty;

    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === productId) {
            return nextQty > 0 ? { ...item, quantity: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );

    if (token) {
      if (nextQty <= 0) {
        fetch(`/api/cart/${productId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => {});
      } else {
        fetch(`/api/cart/${productId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ quantity: nextQty })
        }).catch(() => {});
      }
    }
  };

  const clearCart = () => {
    setCart([]);
    if (token) {
      fetch('/api/cart', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => {});
    }
  };

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const openAccountTab = (tabName = 'overview') => {
    setAccountTab(tabName);
    if (user) {
      setActivePageState('account');
      if (typeof window !== 'undefined') {
        const url = tabName && tabName !== 'overview' ? `/account?tab=${encodeURIComponent(tabName)}` : '/account';
        window.history.pushState({ page: 'account', tab: tabName }, '', url);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return true;
    }
    return requireAuthForPage('account', 'Please login with your email to access your VibeBazzar account.');
  };

  // Wishlist operations (persisted to localStorage + Supabase user wishlist when logged in)
  const toggleWishlist = (product) => {
    if (!product?.id) return;
    const exists = wishlist.some((item) => item.id === product.id);
    setWishlist((prev) => {
      if (prev.some((item) => item.id === product.id)) {
        return prev.filter((item) => item.id !== product.id);
      }
      return [...prev, product];
    });
    if (user || token) {
      fetch(`/api/auth/wishlist/${product.id}`, {
        method: exists ? 'DELETE' : 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      }).catch(() => {});
    }
  };

  const isInWishlist = (productId) => wishlist.some((item) => item.id === productId);

  // Quick view & Product Details Page navigation
  const openQuickView = (product) => {
    trackRecentlyViewed(product);
    setQuickViewProduct(product);
  };
  const closeQuickView = () => setQuickViewProduct(null);

  const openProductPage = (productOrId) => {
    const isObj = typeof productOrId === 'object' && productOrId !== null;
    const routeKey = isObj ? (productOrId.slug || productOrId.id) : productOrId;
    if (!routeKey) return;
    if (isObj && productOrId?.title) {
      trackRecentlyViewed(productOrId);
    }
    setActiveProductId(routeKey);
    setActivePageState('product');
    if (typeof window !== 'undefined') {
      const url = `/product/${encodeURIComponent(String(routeKey))}`;
      if (window.location.pathname !== url) {
        window.history.pushState({ page: 'product', id: routeKey }, '', url);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <ShopContext.Provider
      value={{
        user,
        token,
        loginUser,
        updateCurrentUser,
        logout,
        relovedUser,
        relovedToken,
        loginReloved,
        updateRelovedUser,
        logoutReloved,
        relovedAuthPrompt,
        setRelovedAuthPrompt,
        requireAuthForPage,
        openProtectedCheckout,
        authPromptMessage,
        setAuthPromptMessage,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authMode,
        setAuthMode,
        recoverySession,
        setRecoverySession,
        theme,
        toggleTheme,
        currency,
        setCurrency,
        currencySymbol,
        formatPrice,
        activePage,
        setActivePage,
        relovedPath,
        relovedQuery,
        navigateReloved,
        accountTab,
        setAccountTab,
        openAccountTab,
        activeCategorySlug,
        openCategoryPage,
        activeProductId,
        openProductPage,
        submittedSearchQuery,
        openSearchPage,
        cart,
        cartCount,
        cartTotal,
        addToCart,
        buyNow,
        removeFromCart,
        updateQuantity,
        clearCart,
        wishlist,
        wishlistCount: wishlist.length,
        toggleWishlist,
        isInWishlist,
        recentlyViewed,
        trackRecentlyViewed,
        deliveryLocation,
        setDeliveryLocation,
        isLocationModalOpen,
        setIsLocationModalOpen,
        isCartOpen,
        setIsCartOpen,
        isCheckoutOpen,
        setIsCheckoutOpen,
        quickViewProduct,
        openQuickView,
        closeQuickView,
        isNewsletterOpen,
        setIsNewsletterOpen,
        toast,
        setToast,
        searchQuery,
        setSearchQuery,
        selectedCategory,
        setSelectedCategory
      }}
    >
      {children}
    </ShopContext.Provider>
  );
};

export const useShop = () => {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
};
