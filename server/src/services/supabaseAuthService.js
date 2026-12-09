import { createSupabaseAuthClient, getSupabaseClient } from '../config/supabase.js';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const rateBuckets = new Map();

let testHandlers = null;

const isTestRuntime = () =>
  process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

export const setSupabaseAuthHandlersForTests = (handlers) => {
  if (!isTestRuntime()) {
    throw new Error('Test Supabase Auth handlers may only be set during test execution.');
  }
  testHandlers = handlers || null;
};

export const resetAuthRateLimitsForTests = () => {
  if (!isTestRuntime()) return;
  rateBuckets.clear();
};

export const validateAndNormalizeEmail = (rawEmail) => {
  if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
    return { valid: false, message: 'Email address is required.' };
  }
  const email = rawEmail.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { valid: false, message: 'Please enter a valid email address (e.g., name@example.com).' };
  }
  return { valid: true, email };
};

export const validatePasswordStrength = (password) => {
  if (typeof password !== 'string' || password.length < 6) {
    return { valid: false, message: 'Password must be at least 6 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, message: 'Password must not exceed 128 characters.' };
  }
  return { valid: true };
};

export const checkAuthRateLimit = (bucketKey, maxHits, windowMs = RATE_WINDOW_MS) => {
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

const mapSupabaseError = (error, fallbackMessage) => {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();

  if (
    error?.status === 429 ||
    code.includes('rate_limit') ||
    msg.includes('rate limit') ||
    msg.includes('security purposes')
  ) {
    const secMatch = msg.match(/(\d+)\s*seconds?/);
    const retryAfter = secMatch ? parseInt(secMatch[1], 10) : 60;
    return {
      status: 429,
      retryAfter,
      code: 'RATE_LIMITED',
      message: `Too many requests. Please wait ${retryAfter} seconds and try again.`
    };
  }

  if (msg.includes('already registered') || msg.includes('already exists') || code === 'user_already_exists') {
    return {
      status: 409,
      code: 'DUPLICATE_EMAIL',
      message: 'Email already registered. Please log in instead.'
    };
  }

  if (msg.includes('invalid login credentials') || code === 'invalid_credentials') {
    return {
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email address or password. Please check your credentials and try again.'
    };
  }

  if (msg.includes('email not confirmed') || code === 'email_not_confirmed') {
    return {
      status: 403,
      code: 'EMAIL_NOT_CONFIRMED',
      message:
        'Your email address is not confirmed yet. Click the verification link sent to your inbox, or click "Resend Verification Email" below.'
    };
  }

  if (msg.includes('unable to validate email') || msg.includes('invalid format') || code === 'validation_failed') {
    return {
      status: 400,
      code: 'INVALID_EMAIL',
      message: 'Please enter a valid email address.'
    };
  }

  if (msg.includes('password should be at least') || code === 'weak_password') {
    return {
      status: 400,
      code: 'WEAK_PASSWORD',
      message: error?.message || 'Invalid password: must be at least 6 characters long.'
    };
  }

  return {
    status: error?.status && error.status >= 400 ? error.status : 400,
    code: 'SUPABASE_AUTH_ERROR',
    message: error?.message || fallbackMessage
  };
};

/**
 * Registers a new customer account via Supabase Auth Email + Password (`signUp`).
 */
export const supabaseSignUpWithEmail = async ({
  fullName,
  email,
  password,
  emailRedirectTo = ''
}) => {
  if (isTestRuntime() && testHandlers?.signUp) {
    return testHandlers.signUp({ fullName, email, password, emailRedirectTo });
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
    const options = {
      data: { full_name: fullName }
    };
    if (emailRedirectTo && /^https?:\/\//i.test(emailRedirectTo)) {
      options.emailRedirectTo = emailRedirectTo;
    }

    const { data, error } = await supabaseAuth.auth.signUp({
      email,
      password,
      options
    });

    if (error) {
      return { ok: false, ...mapSupabaseError(error, 'Could not create account.') };
    }

    // Supabase returns empty identities array when email already exists and confirm-email anti-enumeration is active
    if (
      data?.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_EMAIL',
        message: 'An account with this email address already exists. Please log in or reset your password.'
      };
    }

    return {
      ok: true,
      supabaseUser: data.user,
      supabaseSession: data.session || null,
      requiresEmailConfirmation: !data.session
    };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Unable to reach Supabase Authentication service: ${networkErr.message}`
    };
  }
};

/**
 * Authenticates an existing customer via Supabase Auth Email + Password (`signInWithPassword`).
 */
export const supabaseSignInWithPassword = async ({ email, password }) => {
  if (isTestRuntime() && testHandlers?.signIn) {
    return testHandlers.signIn({ email, password });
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
    const { data, error } = await supabaseAuth.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data?.user) {
      return {
        ok: false,
        ...mapSupabaseError(error, 'Invalid email address or password.')
      };
    }

    return {
      ok: true,
      supabaseUser: data.user,
      supabaseSession: data.session || null
    };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Unable to reach Supabase Authentication service: ${networkErr.message}`
    };
  }
};

