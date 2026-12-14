import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Wallet,
  CreditCard,
  Receipt,
  Truck,
  Sparkles,
  ShoppingBag,
  ArrowUpRight,
  Compass,
  Clock,
  Tag,
  Award,
  Bot,
  Package,
  CheckCircle2,
  XCircle
} from 'lucide-react';

const STATUS_META = [
  { key: 'pending', label: 'Pending', color: '#64748b' },
  { key: 'processing', label: 'Processing', color: '#8b5cf6' },
  { key: 'shipped', label: 'Shipped', color: '#3b82f6' },
  { key: 'delivered', label: 'Delivered', color: '#10b981' },
  { key: 'cancelled', label: 'Cancelled', color: '#ef4444' }
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Velqor-inspired Order Analytics suite strictly powered by authenticated /api/orders data.
 */
export const OrderAnalyticsSection = ({
  orders = [],
  ordersLoading = false,
  formatPrice,
  onTrackOrder,
  onViewAllOrders
}) => {
  const [timeframe, setTimeframe] = useState('monthly');
  const [hoveredBucket, setHoveredBucket] = useState(null);

  const metrics = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    let totalSpending = 0;
    let monthlySpending = 0;
    const statusCounts = { pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 };

    for (const ord of orders) {
      const amt = Number(ord.totalAmount ?? ord.total_amount ?? 0);
      totalSpending += amt;

      const d = new Date(ord.createdAt || ord.created_at || now);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() === curYear && d.getMonth() === curMonth) {
        monthlySpending += amt;
      }

      const rawStatus = String(ord.orderStatus || ord.order_status || 'pending').toLowerCase();
      if (rawStatus === 'accepted' || rawStatus === 'processing') statusCounts.processing += 1;
      else if (rawStatus === 'shipped') statusCounts.shipped += 1;
      else if (rawStatus === 'delivered') statusCounts.delivered += 1;
      else if (rawStatus === 'cancelled' || rawStatus === 'rejected') statusCounts.cancelled += 1;
      else statusCounts.pending += 1;
    }

    const avgOrderValue = orders.length > 0 ? totalSpending / orders.length : 0;
    return { totalSpending, monthlySpending, avgOrderValue, statusCounts };
  }, [orders]);

  const chartBuckets = useMemo(() => {
    const now = new Date();

    if (timeframe === 'weekly') {
      const map = WEEKDAYS.map((label) => ({ label, amount: 0, count: 0 }));
      for (const ord of orders) {
        const d = new Date(ord.createdAt || ord.created_at || 0);
        if (Number.isNaN(d.getTime())) continue;
        const jsDay = d.getDay(); // 0=Sun..6=Sat
        const idx = jsDay === 0 ? 6 : jsDay - 1;
        map[idx].amount += Number(ord.totalAmount ?? ord.total_amount ?? 0);
        map[idx].count += 1;
      }
      return map;
    }

    if (timeframe === 'yearly') {
      const y = now.getFullYear();
      const years = [y - 3, y - 2, y - 1, y];
      const map = years.map((yr) => ({ label: String(yr), amount: 0, count: 0, year: yr }));
      for (const ord of orders) {
        const d = new Date(ord.createdAt || ord.created_at || 0);
        if (Number.isNaN(d.getTime())) continue;
        const bucket = map.find((m) => m.year === d.getFullYear());
        if (bucket) {
          bucket.amount += Number(ord.totalAmount ?? ord.total_amount ?? 0);
          bucket.count += 1;
        }
      }
      return map;
    }

    // Monthly: trailing 6 months
    const map = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      map.push({
        label: MONTHS[dt.getMonth()],
        year: dt.getFullYear(),
        month: dt.getMonth(),
        amount: 0,
        count: 0
      });
    }
    for (const ord of orders) {
      const d = new Date(ord.createdAt || ord.created_at || 0);
      if (Number.isNaN(d.getTime())) continue;
      const bucket = map.find((m) => m.year === d.getFullYear() && m.month === d.getMonth());
      if (bucket) {
        bucket.amount += Number(ord.totalAmount ?? ord.total_amount ?? 0);
        bucket.count += 1;
      }
    }
    return map;
  }, [orders, timeframe]);

  const maxBucketAmount = Math.max(1, ...chartBuckets.map((b) => b.amount));
  const recentOrders = useMemo(() => {
    return [...orders]
      .sort((a, b) => new Date(b.createdAt || b.created_at || 0) - new Date(a.createdAt || a.created_at || 0))
      .slice(0, 5);
  }, [orders]);

  return (
    <div className="vb-vd-analytics-stack">
      {/* Row 1: Order Activity Chart + Order Status Overview */}
      <div className="vb-vd-analytics-grid">
        <div className="vb-vd-card vb-vd-chart-card">
          <div className="vb-vd-card-head">
            <div>
              <span className="vb-vd-eyebrow">ORDER ANALYTICS</span>
              <h3>Order Activity</h3>
              <p>Real spending &amp; parcel volume across your VibeBazzar history</p>
            </div>
            <div className="vb-vd-seg-control" role="tablist" aria-label="Order activity timeframe">
              {['weekly', 'monthly', 'yearly'].map((tf) => (
                <button
                  key={tf}
                  type="button"
                  role="tab"
                  aria-selected={timeframe === tf}
                  className={`vb-vd-seg-btn ${timeframe === tf ? 'is-active' : ''}`}
                  onClick={() => setTimeframe(tf)}
                >
                  {tf.charAt(0).toUpperCase() + tf.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {ordersLoading ? (
            <div className="vb-vd-chart-skeleton">
              {[45, 72, 58, 86, 62, 78].map((h, i) => (
                <div key={i} className="vb-vd-shimmer" style={{ height: `${h}%`, width: '100%', borderRadius: '10px' }} />
              ))}
            </div>
          ) : (
            <>
              <div className="vb-vd-bar-chart" role="img" aria-label="Order activity bar chart">
                {chartBuckets.map((bucket, idx) => {
                  const pct = bucket.amount > 0 ? Math.max(12, Math.round((bucket.amount / maxBucketAmount) * 100)) : 5;
                  const isActive = hoveredBucket === idx;
                  return (
                    <div
                      key={bucket.label}
                      className={`vb-vd-bar-col ${bucket.amount > 0 ? 'has-value' : 'is-empty'}`}
                      onMouseEnter={() => setHoveredBucket(idx)}
                      onMouseLeave={() => setHoveredBucket(null)}
                    >
                      {isActive && (
                        <div className="vb-vd-chart-tooltip">
                          <strong>{formatPrice(bucket.amount)}</strong>
                          <span>{bucket.count} {bucket.count === 1 ? 'order' : 'orders'}</span>
                        </div>
                      )}
                      <div className="vb-vd-bar-track">
                        <div
                          className="vb-vd-bar-fill"
                          style={{ height: `${pct}%`, '--bar-idx': idx }}
                        />
                      </div>
                      <span className="vb-vd-bar-label">{bucket.label}</span>
                    </div>
                  );
                })}
              </div>

              {orders.length === 0 && (
                <p className="vb-vd-chart-empty-note">
                  No orders recorded yet — bars populate automatically once your first order is placed.
                </p>
              )}
            </>
          )}
        </div>

        {/* Order Status Overview + Spending Overview */}
        <div className="vb-vd-right-analytics-col">
          <div className="vb-vd-card">
            <div className="vb-vd-card-head">
              <div>
                <span className="vb-vd-eyebrow">FULFILLMENT HEALTH</span>
                <h3>Order Status Overview</h3>
              </div>
              <BarChart3 size={18} className="vb-vd-icon-blue" />
            </div>

            <div className="vb-vd-status-list">
              {STATUS_META.map(({ key, label, color }) => {
                const count = metrics.statusCounts[key] || 0;
                const ratio = orders.length > 0 ? Math.round((count / orders.length) * 100) : 0;
                return (
                  <div key={key} className="vb-vd-status-row">
                    <div className="vb-vd-status-row-top">
                      <span>
                        <i style={{ background: color }} />
                        {label}
                      </span>
                      <strong>{count}</strong>
                    </div>
                    <div className="vb-vd-status-bar">
                      <span style={{ width: `${ratio}%`, background: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="vb-vd-card vb-vd-spending-card">
            <div className="vb-vd-card-head" style={{ marginBottom: 12 }}>
              <div>
                <span className="vb-vd-eyebrow">WALLET INSIGHTS</span>
                <h3>Spending Overview</h3>
              </div>
              <Wallet size={18} className="vb-vd-icon-violet" />
            </div>

            <div className="vb-vd-spend-grid">
              <div className="vb-vd-spend-tile">
                <span><CreditCard size={13} /> Total Spending</span>
                <strong>{ordersLoading ? '...' : formatPrice(metrics.totalSpending)}</strong>
              </div>
              <div className="vb-vd-spend-tile">
                <span><TrendingUp size={13} /> This Month</span>
                <strong>{ordersLoading ? '...' : formatPrice(metrics.monthlySpending)}</strong>
              </div>
              <div className="vb-vd-spend-tile">
                <span><Receipt size={13} /> Avg. Order Value</span>
                <strong>{ordersLoading ? '...' : formatPrice(metrics.avgOrderValue)}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Recent Orders Table */}
      <div className="vb-vd-card">
        <div className="vb-vd-card-head">
          <div>
            <span className="vb-vd-eyebrow">PARCEL LOGS</span>
            <h3>Recent Orders</h3>
            <p>Track shipments, inspect payment status, or jump to full timeline details</p>
          </div>
          <button type="button" className="vb-vd-ghost-btn" onClick={onViewAllOrders}>
            <span>View All Orders</span>
            <ArrowUpRight size={14} />
          </button>
        </div>

        {ordersLoading ? (
          <div className="vb-vd-skeleton-rows">
            {[0, 1, 2].map((i) => (
              <div key={i} className="vb-vd-shimmer" style={{ height: 54, borderRadius: 12 }} />
            ))}
          </div>
        ) : recentOrders.length === 0 ? (
          <div className="vb-vd-empty-inline">
            <Package size={30} />
            <div>
              <strong>No recent purchases found</strong>
              <p>Orders you complete at checkout will show live tracking &amp; invoice status here.</p>
            </div>
          </div>
        ) : (
          <div className="vb-vd-table-wrap">
            <table className="vb-vd-orders-table">
              <thead>
                <tr>
                  <th>Product / Order</th>
                  <th>Order ID</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Payment</th>
                  <th>Delivery</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map((ord) => {
                  const firstItem = Array.isArray(ord.items) && ord.items.length > 0 ? ord.items[0] : null;
                  const payStatus = String(ord.paymentStatus || ord.payment_status || 'pending').toLowerCase();
                  const delStatus = String(ord.orderStatus || ord.order_status || 'pending').toLowerCase();
                  const dateLabel = new Date(ord.createdAt || ord.created_at || Date.now()).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  });
                  return (
                    <tr key={ord.id}>
                      <td>
                        <div className="vb-vd-order-prod-cell">
                          <img
                            src={firstItem?.image || firstItem?.imageDefault || '/images/placeholder-product.svg'}
                            alt={firstItem?.title || 'Order item'}
                            onError={(e) => {
                              e.currentTarget.src = '/images/placeholder-product.svg';
                            }}
                          />
                          <div>
                            <strong>{firstItem?.title || `VibeBazzar Order`}</strong>
                            <span>
                              {Array.isArray(ord.items) && ord.items.length > 1
                                ? `+${ord.items.length - 1} more item(s)`
                                : `${firstItem?.quantity || 1} item`}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td><code className="vb-vd-order-id">#{ord.id}</code></td>
                      <td>{dateLabel}</td>
                      <td><strong>{formatPrice(ord.totalAmount ?? ord.total_amount ?? 0)}</strong></td>
                      <td>
                        <span className={`vb-vd-pill ${payStatus === 'paid' ? 'is-emerald' : 'is-slate'}`}>
                          {payStatus === 'paid' ? 'Paid' : 'Pending'}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`vb-vd-pill ${
                            delStatus === 'delivered'
                              ? 'is-emerald'
                              : delStatus === 'shipped'
                              ? 'is-blue'
                              : delStatus === 'cancelled' || delStatus === 'rejected'
                              ? 'is-rose'
                              : 'is-violet'
                          }`}
                        >
                          {delStatus}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="vb-vd-track-btn"
                          onClick={() => onTrackOrder(ord)}
                        >
                          <Truck size={13} /> Track Order
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Interactive "VibeBazzar Shopping Assistant" with 3D-inspired floating orb & real database actions.
 */
export const ShoppingAssistantCard = ({
  orders = [],
  products = [],
  recentlyViewed = [],
  wishlist = [],
  formatPrice,
  onTrackOrders,
  openProductPage,
  addToCart,
  setActivePage
}) => {
  const [activePrompt, setActivePrompt] = useState(null);
  const [assistantReply, setAssistantReply] = useState(null);

  const PROMPTS = [
    { key: 'order_status', label: 'Where is my order?', Icon: Truck },
    { key: 'recent_purchases', label: 'Show my recent purchases', Icon: Package },
    { key: 'recommend', label: 'Recommend products for me', Icon: Sparkles },
    { key: 'best_deals', label: 'Find my best deals', Icon: Tag }
  ];

  const handlePromptClick = (key) => {
    setActivePrompt(key);

    if (key === 'order_status') {
      if (orders.length === 0) {
        setAssistantReply({
          heading: 'Live Parcel Lookup',
          summary: 'You currently have 0 orders on this account. Explore today’s catalog to place your first express order.',
          ctaLabel: 'Browse Catalog',
          onCta: () => setActivePage('home'),
          items: []
        });
        return;
      }
      const latest = [...orders].sort(
        (a, b) => new Date(b.createdAt || b.created_at || 0) - new Date(a.createdAt || a.created_at || 0)
      )[0];
      const status = String(latest.orderStatus || latest.order_status || 'pending').toUpperCase();
      setAssistantReply({
        heading: `Order #${latest.id} • ${status}`,
        summary: `Placed on ${new Date(latest.createdAt || latest.created_at || Date.now()).toLocaleDateString('en-IN')}, shipping to ${latest.shippingAddress || latest.shipping_address || 'your saved address'}.`,
        ctaLabel: 'Open Live Order Tracker',
        onCta: onTrackOrders,
        items: []
      });
      return;
    }

    if (key === 'recent_purchases') {
      if (orders.length === 0) {
        setAssistantReply({
          heading: 'Recent Purchases Summary',
          summary: 'No past purchases recorded yet under your account.',
          ctaLabel: 'Start Shopping',
          onCta: () => setActivePage('home'),
          items: []
        });
        return;
      }
      const topOrders = [...orders]
        .sort((a, b) => new Date(b.createdAt || b.created_at || 0) - new Date(a.createdAt || a.created_at || 0))
        .slice(0, 3);
      setAssistantReply({
        heading: `Your ${topOrders.length} Most Recent Order${topOrders.length > 1 ? 's' : ''}`,
        summary: topOrders
          .map((o) => `#${o.id} (${formatPrice(o.totalAmount ?? o.total_amount ?? 0)}, ${String(o.orderStatus || o.order_status || 'pending')})`)
          .join(' • '),
        ctaLabel: 'Manage All Orders',
        onCta: onTrackOrders,
        items: []
      });
      return;
    }

    if (key === 'recommend') {
      const interestCats = new Set([
        ...recentlyViewed.map((p) => String(p.category || '').toLowerCase()),
        ...wishlist.map((p) => String(p.category || '').toLowerCase())
      ].filter(Boolean));
      const matched = products.filter(
        (p) => p.stock !== 0 && interestCats.has(String(p.category || '').toLowerCase())
      );
      const picks = (matched.length >= 3 ? matched : [...products].sort((a, b) => (b.rating || 0) - (a.rating || 0))).slice(0, 3);
      setAssistantReply({
        heading: interestCats.size > 0 ? 'Personalized From Your Activity' : 'Top Rated Across VibeBazzar',
        summary:
          picks.length > 0
            ? 'Curated directly from live inventory matching your ratings & browsing profile:'
            : 'Loading live catalog picks...',
        items: picks
      });
      return;
    }

    // best_deals
    const deals = [...products]
      .filter((p) => Number(p.originalPrice || 0) > Number(p.price || 0) && p.stock !== 0)
      .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0))
      .slice(0, 3);
    setAssistantReply({
      heading: 'Highest Active Discounts Right Now',
      summary: deals.length > 0 ? 'Sorted live by maximum savings percentage in our database:' : 'Check back soon for new drops.',
      ctaLabel: 'Open Deals Hub',
      onCta: () => setActivePage('deals'),
      items: deals
    });
  };

  return (
    <div className="vb-vd-assistant">
      <div className="vb-vd-assistant-glow" aria-hidden="true" />
      <div className="vb-vd-assistant-head">
        <div className="vb-vd-orb-stage" aria-hidden="true">
          <div className="vb-vd-ai-orb">
            <span className="vb-vd-ai-ring" />
            <Bot size={22} className="vb-vd-ai-icon" />
          </div>
        </div>
        <div>
          <span className="vb-vd-eyebrow vb-vd-eyebrow--light">SMART CONCIERGE</span>
          <h3>VibeBazzar Shopping Assistant</h3>
          <p>Instant answers backed by your real orders, preferences, and live catalog inventory.</p>
        </div>
      </div>

      <div className="vb-vd-prompt-grid">
        {PROMPTS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            className={`vb-vd-prompt-btn ${activePrompt === key ? 'is-active' : ''}`}
            onClick={() => handlePromptClick(key)}
          >
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {assistantReply && (
        <div className="vb-vd-assistant-reply">
          <div className="vb-vd-assistant-reply-head">
            <strong>{assistantReply.heading}</strong>
            {assistantReply.ctaLabel && assistantReply.onCta && (
              <button type="button" onClick={assistantReply.onCta} className="vb-vd-assistant-cta">
                {assistantReply.ctaLabel} <ArrowUpRight size={13} />
              </button>
            )}
          </div>
          <p>{assistantReply.summary}</p>

          {assistantReply.items?.length > 0 && (
            <div className="vb-vd-assistant-products">
              {assistantReply.items.map((item) => (
                <div key={item.id} className="vb-vd-mini-prod">
                  <img
                    src={item.imageDefault || '/images/placeholder-product.svg'}
                    alt={item.title}
                    onClick={() => openProductPage(item)}
                    onError={(e) => {
                      e.currentTarget.src = '/images/placeholder-product.svg';
                    }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong onClick={() => openProductPage(item)}>{item.title}</strong>
                    <div className="vb-vd-mini-prod-price">
                      <span>{formatPrice(item.price)}</span>
                      {Number(item.discountPercent) > 0 && (
                        <em>-{item.discountPercent}%</em>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="vb-vd-mini-add"
                    onClick={() => addToCart(item)}
                    aria-label={`Add ${item.title} to cart`}
                  >
                    <ShoppingBag size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Smart Shopping Insights driven strictly from real catalog, wishlist, cart, orders & browsing state.
 */
export const SmartShoppingInsights = ({
  products = [],
  loadingProducts = false,
  recentlyViewed = [],
  wishlist = [],
  cart = [],
  formatPrice,
  openProductPage,
  openCategoryPage,
  openSearchPage,
  addToCart
}) => {
  const [insightTab, setInsightTab] = useState('recommended');

  const insights = useMemo(() => {
    const userCatPool = new Set(
      [...recentlyViewed, ...wishlist, ...cart]
        .map((p) => String(p.category || '').toLowerCase())
        .filter(Boolean)
    );

    const recommended = (
      userCatPool.size > 0
        ? products.filter((p) => userCatPool.has(String(p.category || '').toLowerCase()))
        : [...products].sort((a, b) => (b.rating || 0) - (a.rating || 0))
    ).slice(0, 6);

    const trending = products.filter((p) => p.isTrending).slice(0, 6);
    const youMayLike = [...products]
      .filter((p) => Number(p.rating || 0) >= 4.2 && p.stock !== 0)
      .slice(0, 6);

    const catCountMap = new Map();
    for (const p of [...recentlyViewed, ...wishlist, ...products.slice(0, 120)]) {
      const cat = p.category || p.categorySlug;
      if (!cat) continue;
      catCountMap.set(cat, (catCountMap.get(cat) || 0) + 1);
    }
    const topCategories = Array.from(catCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));

    const brandCountMap = new Map();
    for (const p of [...wishlist, ...cart, ...recentlyViewed, ...products.slice(0, 80)]) {
      const brand = String(p.brand || '').trim();
      if (!brand || brand.toLowerCase() === 'generic') continue;
      brandCountMap.set(brand, (brandCountMap.get(brand) || 0) + 1);
    }
    const favouriteBrands = Array.from(brandCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([brand, count]) => ({ brand, count }));

    return { recommended, trending, youMayLike, topCategories, favouriteBrands };
  }, [products, recentlyViewed, wishlist, cart]);

  const INSIGHT_TABS = [
    { key: 'recommended', label: 'Recommended For You', Icon: Sparkles },
    { key: 'trending', label: 'Trending Products', Icon: TrendingUp },
    { key: 'recent', label: `Recently Viewed (${recentlyViewed.length})`, Icon: Clock },
    { key: 'maylike', label: 'Products You May Like', Icon: Compass }
  ];

  const activeProducts =
    insightTab === 'trending'
      ? insights.trending
      : insightTab === 'recent'
      ? recentlyViewed.slice(0, 6)
      : insightTab === 'maylike'
      ? insights.youMayLike
      : insights.recommended;

  return (
    <div className="vb-vd-card vb-vd-insights-card">
      <div className="vb-vd-card-head">
        <div>
          <span className="vb-vd-eyebrow">PERSONALIZED DISCOVERY</span>
          <h3>Your Shopping Insights</h3>
          <p>Live recommendations, category trends, and top brands curated from real inventory</p>
        </div>
      </div>

      <div className="vb-vd-seg-control vb-vd-seg-scroll" role="tablist" aria-label="Shopping insight views">
        {INSIGHT_TABS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={insightTab === key}
            className={`vb-vd-seg-btn ${insightTab === key ? 'is-active' : ''}`}
            onClick={() => setInsightTab(key)}
          >
            <Icon size={13} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {loadingProducts && products.length === 0 ? (
        <div className="vb-vd-insights-prod-grid" style={{ marginTop: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="vb-vd-shimmer" style={{ height: 205, borderRadius: 14 }} />
          ))}
        </div>
      ) : activeProducts.length === 0 ? (
        <div className="vb-vd-empty-inline" style={{ marginTop: 14 }}>
          <Clock size={26} />
          <div>
            <strong>No items in this view yet</strong>
            <p>Browse our catalog to build personalized product &amp; brand recommendations.</p>
          </div>
        </div>
      ) : (
        <div className="vb-vd-insights-prod-grid" style={{ marginTop: 16 }}>
          {activeProducts.map((item) => (
            <div key={`${insightTab}-${item.id}`} className="vb-vd-insight-item">
              <div className="vb-vd-insight-thumb" onClick={() => openProductPage(item)}>
                <img
                  src={item.imageDefault || '/images/placeholder-product.svg'}
                  alt={item.title}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.src = '/images/placeholder-product.svg';
                  }}
                />
                {Number(item.discountPercent) > 0 && (
                  <span className="vb-vd-disc-tag">{item.discountPercent}% OFF</span>
                )}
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
                    aria-label={`Add ${item.title} to cart`}
                  >
                    <ShoppingBag size={13} /> Add
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Frequently Bought Categories & Favourite Brands Strip */}
      <div className="vb-vd-meta-insights-row">
        <div className="vb-vd-meta-box">
          <h4><Tag size={14} /> Frequently Bought Categories</h4>
          <div className="vb-vd-chip-wrap">
            {insights.topCategories.map((c) => (
              <button
                key={c.name}
                type="button"
                className="vb-vd-meta-chip"
                onClick={() => openCategoryPage(c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}
              >
                <span>{c.name}</span>
                <em>{c.count}</em>
              </button>
            ))}
          </div>
        </div>

        <div className="vb-vd-meta-box">
          <h4><Award size={14} /> Your Favourite Brands</h4>
          <div className="vb-vd-chip-wrap">
            {insights.favouriteBrands.map((b) => (
              <button
                key={b.brand}
                type="button"
                className="vb-vd-meta-chip vb-vd-meta-chip--violet"
                onClick={() => openSearchPage(b.brand)}
              >
                <span>{b.brand}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
