import { pool } from '../config/db.js';
import {
  getRazorpayKeyId,
  getRazorpayInstance,
  recordIssuedRazorpayOrder,
  verifyRazorpaySignature,
  markPaymentVerified,
  isPaymentConsumed,
  isValidUpiVpa
} from '../services/paymentService.js';
import {
  fetchAuthoritativeProduct,
  parsePositiveInt,
  isDbConnectionError
} from '../services/catalogService.js';

// 1. Create Razorpay Order (recalculates amount from DB when items are supplied)
export const createRazorpayOrder = async (req, res) => {
  try {
    const { items, amount, currency = 'INR', receipt } = req.body || {};
    const keyId = getRazorpayKeyId();
    const razorpayInstance = getRazorpayInstance();

    if (!keyId || !razorpayInstance) {
      return res.status(503).json({
        success: false,
        message: 'Payment gateway is not configured on the server.'
      });
    }

    let finalAmountInr = 0;

    if (Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        const pid = parsePositiveInt(item?.id);
        const qty = parsePositiveInt(item?.quantity ?? 1);
        if (!pid || !qty || qty > 100) {
          return res.status(400).json({
            success: false,
            message: 'Invalid product ID or quantity in payment items.'
          });
        }
        const product = await fetchAuthoritativeProduct(pid);
        if (!product) {
          return res.status(400).json({
            success: false,
            message: `Product #${pid} not found.`
          });
        }
        if ((product.stock ?? 0) < qty) {
          return res.status(400).json({
            success: false,
            message: `Insufficient stock for "${product.title}".`
          });
        }
        finalAmountInr += parseFloat(product.price) * qty;
      }
    } else {
      const numericAmount = Number(amount);
      if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 10000000) {
        return res.status(400).json({
          success: false,
          message: 'Valid positive amount or cart items are required to create a payment order.'
        });
      }
      finalAmountInr = numericAmount;
    }

    const amountPaise = Math.round(finalAmountInr * 100);
    const options = {
      amount: amountPaise,
      currency: String(currency).toUpperCase(),
      receipt: receipt || `rcpt_${Date.now()}`
    };

    try {
      const order = await razorpayInstance.orders.create(options);
      recordIssuedRazorpayOrder(order.id, order.amount, order.currency);

      return res.json({
        success: true,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId,
        receipt: order.receipt,
        isTestMode: keyId.startsWith('rzp_test_')
      });
    } catch (apiErr) {
      if (process.env.NODE_ENV === 'production') {
        return res.status(502).json({
          success: false,
          message: 'Unable to reach Razorpay payment gateway. Please try again.'
        });
      }

      // In local non-production dev/test only: issue local order ID (still requires real HMAC-SHA256 verification)
      const localOrderId = `order_local_${Date.now()}`;
      recordIssuedRazorpayOrder(localOrderId, options.amount, options.currency);
      console.warn('⚠️ Razorpay API unavailable in non-production, issued local order for HMAC test:', apiErr.message);

      return res.json({
        success: true,
        orderId: localOrderId,
        amount: options.amount,
        currency: options.currency,
        keyId,
        receipt: options.receipt,
        isTestMode: true
      });
    }
  } catch (err) {
    console.error('Razorpay order creation error:', err);
    return res.status(500).json({
      success: false,
      message: err.error?.description || err.message
    });
  }
};

// 2. Verify Razorpay Payment Signature (Strict HMAC-SHA256, zero fake bypasses)
export const verifyRazorpayPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body || {};

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing payment verification attributes (razorpay_order_id, razorpay_payment_id, razorpay_signature).'
      });
    }

    if (isPaymentConsumed(razorpay_payment_id)) {
      return res.status(409).json({
        success: false,
        message: 'This payment ID has already been used for an order.'
      });
    }

    let isValid = false;
    try {
      isValid = verifyRazorpaySignature({
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
      });
    } catch (cfgErr) {
      return res.status(503).json({
        success: false,
        message: cfgErr.message
      });
    }

    if (!isValid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid signature. Payment verification failed.'
      });
    }

    markPaymentVerified({ razorpay_order_id, razorpay_payment_id });

    return res.json({
      success: true,
      message: 'Razorpay payment signature verified successfully',
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 3. Payment Gateway Configuration details for Frontend (public Key ID only; NEVER secret)
export const getPaymentConfig = (req, res) => {
  const keyId = getRazorpayKeyId();
  return res.json({
    success: true,
    gateway: 'razorpay',
    keyId,
    configured: Boolean(keyId),
    currency: 'INR',
    supportedMethods: ['upi', 'razorpay', 'cash_on_delivery']
  });
};

// 4. Verify UPI Payment (Requires valid UPI VPA + cryptographic Razorpay signature)
export const verifyUpiPayment = async (req, res) => {
  try {
    const {
      upiId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body || {};

    if (!isValidUpiVpa(upiId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid UPI ID / VPA is required (e.g., username@okhdfcbank).'
      });
    }

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'UPI payment requires verified Razorpay transaction attributes.'
      });
    }

    if (isPaymentConsumed(razorpay_payment_id)) {
      return res.status(409).json({
        success: false,
        message: 'This payment ID has already been consumed.'
      });
    }

    const isValid = verifyRazorpaySignature({
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    });

    if (!isValid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid UPI payment signature. Verification failed.'
      });
    }

    markPaymentVerified({ razorpay_order_id, razorpay_payment_id });

    return res.json({
      success: true,
      message: 'UPI payment signature verified successfully',
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id,
      upiId: upiId.trim(),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
