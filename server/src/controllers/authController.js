import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import {
  getJwtSecret,
  SESSION_COOKIE_NAME,
  extractAuthToken,
  revokeTokenJti
} from '../middlewares/authMiddleware.js';
import { isDbConnectionError } from '../services/catalogService.js';
import {
  validateAndNormalizeIndianMobile,
  checkOtpRateLimit,
  dispatchMobileOtp,
  verifyMobileOtpCode,
  ensureAuthSchemaReady
} from '../services/otpService.js';

// In-memory fallback stores used ONLY when PostgreSQL is unreachable
let fallbackUsers = [];
let fallbackUserSeq = 1000;
let fallbackAddresses = {}; // userId -> Address[]
let fallbackAddrSeq = 5000;

export const resetAuthFallbackForTests = () => {
  if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) return;
  fallbackUsers = [];
  fallbackUserSeq = 1000;
  fallbackAddresses = {};
  fallbackAddrSeq = 5000;
};

const signAuthToken = (user) => {
  const role = (user.role || 'customer').toLowerCase();
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email || '',
      phone: user.phone || '',
      role,
      jti
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
};

const setSessionCookie = (res, token) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
};

const clearSessionCookie = (res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/'
  });
};

const formatUserPayload = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email || '',
  fullName: u.full_name ?? u.fullName ?? u.username,
  phone: u.phone || '',
  mobileVerified: Boolean(u.mobile_verified ?? u.mobileVerified ?? false),
  profileImage: u.profile_image ?? u.profileImage ?? '',
  address: u.address || '',
  role: (u.role || 'customer').toLowerCase(),
  createdAt: u.created_at || u.createdAt || null,
  updatedAt: u.updated_at || u.updatedAt || null
});

