import Razorpay from 'razorpay';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

// Read payment keys strictly from environment variables (no hardcoded secrets)
export const getRazorpayKeyId = () => process.env.RAZORPAY_KEY_ID || '';
const getRazorpayKeySecret = () => process.env.RAZORPAY_KEY_SECRET || '';

let razorpayInstance = null;
const initRazorpay = () => {
  const keyId = getRazorpayKeyId();
  const keySecret = getRazorpayKeySecret();
  if (keyId && keySecret && !razorpayInstance) {
    try {
      razorpayInstance = new Razorpay({ key_id: keyId, key_secret: keySecret });
    } catch (err) {
      console.warn('⚠️ Razorpay initialization warning:', err.message);
    }
  }
  return razorpayInstance;
};

initRazorpay();

export const getRazorpayInstance = () => initRazorpay();

// Track server-issued payment orders & verified/consumed payment IDs to stop tampering & replay
const issuedOrders = new Map();
const verifiedPayments = new Map();
const consumedPaymentIds = new Set();

export const recordIssuedRazorpayOrder = (orderId, amountPaise, currency = 'INR') => {
  issuedOrders.set(orderId, {
    orderId,
    amountPaise: Number(amountPaise),
    currency: currency.toUpperCase(),
    createdAt: Date.now()
  });
};

export const getIssuedRazorpayOrder = (orderId) => issuedOrders.get(orderId) || null;

/**
 * Verify Razorpay HMAC-SHA256 payment signature using constant-time comparison.
 * Never accepts fake or hardcoded simulation signatures.
 */
export const verifyRazorpaySignature = ({ razorpay_order_id, razorpay_payment_id, razorpay_signature }) => {
  const keySecret = getRazorpayKeySecret();
  if (!keySecret) {
    throw new Error('Payment gateway secret is not configured on the server.');
  }

  if (
    typeof razorpay_order_id !== 'string' ||
    typeof razorpay_payment_id !== 'string' ||
    typeof razorpay_signature !== 'string' ||
    !razorpay_order_id.trim() ||
    !razorpay_payment_id.trim() ||
    !razorpay_signature.trim()
  ) {
    return false;
  }

  const body = `${razorpay_order_id}|${razorpay_payment_id}`;
  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(body)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const providedBuf = Buffer.from(razorpay_signature.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
};

export const markPaymentVerified = ({ razorpay_order_id, razorpay_payment_id, amountPaise = null }) => {
  const issued = issuedOrders.get(razorpay_order_id);
  verifiedPayments.set(razorpay_payment_id, {
    razorpay_order_id,
    razorpay_payment_id,
    amountPaise: amountPaise ?? issued?.amountPaise ?? null,
    verifiedAt: Date.now()
  });
};

export const isPaymentConsumed = (paymentId) => consumedPaymentIds.has(paymentId);

export const markPaymentConsumed = (paymentId) => {
  if (paymentId) consumedPaymentIds.add(paymentId);
};

export const getVerifiedPayment = (paymentId) => verifiedPayments.get(paymentId) || null;

export const isValidUpiVpa = (upiId) => {
  if (typeof upiId !== 'string') return false;
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(upiId.trim());
};
