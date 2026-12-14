import React, { useState, useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { Truck, CheckCircle2, PackageCheck, MapPin, Lock, XCircle, ChevronDown, ChevronUp } from 'lucide-react';

const ORDER_FILTER_TABS = [
  { key: 'all', label: 'All Orders' },
  { key: 'pending', label: 'Pending' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' }
];

export const OrdersPage = ({ embedded = false, prefetchedOrders, prefetchedLoading }) => {
  const { formatPrice, setActivePage, token, user } = useShop();
  const hasPrefetch = prefetchedOrders !== undefined;
  const [orders, setOrders] = useState(prefetchedOrders || []);
  const [loading, setLoading] = useState(hasPrefetch ? Boolean(prefetchedLoading) : true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedOrderIds, setExpandedOrderIds] = useState({});

  useEffect(() => {
    if (hasPrefetch) {
      setOrders(Array.isArray(prefetchedOrders) ? prefetchedOrders : []);
      setLoading(Boolean(prefetchedLoading));
      return;
    }

    if (!token && !user) {
      setOrders([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    fetch('/api/orders', {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          setOrders(data.data);
        } else {
          setOrders([]);
        }
      })
      .catch((err) => console.error('Error fetching orders:', err))
      .finally(() => setLoading(false));
  }, [token, user?.id, hasPrefetch, prefetchedOrders, prefetchedLoading]);

  const toggleDetails = (id) => {
    setExpandedOrderIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getStepState = (orderStatus, stepIdx) => {
    const status = (orderStatus || 'pending').toLowerCase();
    if (status === 'rejected' || status === 'cancelled') return 'cancelled';
    const progressMap = {
      pending: 0,
      accepted: 1,
      processing: 1,
      shipped: 2,
      delivered: 3
    };
    const currentIdx = progressMap[status] ?? 0;
    if (stepIdx < currentIdx) return 'completed';
    if (stepIdx === currentIdx) return status === 'delivered' ? 'completed' : 'active';
    return '';
  };

  const filteredOrders = orders.filter((ord) => {
    if (statusFilter === 'all') return true;
    const s = String(ord.orderStatus || ord.order_status || 'pending').toLowerCase();
    if (statusFilter === 'pending') return s === 'pending' || s === 'accepted' || s === 'processing';
    if (statusFilter === 'cancelled') return s === 'cancelled' || s === 'rejected';
    return s === statusFilter;
  });

  return (
    <div className={embedded ? '' : 'hub-container'}>
      <div className={embedded ? '' : 'container'}>
        {!embedded && (
          <div className="hub-header">
            <div className="hub-title-box">
              <h1>
                <Truck size={28} color="#ff4757" />
                My Orders &amp; Live Shipment Tracker
              </h1>
              <p>Track order lifecycle, delivery stages, and payment receipts.</p>
            </div>

            <button
              onClick={() => setActivePage('home')}
              style={{
                padding: '8px 18px',
                borderRadius: 20,
                background: 'var(--bg-pill)',
                color: 'var(--text-main)',
                border: '1px solid var(--border-glass)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: 13
              }}
            >
              ← Back to Store
            </button>
          </div>
        )}

        {(token || user) && !loading && orders.length > 0 && (
          <div className="vb-order-filter-bar" role="tablist" aria-label="Filter orders by status">
            {ORDER_FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.key}
                className={`vb-order-filter-pill ${statusFilter === tab.key ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {!token && !user ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', background: 'var(--bg-card)', borderRadius: 20, border: '1px solid var(--border-glass)' }}>
            <Lock size={52} color="var(--vibe-primary)" style={{ margin: '0 auto 15px' }} />
            <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Sign In to Track Your Orders</h3>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
              For your privacy and security, please sign in to view your personal order history and live shipment updates.
            </p>
            <button
              onClick={() => setActivePage('login')}
              className="btn-checkout"
              style={{ maxWidth: 220, margin: '0 auto', display: 'block' }}
            >
              Sign In / Register
            </button>
          </div>
        ) : loading ? (
          <div className="vb-lux-skeleton-stack" aria-label="Loading orders">
            {[0, 1].map((idx) => (
              <div key={idx} className="vb-lux-skeleton-card">
                <div className="vb-lux-skeleton-row">
                  <span className="vb-lux-shimmer" style={{ width: '130px', height: '22px' }} />
                  <span className="vb-lux-shimmer" style={{ width: '90px', height: '22px' }} />
                </div>
                <div className="vb-lux-skeleton-track">
                  <span className="vb-lux-shimmer" style={{ width: '100%', height: '14px' }} />
                </div>
                <div className="vb-lux-skeleton-row">
                  <span className="vb-lux-shimmer" style={{ width: '210px', height: '14px' }} />
                  <span className="vb-lux-shimmer" style={{ width: '100px', height: '30px' }} />
                </div>
              </div>
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '50px 20px', background: 'var(--bg-card)', borderRadius: 20, border: '1px solid var(--border-glass)' }}>
            <PackageCheck size={52} color="var(--vibe-primary)" style={{ margin: '0 auto 15px' }} />
            <h3 style={{ fontSize: 19, fontWeight: 700, marginBottom: 8 }}>
              {orders.length === 0 ? 'No Orders Placed Yet' : `No ${statusFilter} orders found`}
            </h3>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
              {orders.length === 0
                ? 'Explore our curated deals across Electronics, Fashion & Home Essentials today!'
                : 'Try switching order status filters above to see your other orders.'}
            </p>
            {orders.length === 0 ? (
              <button
                onClick={() => setActivePage('home')}
                className="btn-checkout"
                style={{ maxWidth: 220, margin: '0 auto', display: 'block' }}
              >
                Start Shopping Now
              </button>
            ) : (
              <button
                type="button"
                className="vb-btn-secondary-outline"
                onClick={() => setStatusFilter('all')}
              >
                Show All Orders
              </button>
            )}
          </div>
        ) : (
          <div className="orders-list">
            {filteredOrders.map((ord, idx) => {
              const orderDate = new Date(ord.createdAt || ord.created_at || Date.now()).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
              });
              const payStatus = ord.paymentStatus || ord.payment_status || 'pending';
              const payMethod = ord.paymentMethod || ord.payment_method || 'razorpay';
              const orderStatus = ord.orderStatus || ord.order_status || 'pending';
              const isPaid = payStatus === 'paid';
              const isCancelledOrRejected = orderStatus === 'rejected' || orderStatus === 'cancelled';
              const isExpanded = Boolean(expandedOrderIds[ord.id]);
              const orderItems = Array.isArray(ord.items) ? ord.items : [];

              return (
                <div className="order-tracking-card" key={ord.id || idx}>
                  <div className="order-tracking-header">
                    <div>
                      <span className="order-id-pill">Order #{ord.id}</span>
                      <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 12 }}>
                        Placed on {orderDate}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 12,
                          background: isPaid ? 'rgba(16, 185, 129, 0.15)' : 'rgba(251, 191, 36, 0.15)',
                          color: isPaid ? '#10b981' : '#f59e0b'
                        }}
                      >
                        {isPaid
                          ? `Paid via ${payMethod === 'upi' ? 'UPI' : 'Razorpay'}`
                          : 'Cash on Delivery (Pending)'}
                      </span>

                      <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-main)' }}>
                        {formatPrice(ord.total_amount || ord.totalAmount)}
                      </span>
                    </div>
                  </div>

                  {isCancelledOrRejected ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', marginTop: 12, borderRadius: 12, background: 'rgba(239, 68, 68, 0.08)', color: '#ef4444' }}>
                      <XCircle size={20} />
                      <div>
                        <p style={{ fontSize: 13, fontWeight: 700, margin: 0, textTransform: 'capitalize' }}>
                          Order {orderStatus}
                        </p>
                        {ord.adminNotes && (
                          <p style={{ fontSize: 12, margin: '2px 0 0', opacity: 0.9 }}>{ord.adminNotes}</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="tracking-stepper">
                      <div className={`step-item ${getStepState(orderStatus, 0)}`}>
                        <div className="step-circle"><CheckCircle2 size={16} /></div>
                        <span className="step-label">Order Placed</span>
                      </div>

                      <div className={`step-item ${getStepState(orderStatus, 1)}`}>
                        <div className="step-circle"><CheckCircle2 size={16} /></div>
                        <span className="step-label">Accepted &amp; Packed</span>
                      </div>

                      <div className={`step-item ${getStepState(orderStatus, 2)}`}>
                        <div className="step-circle"><Truck size={16} /></div>
                        <span className="step-label">Out for Delivery</span>
                      </div>

                      <div className={`step-item ${getStepState(orderStatus, 3)}`}>
                        <div className="step-circle"><PackageCheck size={16} /></div>
                        <span className="step-label">Delivered</span>
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: 15 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, maxWidth: 500 }}>
                      <MapPin size={18} color="var(--vibe-primary)" style={{ marginTop: 2, flexShrink: 0 }} />
                      <div>
                        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-main)' }}>
                          Shipping to: {ord.customer_name || ord.customerName}
                        </p>
                        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {ord.shipping_address || ord.shippingAddress}
                        </p>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'capitalize', margin: 0 }}>
                        Status: <b>{orderStatus}</b>
                      </p>
                      <button
                        type="button"
                        className="vb-btn-secondary-outline"
                        style={{ height: 32, padding: '0 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        onClick={() => toggleDetails(ord.id)}
                      >
                        <span>{isExpanded ? 'Hide Details' : 'Order Details'}</span>
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="vb-order-details-drawer">
                      <strong>Items ({orderItems.length})</strong>
                      {orderItems.length === 0 ? (
                        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '6px 0 0' }}>
                          Line item details are included with your order receipt.
                        </p>
                      ) : (
                        <ul className="vb-order-items-list">
                          {orderItems.map((it, itemIdx) => (
                            <li key={`${ord.id}-it-${itemIdx}`}>
                              <span>{it.title || `Item #${it.id}`} × {it.quantity}</span>
                              <b>{formatPrice(Number(it.price || 0) * Number(it.quantity || 1))}</b>
                            </li>
                          ))}
                        </ul>
                      )}
                      {ord.paymentId && (
                        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                          Payment Ref: <code>{ord.paymentId}</code>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
