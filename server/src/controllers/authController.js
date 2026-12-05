import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { getJwtSecret } from '../middlewares/authMiddleware.js';
import { isDbConnectionError } from '../services/catalogService.js';

// In-memory fallback users ONLY when PostgreSQL is unreachable
let fallbackUsers = [];
let fallbackUserSeq = 1000;

const signAuthToken = (user) => {
  const role = (user.role || 'customer').toLowerCase();
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
      role
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
};

const formatUserPayload = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  fullName: u.full_name ?? u.fullName ?? u.username,
  phone: u.phone || '',
  address: u.address || '',
  role: (u.role || 'customer').toLowerCase()
});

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
    address: '',
    role: 'admin'
  };
};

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
    const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 50) : '';
    const cleanAddress = typeof address === 'string' ? address.trim().slice(0, 1000) : '';

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      const checkRes = await pool.query(
        'SELECT id, email, username FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2)',
        [cleanEmail, cleanUsername]
      );

      if (checkRes.rows.length > 0) {
        const existing = checkRes.rows[0];
        const isEmailMatch = existing.email.toLowerCase() === cleanEmail.toLowerCase();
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
         RETURNING id, username, email, full_name, phone, address, role, created_at`,
        [cleanUsername, cleanEmail, passwordHash, cleanFullName, cleanPhone, cleanAddress]
      );

      const newUser = formatUserPayload(insertRes.rows[0]);
      const token = signAuthToken(newUser);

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
        (u) => u.email.toLowerCase() === cleanEmail || u.username.toLowerCase() === cleanUsername
      );
      if (existingMem) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email or username already exists.'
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
        address: cleanAddress,
        role: 'customer'
      };
      fallbackUsers.push(fallbackUser);

      const safeUser = formatUserPayload(fallbackUser);
      const token = signAuthToken(safeUser);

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
      const isPasswordValid = await bcrypt.compare(password, user.password_hash);

      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect password. Please try again.'
        });
      }

      const safeUser = formatUserPayload(user);
      const token = signAuthToken(safeUser);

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
        (u) => u.email.toLowerCase() === cleanLoginId || u.username.toLowerCase() === cleanLoginId
      );

      if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(401).json({
          success: false,
          message: 'Invalid email/username or password.'
        });
      }

      const safeUser = formatUserPayload(user);
      const token = signAuthToken(safeUser);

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

    const cleanId = identifier.toLowerCase();

    // First verify against PostgreSQL users with role = 'admin'
    try {
      const dbRes = await pool.query(
        'SELECT * FROM users WHERE (LOWER(email) = $1 OR LOWER(username) = $1) AND LOWER(role) = \'admin\'',
        [cleanId]
      );

      if (dbRes.rows.length > 0) {
        const adminRow = dbRes.rows[0];
        const valid = await bcrypt.compare(password, adminRow.password_hash);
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

    // Fallback: verify strictly against environment-configured admin credentials (never hardcoded)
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

// 4. Get Current User Profile (Protected via JWT)
export const getMe = async (req, res) => {
  try {
    const userId = req.user.id;

    // Env-configured admin session (id === 0)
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
      const dbRes = await pool.query(
        'SELECT id, username, email, full_name, phone, address, role, created_at FROM users WHERE id = $1',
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

// 5. Update Profile (Protected via JWT; only updates safe profile columns)
export const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fullName, phone, address } = req.body || {};

    const cleanFullName = fullName !== undefined ? String(fullName).trim().slice(0, 255) : null;
    const cleanPhone = phone !== undefined ? String(phone).trim().slice(0, 50) : null;
    const cleanAddress = address !== undefined ? String(address).trim().slice(0, 1000) : null;

    try {
      const updateRes = await pool.query(
        `UPDATE users
         SET full_name = COALESCE($1, full_name),
             phone = COALESCE($2, phone),
             address = COALESCE($3, address)
         WHERE id = $4
         RETURNING id, username, email, full_name, phone, address, role`,
        [cleanFullName, cleanPhone, cleanAddress, userId]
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
        if (cleanFullName !== null) fallbackUsers[idx].fullName = cleanFullName;
        if (cleanPhone !== null) fallbackUsers[idx].phone = cleanPhone;
        if (cleanAddress !== null) fallbackUsers[idx].address = cleanAddress;
        return res.json({
          success: true,
          message: 'Profile updated.',
          user: formatUserPayload(fallbackUsers[idx])
        });
      }
      return res.json({
        success: true,
        message: 'Profile updated.',
        user: { id: userId, fullName: cleanFullName, phone: cleanPhone, address: cleanAddress, role: req.user.role }
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
