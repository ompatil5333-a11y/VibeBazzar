import { pool } from '../config/db.js';
import { getMemoryProducts, isDbConnectionError } from '../services/catalogService.js';

// SQL Query Runner (Disabled in Production; strictly read-only SELECT in local opt-in dev)
export const executeAdminQuery = async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production' || process.env.ALLOW_ADMIN_SQL !== 'true') {
      return res.status(403).json({
        success: false,
        message: 'Raw SQL execution is disabled in production for security.'
      });
    }

    const { query } = req.body || {};
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ success: false, message: 'SQL query string is required.' });
    }

    const trimmed = query.trim().replace(/;+\s*$/, '');
    const lower = trimmed.toLowerCase();

    if (!lower.startsWith('select ') || trimmed.includes(';')) {
      return res.status(403).json({
        success: false,
        message: 'Only single read-only SELECT queries are permitted in development mode.'
      });
    }

    const blockedPatterns = /\b(users|password_hash|insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|execute|pg_sleep)\b/i;
    if (blockedPatterns.test(lower)) {
      return res.status(403).json({
        success: false,
        message: 'Query references restricted keywords or sensitive tables.'
      });
    }

    try {
      const startTime = Date.now();
      const result = await pool.query(trimmed);
      const executionTimeMs = Date.now() - startTime;

      return res.json({
        success: true,
        dataSource: 'supabase_postgresql',
        rowCount: result.rowCount || (result.rows ? result.rows.length : 0),
        command: result.command,
        rows: result.rows || [],
        fields: result.fields ? result.fields.map((f) => f.name) : [],
        executionTimeMs
      });
    } catch (dbErr) {
      return res.status(400).json({
        success: false,
        dataSource: 'supabase_postgresql',
        error: dbErr.message
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Overview KPI Stats (Admin Only)
export const getAdminStats = async (req, res) => {
  try {
    const memProducts = getMemoryProducts();
    let stats = {
      totalProducts: memProducts.length,
      totalOrders: 0,
      totalRevenue: 0,
      lowStockProducts: memProducts.filter((p) => (p.stock || 0) < 15).length,
      pendingOrders: 0,
      acceptedOrders: 0,
      rejectedOrders: 0,
      dbConnected: false
    };

    try {
      const prodRes = await pool.query('SELECT COUNT(*) as count FROM products');
      const orderRes = await pool.query(`
        SELECT 
          COUNT(*) as total_orders,
          COALESCE(SUM(total_amount), 0) as total_revenue,
          COUNT(*) FILTER (WHERE order_status = 'pending') as pending_count,
          COUNT(*) FILTER (WHERE order_status = 'accepted') as accepted_count,
          COUNT(*) FILTER (WHERE order_status = 'rejected') as rejected_count
        FROM orders
      `);
      const lowStockRes = await pool.query('SELECT COUNT(*) as count FROM products WHERE stock < 15');

      if (prodRes.rows[0]) {
        stats.totalProducts = parseInt(prodRes.rows[0].count, 10);
      }
      if (orderRes.rows[0]) {
        stats.totalOrders = parseInt(orderRes.rows[0].total_orders, 10);
        stats.totalRevenue = parseFloat(orderRes.rows[0].total_revenue);
        stats.pendingOrders = parseInt(orderRes.rows[0].pending_count, 10);
        stats.acceptedOrders = parseInt(orderRes.rows[0].accepted_count, 10);
        stats.rejectedOrders = parseInt(orderRes.rows[0].rejected_count, 10);
      }
      if (lowStockRes.rows[0]) {
        stats.lowStockProducts = parseInt(lowStockRes.rows[0].count, 10);
      }
      stats.dbConnected = true;
    } catch (err) {
      if (!isDbConnectionError(err)) {
        throw err;
      }
      console.warn('DB stats fallback:', err.message);
    }

    return res.json({ success: true, data: stats });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
