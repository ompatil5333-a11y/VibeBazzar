import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';

const API_URL = import.meta.env.VITE_API_URL || '';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const evaluatePasswordStrength = (pwd = '') => {
  if (!pwd) return { score: 0, label: '', color: '#cbd5e1' };
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 8) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak (use 6+ chars, letters & numbers)', color: '#dc2626' };
  if (score <= 2) return { score: 2, label: 'Fair', color: '#d97706' };
  if (score === 3) return { score: 3, label: 'Good', color: '#2563eb' };
  return { score: 4, label: 'Strong', color: '#16a34a' };
};

export function AuthForm({
  embedded = false,
  compact = false,
  promptMessage,
  onSuccess,
  onAdminRedirect,
}) {
  const {
    authMode,
    setAuthMode,
    recoverySession,
    setRecoverySession,
    loginUser,
    authPromptMessage,
    setActivePage,
  } = useShop();

  const effectivePromptMessage =
    promptMessage !== undefined ? promptMessage : authPromptMessage;
  const handleAdminRedirect = onAdminRedirect || (() => setActivePage('admin'));

  const mode = ['login', 'register', 'forgot', 'reset'].includes(authMode)
    ? authMode
    : 'login';

  const [fullName, setFullName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [needsConfirmationEmail, setNeedsConfirmationEmail] = useState('');
  const [showForgotHint, setShowForgotHint] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [mode]);

  useEffect(() => {
    fetch(`${API_URL}/api/auth/providers`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && data.providers?.google) {
          setGoogleEnabled(true);
        }
      })
      .catch(() => {});
  }, []);

  const switchMode = (nextMode, { preserveInfo = false, keepNeedsConfirm = false } = {}) => {
    setAuthMode(nextMode);
    setError('');
    setShowForgotHint(false);
    if (!preserveInfo) {
      setInfoMessage('');
    }
    if (!keepNeedsConfirm) {
      setNeedsConfirmationEmail('');
    }
    setPassword('');
    setConfirmPassword('');
  };

  const normalizeEmail = (val) => String(val || '').trim().toLowerCase();
  const pwdStrength = evaluatePasswordStrength(password);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setNeedsConfirmationEmail('');
    setShowForgotHint(false);

    const email = normalizeEmail(emailInput);
    if (!EMAIL_REGEX.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const data = await response.json();

      if (!response.ok) {
        if (response.status === 403 || data.code === 'EMAIL_NOT_CONFIRMED') {
          setNeedsConfirmationEmail(email);
        } else if (response.status === 401 || data.code === 'INVALID_CREDENTIALS') {
          setShowForgotHint(true);
        }
        setError(data.message || data.error || 'Login failed. Please check your credentials.');
        return;
      }

      await loginUser(data.user, data.token, rememberMe);
      if (onSuccess) onSuccess(data.user);
    } catch {
      setError('Unable to reach our server right now. Please check your internet connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignupSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setShowForgotHint(false);

    const trimmedName = fullName.trim();
    const email = normalizeEmail(emailInput);

    if (trimmedName.length < 2) {
      setError('Please enter your Full Name (at least 2 characters).');
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: trimmedName,
          email,
          password,
          confirmPassword,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        if (data.code === 'DUPLICATE_EMAIL') {
          setShowForgotHint(true);
        }
        setError(data.message || data.error || 'Could not create account. Please try again.');
        return;
      }

      if (data.requiresEmailConfirmation || !data.token) {
        setNeedsConfirmationEmail(email);
        setInfoMessage(
          data.message ||
            `Account created! Please check ${email} (including Spam) and click the verification link before logging in.`
        );
        switchMode('login', { preserveInfo: true, keepNeedsConfirm: true });
        return;
      }

      await loginUser(data.user, data.token, true);
      if (onSuccess) onSuccess(data.user);
    } catch {
      setError('Connection issue while creating your account. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = normalizeEmail(needsConfirmationEmail || emailInput);
    if (!EMAIL_REGEX.test(targetEmail)) {
      setError('Please enter a valid email address first.');
      return;
    }

    setResendLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/api/auth/resend-confirmation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.message || data.error || 'Could not resend verification email.');
        return;
      }

      setInfoMessage(
        data.message ||
          `Verification link sent to ${targetEmail}. Please check your inbox and spam folder.`
      );
      setNeedsConfirmationEmail('');
    } catch {
      setError('Unable to reach server while resending verification email.');
    } finally {
      setResendLoading(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const email = normalizeEmail(emailInput);
    if (!EMAIL_REGEX.test(email)) {
      setError('Please enter the email address associated with your account.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.message || data.error || 'Unable to send password reset email.');
        return;
      }

      setInfoMessage(
        data.message ||
          `If an account exists for ${email}, a password reset link has been sent to your inbox.`
      );
    } catch {
      setError('Connection issue while sending reset link. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (password.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('New password and Confirm Password do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          accessToken: recoverySession?.accessToken || '',
          code: recoverySession?.code || '',
          tokenHash: recoverySession?.tokenHash || '',
          password,
          confirmPassword,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.message || data.error || 'Password reset failed or link expired.');
        return;
      }

      setRecoverySession(null);
      setInfoMessage(
        data.message || 'Password updated successfully! Please login with your new password.'
      );
      switchMode('login', { preserveInfo: true });
    } catch {
      setError('Connection issue while resetting password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const titleByMode = {
    login: 'Sign in to VibeBazzar',
    register: 'Create Your Account',
    forgot: 'Password Assistance',
    reset: 'Set New Password',
  };

  const subtitleByMode = {
    login: 'Access your orders, saved wishlist, cart & fast 1-click checkout.',
    register: 'Join VibeBazzar for curated deals, instant tracking & saved addresses.',
    forgot: 'Enter your registered email and we will send a password reset link.',
    reset: 'Choose a strong new password to secure your VibeBazzar account.',
  };

  return (
    <div
      className={`vb-auth-card ${embedded ? 'vb-auth-card--embedded' : ''} ${
        compact ? 'vb-auth-card--compact' : ''
      }`}
    >
      <div className="vb-auth-header">
        <img
          src="/assets/images/logo/vibe-3d-logo.jpg"
          alt="VibeBazzar"
          className="vb-auth-logo"
        />
        <div className="vb-auth-kicker">
          <ShieldCheck size={14} />
          <span>VibeBazzar Secure Account</span>
        </div>
        <h2 className="vb-auth-title">{titleByMode[mode]}</h2>
        <p className="vb-auth-subtitle">{subtitleByMode[mode]}</p>
      </div>

      {effectivePromptMessage && mode === 'login' && (
        <div className="vb-auth-alert vb-auth-alert--info" role="status">
          <ShieldCheck size={16} />
          <span>{effectivePromptMessage}</span>
        </div>
      )}

      {error && (
        <div className="vb-auth-alert vb-auth-alert--error" role="alert">
          <AlertCircle size={16} />
          <div className="vb-auth-alert-body">
            <span>{error}</span>
            {needsConfirmationEmail && mode === 'login' && (
              <button
                type="button"
                className="vb-resend-confirm-btn"
                onClick={handleResendConfirmation}
                disabled={resendLoading || loading}
              >
                {resendLoading ? (
                  <>
                    <Loader2 size={14} className="vb-spin" /> Sending Verification Link...
                  </>
                ) : (
                  'Resend Verification Email'
                )}
              </button>
            )}
            {showForgotHint && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="vb-resend-confirm-btn"
                  onClick={() => switchMode('forgot')}
                >
                  Reset / Set Password
                </button>
                {mode === 'register' && (
                  <button
                    type="button"
                    className="vb-resend-confirm-btn"
                    onClick={() => switchMode('login')}
                  >
                    Sign In Instead
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {infoMessage && !error && (
        <div className="vb-auth-alert vb-auth-alert--success" role="status">
          <CheckCircle2 size={16} />
          <div className="vb-auth-alert-body">
            <span>{infoMessage}</span>
            {needsConfirmationEmail && mode === 'login' && (
              <button
                type="button"
                className="vb-resend-confirm-btn"
                onClick={handleResendConfirmation}
                disabled={resendLoading || loading}
              >
                {resendLoading ? (
                  <>
                    <Loader2 size={14} className="vb-spin" /> Resending...
                  </>
                ) : (
                  'Resend Verification Email'
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'login' && (
        <form onSubmit={handleLoginSubmit} className="vb-auth-form" noValidate>
          <div className="vb-auth-field">
            <label htmlFor="vb-auth-email">Email Address</label>
            <div className="vb-auth-input-wrap">
              <Mail size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-email"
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

          <div className="vb-auth-field">
            <label htmlFor="vb-auth-password">Password</label>
            <div className="vb-auth-input-wrap vb-auth-password-wrap">
              <Lock size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="vb-auth-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="vb-auth-options-row">
            <label className="vb-remember-label" htmlFor="vb-auth-remember">
              <input
                id="vb-auth-remember"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>Keep me signed in (Remember Me)</span>
            </label>

            <button
              type="button"
              className="vb-forgot-btn"
              onClick={() => switchMode('forgot')}
            >
              Forgot Password?
            </button>
          </div>

          <button type="submit" className="vb-auth-primary-btn" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={17} className="vb-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Login</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>

          {googleEnabled && (
            <button
              type="button"
              className="vb-btn-secondary-outline"
              style={{ width: '100%' }}
              onClick={() => setInfoMessage('Redirecting to Google Sign-In...')}
            >
              Continue with Google
            </button>
          )}

          <div className="vb-auth-switch-row">
            <p>
              New to VibeBazzar?{' '}
              <button type="button" onClick={() => switchMode('register')}>
                Create New Account
              </button>
            </p>
          </div>
        </form>
      )}

      {mode === 'register' && (
        <form onSubmit={handleSignupSubmit} className="vb-auth-form" noValidate>
          <div className="vb-auth-field">
            <label htmlFor="vb-auth-fullname">Full Name</label>
            <div className="vb-auth-input-wrap">
              <User size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-fullname"
                type="text"
                autoComplete="name"
                placeholder="Enter your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="vb-auth-field">
            <label htmlFor="vb-auth-email">Email Address</label>
            <div className="vb-auth-input-wrap">
              <Mail size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-email"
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

          <div className="vb-auth-field">
            <label htmlFor="vb-auth-password">Password</label>
            <div className="vb-auth-input-wrap vb-auth-password-wrap">
              <Lock size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="vb-auth-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {password && (
              <div className="vb-pwd-strength">
                <div className="vb-pwd-strength-bars" aria-hidden="true">
                  {[1, 2, 3, 4].map((step) => (
                    <span
                      key={step}
                      style={{
                        background: pwdStrength.score >= step ? pwdStrength.color : '#e2e8f0'
                      }}
                    />
                  ))}
                </div>
                <span style={{ color: pwdStrength.color }}>{pwdStrength.label}</span>
              </div>
            )}
          </div>

          <div className="vb-auth-field">
            <label htmlFor="vb-auth-confirm-password">Confirm Password</label>
            <div className="vb-auth-input-wrap vb-auth-password-wrap">
              <Lock size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="vb-auth-eye-btn"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                }
              >
                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" className="vb-auth-primary-btn" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={17} className="vb-spin" />
                <span>Creating Account...</span>
              </>
            ) : (
              <>
                <span>Create Account</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>

          <div className="vb-auth-switch-row">
            <p>
              Already have an account?{' '}
              <button type="button" onClick={() => switchMode('login')}>
                Login
              </button>
            </p>
          </div>
        </form>
      )}

      {mode === 'forgot' && (
        <form onSubmit={handleForgotSubmit} className="vb-auth-form" noValidate>
          <div className="vb-auth-field">
            <label htmlFor="vb-auth-email">Email Address</label>
            <div className="vb-auth-input-wrap">
              <Mail size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-email"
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

          <button type="submit" className="vb-auth-primary-btn" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={17} className="vb-spin" />
                <span>Sending Reset Link...</span>
              </>
            ) : (
              <>
                <span>Send Reset Link</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>

          <div className="vb-auth-switch-row">
            <p>
              <button type="button" onClick={() => switchMode('login')}>
                <ArrowLeft size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Back to Login
              </button>
            </p>
          </div>
        </form>
      )}

      {mode === 'reset' && (
        <form onSubmit={handleResetSubmit} className="vb-auth-form" noValidate>
          <div className="vb-auth-field">
            <label htmlFor="vb-auth-password">New Password</label>
            <div className="vb-auth-input-wrap vb-auth-password-wrap">
              <Lock size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="vb-auth-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="vb-auth-field">
            <label htmlFor="vb-auth-confirm-password">Confirm New Password</label>
            <div className="vb-auth-input-wrap vb-auth-password-wrap">
              <Lock size={16} className="vb-auth-input-icon" />
              <input
                id="vb-auth-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="vb-auth-eye-btn"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                }
              >
                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" className="vb-auth-primary-btn" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={17} className="vb-spin" />
                <span>Updating Password...</span>
              </>
            ) : (
              <>
                <span>Update Password</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>

          <div className="vb-auth-switch-row">
            <p>
              <button
                type="button"
                onClick={() => {
                  setRecoverySession(null);
                  switchMode('login');
                }}
              >
                Back to Login
              </button>
            </p>
          </div>
        </form>
      )}

      <div className="vb-auth-footer-note">
        <span>Secured by Supabase Authentication</span>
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

export default AuthForm;
