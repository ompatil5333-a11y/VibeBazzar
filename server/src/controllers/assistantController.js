import {
  fetchProductsByIds,
  getExternalAiProviderStatus,
  processAssistantChat
} from '../services/aiAssistantService.js';

// Sliding-window in-memory rate limiter (cost & abuse protection per IP / user)
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 25;
const rateBuckets = new Map();

const getRateKey = (req) => {
  if (req.user?.id) return `u:${req.user.id}`;
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = fwd || req.ip || req.socket?.remoteAddress || 'unknown';
  return `ip:${ip}`;
};

export const assistantRateLimiter = (req, res, next) => {
  // Prune stale buckets periodically to keep memory bounded
  if (rateBuckets.size > 1500) {
    const cutoff = Date.now() - RATE_WINDOW_MS;
    for (const [k, stamps] of rateBuckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }

  const key = getRateKey(req);
  const now = Date.now();
  const windowStart = now - RATE_WINDOW_MS;
  const recent = (rateBuckets.get(key) || []).filter((t) => t > windowStart);

  if (recent.length >= RATE_MAX_REQUESTS) {
    const oldest = recent[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfter: retryAfterSec,
      message: `Too many requests to VibeAI. Please wait ${retryAfterSec} seconds before sending another message.`
    });
  }

  recent.push(now);
  rateBuckets.set(key, recent);
  next();
};

export const resetAssistantRateLimiterForTest = () => {
  rateBuckets.clear();
};

export const getAssistantStatus = (req, res) => {
  const ai = getExternalAiProviderStatus();
  return res.json({
    success: true,
    assistant: {
      name: 'VibeAI Shopping Assistant',
      provider: ai.provider,
      model: ai.model,
      externalAiConfigured: ai.configured,
      languages: ['en', 'hi'],
      rateLimit: {
        windowSeconds: Math.round(RATE_WINDOW_MS / 1000),
        maxRequests: RATE_MAX_REQUESTS
      },
      authenticated: Boolean(req.user?.id)
    }
  });
};

export const chatWithAssistant = async (req, res) => {
  try {
    const {
      message,
      language = 'auto',
      history = [],
      context = {},
      clientContext = {},
      regenerate = false
    } = req.body || {};

    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid non-empty message.'
      });
    }

    if (message.trim().length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Message is too long (maximum 500 characters per turn).'
      });
    }

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-10)
          .filter((h) => h && typeof h === 'object')
          .map((h) => ({
            role: h.role === 'assistant' ? 'assistant' : 'user',
            text: String(h.text || '').slice(0, 400)
          }))
      : [];

    const safeContext = context && typeof context === 'object' ? context : {};
    const safeClientCtx = clientContext && typeof clientContext === 'object' ? clientContext : {};
    const safeLang = ['auto', 'en', 'hi'].includes(language) ? language : 'auto';

    const payload = await processAssistantChat({
      message: message.trim(),
      language: safeLang,
      history: safeHistory,
      context: safeContext,
      clientContext: safeClientCtx,
      user: req.user || null,
      regenerate: Boolean(regenerate)
    });

    return res.json({
      success: true,
      ...payload
    });
  } catch (err) {
    console.error('AI Assistant error:', err);
    return res.status(500).json({
      success: false,
      message: 'VibeAI is temporarily unavailable. Please try again in a moment.'
    });
  }
};

export const compareAssistantProducts = async (req, res) => {
  try {
    const productIds = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
    if (productIds.length < 2 || productIds.length > 4) {
      return res.status(400).json({
        success: false,
        message: 'Please select between 2 and 4 products to compare.'
      });
    }

    const products = await fetchProductsByIds(productIds);
    if (products.length < 2) {
      return res.status(404).json({
        success: false,
        message: 'Selected products could not be found in the catalog.'
      });
    }

    return res.json({
      success: true,
      count: products.length,
      data: products
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load product comparison details.'
    });
  }
};
