import React from 'react';
import { useShop } from '../context/ShopContext';
import {
  MapPin,
  Phone,
  Mail,
  ShieldCheck,
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
  ArrowUp
} from 'lucide-react';

export const Footer = () => {
  const { setActivePage, setSelectedCategory, setIsCartOpen, user } = useShop();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goCategory = (slug) => {
    setSelectedCategory(slug);
    setActivePage('home');
    setTimeout(() => {
      const target = document.getElementById('best-sellers-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <footer className="vb-footer">
      {/* Back to top strip */}
      <button type="button" className="vb-back-to-top" onClick={scrollToTop}>
        <ArrowUp size={15} />
        <span>Back to top</span>
      </button>

      {/* Main Multi-Column Footer */}
      <div className="vb-footer-columns-wrap">
        <div className="vb-footer-columns">
          {/* Column 1: About VibeBazzar */}
          <div className="vb-footer-col">
            <h3>About VibeBazzar</h3>
            <ul>
              <li><button type="button" onClick={() => goCategory('all')}>About Us</button></li>
              <li><button type="button" onClick={() => setActivePage('deals')}>Great Indian Vibe Sale</button></li>
              <li><button type="button" onClick={() => goCategory('fashion')}>Fashion &amp; Lifestyle</button></li>
              <li><button type="button" onClick={() => goCategory('electronics')}>Electronics &amp; Wearables</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>VibeBazzar Marketplace Promise</button></li>
            </ul>
          </div>

          {/* Column 2: Customer Service */}
          <div className="vb-footer-col">
            <h3>Customer Service</h3>
            <ul>
              <li><button type="button" onClick={() => setActivePage('support')}>24x7 Customer Care</button></li>
              <li><button type="button" onClick={() => setActivePage('orders')}>Track Your Package</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>7-Day Returns &amp; Replacements</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>Shipping Rates &amp; Delivery</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>Help &amp; FAQ</button></li>
            </ul>
          </div>

          {/* Column 3: My Account */}
          <div className="vb-footer-col">
            <h3>My Account</h3>
            <ul>
              <li>
                <button type="button" onClick={() => setActivePage('login')}>
                  {user ? `Signed in (${user.username})` : 'Sign In / Create Account'}
                </button>
              </li>
              <li><button type="button" onClick={() => setActivePage('orders')}>My Orders</button></li>
              <li><button type="button" onClick={() => setActivePage('wishlist')}>Saved Wishlist</button></li>
              <li><button type="button" onClick={() => setIsCartOpen(true)}>Shopping Cart</button></li>
              <li>
                <button
                  type="button"
                  className="vb-footer-admin-link"
                  onClick={() => setActivePage('admin')}
                >
                  <ShieldCheck size={14} /> Admin Studio
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Policies */}
          <div className="vb-footer-col">
            <h3>Policies</h3>
            <ul>
              <li><button type="button" onClick={() => setActivePage('support')}>Privacy Policy</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>Terms &amp; Conditions</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>Return &amp; Refund Policy</button></li>
              <li><button type="button" onClick={() => setActivePage('support')}>Razorpay Payment Security</button></li>
            </ul>
          </div>

          {/* Column 5: Contact Information & Social Media */}
          <div className="vb-footer-col vb-footer-contact-col">
            <h3>Contact Information</h3>
            <div className="vb-footer-contact-list">
              <p>
                <MapPin size={15} />
                <span>Jalgaon Hub &amp; Bengaluru Tech Park, Outer Ring Road, India 425001 / 560103</span>
              </p>
              <p>
                <Phone size={15} />
                <a href="tel:18008898423">1800-889-VIBE (Toll-Free)</a>
              </p>
              <p>
                <Mail size={15} />
                <a href="mailto:support@vibebazzar.com">support@vibebazzar.com</a>
              </p>
            </div>

            <div className="vb-footer-socials">
              <span>Follow Us:</span>
              <div className="vb-social-icons">
                <a href="#top" aria-label="Facebook"><Facebook size={16} /></a>
                <a href="#top" aria-label="Twitter"><Twitter size={16} /></a>
                <a href="#top" aria-label="Instagram"><Instagram size={16} /></a>
                <a href="#top" aria-label="LinkedIn"><Linkedin size={16} /></a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Bottom Bar */}
      <div className="vb-footer-bottom">
        <div className="vb-footer-bottom-inner">
          <div className="vb-footer-brand">
            <img src="/assets/images/logo/vibe-3d-logo.jpg" alt="VibeBazzar" />
            <span>VibeBazzar.in</span>
          </div>

          <div className="vb-footer-payments">
            <img src="/assets/images/payment.png" alt="UPI, Cards & Netbanking" />
            <span>Secured by Razorpay • UPI, RuPay, Cards &amp; COD</span>
          </div>

          <p className="vb-footer-copy">
            &copy; {new Date().getFullYear()} VibeBazzar India. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
};
