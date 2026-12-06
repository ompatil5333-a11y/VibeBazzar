import React, { useEffect, useRef, useState } from 'react';
import { useShop } from '../context/ShopContext';
import {
  Phone,
  User,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RefreshCw,
  Edit3,
  Clock
} from 'lucide-react';

const EMPTY_DIGITS = ['', '', '', '', '', ''];

export const OtpAuthForm = ({ onSuccess, compact = false }) => {
  const { loginUser, authMode, setAuthMode, setActivePage, authPromptMessage } = useShop();

  const [step, setStep] = useState('phone'); // 'phone' | 'otp'
  const [fullName, setFullName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [otpDigits, setOtpDigits] = useState([...EMPTY_DIGITS]);
  const [cooldown, setCooldown] = useState(0);
  const [expiryMinutes, setExpiryMinutes] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const otpInputRefs = useRef([]);

  const mode = authMode === 'register' ? 'signup' : 'login';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'otp') {
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 60);
    }
  }, [step]);

  const cleanTenDigits = (val) => val.replace(/\D/g, '').slice(-10);

  const handlePhoneChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
    setPhoneInput(digits);
    setError('');
  };

  const requestOtp = async (isResend = false) => {
    setError('');
    setSuccessMsg('');

    const digits = cleanTenDigits(phoneInput || normalizedPhone);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
      return;
    }
    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Please enter your Full Name (minimum 2 characters).');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          phone: `+91${digits}`,
          mode,
          fullName: mode === 'signup' ? fullName.trim() : undefined
        })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setNormalizedPhone(data.phone || `+91${digits}`);
        setMaskedPhone(data.maskedPhone || `+91 ••••••${digits.slice(-4)}`);
        setCooldown(Number(data.resendCooldownSeconds) || 45);
        setExpiryMinutes(Math.max(1, Math.round((Number(data.expiresInSeconds) || 300) / 60)));
        setOtpDigits([...EMPTY_DIGITS]);
        setStep('otp');
        setSuccessMsg(
          isResend
            ? `A fresh 6-digit OTP has been sent to ${data.maskedPhone || `+91${digits}`}.`
            : `OTP sent to ${data.maskedPhone || `+91${digits}`}.`
        );
      } else {
        if (data.retryAfter) setCooldown(Number(data.retryAfter));
        setError(data.message || 'Unable to send OTP. Please try again.');
      }
    } catch (err) {
      setError('Unable to reach authentication server: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSendSubmit = (e) => {
    e.preventDefault();
    requestOtp(false);
  };

  const handleOtpBoxChange = (idx, value) => {
    setError('');
    const onlyDigits = value.replace(/\D/g, '');
    if (!onlyDigits) {
      const next = [...otpDigits];
      next[idx] = '';
      setOtpDigits(next);
      return;
    }

    // Handle multi-digit typing / autofill in single box
    if (onlyDigits.length > 1) {
      const chars = onlyDigits.slice(0, 6).split('');
      const next = [...EMPTY_DIGITS];
      chars.forEach((ch, i) => {
        next[i] = ch;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(5, chars.length - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[idx] = onlyDigits[0];
    setOtpDigits(next);
    if (idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (idx, e) => {
    if (e.key === 'Backspace') {
      if (!otpDigits[idx] && idx > 0) {
        const next = [...otpDigits];
        next[idx - 1] = '';
        setOtpDigits(next);
        otpInputRefs.current[idx - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      otpInputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = [...EMPTY_DIGITS];
    pasted.split('').forEach((digit, idx) => {
      next[idx] = digit;
    });
    setOtpDigits(next);
    setError('');
    const targetIdx = Math.min(5, pasted.length - 1);
    otpInputRefs.current[targetIdx]?.focus();
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const code = otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setError('Please enter all 6 digits of the OTP sent to your mobile.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          phone: normalizedPhone || `+91${cleanTenDigits(phoneInput)}`,
          otp: code,
          mode,
          fullName: mode === 'signup' ? fullName.trim() : undefined
        })
      });
      const data = await res.json();

      if (res.ok && data.success && data.user && data.token) {
        setSuccessMsg(data.message || 'Mobile number verified! Redirecting...');
        window.setTimeout(() => {
          loginUser(data.user, data.token);
          if (onSuccess) onSuccess(data.user);
        }, 350);
      } else {
        setError(data.message || 'Invalid or expired OTP. Please try again.');
      }
    } catch (err) {
      setError('Verification request failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (nextMode) => {
    setAuthMode(nextMode);
    setStep('phone');
    setOtpDigits([...EMPTY_DIGITS]);
    setError('');
    setSuccessMsg('');
  };

  return (
    <div className={`vb-auth-card ${compact ? 'is-compact' : ''}`}>
      <div className="vb-auth-header">
        <img
          src="/assets/images/logo/vibe-3d-logo.jpg"
          alt="VibeBazzar"
          className="vb-auth-logo"
        />
        <span className="vb-auth-kicker">
          <ShieldCheck size={12} /> VIBEBAZZAR SECURE OTP
        </span>
        <h1 className="vb-auth-title">
          {step === 'otp'
            ? 'Verify Mobile Number'
            : mode === 'signup'
            ? 'Create Your Account'
            : 'Welcome Back!'}
        </h1>
        <p className="vb-auth-subtitle">
          {step === 'otp'
            ? `Enter the 6-digit code sent to ${maskedPhone || normalizedPhone}`
            : mode === 'signup'
            ? 'Sign up quickly with your Indian mobile number & one-time verification.'
            : 'Login to continue shopping with VibeBazzar.'}
        </p>
      </div>

      {authPromptMessage && !error && !successMsg && (
        <div className="vb-auth-alert vb-auth-alert--info">
          <ShieldCheck size={15} />
          <span>{authPromptMessage}</span>
        </div>
      )}

      {error && (
        <div className="vb-auth-alert vb-auth-alert--error" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="vb-auth-alert vb-auth-alert--success" role="status">
          <CheckCircle2 size={15} />
          <span>{successMsg}</span>
        </div>
      )}

      {step === 'phone' ? (
        <form onSubmit={handleSendSubmit} className="vb-auth-form">
          {mode === 'signup' && (
            <div className="vb-auth-field">
              <label htmlFor="vb-otp-fullname">Full Name</label>
              <div className="vb-auth-input-wrap">
                <User size={16} className="vb-auth-input-icon" />
                <input
                  id="vb-otp-fullname"
                  type="text"
                  name="fullName"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    setError('');
                  }}
                  required
                  minLength={2}
                  maxLength={100}
                />
              </div>
            </div>
          )}

          <div className="vb-auth-field">
            <label htmlFor="vb-otp-phone">Mobile Number</label>
            <div className="vb-auth-phone-group">
              <span className="vb-auth-country-prefix" aria-label="India country code">
                🇮🇳 +91
              </span>
              <div className="vb-auth-phone-input-wrap">
                <Phone size={15} className="vb-auth-input-icon" />
                <input
                  id="vb-otp-phone"
                  type="tel"
                  name="phone"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10-digit mobile number"
                  value={phoneInput}
                  onChange={handlePhoneChange}
                  maxLength={10}
                  required
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="vb-auth-primary-btn"
          >
            <span>{loading ? 'Sending OTP...' : 'Send OTP'}</span>
            <ArrowRight size={16} />
          </button>

          <div className="vb-auth-switch-row">
            {mode === 'login' ? (
              <p>
                New to VibeBazzar?{' '}
                <button type="button" onClick={() => switchMode('register')}>
                  Create Account
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button type="button" onClick={() => switchMode('login')}>
                  Login
                </button>
              </p>
            )}
          </div>
        </form>
      ) : (
        <form onSubmit={handleVerifySubmit} className="vb-auth-form">
          <div className="vb-otp-target-bar">
            <span>
              Sent to <strong>{normalizedPhone}</strong>
            </span>
            <button
              type="button"
              className="vb-otp-change-btn"
              onClick={() => {
                setStep('phone');
                setOtpDigits([...EMPTY_DIGITS]);
                setError('');
                setSuccessMsg('');
              }}
            >
              <Edit3 size={12} /> Change Number
            </button>
          </div>

          <div className="vb-otp-boxes-label">Enter 6-digit OTP</div>
          <div
            className="vb-otp-boxes"
            role="group"
            aria-label="6-digit OTP verification code"
            onPaste={handleOtpPaste}
          >
            {otpDigits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  otpInputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                aria-label={`OTP digit ${idx + 1}`}
                className={`vb-otp-box ${digit ? 'has-value' : ''}`}
                value={digit}
                onChange={(e) => handleOtpBoxChange(idx, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(idx, e)}
              />
            ))}
          </div>

          <div className="vb-otp-meta-row">
            <span className="vb-otp-expiry">
              <Clock size={12} /> Valid for {expiryMinutes} minutes
            </span>

            {cooldown > 0 ? (
              <span className="vb-otp-cooldown">Resend OTP in {cooldown}s</span>
            ) : (
              <button
                type="button"
                className="vb-otp-resend-btn"
                disabled={loading}
                onClick={() => requestOtp(true)}
              >
                <RefreshCw size={12} /> Resend OTP
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || otpDigits.join('').length !== 6}
            className="vb-auth-primary-btn"
          >
            <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
            <CheckCircle2 size={16} />
          </button>
        </form>
      )}

      <div className="vb-auth-footer-note">
        <span>Secured by Encrypted Server Verification &amp; HttpOnly Session</span>
        <button
          type="button"
          className="vb-auth-admin-link"
          onClick={() => {
            if (onSuccess) onSuccess(null);
            setActivePage('admin');
          }}
        >
          Staff / Admin Login
        </button>
      </div>
    </div>
  );
};
