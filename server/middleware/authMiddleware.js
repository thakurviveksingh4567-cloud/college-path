import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { memoryStore, getDBStatus } from '../config/db.js';

// Ephemeral per-process fallback used ONLY in non-production environments when JWT_SECRET is omitted
const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

// Bounded in-memory blacklist of logged-out JWTs until their natural expiration
const revokedTokens = new Map();

const pruneTimer = setInterval(() => {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [tok, exp] of revokedTokens.entries()) {
    if (exp && exp < nowSec) {
      revokedTokens.delete(tok);
    }
  }
}, 5 * 60 * 1000);

if (typeof pruneTimer.unref === 'function') {
  pruneTimer.unref();
}

function getJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    const err = new Error('JWT_SECRET environment variable must be set (minimum 16 characters) in production.');
    err.code = 'MISSING_JWT_SECRET';
    throw err;
  }
  return DEV_EPHEMERAL_SECRET;
}

export const revokeToken = (token) => {
  if (!token) return;
  try {
    const decoded = jwt.decode(token);
    const exp = decoded?.exp || Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
    revokedTokens.set(token, exp);
  } catch {
    revokedTokens.set(token, Math.floor(Date.now() / 1000) + 7 * 24 * 3600);
  }
};

export const isTokenRevoked = (token) => {
  if (!token) return false;
  const exp = revokedTokens.get(token);
  if (!exp) return false;
  if (exp < Math.floor(Date.now() / 1000)) {
    revokedTokens.delete(token);
    return false;
  }
  return true;
};

export const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized, no token provided' });
  }

  if (isTokenRevoked(token)) {
    return res.status(401).json({ success: false, message: 'Session has been logged out' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const user = memoryStore.users.find(u => u.email.toLowerCase() === String(decoded.email || '').toLowerCase());
      if (!user) {
        return res.status(401).json({ success: false, message: 'User not found in session' });
      }
      const { password: _omitted, ...safeUser } = user;
      req.user = safeUser;
      req.token = token;
      return next();
    } else {
      const user = await User.findById(decoded.id).select('-password');
      if (!user) {
        return res.status(401).json({ success: false, message: 'User not found' });
      }
      req.user = user;
      req.token = token;
      return next();
    }
  } catch (err) {
    if (err && err.code === 'MISSING_JWT_SECRET') {
      return res.status(500).json({ success: false, message: 'Server authentication configuration error' });
    }
    return res.status(401).json({ success: false, message: 'Token verification failed or expired' });
  }
};

export const adminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied: Admin credentials required' });
};

export const generateToken = (payload) => {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
};
