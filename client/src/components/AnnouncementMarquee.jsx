import React from 'react';
import { useShop } from '../context/ShopContext';
import { Flame, Truck, Sparkles, ShieldCheck, Tag, Zap } from 'lucide-react';

const ANNOUNCEMENTS = [
  { id: 'mega-sale', label: 'Mega Sale', badge: 'LIVE', Icon: Flame, action: 'deals' },
  { id: 'free-delivery', label: 'Free Delivery', badge: 'NO MIN.', Icon: Truck, action: 'deals' },
  { id: 'latest-collections', label: 'Latest Collections', badge: '2026', Icon: Sparkles, action: 'fashion' },
  { id: 'secure-payments', label: 'Secure Payments', badge: 'RAZORPAY', Icon: ShieldCheck, action: 'support' },
  { id: 'exclusive-offers', label: 'Exclusive Offers', badge: 'UP TO 65% OFF', Icon: Tag, action: 'deals' },
  { id: 'new-arrivals', label: 'New Arrivals', badge: 'FRESH', Icon: Zap, action: 'electronics' }
];

export const AnnouncementMarquee = () => {
  const { setActivePage, openCategoryPage } = useShop();

  const handleClick = (action) => {
    if (action === 'deals' || action === 'support') {
      setActivePage(action);
      return;
    }
    openCategoryPage(action);
  };

  const renderGroup = (isDuplicate = false) => (
    <div
      className="vb-announce-group"
      aria-hidden={isDuplicate ? 'true' : undefined}
    >
      {ANNOUNCEMENTS.map(({ id, label, badge, Icon, action }) => (
        <button
          key={`${isDuplicate ? 'dup' : 'main'}-${id}`}
          type="button"
          className="vb-announce-pill"
          tabIndex={isDuplicate ? -1 : 0}
          onClick={() => handleClick(action)}
        >
          <span className="vb-announce-icon" aria-hidden="true">
            <Icon size={13} />
          </span>
          <span className="vb-announce-text">{label}</span>
          <span className="vb-announce-badge">{badge}</span>
          <span className="vb-announce-sep" aria-hidden="true">•</span>
        </button>
      ))}
    </div>
  );

  return (
    <div
      className="vb-announce-strip"
      role="region"
      aria-label="Store promotions and service highlights"
    >
      <div className="vb-announce-viewport">
        <div className="vb-announce-track">
          {renderGroup(false)}
          {renderGroup(true)}
        </div>
      </div>
    </div>
  );
};
