import { createSupabaseAuthClient } from '../config/supabase.js';

export const EMAIL_OTP_COOLDOWN_SECONDS = 60; // Required 60-second resend countdown
export const EMAIL_OTP_MAX_VERIFY_ATTEMPTS = 5;

const RATE_WINDOW_MS = 15 * 60 * 1000;
const rateBuckets = new Map();
const emailCooldowns = new Map(); // normalizedEmail -> cooldownUntilMs
const verifyAttempts = new Map(); // normalizedEmail -> count

let testEmailOtpHandlers = null;

const isTestRuntime = () =>
  process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

/**
 * Test-only hook to test signup/login/verify/expiry/invalid OTP flows deterministically
 * without claiming live email delivery or exposing fake OTP logic in runtime.
 */
export const setEmailOtpHandlersForTests = (handlers) => {
  if (!isTestRuntime()) {
    throw new Error('Test Email OTP handlers may only be set during test execution.');
  }
  testEmailOtpHandlers = handlers || null;
};

export const resetEmailOtpStateForTests = () => {
  if (!isTestRuntime()) return;
  rateBuckets.clear();
  emailCooldowns.clear();
  verifyAttempts.clear();
};

export const validateAndNormalizeEmail = (rawEmail) => {
  if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
    return { valid: false, message: 'Email address is required.' };
  }
  const email = rawEmail.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { valid: false, message: 'Please enter a valid email address (e.g., name@example.com).' };
  }
  const [local, domain] = email.split('@');
  const maskedLocal =
    local.length <= 2
      ? `${local[0] || '*'}*`
      : `${local.slice(0, 2)}${'•'.repeat(Math.min(5, local.length - 2))}${local.slice(-1)}`;
  return { valid: true, email, maskedEmail: `${maskedLocal}@${domain}` };
};

export const checkOtpRateLimit = (bucketKey, maxHits, windowMs = RATE_WINDOW_MS) => {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxHits) {
    const oldest = timestamps[0];
    const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfter };
  }

  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return { allowed: true, retryAfter: 0 };
};

const mapSupabaseOtpSendError = (error, mode = 'login') => {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();

  if (
    error?.status === 429 ||
    code === 'over_email_send_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('security purposes') ||
    msg.includes('after ')
  ) {
    const secMatch = msg.match(/(\d+)\s*seconds?/);
    const retryAfter = secMatch ? parseInt(secMatch[1], 10) : EMAIL_OTP_COOLDOWN_SECONDS;
    return {
      status: 429,
      retryAfter,
      code: 'RATE_LIMITED',
      message: `Please wait ${retryAfter} seconds before requesting another OTP.`
    };
  }

  if (
    msg.includes('signups not allowed for otp') ||
    code === 'otp_disabled'
  ) {
    if (mode === 'signup') {
      return {
        status: 422,
        code: 'SUPABASE_SIGNUP_DISABLED',
        message: 'Supabase Auth blocked new user OTP signup (422: Signups not allowed for otp). Enable Email provider & Allow new users to sign up in Supabase Dashboard.'
      };
    }
    return {
      status: 404,
      code: 'ACCOUNT_NOT_FOUND',
      message: 'No account found with this email address. Please enter your Full Name to create an account.'
    };
  }

  if (msg.includes('email logins are disabled') || msg.includes('provider is not enabled')) {
    return {
      status: 503,
      code: 'EMAIL_AUTH_DISABLED',
      message: 'Email authentication is disabled in Supabase Auth settings.'
    };
  }

  return {
    status: error?.status && error.status >= 400 ? error.status : 400,
    code: 'SUPABASE_OTP_SEND_FAILED',
    message: error?.message || 'Unable to send OTP via Supabase Authentication.'
  };
};

const mapSupabaseOtpVerifyError = (error) => {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();

  if (msg.includes('expired') || code === 'otp_expired') {
    return {
      status: 401,
      code: 'OTP_EXPIRED',
      message: 'Your OTP code has expired. Please request a fresh OTP.'
    };
  }

  if (msg.includes('invalid') || msg.includes('token') || code === 'otp_invalid') {
    return {
      status: 401,
      code: 'OTP_INVALID',
      message: 'Invalid verification code. Please check your email and try again.'
    };
  }

  return {
    status: error?.status && error.status >= 400 ? error.status : 401,
    code: 'OTP_VERIFY_FAILED',
    message: error?.message || 'OTP verification failed. Please request a new code.'
  };
};

/**
 * Dispatches real Email OTP via Supabase Authentication (never generates/exposes fake OTPs).
 */
