import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  RotateCcw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';

const API_URL = import.meta.env.VITE_API_URL || '';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMPTY_DIGITS = ['', '', '', '', '', ''];
const DEFAULT_RESEND_SECONDS = 60;

export function OtpAuthForm({
  embedded = false,
  promptMessage,
  onSuccess,
  onAdminRedirect,
}) {
  const { authMode, setAuthMode, loginUser, authPromptMessage, setActivePage } = useShop();
  const effectivePromptMessage = promptMessage !== undefined ? promptMessage : authPromptMessage;
  const handleAdminRedirect = onAdminRedirect || (() => setActivePage('admin'));

  const isSignup = authMode === 'register';
  const [step, setStep] = useState('email'); // 'email' | 'otp'
  const [fullName, setFullName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [activeEmail, setActiveEmail] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [digits, setDigits] = useState(EMPTY_DIGITS);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const inputRefs = useRef([]);
  const fullNameInputRef = useRef(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'otp') {
      const timer = setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [step]);

  const validateEmail = (value) => String(value || '').trim().toLowerCase();

  const switchAuthMode = (targetMode) => {
    setAuthMode(targetMode);
    setStep('email');
    setDigits(EMPTY_DIGITS);
    setCooldown(0);
    setError('');
    setInfoMessage('');
  };

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setInfoMessage('');

    const normalizedEmail = validateEmail(emailInput);
    const trimmedName = fullName.trim();

    if (isSignup && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: normalizedEmail,
          mode: isSignup ? 'signup' : 'login',
          fullName: isSignup ? trimmedName : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        const waitSecs = data.retryAfterSeconds ?? data.retryAfter;
        if (response.status === 429 && waitSecs) {
          setCooldown(Number(waitSecs));
        }

        const serverMsg = data.message || data.error;

        if (!isSignup && (response.status === 404 || data.code === 'ACCOUNT_NOT_FOUND')) {
          setAuthMode('register');
          setError('');
          setInfoMessage(
            `No account found for ${normalizedEmail}. Enter your Full Name below and click Send OTP to create your account.`
          );
          setTimeout(() => fullNameInputRef.current?.focus(), 60);
          return;
        }

        if (isSignup && (response.status === 409 || data.code === 'DUPLICATE_EMAIL')) {
          setAuthMode('login');
          setError('');
          setInfoMessage(
            `An account already exists for ${normalizedEmail}. Click Send OTP below to sign in.`
          );
          return;
        }

        setError(serverMsg || 'Could not send OTP. Please try again.');
        return;
      }

      setActiveEmail(data.email || normalizedEmail);
      setMaskedEmail(data.maskedEmail || normalizedEmail);
      setDigits(EMPTY_DIGITS);
      setCooldown(Number(data.resendCooldownSeconds) || DEFAULT_RESEND_SECONDS);
      setStep('otp');
      setInfoMessage(
        data.message || `6-digit verification code sent to ${data.email || normalizedEmail}.`,
      );
    } catch {
      setError('Unable to reach server. Please check your internet connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || loading) return;
    setError('');
    setInfoMessage('');
    setLoading(true);

    try {
      const targetEmail = activeEmail || validateEmail(emailInput);
      const response = await fetch(`${API_URL}/api/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: targetEmail,
          mode: isSignup ? 'signup' : 'login',
          fullName: isSignup ? fullName.trim() : undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        const waitSecs = data.retryAfterSeconds ?? data.retryAfter;
        if (response.status === 429 && waitSecs) {
          setCooldown(Number(waitSecs));
        }
        setError(data.message || data.error || 'Unable to resend OTP right now.');
        return;
      }

      setDigits(EMPTY_DIGITS);
      setCooldown(Number(data.resendCooldownSeconds) || DEFAULT_RESEND_SECONDS);
      setInfoMessage(
        data.message || `A fresh 6-digit OTP has been sent to ${data.maskedEmail || targetEmail}.`,
      );
      inputRefs.current[0]?.focus();
    } catch {
      setError('Network error while resending OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleDigitChange = (index, rawValue) => {
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split('');
      const next = [...EMPTY_DIGITS];
      for (let i = 0; i < pasted.length; i += 1) {
        next[i] = pasted[i];
      }
      setDigits(next);
      const focusIdx = Math.min(pasted.length - 1, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = [...EMPTY_DIGITS];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    const focusIdx = Math.min(pasted.length - 1, 5);
    inputRefs.current[focusIdx]?.focus();
  };

  const submitVerifyOtp = async (e) => {
    if (e) e.preventDefault();
    const code = digits.join('');
    if (code.length !== 6) {
      setError('Please enter the complete 6-digit OTP.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: activeEmail || validateEmail(emailInput),
          otp: code,
          mode: isSignup ? 'signup' : 'login',
          fullName: isSignup ? fullName.trim() : undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        if (data.code === 'OTP_EXPIRED' || data.code === 'OTP_MAX_ATTEMPTS') {
          setDigits(EMPTY_DIGITS);
        }
        setError(data.message || data.error || 'OTP verification failed. Please check the code.');
        return;
      }

      loginUser(data.user, data.token);
      if (onSuccess) onSuccess(data.user);
    } catch {
      setError('Network error while verifying OTP. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const otpCode = digits.join('');

  return (
    <div className={`vb-auth-card ${embedded ? 'vb-auth-card--embedded' : ''}`}>
      <div className="vb-auth-header">
        <img
          src="/assets/images/logo/vibe-3d-logo.jpg"
          alt="VibeBazzar"
          className="vb-auth-logo"
        />
        <div className="vb-auth-kicker">
          <ShieldCheck size={14} />
          <span>Supabase Email OTP Verification</span>
        </div>
        <h2 className="vb-auth-title">
          {step === 'otp'
            ? 'Verify Your Email'
            : isSignup
              ? 'Create Your Account'
              : 'Welcome Back!'}
        </h2>
        <p className="vb-auth-subtitle">
          {step === 'otp'
            ? `Enter the 6-digit code sent to ${maskedEmail || activeEmail}.`
            : isSignup
              ? 'Join VibeBazzar using your email address for fast, passwordless OTP access.'
              : 'Login to continue shopping with VibeBazzar.'}
        </p>
      </div>

      {effectivePromptMessage && step === 'email' && (
        <div className="vb-auth-alert vb-auth-alert--info" role="status">
          <ShieldCheck size={16} />
          <span>{effectivePromptMessage}</span>
        </div>
      )}

      {error && (
        <div className="vb-auth-alert vb-auth-alert--error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {infoMessage && !error && (
        <div className="vb-auth-alert vb-auth-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{infoMessage}</span>
        </div>
      )}

      {step === 'email' ? (
        <form onSubmit={handleSendOtp} className="vb-auth-form" noValidate>
          {isSignup && (
            <div className="vb-auth-field">
              <label htmlFor="vb-otp-fullname">Full Name</label>
              <div className="vb-auth-input-wrap">
                <User size={16} className="vb-auth-input-icon" />
                <input
                  ref={fullNameInputRef}
                  id="vb-otp-fullname"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="vb-auth-field">
            <label htmlFor="vb-otp-email">Email Address</label>
            <div className="vb-auth-input-wrap">
              <Mail size={16} className="vb-auth-input-icon" />
              <input
                id="vb-otp-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className="vb-auth-primary-btn"
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 size={17} className="animate-spin" />
                <span>Sending OTP...</span>
              </>
            ) : (
              <>
                <span>Send OTP</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>

          <div className="vb-auth-switch-row">
            {isSignup ? (
              <p>
                Already have an account?{' '}
                <button type="button" onClick={() => switchAuthMode('login')}>
                  Login
                </button>
              </p>
            ) : (
              <p>
                New to VibeBazzar?{' '}
                <button type="button" onClick={() => switchAuthMode('register')}>
                  Create Account
                </button>
              </p>
            )}
          </div>
        </form>
      ) : (
        <form onSubmit={submitVerifyOtp} className="vb-auth-form">
          <div className="vb-otp-target-bar">
            <span>{maskedEmail || activeEmail}</span>
            <button
              type="button"
              className="vb-otp-change-btn"
              onClick={() => {
                setStep('email');
                setDigits(EMPTY_DIGITS);
                setError('');
                setInfoMessage('');
              }}
            >
              Change Email
            </button>
          </div>

          <label className="vb-otp-boxes-label">Enter 6-Digit Email OTP</label>
          <div className="vb-otp-boxes" onPaste={handleOtpPaste}>
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                aria-label={`OTP digit ${index + 1}`}
                className={`vb-otp-box ${digit ? 'has-value' : ''}`}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(index, e)}
              />
            ))}
          </div>

          <div className="vb-otp-meta-row">
            <span className="vb-otp-expiry">Check spam/junk or confirmation link in email</span>
            {cooldown > 0 ? (
              <span className="vb-otp-cooldown">Resend OTP in {cooldown}s</span>
            ) : (
              <button
                type="button"
                className="vb-otp-resend-btn"
                onClick={handleResendOtp}
                disabled={loading}
              >
                <RotateCcw size={13} />
                <span>Resend OTP</span>
              </button>
            )}
          </div>

          <button
            type="submit"
            className="vb-auth-primary-btn"
            disabled={loading || otpCode.length < 6}
          >
            {loading ? (
              <>
                <Loader2 size={17} className="animate-spin" />
                <span>Verifying OTP...</span>
              </>
            ) : (
              <>
                <span>Verify &amp; Continue</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
      )}

      <div className="vb-auth-footer-note">
        <span>Secured by Supabase Auth &amp; HttpOnly sessions</span>
        {handleAdminRedirect && (
          <button
            type="button"
            className="vb-auth-admin-link"
            onClick={handleAdminRedirect}
          >
            Store Admin Login →
          </button>
        )}
      </div>
    </div>
  );
}

export default OtpAuthForm;
