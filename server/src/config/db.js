import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const { Pool } = pg;

const CONNECTION_TIMEOUT_MS = parseInt(process.env.PG_CONNECT_TIMEOUT_MS || '1800', 10);
const CIRCUIT_COOLDOWN_MS = 60 * 1000;

export const pool = new Pool({
  user: process.env.PG_USER || 'postgres',
  password: process.env.PG_PASSWORD,
  host: process.env.PG_HOST || 'db.maquznfqgsyjkxxrcrjx.supabase.co',
  port: parseInt(process.env.PG_PORT || '5432', 10),
  database: process.env.PG_DATABASE || 'postgres',
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: CONNECTION_TIMEOUT_MS
});

let pgUnreachableUntil = 0;

const isConnectionFailure = (err) => {
  if (!err) return false;
  const code = err.code || '';
  const msg = String(err.message || '').toLowerCase();
  return (
    ['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ECONNRESET', '57P01'].includes(code) ||
    msg.includes('getaddrinfo') ||
    msg.includes('connection terminated') ||
    msg.includes('timeout exceeded') ||
    msg.includes('connect')
  );
};

const rawQuery = pool.query.bind(pool);
const rawConnect = pool.connect.bind(pool);

// Fast circuit breaker prevents cascading 10s timeouts on serverless/IPv4 environments
// when direct PostgreSQL TCP port 5432 is blocked, routing callers immediately to Supabase REST fallback.
pool.query = async (...args) => {
  if (Date.now() < pgUnreachableUntil) {
    const err = new Error('connect ECONNREFUSED (PG circuit breaker active)');
    err.code = 'ECONNREFUSED';
    throw err;
  }
  try {
    return await rawQuery(...args);
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnreachableUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
    }
    throw err;
  }
};

pool.connect = async (...args) => {
  if (Date.now() < pgUnreachableUntil) {
    const err = new Error('connect ECONNREFUSED (PG circuit breaker active)');
    err.code = 'ECONNREFUSED';
    throw err;
  }
  try {
    return await rawConnect(...args);
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnreachableUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
    }
    throw err;
  }
};

export const testConnection = async () => {
  try {
    const res = await pool.query('SELECT NOW() as now, current_database() as db');
    console.log('✅ PostgreSQL Supabase connected successfully:', res.rows[0]);
    return true;
  } catch (err) {
    console.error('❌ PostgreSQL connection error:', err.message);
    return false;
  }
};