/**
 * Sends a Supabase password reset link via email (`resetPasswordForEmail`).
 */
export const supabaseRequestPasswordReset = async ({ email, redirectTo = '' }) => {
  if (isTestRuntime() && testHandlers?.forgotPassword) {
    return testHandlers.forgotPassword({ email, redirectTo });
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
    const options =
      redirectTo && /^https?:\/\//i.test(redirectTo) ? { redirectTo } : undefined;
    const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, options);

    if (error) {
      return {
        ok: false,
        ...mapSupabaseError(error, 'Unable to send password reset email right now.')
      };
    }

    return { ok: true };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Unable to reach Supabase Authentication service: ${networkErr.message}`
    };
  }
};

/**
 * Resends the Supabase signup confirmation email via `supabase.auth.resend({ type: 'signup', email })`.
 */
export const supabaseResendConfirmationEmail = async ({ email, emailRedirectTo = '' }) => {
  if (isTestRuntime() && testHandlers?.resendConfirmation) {
    return testHandlers.resendConfirmation({ email, emailRedirectTo });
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
    const payload = {
      type: 'signup',
      email
    };
    if (emailRedirectTo && /^https?:\/\//i.test(emailRedirectTo)) {
      payload.options = { emailRedirectTo };
    }

    const { error } = await supabaseAuth.auth.resend(payload);
    if (error) {
      return {
        ok: false,
        ...mapSupabaseError(error, 'Unable to resend verification email right now.')
      };
    }

    return { ok: true };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Unable to reach Supabase Authentication service: ${networkErr.message}`
    };
  }
};

/**
 * Verifies a Supabase callback token (`accessToken` or PKCE `code`) for signup confirmation or recovery links.
 */
export const supabaseVerifySessionCallback = async ({ accessToken = '', code = '', type = 'signup' }) => {
  const cleanAccess = String(accessToken || '').trim();
  const cleanCode = String(code || '').trim();
  const cleanType = ['signup', 'recovery', 'email', 'magiclink', 'invite'].includes(String(type || '').toLowerCase())
    ? String(type).toLowerCase()
    : 'signup';

  if (!cleanAccess && !cleanCode) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_CALLBACK_TOKEN',
      message: 'Verification link token is missing or invalid.'
    };
  }

  if (isTestRuntime() && testHandlers?.verifyCallback) {
    return testHandlers.verifyCallback({
      accessToken: cleanAccess,
      code: cleanCode,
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
          message: error?.message || 'Verification link has expired or is invalid.'
        };
      }
      return { ok: true, supabaseUser: data.user, linkType: cleanType };
    }

    const { data, error } = await supabaseAuth.auth.exchangeCodeForSession(cleanCode);
    if (error || !data?.user?.email) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_LINK_CODE',
        message: error?.message || 'Verification link has expired or is invalid.'
      };
    }
    return {
      ok: true,
      supabaseUser: data.user,
      supabaseSession: data.session || null,
      linkType: cleanType
    };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Unable to verify link with Supabase Authentication: ${networkErr.message}`
    };
  }
};

/**
 * Completes a Supabase password reset flow using the verified recovery token (`accessToken` or PKCE `code`).
 */
export const supabaseCompletePasswordReset = async ({
  accessToken = '',
  code = '',
  newPassword
}) => {
  const pwdCheck = validatePasswordStrength(newPassword);
  if (!pwdCheck.valid) {
    return { ok: false, status: 400, code: 'WEAK_PASSWORD', message: pwdCheck.message };
  }

  if (isTestRuntime() && testHandlers?.resetPassword) {
    return testHandlers.resetPassword({ accessToken, code, newPassword });
  }

  const verified = await supabaseVerifySessionCallback({
    accessToken,
    code,
    type: 'recovery'
  });
  if (!verified.ok) {
    return verified;
  }

  const supabaseAdmin = getSupabaseClient();
  const uid = verified.supabaseUser?.id;
  if (!supabaseAdmin || !uid) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message: 'Supabase server configuration is incomplete.'
    };
  }

  try {
    const { data, error } = await supabaseAdmin.auth.admin.updateUserById(uid, {
      password: newPassword
    });
    if (error) {
      return {
        ok: false,
        ...mapSupabaseError(error, 'Could not update password. Please request a new reset link.')
      };
    }
    return {
      ok: true,
      supabaseUser: data?.user || verified.supabaseUser
    };
  } catch (networkErr) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: `Password update failed due to network error: ${networkErr.message}`
    };
  }
};
