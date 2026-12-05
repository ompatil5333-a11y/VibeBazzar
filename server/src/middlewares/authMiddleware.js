import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

let ephemeralDevSecret = null;

/**
 * Retrieve the JWT signing secret strictly from environment variables.
 * In production, fail closed if JWT_SECRET is missing.
 * In local development/testing without .env, generate a random per-process secret.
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

export const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. No authorization token provided.'
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
      role: decoded.role || 'customer'
    };
    next();
  } catch (err) {
    if (err.message && err.message.startsWith('FATAL:')) {
      return res.status(500).json({ success: false, message: 'Server authentication configuration error.' });
    }
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication token.'
    });
  }
};

export const optionalAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      req.user = {
        id: decoded.id,
        username: decoded.username,
        email: decoded.email,
        role: decoded.role || 'customer'
      };
    } catch {
      // Invalid token on optional auth route -> treat as unauthenticated guest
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

export const requireAdmin = requireRole('admin');
