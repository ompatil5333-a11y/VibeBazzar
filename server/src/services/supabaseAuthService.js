import { createSupabaseAuthClient, getSupabaseClient } from '../config/supabase.js';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const rateBuckets = new Map();

let testHandlers = null;
let cachedProviders = null;
let cachedProvidersAt = 0;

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
      message: 'An account with this email address already exists. Please sign in instead.'
    };
  }

  if (msg.includes('invalid login credentials') || code === 'invalid_credentials') {
    return {
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email address or password. Please check your credentials or use Forgot Password.'
    };
  }

  if (msg.includes('email not confirmed') || code === 'email_not_confirmed') {
    return {
      status: 403,
      code: 'EMAIL_NOT_CONFIRMED',
      message:
        'Your email address is not verified yet. Please click the verification link in your inbox or resend it below.'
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
      message: 'Password must be at least 6 characters long.'
    };
  }

  if (msg.includes('expired') || msg.includes('invalid token') || msg.includes('otp_expired')) {
    return {
      status: 401,
      code: 'INVALID_LINK_SESSION',
      message: 'This verification or reset link has expired. Please request a fresh one.'
    };
  }

  return {
    status: error?.status && error.status >= 400 && error.status < 500 ? error.status : 400,
    code: 'SUPABASE_AUTH_ERROR',
    message: fallbackMessage
  };
};

/**
 * Queries live Supabase Auth settings to report configured OAuth providers (e.g., Google) cleanly.
 */
export const getSupabaseAuthProviders = async () => {
  if (isTestRuntime() && testHandlers?.getProviders) {
    return testHandlers.getProviders();
  }

  const now = Date.now();
  if (cachedProviders && now - cachedProvidersAt < 5 * 60 * 1000) {
    return cachedProviders;
  }

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || url.includes('your-project-id')) {
    return { email: true, google: false };
  }

  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey }
    });
    if (!res.ok) {
      return { email: true, google: false };
    }
    const settings = await res.json();
    cachedProviders = {
      email: Boolean(settings?.external?.email ?? true),
      google: Boolean(settings?.external?.google),
      mailerAutoconfirm: Boolean(settings?.mailer_autoconfirm)
    };
    cachedProvidersAt = now;
    return cachedProviders;
  } catch {
    return { email: true, google: false };
  }
};

