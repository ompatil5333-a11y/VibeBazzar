import React, { useState, useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { Truck, CheckCircle2, PackageCheck, MapPin, Lock, XCircle } from 'lucide-react';

export const OrdersPage = ({ embedded = false }) => {
  const { formatPrice, setActivePage, token, user } = useShop();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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
  }, [token, user?.id]);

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
              <p>Track order lifecycle, delivery stages, and payment receipts (Amazon &amp; Flipkart style).</p>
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
          <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--text-muted)' }}>
            Loading your orders...
          </div>
        ) : orders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', background: 'var(--bg-card)', borderRadius: 20, border: '1px solid var(--border-glass)' }}>
            <PackageCheck size={56} color="var(--vibe-primary)" style={{ margin: '0 auto 15px' }} />
            <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>No Recent Orders Found</h3>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
              You haven&apos;t placed an order yet. Explore our festive Indian deals today!
            </p>
            <button
              onClick={() => setActivePage('home')}
              className="btn-checkout"
              style={{ maxWidth: 220, margin: '0 auto', display: 'block' }}
            >
              Start Shopping Now
            </button>
          </div>
        ) : (
          <div className="orders-list">
            {orders.map((ord, idx) => {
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

              return (
                <div className="order-tracking-card" key={ord.id || idx}>
                  <div className="order-tracking-header">
                    <div>
                      <span className="order-id-pill">Order #{ord.id}</span>
                      <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 12 }}>
                        Placed on {orderDate}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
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

                  {/* Dynamic Amazon / Flipkart Tracking Stepper */}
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

                  {/* Shipping Address & Details */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: 15 }}>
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

                    <div style={{ textAlign: 'right' }}>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                        Status: <b>{orderStatus}</b>
                      </p>
                      <p style={{ fontSize: 13, fontWeight: 700, color: '#10b981' }}>Est. Delivery: Within 24-48 Hours</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
