import React from 'react';
import { useShop } from '../context/ShopContext';
import { AuthForm } from './AuthForm';
import { ArrowLeft } from 'lucide-react';

export const LoginPage = () => {
  const { setActivePage } = useShop();

  return (
    <section className="vb-login-page-shell" aria-label="Customer Login and Signup">
      <div className="vb-login-page-inner">
        <button
          type="button"
          className="vb-login-back-btn"
          onClick={() => setActivePage('home')}
        >
          <ArrowLeft size={15} /> Back to VibeBazzar Storefront
        </button>

        <AuthForm />
      </div>
    </section>
  );
};