/**
 * Registers a new customer account via Supabase Auth Email + Password (`signUp`).
 * Establishes an active session directly without requiring email confirmation or OTP verification.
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
      message: 'Authentication service is temporarily unavailable. Please try again later.'
    };
  }

  try {
    const providers = await getSupabaseAuthProviders();
    const supabaseAdmin = getSupabaseClient();

    // If "Confirm email" is still enabled on the hosted Supabase Dashboard and server-side service role key is present,
    // create the user with `email_confirm: true` so no verification email/rate-limit is triggered, then sign in with password.
    if (!providers?.mailerAutoconfirm && supabaseAdmin) {
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName }
      });

      if (createErr) {
        return {
          ok: false,
          ...mapSupabaseError(createErr, 'Could not create your account right now. Please try again.')
        };
      }

      const { data: signInData, error: signInErr } = await supabaseAuth.auth.signInWithPassword({
        email,
        password
      });

      if (signInErr || !signInData?.user) {
        return {
          ok: true,
          supabaseUser: created.user,
          supabaseSession: null,
          requiresEmailConfirmation: false
        };
      }

      return {
        ok: true,
        supabaseUser: signInData.user,
        supabaseSession: signInData.session || null,
        requiresEmailConfirmation: false
      };
    }

    // Standard Supabase `signUp()` when Confirm Email is disabled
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
      return { ok: false, ...mapSupabaseError(error, 'Could not create your account right now. Please try again.') };
    }

    // Supabase returns empty identities array when email already exists
    if (
      data?.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_EMAIL',
        message: 'An account with this email address already exists. Please sign in or reset your password.'
      };
    }

    // Fallback safety: if no session returned despite autoconfirm expectation, confirm & establish session cleanly
    if (!data.session && data.user?.id && supabaseAdmin) {
      await supabaseAdmin.auth.admin.updateUserById(data.user.id, { email_confirm: true });
      const { data: signInData } = await supabaseAuth.auth.signInWithPassword({ email, password });
      if (signInData?.user) {
        return {
          ok: true,
          supabaseUser: signInData.user,
          supabaseSession: signInData.session || null,
          requiresEmailConfirmation: false
        };
      }
    }

    return {
      ok: true,
      supabaseUser: data.user,
      supabaseSession: data.session || null,
      requiresEmailConfirmation: false
    };
  } catch (networkErr) {
    console.warn('Supabase signUp network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach our authentication service right now. Please check your connection and try again.'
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
      message: 'Authentication service is temporarily unavailable. Please try again later.'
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
        ...mapSupabaseError(error, 'Invalid email address or password. Please check your credentials and try again.')
      };
    }

    return {
      ok: true,
      supabaseUser: data.user,
      supabaseSession: data.session || null
    };
  } catch (networkErr) {
    console.warn('Supabase signIn network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach our authentication service right now. Please check your connection and try again.'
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
      message: 'Authentication service is temporarily unavailable. Please try again later.'
    };
  }

  try {
    const options =
      redirectTo && /^https?:\/\//i.test(redirectTo) ? { redirectTo } : undefined;
    const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, options);

    if (error) {
      return {
        ok: false,
        ...mapSupabaseError(error, 'Unable to send password reset email right now. Please try again.')
      };
    }

    return { ok: true };
  } catch (networkErr) {
    console.warn('Supabase forgotPassword network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach our authentication service right now. Please try again.'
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
      message: 'Authentication service is temporarily unavailable. Please try again later.'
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
        ...mapSupabaseError(error, 'Unable to resend verification email right now. Please try again.')
      };
    }

    return { ok: true };
  } catch (networkErr) {
    console.warn('Supabase resend confirmation network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach our authentication service right now. Please try again.'
    };
  }
};

/**
 * Verifies a Supabase callback token (`accessToken`, PKCE `code`, or `tokenHash`) for confirmation or recovery links.
 */
export const supabaseVerifySessionCallback = async ({
  accessToken = '',
  code = '',
  tokenHash = '',
  type = 'signup'
}) => {
  const cleanAccess = String(accessToken || '').trim();
  const cleanCode = String(code || '').trim();
  const cleanHash = String(tokenHash || '').trim();
  const cleanType = ['signup', 'recovery', 'email', 'magiclink', 'invite', 'email_change'].includes(String(type || '').toLowerCase())
    ? String(type).toLowerCase()
    : 'signup';

  if (!cleanAccess && !cleanCode && !cleanHash) {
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
      message: 'Authentication service is temporarily unavailable. Please try again later.'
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
          message: 'This verification link has expired or is invalid. Please request a new one.'
        };
      }
      return { ok: true, supabaseUser: data.user, linkType: cleanType };
    }

    if (cleanHash) {
      const { data, error } = await supabaseAuth.auth.verifyOtp({
        token_hash: cleanHash,
        type: cleanType
      });
      if (error || !data?.user?.email) {
        return {
          ok: false,
          status: 401,
          code: 'INVALID_LINK_HASH',
          message: 'This verification link has expired or has already been used.'
        };
      }
      return {
        ok: true,
        supabaseUser: data.user,
        supabaseSession: data.session || null,
        linkType: cleanType
      };
    }

    const { data, error } = await supabaseAuth.auth.exchangeCodeForSession(cleanCode);
    if (error || !data?.user?.email) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_LINK_CODE',
        message: 'This verification link has expired or is invalid. Please sign in or request a new link.'
      };
    }
    return {
      ok: true,
      supabaseUser: data.user,
      supabaseSession: data.session || null,
      linkType: cleanType
    };
  } catch (networkErr) {
    console.warn('Supabase verifyCallback network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to verify your link right now. Please try again.'
    };
  }
};

