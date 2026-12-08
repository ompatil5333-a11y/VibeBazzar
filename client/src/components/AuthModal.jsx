import React from 'react';
import { useShop } from '../context/ShopContext';
import { AuthForm } from './AuthForm';
import { X } from 'lucide-react';

export const AuthModal = () => {
  const { isAuthModalOpen, setIsAuthModalOpen } = useShop();

  if (!isAuthModalOpen) return null;

  return (
    <div
      className="vb-auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Customer Login and Signup"
      onClick={() => setIsAuthModalOpen(false)}
    >
      <div className="vb-auth-modal-wrap" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="vb-auth-modal-close"
          onClick={() => setIsAuthModalOpen(false)}
          aria-label="Close sign in dialog"
        >
          <X size={18} />
        </button>

        <AuthForm
          compact
          onSuccess={() => setIsAuthModalOpen(false)}
        />
      </div>
    </div>
  );
};