export const dispatchSupabaseEmailOtp = async ({
  email,
  mode = 'login',
  fullName = '',
  allowCreateExistingUser = false,
  emailRedirectTo = ''
}) => {
  const now = Date.now();
  const cooldownUntil = emailCooldowns.get(email) || 0;
  if (cooldownUntil > now) {
    const waitSecs = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
    return {
      ok: false,
      status: 429,
      retryAfter: waitSecs,
      code: 'COOLDOWN_ACTIVE',
      message: `Please wait ${waitSecs} seconds before resending OTP.`
    };
  }

  if (isTestRuntime() && testEmailOtpHandlers?.send) {
    const testRes = await testEmailOtpHandlers.send({
      email,
      mode,
      fullName,
      shouldCreateUser: mode === 'signup' || allowCreateExistingUser
    });
    if (!testRes.ok) return testRes;
    emailCooldowns.set(email, now + EMAIL_OTP_COOLDOWN_SECONDS * 1000);
    verifyAttempts.set(email, 0);
    return {
      ok: true,
      provider: 'supabase',
      resendCooldownSeconds: EMAIL_OTP_COOLDOWN_SECONDS
    };
  }

  const supabaseAuth = createSupabaseAuthClient();
  if (!supabaseAuth) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message: 'Supabase URL and Anon Key environment variables are not configured on the server.'
    };
  }

  try {
    const shouldCreateUser = Boolean(mode === 'signup' || allowCreateExistingUser);
    const cleanFullName = typeof fullName === 'string' ? fullName.trim() : '';
    const options = {
      shouldCreateUser
    };
    if (shouldCreateUser && cleanFullName) {
      options.data = { full_name: cleanFullName };
    }
    if (emailRedirectTo && /^https?:\/\//i.test(emailRedirectTo)) {
      options.emailRedirectTo = emailRedirectTo;
    }

    const { error } = await supabaseAuth.auth.signInWithOtp({
      email,
      options
    });

    if (error) {
      const mapped = mapSupabaseOtpSendError(error, mode);
      if (mapped.status === 429 && mapped.retryAfter) {
        emailCooldowns.set(email, now + mapped.retryAfter * 1000);
      }
      return { ok: false, ...mapped };
    }

    emailCooldowns.set(email, now + EMAIL_OTP_COOLDOWN_SECONDS * 1000);
    verifyAttempts.set(email, 0);

    return {
      ok: true,
      provider: 'supabase',
      resendCooldownSeconds: EMAIL_OTP_COOLDOWN_SECONDS
    };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Could not reach Supabase Authentication service: ${networkErr.message}`
    };
  }
};

/**
 * Verifies submitted 6-digit Email OTP strictly through Supabase Authentication.
 */
export const verifySupabaseEmailOtp = async ({ email, otp }) => {
  const cleanOtp = String(otp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_OTP_FORMAT',
      message: 'Please enter a valid 6-digit numeric OTP code.'
    };
  }

  const attempts = verifyAttempts.get(email) || 0;
  if (attempts >= EMAIL_OTP_MAX_VERIFY_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      code: 'OTP_MAX_ATTEMPTS',
      message: 'Too many incorrect OTP attempts. Please resend a new OTP code.'
    };
  }

  if (isTestRuntime() && testEmailOtpHandlers?.verify) {
    const res = await testEmailOtpHandlers.verify({ email, otp: cleanOtp });
    if (!res.ok) {
      verifyAttempts.set(email, attempts + 1);
      return res;
    }
    verifyAttempts.delete(email);
    emailCooldowns.delete(email);
    return res;
  }

  const supabaseAuth = createSupabaseAuthClient();
  if (!supabaseAuth) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message: 'Supabase URL and Anon Key environment variables are not configured on the server.'
    };
  }

  try {
    const { data, error } = await supabaseAuth.auth.verifyOtp({
      email,
      token: cleanOtp,
      type: 'email'
    });

    if (error || !data?.user) {
      const nextCount = attempts + 1;
      verifyAttempts.set(email, nextCount);
      const mapped = mapSupabaseOtpVerifyError(error);
      const remaining = Math.max(0, EMAIL_OTP_MAX_VERIFY_ATTEMPTS - nextCount);
      return {
        ok: false,
        ...mapped,
        message:
          mapped.code === 'OTP_EXPIRED' || remaining > 0
            ? mapped.message
            : 'Too many incorrect OTP attempts. Please resend a new OTP code.'
      };
    }

    verifyAttempts.delete(email);
    emailCooldowns.delete(email);

    return {
      ok: true,
      supabaseUser: data.user,
      provider: 'supabase'
    };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Verification failed due to network error: ${networkErr.message}`
    };
  }
};

/**
 * Verifies a Supabase confirmation / magic-link callback token (`accessToken` or `tokenHash`)
 * directly against Supabase Auth so link-based signups/logins work securely without trusting client claims.
 */
export const verifySupabaseLinkToken = async ({ accessToken = '', tokenHash = '', type = 'email' }) => {
  const cleanAccess = String(accessToken || '').trim();
  const cleanHash = String(tokenHash || '').trim();
  const cleanType = ['signup', 'magiclink', 'email', 'recovery', 'invite'].includes(String(type || '').toLowerCase())
    ? String(type).toLowerCase()
    : 'email';

  if (!cleanAccess && !cleanHash) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_CALLBACK_TOKEN',
      message: 'Verification link token is missing or invalid.'
    };
  }

  if (isTestRuntime() && testEmailOtpHandlers?.verifyLink) {
    return testEmailOtpHandlers.verifyLink({
      accessToken: cleanAccess,
      tokenHash: cleanHash,
      type: cleanType
    });
  }

  const supabaseAuth = createSupabaseAuthClient();
  if (!supabaseAuth) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message: 'Supabase URL and Anon Key environment variables are not configured on the server.'
    };
  }

  try {
    if (cleanAccess) {
      const { data, error } = await supabaseAuth.auth.getUser(cleanAccess);
      if (error || !data?.user?.email) {
        return {
          ok: false,
          status: 401,
          code: 'INVALID_LINK_SESSION',
          message: error?.message || 'Verification link has expired or is invalid. Please request a fresh OTP.'
        };
      }
      return { ok: true, supabaseUser: data.user, provider: 'supabase' };
    }

    const { data, error } = await supabaseAuth.auth.verifyOtp({
      token_hash: cleanHash,
      type: cleanType
    });
    if (error || !data?.user?.email) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_LINK_TOKEN',
        message: error?.message || 'Verification link has expired or is invalid. Please request a fresh OTP.'
      };
    }
    return { ok: true, supabaseUser: data.user, provider: 'supabase' };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Could not verify link with Supabase Auth: ${networkErr.message}`
    };
  }
};
