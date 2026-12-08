import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseServiceOrAnonKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ''
).trim();
const supabaseAnonKey = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

let supabase = null;
let isConfigured = false;

if (supabaseUrl && supabaseServiceOrAnonKey && !supabaseUrl.includes('your-project-id')) {
  try {
    supabase = createClient(supabaseUrl, supabaseServiceOrAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    isConfigured = true;
    console.log('✅ Supabase client initialized successfully with PostgreSQL connection.');
  } catch (error) {
    console.warn('⚠️ Supabase client initialization error, falling back to in-memory store:', error.message);
  }
} else {
  console.log('ℹ️ Supabase credentials not yet provided in .env - running with in-memory store.');
}

/**
 * Server-side privileged Supabase client (for DB table access & admin user lookup).
 * NEVER expose this client or its key to the frontend.
 */
export const getSupabaseClient = () => supabase;

export const isSupabaseConnected = () => isConfigured;

/**
 * Stateless public-key Supabase Auth client created strictly with SUPABASE_URL + SUPABASE_ANON_KEY
 * for per-request user signUp / signInWithPassword / resetPasswordForEmail without exposing Service Role privileges.
 */
export const createSupabaseAuthClient = () => {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || url.includes('your-project-id')) {
    return null;
  }
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
};

export const isSupabasePasswordAuthConfigured = () => {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return Boolean(url && anonKey && !url.includes('your-project-id'));
};