/**
 * Completes a Supabase password reset flow using the verified recovery token (`accessToken`, PKCE `code`, or `tokenHash`).
 */
export const supabaseCompletePasswordReset = async ({
  accessToken = '',
  code = '',
  tokenHash = '',
  newPassword
}) => {
  const pwdCheck = validatePasswordStrength(newPassword);
  if (!pwdCheck.valid) {
    return { ok: false, status: 400, code: 'WEAK_PASSWORD', message: pwdCheck.message };
  }

  if (isTestRuntime() && testHandlers?.resetPassword) {
    return testHandlers.resetPassword({ accessToken, code, tokenHash, newPassword });
  }

  const verified = await supabaseVerifySessionCallback({
    accessToken,
    code,
    tokenHash,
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
      message: 'Password reset service is temporarily unavailable.'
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
    console.warn('Supabase resetPassword network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to update password due to a connection issue. Please try again.'
    };
  }
};

/**
 * Changes an authenticated customer's password after verifying their current password cleanly.
 */
export const supabaseChangePassword = async ({ email, currentPassword, newPassword }) => {
  const pwdCheck = validatePasswordStrength(newPassword);
  if (!pwdCheck.valid) {
    return { ok: false, status: 400, code: 'WEAK_PASSWORD', message: pwdCheck.message };
  }

  if (isTestRuntime() && testHandlers?.changePassword) {
    return testHandlers.changePassword({ email, currentPassword, newPassword });
  }

  const verifyCurrent = await supabaseSignInWithPassword({ email, password: currentPassword });
  if (!verifyCurrent.ok) {
    return {
      ok: false,
      status: verifyCurrent.status === 503 ? 503 : 401,
      code: 'INVALID_CURRENT_PASSWORD',
      message:
        verifyCurrent.status === 503
          ? verifyCurrent.message
          : 'Your current password is incorrect. Please check and try again.'
    };
  }

  const supabaseAdmin = getSupabaseClient();
  const uid = verifyCurrent.supabaseUser?.id;
  if (!supabaseAdmin || !uid) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message: 'Password update service is temporarily unavailable.'
    };
  }

  try {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(uid, {
      password: newPassword
    });
    if (error) {
      return {
        ok: false,
        ...mapSupabaseError(error, 'Could not update password. Please try a stronger password.')
      };
    }
    return { ok: true, supabaseUser: verifyCurrent.supabaseUser };
  } catch (networkErr) {
    console.warn('Supabase changePassword network error:', networkErr.message);
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      message: 'Unable to update your password right now. Please try again.'
    };
  }
};

/**
 * Deletes a Supabase Auth user when an authenticated customer confirms account deletion.
 */
export const supabaseDeleteAuthUser = async ({ supabaseUid, email }) => {
  if (isTestRuntime() && testHandlers?.deleteUser) {
    return testHandlers.deleteUser({ supabaseUid, email });
  }

  const supabaseAdmin = getSupabaseClient();
  if (!supabaseAdmin) {
    return { ok: false, message: 'Account service unavailable.' };
  }

  try {
    let targetUid = supabaseUid;
    if (!targetUid && email) {
      const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
      const found = listed?.users?.find(
        (u) => String(u.email || '').toLowerCase() === String(email).toLowerCase()
      );
      targetUid = found?.id || null;
    }
    if (!targetUid) return { ok: true };

    const { error } = await supabaseAdmin.auth.admin.deleteUser(targetUid);
    if (error) {
      console.warn('Supabase deleteUser notice:', error.message);
      return { ok: false, message: 'Could not complete account removal.' };
    }
    return { ok: true };
  } catch (err) {
    console.warn('Supabase deleteUser error:', err.message);
    return { ok: false, message: 'Could not complete account removal.' };
  }
};