const getClientIp = (req) => {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

const verifyEnvAdminCredentials = async (loginId, password) => {
  const envUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envPasswordHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const envPassword = process.env.ADMIN_PASSWORD;

  if ((!envUsername && !envEmail) || (!envPasswordHash && !envPassword)) {
    return null;
  }

  const cleanId = loginId.trim().toLowerCase();
  const identifierMatches =
    (envUsername && cleanId === envUsername) ||
    (envEmail && cleanId === envEmail);

  if (!identifierMatches) return null;

  let passwordMatches = false;
  if (envPasswordHash) {
    passwordMatches = await bcrypt.compare(password, envPasswordHash);
  } else if (envPassword) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(envPassword, 'utf8');
    passwordMatches = a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  if (!passwordMatches) return null;

  return {
    id: 0,
    username: envUsername || 'admin',
    email: envEmail || 'admin@vibebazzar.com',
    fullName: 'Vibe Bazzar Admin',
    phone: '',
    mobileVerified: false,
    profileImage: '',
    address: '',
    role: 'admin'
  };
};

const findCustomerByPhone = async (normalizedPhone) => {
  try {
    await ensureAuthSchemaReady();
    const res = await pool.query(
      'SELECT * FROM users WHERE phone = $1 LIMIT 1',
      [normalizedPhone]
    );
    return { source: 'db', user: res.rows[0] || null };
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    const mem = fallbackUsers.find((u) => u.phone === normalizedPhone) || null;
    return { source: 'memory', user: mem };
  }
};

// =========================================================================
// MOBILE NUMBER OTP AUTHENTICATION ENDPOINTS
// =========================================================================

// POST /api/auth/otp/send
export const sendOtp = async (req, res) => {
  try {
    const { phone: rawPhone, mode = 'login', fullName } = req.body || {};
    const purpose = mode === 'signup' ? 'signup' : 'login';

    const ip = getClientIp(req);
    const ipLimit = checkOtpRateLimit(`otp_send_ip:${ip}`, 15);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many OTP requests from this network. Try again in ${ipLimit.retryAfter}s.`
      });
    }

    const phoneCheck = validateAndNormalizeIndianMobile(rawPhone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.message });
    }

    const normalizedPhone = phoneCheck.phone;

    const phoneLimit = checkOtpRateLimit(`otp_send_phone:${normalizedPhone}`, 5);
    if (!phoneLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: phoneLimit.retryAfter,
        message: `OTP limit reached for ${phoneCheck.masked}. Please wait ${phoneLimit.retryAfter}s.`
      });
    }

    if (purpose === 'signup') {
      if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
        return res.status(400).json({
          success: false,
          message: 'Please enter your Full Name (at least 2 characters).'
        });
      }
    }

    const lookup = await findCustomerByPhone(normalizedPhone);
    const existingUser = lookup.user;

    if (existingUser && (existingUser.role || '').toLowerCase() === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Staff/Admin accounts must use Admin Portal credentials.'
      });
    }

    if (purpose === 'signup' && existingUser) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_MOBILE',
        message: 'An account with this mobile number already exists. Please switch to Login.'
      });
    }

    const testOpts =
      (process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT)) && req.body?.testExpiresInSeconds
        ? { expiresInSeconds: Number(req.body.testExpiresInSeconds) }
        : {};

    const dispatchRes = await dispatchMobileOtp({
      phone: normalizedPhone,
      purpose,
      testOptions: testOpts
    });

    if (!dispatchRes.ok) {
      return res.status(dispatchRes.status || 400).json({
        success: false,
        code: dispatchRes.code,
        retryAfter: dispatchRes.retryAfter,
        message: dispatchRes.message
      });
    }

    return res.json({
      success: true,
      message: `OTP sent successfully to ${phoneCheck.masked}`,
      phone: normalizedPhone,
      maskedPhone: phoneCheck.masked,
      provider: dispatchRes.provider,
      expiresInSeconds: dispatchRes.expiresInSeconds,
      resendCooldownSeconds: dispatchRes.resendCooldownSeconds,
      accountExists: Boolean(existingUser)
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/otp/verify
export const verifyOtp = async (req, res) => {
  try {
    const { phone: rawPhone, otp, mode = 'login', fullName } = req.body || {};
    const purpose = mode === 'signup' ? 'signup' : 'login';

    const ip = getClientIp(req);
    const ipLimit = checkOtpRateLimit(`otp_verify_ip:${ip}`, 25);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many verification attempts. Please wait ${ipLimit.retryAfter}s.`
      });
    }

    const phoneCheck = validateAndNormalizeIndianMobile(rawPhone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.message });
    }

    const normalizedPhone = phoneCheck.phone;
    const verifyResult = await verifyMobileOtpCode({ phone: normalizedPhone, otp });

    if (!verifyResult.ok) {
      return res.status(verifyResult.status || 401).json({
        success: false,
        code: verifyResult.code,
        message: verifyResult.message
      });
    }

    // Retrieve or atomically create customer record (ALWAYS enforces role = 'customer')
    const cleanFullName =
      typeof fullName === 'string' && fullName.trim().length >= 2
        ? fullName.trim().slice(0, 255)
        : 'VibeBazzar Shopper';

    let userPayload = null;
    let isNewAccount = false;

    try {
      await ensureAuthSchemaReady();
      const existingRes = await pool.query(
        'SELECT * FROM users WHERE phone = $1 LIMIT 1',
        [normalizedPhone]
      );

      if (existingRes.rows.length > 0) {
        const existing = existingRes.rows[0];
        if ((existing.role || '').toLowerCase() === 'admin') {
          return res.status(403).json({
            success: false,
            message: 'Admin accounts cannot authenticate via customer OTP login.'
          });
        }

        const updatedRes = await pool.query(
          `UPDATE users
           SET mobile_verified = TRUE,
               full_name = CASE
                 WHEN (full_name IS NULL OR full_name = '' OR full_name = username) AND $1 <> 'VibeBazzar Shopper'
                 THEN $1 ELSE full_name END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2
           RETURNING *`,
          [cleanFullName, existing.id]
        );
        userPayload = formatUserPayload(updatedRes.rows[0]);
      } else {
        const uniqueUsername = `vb_${phoneCheck.national}`;
        const unguessableHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 6);
        const insertRes = await pool.query(
          `INSERT INTO users (username, email, password_hash, full_name, phone, mobile_verified, role)
           VALUES ($1, NULL, $2, $3, $4, TRUE, 'customer')
           ON CONFLICT (phone) WHERE phone IS NOT NULL AND phone <> ''
           DO UPDATE SET mobile_verified = TRUE, updated_at = CURRENT_TIMESTAMP
           RETURNING *`,
          [uniqueUsername, unguessableHash, cleanFullName, normalizedPhone]
        );
        userPayload = formatUserPayload(insertRes.rows[0]);
        isNewAccount = true;
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;

      let memUser = fallbackUsers.find((u) => u.phone === normalizedPhone);
      if (memUser) {
        if ((memUser.role || '').toLowerCase() === 'admin') {
          return res.status(403).json({
            success: false,
            message: 'Admin accounts cannot authenticate via customer OTP login.'
          });
        }
        memUser.mobileVerified = true;
        memUser.updatedAt = new Date().toISOString();
      } else {
        isNewAccount = true;
        const id = fallbackUserSeq++;
        memUser = {
          id,
          username: `vb_${phoneCheck.national}`,
          email: '',
          passwordHash: null,
          fullName: cleanFullName,
          phone: normalizedPhone,
          mobileVerified: true,
          profileImage: '',
          address: '',
          role: 'customer',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        fallbackUsers.push(memUser);
      }
      userPayload = formatUserPayload(memUser);
    }

    const token = signAuthToken(userPayload);
    setSessionCookie(res, token);

    return res.status(isNewAccount && purpose === 'signup' ? 201 : 200).json({
      success: true,
      isNewUser: isNewAccount,
      message: isNewAccount
        ? 'Account created and mobile number verified!'
        : 'Welcome back to VibeBazzar!',
      token,
      user: userPayload
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/logout
export const logoutSession = async (req, res) => {
  try {
    const token = extractAuthToken(req);
    if (token) {
      try {
        const decoded = jwt.verify(token, getJwtSecret());
        if (decoded?.jti) {
          await revokeTokenJti(decoded.jti, decoded.exp);
        }
      } catch {
        // Expired or invalid token still clears cookie cleanly
      }
    }
    clearSessionCookie(res);
    return res.json({ success: true, message: 'Logged out securely.' });
  } catch (err) {
    clearSessionCookie(res);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// =========================================================================
// LEGACY EMAIL/PASSWORD REGISTER + LOGIN & ADMIN LOGIN (PRESERVED)
// =========================================================================

// 1. User Registration (Always assigns 'customer' role; prevents privilege escalation)
export const register = async (req, res) => {
  try {
    const { username, email, password, fullName, phone, address } = req.body || {};

    if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password is required and must be between 6 and 128 characters long.'
      });
    }

    if (!email && !username) {
      return res.status(400).json({
        success: false,
        message: 'Either email or username is required to register.'
      });
    }

    if (email && (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    if (username && (typeof username !== 'string' || username.trim().length < 2 || username.trim().length > 60)) {
      return res.status(400).json({
        success: false,
        message: 'Username must be between 2 and 60 characters.'
      });
    }

    const cleanEmail = email ? email.trim().toLowerCase() : `${username.trim().toLowerCase()}@vibebazzar.user`;
    const cleanUsername = username ? username.trim().toLowerCase() : cleanEmail.split('@')[0];
    const cleanFullName = typeof fullName === 'string' && fullName.trim() ? fullName.trim().slice(0, 255) : cleanUsername;
    const normalizedPhoneCheck = phone ? validateAndNormalizeIndianMobile(phone) : { valid: false };
    const cleanPhone = normalizedPhoneCheck.valid
      ? normalizedPhoneCheck.phone
      : (typeof phone === 'string' ? phone.trim().slice(0, 50) : '');
    const cleanAddress = typeof address === 'string' ? address.trim().slice(0, 1000) : '';

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      await ensureAuthSchemaReady();
      const checkRes = await pool.query(
        'SELECT id, email, username, phone FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) OR (phone <> \'\' AND phone = $3)',
        [cleanEmail, cleanUsername, cleanPhone]
      );

      if (checkRes.rows.length > 0) {
        const existing = checkRes.rows[0];
        if (cleanPhone && existing.phone === cleanPhone) {
          return res.status(409).json({
            success: false,
            message: 'An account with this mobile number already exists. Please log in.'
          });
        }
        const isEmailMatch = existing.email && existing.email.toLowerCase() === cleanEmail.toLowerCase();
        return res.status(409).json({
          success: false,
          message: isEmailMatch
            ? 'An account with this email already exists. Please log in.'
            : 'This username is already taken. Please choose another username.'
        });
      }

      const insertRes = await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, phone, address, role)
         VALUES ($1, $2, $3, $4, $5, $6, 'customer')
         RETURNING id, username, email, full_name, phone, mobile_verified, profile_image, address, role, created_at, updated_at`,
        [cleanUsername, cleanEmail, passwordHash, cleanFullName, cleanPhone, cleanAddress]
      );

      const newUser = formatUserPayload(insertRes.rows[0]);
      const token = signAuthToken(newUser);
      setSessionCookie(res, token);

      return res.status(201).json({
        success: true,
        message: 'Account created successfully in Supabase PostgreSQL!',
        token,
        user: newUser
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }

      console.warn('DB error on register, using memory fallback:', dbErr.message);

      const existingMem = fallbackUsers.find(
        (u) =>
          (u.email && u.email.toLowerCase() === cleanEmail) ||
          u.username.toLowerCase() === cleanUsername ||
          (cleanPhone && u.phone === cleanPhone)
      );
      if (existingMem) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email, username, or mobile number already exists.'
        });
      }

      const id = fallbackUserSeq++;
      const fallbackUser = {
        id,
        username: cleanUsername,
        email: cleanEmail,
        passwordHash,
        fullName: cleanFullName,
        phone: cleanPhone,
        mobileVerified: false,
        profileImage: '',
        address: cleanAddress,
        role: 'customer',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      fallbackUsers.push(fallbackUser);

      const safeUser = formatUserPayload(fallbackUser);
      const token = signAuthToken(safeUser);
      setSessionCookie(res, token);

      return res.status(201).json({
        success: true,
        message: 'Account created successfully!',
        token,
        user: safeUser
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 2. Customer / General User Login
export const login = async (req, res) => {
  try {
    const { loginId, password } = req.body || {};

    if (!loginId || typeof loginId !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Please provide your email or username and password.'
      });
    }

    const cleanLoginId = loginId.trim().toLowerCase();

    try {
      const dbRes = await pool.query(
        'SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $1',
        [cleanLoginId]
      );

      if (dbRes.rows.length === 0) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials. No user found with this email or username.'
        });
      }

      const user = dbRes.rows[0];
      const isPasswordValid = user.password_hash ? await bcrypt.compare(password, user.password_hash) : false;

      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect password. Please try again.'
        });
      }

      const safeUser = formatUserPayload(user);
      const token = signAuthToken(safeUser);
      setSessionCookie(res, token);

      return res.json({
        success: true,
        message: 'Welcome back to Vibe Bazzar!',
        token,
        user: safeUser
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }

      console.warn('DB error on login, checking fallback users:', dbErr.message);

      const user = fallbackUsers.find(
        (u) => (u.email && u.email.toLowerCase() === cleanLoginId) || u.username.toLowerCase() === cleanLoginId
      );

      if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(401).json({
          success: false,
          message: 'Invalid email/username or password.'
        });
      }

      const safeUser = formatUserPayload(user);
      const token = signAuthToken(safeUser);
      setSessionCookie(res, token);

      return res.json({
        success: true,
        message: 'Logged in successfully!',
        token,
        user: safeUser
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3. Dedicated Admin Login (Verifies DB admin user OR env-configured admin credentials)
export const adminLogin = async (req, res) => {
  try {
    const { loginId, username, password } = req.body || {};
    const identifier = (loginId || username || '').trim();

    if (!identifier || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Admin username/email and password are required.'
      });
    }

    const cleanId = identifier.trim().toLowerCase();

    try {
      const dbRes = await pool.query(
        'SELECT * FROM users WHERE (LOWER(email) = $1 OR LOWER(username) = $1) AND LOWER(role) = \'admin\'',
        [cleanId]
      );

      if (dbRes.rows.length > 0) {
        const adminRow = dbRes.rows[0];
        const valid = adminRow.password_hash ? await bcrypt.compare(password, adminRow.password_hash) : false;
        if (valid) {
          const safeAdmin = formatUserPayload(adminRow);
          const token = signAuthToken(safeAdmin);
          return res.json({
            success: true,
            message: 'Admin authentication verified.',
            token,
            user: safeAdmin
          });
        }
        return res.status(401).json({
          success: false,
          message: 'Invalid admin username or password.'
        });
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB unreachable on adminLogin, checking environment-configured admin credentials.');
    }

    const envAdmin = await verifyEnvAdminCredentials(cleanId, password);
    if (envAdmin) {
      const token = signAuthToken(envAdmin);
      return res.json({
        success: true,
        message: 'Admin authentication verified.',
        token,
        user: envAdmin
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Invalid admin credentials or insufficient privileges.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 4. Get Current User Profile (Protected via JWT or HttpOnly Session Cookie)
export const getMe = async (req, res) => {
  try {
    const userId = req.user.id;

    if (userId === 0 && req.user.role === 'admin') {
      return res.json({
        success: true,
        user: {
          id: 0,
          username: req.user.username,
          email: req.user.email,
          fullName: 'Vibe Bazzar Admin',
          role: 'admin'
        }
      });
    }

    try {
      await ensureAuthSchemaReady();
      const dbRes = await pool.query(
        'SELECT id, username, email, full_name, phone, mobile_verified, profile_image, address, role, created_at, updated_at FROM users WHERE id = $1',
        [userId]
      );

      if (dbRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      return res.json({
        success: true,
        user: formatUserPayload(dbRes.rows[0])
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      const memUser = fallbackUsers.find((u) => u.id === userId);
      return res.json({
        success: true,
        user: memUser ? formatUserPayload(memUser) : req.user
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 5. Update Customer Profile (Protected via JWT; never changes role or verified phone without OTP)
export const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fullName, email, address, profileImage } = req.body || {};

    const cleanFullName =
      fullName !== undefined && String(fullName).trim()
        ? String(fullName).trim().slice(0, 255)
        : null;
    const cleanAddress = address !== undefined ? String(address).trim().slice(0, 1000) : null;
    const cleanProfileImage =
      profileImage !== undefined ? String(profileImage).trim().slice(0, 500) : null;

    let cleanEmail = null;
    if (email !== undefined && email !== null && String(email).trim() !== '') {
      const e = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
        return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
      }
      cleanEmail = e;
    }

    if (cleanProfileImage && !cleanProfileImage.startsWith('/') && !cleanProfileImage.startsWith('https://') && !cleanProfileImage.startsWith('http://')) {
      return res.status(400).json({ success: false, message: 'Invalid profile image URL.' });
    }

    try {
      await ensureAuthSchemaReady();
      if (cleanEmail) {
        const dupEmail = await pool.query(
          'SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2 LIMIT 1',
          [cleanEmail, userId]
        );
        if (dupEmail.rows.length > 0) {
          return res.status(409).json({ success: false, message: 'Email address is already linked to another account.' });
        }
      }

      const updateRes = await pool.query(
        `UPDATE users
         SET full_name = COALESCE($1, full_name),
             email = COALESCE($2, email),
             address = COALESCE($3, address),
             profile_image = COALESCE($4, profile_image),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $5
         RETURNING id, username, email, full_name, phone, mobile_verified, profile_image, address, role, created_at, updated_at`,
        [cleanFullName, cleanEmail, cleanAddress, cleanProfileImage, userId]
      );

      if (updateRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      return res.json({
        success: true,
        message: 'Profile updated successfully!',
        user: formatUserPayload(updateRes.rows[0])
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      const idx = fallbackUsers.findIndex((u) => u.id === userId);
      if (idx !== -1) {
        if (cleanEmail) {
          const dupMem = fallbackUsers.find((u) => u.email === cleanEmail && u.id !== userId);
          if (dupMem) {
            return res.status(409).json({ success: false, message: 'Email already linked to another account.' });
          }
          fallbackUsers[idx].email = cleanEmail;
        }
        if (cleanFullName !== null) fallbackUsers[idx].fullName = cleanFullName;
        if (cleanAddress !== null) fallbackUsers[idx].address = cleanAddress;
        if (cleanProfileImage !== null) fallbackUsers[idx].profileImage = cleanProfileImage;
        fallbackUsers[idx].updatedAt = new Date().toISOString();
        return res.json({
          success: true,
          message: 'Profile updated!',
          user: formatUserPayload(fallbackUsers[idx])
        });
      }
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// =========================================================================
// 6. SAVED CUSTOMER ADDRESSES CRUD (Protected via JWT)
// =========================================================================

const formatAddressRow = (a) => ({
  id: a.id,
  userId: a.user_id ?? a.userId,
  label: a.label || 'Home',
  fullName: a.full_name ?? a.fullName,
  phone: a.phone,
  addressLine1: a.address_line1 ?? a.addressLine1,
  addressLine2: a.address_line2 ?? a.addressLine2 ?? '',
  city: a.city,
  state: a.state || 'Maharashtra',
  pincode: a.pincode,
  isDefault: Boolean(a.is_default ?? a.isDefault),
  createdAt: a.created_at || a.createdAt || null
});

export const getAddresses = async (req, res) => {
  try {
    const userId = req.user.id;
    try {
      await ensureAuthSchemaReady();
      const dbRes = await pool.query(
        'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC',
        [userId]
      );
      return res.json({ success: true, data: dbRes.rows.map(formatAddressRow) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      const list = (fallbackAddresses[userId] || []).slice().sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      return res.json({ success: true, data: list.map(formatAddressRow) });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const addAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const { label = 'Home', fullName, phone, addressLine1, addressLine2 = '', city, state = 'Maharashtra', pincode, isDefault = false } = req.body || {};

    if (!fullName || !String(fullName).trim() || !addressLine1 || !String(addressLine1).trim() || !city || !String(city).trim() || !pincode || !/^\d{6}$/.test(String(pincode).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Full name, street address, city, and valid 6-digit PIN code are required.'
      });
    }

    const phoneCheck = validateAndNormalizeIndianMobile(phone || req.user.phone || '');
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.message });
    }

    const cleanLabel = String(label).trim().slice(0, 40) || 'Home';
    const cleanName = String(fullName).trim().slice(0, 255);
    const cleanL1 = String(addressLine1).trim().slice(0, 500);
    const cleanL2 = String(addressLine2).trim().slice(0, 500);
    const cleanCity = String(city).trim().slice(0, 100);
    const cleanState = String(state).trim().slice(0, 100);
    const cleanPin = String(pincode).trim();

    try {
      await ensureAuthSchemaReady();
      if (isDefault) {
        await pool.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [userId]);
      }
      const existingCount = await pool.query('SELECT COUNT(*) FROM user_addresses WHERE user_id = $1', [userId]);
      const makeDefault = Boolean(isDefault) || parseInt(existingCount.rows[0].count, 10) === 0;

      const ins = await pool.query(
        `INSERT INTO user_addresses (user_id, label, full_name, phone, address_line1, address_line2, city, state, pincode, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [userId, cleanLabel, cleanName, phoneCheck.phone, cleanL1, cleanL2, cleanCity, cleanState, cleanPin, makeDefault]
      );
      return res.status(201).json({ success: true, data: formatAddressRow(ins.rows[0]) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      if (!fallbackAddresses[userId]) fallbackAddresses[userId] = [];
      const makeDefault = Boolean(isDefault) || fallbackAddresses[userId].length === 0;
      if (makeDefault) {
        fallbackAddresses[userId].forEach((a) => { a.isDefault = false; });
      }
      const row = {
        id: fallbackAddrSeq++,
        userId,
        label: cleanLabel,
        fullName: cleanName,
        phone: phoneCheck.phone,
        addressLine1: cleanL1,
        addressLine2: cleanL2,
        city: cleanCity,
        state: cleanState,
        pincode: cleanPin,
        isDefault: makeDefault,
        createdAt: new Date().toISOString()
      };
      fallbackAddresses[userId].unshift(row);
      return res.status(201).json({ success: true, data: formatAddressRow(row) });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const addrId = parseInt(req.params.id, 10);
    if (!Number.isInteger(addrId) || addrId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid address ID.' });
    }

    try {
      const del = await pool.query(
        'DELETE FROM user_addresses WHERE id = $1 AND user_id = $2 RETURNING id',
        [addrId, userId]
      );
      if (del.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      return res.json({ success: true, message: 'Address removed.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      const list = fallbackAddresses[userId] || [];
      const before = list.length;
      fallbackAddresses[userId] = list.filter((a) => a.id !== addrId);
      if (fallbackAddresses[userId].length === before) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      return res.json({ success: true, message: 'Address removed.' });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
