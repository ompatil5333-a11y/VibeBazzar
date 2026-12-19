import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';

dotenv.config();

let ephemeralDevSecret = null;
const revokedJtiMemory = new Set();

export const SESSION_COOKIE_NAME = 'vb_session';
export const RELOVED_SESSION_COOKIE = 'vb_reloved_session';

/**
 * Retrieve the JWT signing secret strictly from environment variables.
 * In production, fail closed if JWT_SECRET is missing.
 */
export const getJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable is required in production.');
  }
  if (!ephemeralDevSecret) {
    console.warn('⚠️ JWT_SECRET not set in env; generating ephemeral development secret for this process.');
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
};

const parseCookieByName = (req, targetName) => {
  const raw = req.headers?.cookie;
  if (!raw || typeof raw !== 'string') return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === targetName) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
};

export const extractAuthToken = (req) => {
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }
  return parseCookieByName(req, SESSION_COOKIE_NAME);
};

export const extractRelovedToken = (req) => {
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }
  // Strictly read ReLoved's own cookie — NEVER Storefront's vb_session
  return parseCookieByName(req, RELOVED_SESSION_COOKIE);
};

export const revokeTokenJti = async (jti, expSeconds) => {
  if (!jti) return;
  revokedJtiMemory.add(jti);
  const expiresAt = expSeconds ? new Date(expSeconds * 1000) : new Date(Date.now() + 7 * 86400 * 1000);
  try {
    await pool.query(
      `INSERT INTO revoked_tokens (jti, expires_at)
       VALUES ($1, $2)
       ON CONFLICT (jti) DO NOTHING`,
      [jti, expiresAt]
    );
    return;
  } catch {
    // PG unreachable -> fall back to Supabase REST cleanly
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    try {
      await supabase
        .from('revoked_tokens')
        .upsert({ jti, expires_at: expiresAt.toISOString() }, { onConflict: 'jti' });
    } catch {
      // In-memory revocation remains active if Supabase REST is unavailable
    }
  }
};

const isTokenRevoked = async (jti) => {
  if (!jti) return false;
  if (revokedJtiMemory.has(jti)) return true;
  try {
    const res = await pool.query(
      'SELECT 1 FROM revoked_tokens WHERE jti = $1 AND expires_at > CURRENT_TIMESTAMP LIMIT 1',
      [jti]
    );
    if (res.rows.length > 0) {
      revokedJtiMemory.add(jti);
      return true;
    }
    return false;
  } catch {
    // PG unreachable -> check Supabase REST cleanly
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    try {
      const { data } = await supabase
        .from('revoked_tokens')
        .select('jti')
        .eq('jti', jti)
        .gt('expires_at', new Date().toISOString())
        .limit(1)
        .maybeSingle();
      if (data) {
        revokedJtiMemory.add(jti);
        return true;
      }
    } catch {
      // Trust memory set
    }
  }
  return false;
};

export const verifyToken = async (req, res, next) => {
  const token = extractAuthToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. Please sign in to continue.'
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.jti && (await isTokenRevoked(decoded.jti))) {
      return res.status(401).json({
        success: false,
        message: 'Session has expired or logged out. Please sign in again.'
      });
    }
    req.user = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
      supabaseUid: decoded.supabaseUid || null,
      phone: decoded.phone || '',
      role: decoded.role || 'customer',
      jti: decoded.jti || null,
      exp: decoded.exp || null
    };
    next();
  } catch (err) {
    if (err.message && err.message.startsWith('FATAL:')) {
      return res.status(500).json({ success: false, message: 'Server authentication configuration error.' });
    }
    return res.status(401).json({
      success: false,
      message: 'Your session has expired. Please sign in again.'
    });
  }
};

export const optionalAuth = async (req, res, next) => {
  const token = extractAuthToken(req);
  if (token) {
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      if (!decoded.jti || !(await isTokenRevoked(decoded.jti))) {
        req.user = {
          id: decoded.id,
          username: decoded.username,
          email: decoded.email,
          supabaseUid: decoded.supabaseUid || null,
          phone: decoded.phone || '',
          role: decoded.role || 'customer',
          jti: decoded.jti || null
        };
      }
    } catch {
      // Invalid token on optional auth route -> treat as unauthenticated guest
    }
  }
  next();
};

export const verifyRelovedToken = async (req, res, next) => {
  const token = extractRelovedToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Please sign in to your VibeBazzar ReLoved account to continue.'
    });
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.scope === 'store') {
      return res.status(401).json({
        success: false,
        message: 'Storefront session cannot be used for ReLoved user actions. Please sign in to ReLoved.'
      });
    }
    if (decoded.jti && (await isTokenRevoked(decoded.jti))) {
      return res.status(401).json({
        success: false,
        message: 'Your ReLoved session has expired or logged out. Please sign in again.'
      });
    }
    req.user = {
      id: decoded.id,
      username: decoded.username || decoded.email,
      fullName: decoded.fullName || decoded.username || '',
      email: decoded.email || '',
      supabaseUid: decoded.supabaseUid || null,
      phone: decoded.phone || '',
      role: decoded.role || 'reloved_user',
      scope: decoded.scope || 'reloved',
      jti: decoded.jti || null,
      exp: decoded.exp || null
    };
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Your ReLoved session has expired. Please sign in again.'
    });
  }
};

export const optionalRelovedAuth = async (req, res, next) => {
  const token = extractRelovedToken(req);
  if (token) {
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      if (decoded.scope !== 'store' && (!decoded.jti || !(await isTokenRevoked(decoded.jti)))) {
        req.user = {
          id: decoded.id,
          username: decoded.username || decoded.email,
          fullName: decoded.fullName || decoded.username || '',
          email: decoded.email || '',
          supabaseUid: decoded.supabaseUid || null,
          phone: decoded.phone || '',
          role: decoded.role || 'reloved_user',
          scope: decoded.scope || 'reloved',
          jti: decoded.jti || null
        };
      }
    } catch {
      // Treat as guest on ReLoved
    }
  }
  next();
};

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.'
    });
  }

  const userRole = (req.user.role || 'customer').toLowerCase();
  const normalizedAllowed = allowedRoles.map((r) => r.toLowerCase());

  if (!normalizedAllowed.includes(userRole)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden. Insufficient permissions for this resource.'
    });
  }

  next();
};

export const VALID_ROLES = ['super_admin', 'admin', 'merchant', 'customer'];
export const ADMIN_ROLES = ['super_admin', 'admin'];
export const STUDIO_ROLES = ['super_admin', 'admin', 'merchant'];

export const isSuperAdminRole = (role) => String(role || '').trim().toLowerCase() === 'super_admin';
export const isAdminRole = (role) => ADMIN_ROLES.includes(String(role || '').trim().toLowerCase());
export const isStudioRole = (role) => STUDIO_ROLES.includes(String(role || '').trim().toLowerCase());

export const requireSuperAdmin = requireRole('super_admin');
export const requireAdmin = requireRole('super_admin', 'admin');
export const requireStudioAccess = requireRole('super_admin', 'admin', 'merchant');
