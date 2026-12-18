import React from 'react';
import { useShop } from '../context/ShopContext';
import { X, Sparkles } from 'lucide-react';

export const NotificationToast = () => {
  const { toast, setToast, activePage } = useShop();

  const isVisible = Boolean(toast && (toast.visible || (toast.type && toast.message)));
  if (!isVisible || activePage === 'login' || activePage === 'admin' || activePage === 'account') return null;

  const isError = toast.type === 'error';
  const isSuccess = toast.type === 'success';
  const accentColor = isError ? '#DC2626' : isSuccess ? '#0F9F6E' : '#7655D9';

  const closeToast = () => {
    setToast((prev) => ({ ...(prev || {}), visible: false, message: '' }));
  };

  return (
    <div
      className="notification-toast"
      role={isError ? 'alert' : 'status'}
      style={isError ? { borderLeft: '4px solid #DC2626' } : isSuccess ? { borderLeft: '4px solid #0F9F6E' } : undefined}
    >
      <button
        onClick={closeToast}
        aria-label="Close notification"
        style={{
          position: 'absolute',
          top: 8,
          right: 8,
          background: 'transparent',
          border: 'none',
          color: 'var(--text-dim)',
          cursor: 'pointer',
          padding: 2
        }}
      >
        <X size={14} />
      </button>

      <div style={{ flexShrink: 0 }}>
        <img
          src={toast.image || '/assets/images/logo/vibe-3d-logo.jpg'}
          alt={toast.title || 'VibeBazzar'}
          style={{ width: 48, height: 48, borderRadius: 12, objectFit: 'cover' }}
        />
      </div>

      <div style={{ flex: 1, paddingRight: 10 }}>
        <p style={{ fontSize: 11.5, color: accentColor, fontWeight: 700, margin: '0 0 2px', display: 'flex', alignItems: 'center', gap: 4 }}>
          <Sparkles size={11} />
          {toast.title || (isError ? 'Action Required' : isSuccess ? 'Success' : 'VibeBazzar Notice')}
        </p>
        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-main)', margin: '0 0 2px', maxWidth: 240, lineHeight: 1.35 }}>
          {toast.title ? toast.message : toast.message}
        </p>
        <p style={{ fontSize: 11, color: 'var(--text-dim)', margin: 0 }}>
          {toast.time || 'Just now'}
        </p>
      </div>
    </div>
  );
};
