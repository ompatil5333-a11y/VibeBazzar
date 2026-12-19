import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, MapPin, Phone, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { relovedRequest, showRelovedToast, updateRelovedSeoTags } from '../../utils/relovedApi';

export const ReLovedAuthPage = ({ initialMode = 'login' }) => {
  const {
    relovedUser,
    loginReloved,
    navigateReloved,
    relovedAuthPrompt,
    setRelovedAuthPrompt,
    setActivePage,
    setToast
  } = useShop();

  const [mode, setMode] = useState(initialMode === 'register' ? 'register' : 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode === 'register' ? 'register' : 'login');
  }, [initialMode]);

  useEffect(() => {
    updateRelovedSeoTags(mode === 'register' ? 'Create ReLoved Account' : 'Sign In to ReLoved');
  }, [mode]);

  useEffect(() => {
    if (relovedUser) {
      navigateReloved('/reloved/account');
    }
  }, [relovedUser?.id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setRelovedAuthPrompt?.('');

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return setErrorMsg('Please enter a valid email address.');
    }
    if (password.length < 6) {
      return setErrorMsg('Password must be at least 6 characters.');
    }

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        return setErrorMsg('Full name must be at least 2 characters.');
      }
      if (password !== confirmPassword) {
        return setErrorMsg('Passwords do not match.');
      }
    }

    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/auth/signup' : '/auth/signin';
      const body =
        mode === 'register'
          ? { fullName: fullName.trim(), email: cleanEmail, phone: phone.trim(), city: city.trim(), password, confirmPassword, rememberMe }
          : { email: cleanEmail, password, rememberMe };

      const res = await relovedRequest(endpoint, { method: 'POST', body });
      showRelovedToast(setToast, {
        type: 'success',
        title: mode === 'register' ? 'ReLoved Account Created' : 'Welcome to ReLoved',
        message: `Signed in as ${res.user.fullName}`
      });
      loginReloved(res.user, res.token, rememberMe);
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rl-container" style={{ maxWidth: 480 }}>
      <div className="rl-panel" style={{ marginTop: 28, padding: 28 }}>
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          <span className="rl-verified-chip" style={{ background: '#EAE7F5', color: '#5B3CC4', borderColor: '#D5CEF0' }}>
            <Sparkles size={13} /> Separate VibeBazzar ReLoved Account
          </span>
          <h1 style={{ margin: '10px 0 6px', fontSize: 24 }}>
            {mode === 'register' ? 'Create Your ReLoved Account' : 'Sign In to ReLoved'}
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: '#858585' }}>
            {mode === 'register'
              ? 'Dedicated account for buying, chatting, making offers, and selling pre-loved items.'
              : 'Use your ReLoved credentials (independent from VibeBazzar Store login).'}
          </p>
        </div>

        <div className="rl-tabs-bar" style={{ justifyContent: 'center', marginBottom: 16 }}>
          <button
            type="button"
            className={`rl-tab-btn ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => {
              setErrorMsg('');
              setMode('login');
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={`rl-tab-btn ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => {
              setErrorMsg('');
              setMode('register');
            }}
          >
            Create ReLoved Account
          </button>
        </div>

        {relovedAuthPrompt && !errorMsg && (
          <div className="rl-alert" style={{ background: '#F5F3FC', border: '1px solid #D5CEF0', color: '#5B3CC4', marginBottom: 14, fontSize: 13 }}>
            {relovedAuthPrompt}
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="rl-alert rl-alert--error" style={{ marginBottom: 14 }}>
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          {mode === 'register' && (
            <div className="rl-field">
              <label>Full Name *</label>
              <div style={{ position: 'relative' }}>
                <User size={15} color="#858585" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  style={{ paddingLeft: 36 }}
                />
              </div>
            </div>
          )}

          <div className="rl-field">
            <label>Email Address *</label>
            <div style={{ position: 'relative' }}>
              <Mail size={15} color="#858585" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ paddingLeft: 36 }}
              />
            </div>
          </div>

          {mode === 'register' && (
            <div className="rl-form-grid">
              <div className="rl-field">
                <label>Mobile Number (Optional)</label>
                <div style={{ position: 'relative' }}>
                  <Phone size={15} color="#858585" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="tel"
                    placeholder="+91 98XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    style={{ paddingLeft: 36 }}
                  />
                </div>
              </div>
              <div className="rl-field">
                <label>City (Optional)</label>
                <div style={{ position: 'relative' }}>
                  <MapPin size={15} color="#858585" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    placeholder="e.g., Mumbai"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    style={{ paddingLeft: 36 }}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="rl-field">
            <label>Password *</label>
            <div style={{ position: 'relative' }}>
              <Lock size={15} color="#858585" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type={showPass ? 'text' : 'password'}
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ paddingLeft: 36, paddingRight: 40 }}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', cursor: 'pointer', color: '#858585' }}
                aria-label="Toggle password visibility"
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div className="rl-field">
              <label>Confirm Password *</label>
              <div style={{ position: 'relative' }}>
                <Lock size={15} color="#858585" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type={showPass ? 'text' : 'password'}
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={{ paddingLeft: 36 }}
                />
              </div>
            </div>
          )}

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              style={{ width: 15, height: 15, accentColor: '#7655D9' }}
            />
            Keep me signed in on ReLoved
          </label>

          <button type="submit" className="rl-btn-primary" disabled={loading}>
            <span>{loading ? 'Please wait...' : mode === 'register' ? 'Create ReLoved Account' : 'Sign In to ReLoved'}</span>
            <ArrowRight size={16} />
          </button>
        </form>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #EAE7F5', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12.5 }}>
          <button type="button" className="rl-view-all-btn" onClick={() => navigateReloved('/reloved')}>
            ← Back to ReLoved Home
          </button>
          <button type="button" className="rl-view-all-btn" style={{ color: '#858585' }} onClick={() => setActivePage('home')}>
            <ShieldCheck size={13} /> Go to VibeBazzar Storefront
          </button>
        </div>
      </div>
    </div>
  );
};
