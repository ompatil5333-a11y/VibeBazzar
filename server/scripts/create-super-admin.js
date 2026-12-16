#!/usr/bin/env node
/**
 * Secure CLI Bootstrap Script to create or promote the first Super Admin account.
 * Usage:
 *   node server/scripts/create-super-admin.js --email owner@example.com --name "Store Owner" --password "StrongPassword#123"
 */
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../src/config/db.js';
import { getSupabaseClient } from '../src/config/supabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const parseArg = (flag) => {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1].trim() : '';
};

const email = (parseArg('--email') || process.env.SUPER_ADMIN_EMAIL || '').toLowerCase();
const fullName = parseArg('--name') || 'VibeBazzar Super Admin';
const username = (parseArg('--username') || email.split('@')[0] || 'superadmin').replace(/[^a-z0-9_]/gi, '').toLowerCase();
const password = parseArg('--password') || process.env.SUPER_ADMIN_PASSWORD || '';

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('❌ Valid --email is required (or set SUPER_ADMIN_EMAIL).');
  process.exit(1);
}

if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
  console.error('❌ Strong --password is required (min 8 characters with letters and numbers).');
  process.exit(1);
}

const main = async () => {
  const passwordHash = await bcrypt.hash(password, 12);

  // 1. Try direct PostgreSQL first
  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 LIMIT 1', [
      email,
      username
    ]);
    if (existing.rows.length > 0) {
      await pool.query(
        `UPDATE users SET full_name = $1, password_hash = $2, role = 'super_admin', email_verified = TRUE WHERE id = $3`,
        [fullName, passwordHash, existing.rows[0].id]
      );
      console.log(`✅ Promoted existing user #${existing.rows[0].id} (${email}) to super_admin in PostgreSQL.`);
    } else {
      const ins = await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, role, email_verified)
         VALUES ($1, $2, $3, $4, 'super_admin', TRUE)
         RETURNING id`,
        [username, email, passwordHash, fullName]
      );
      console.log(`✅ Created Super Admin #${ins.rows[0].id} (${email}) in PostgreSQL.`);
    }
    return;
  } catch (pgErr) {
    console.warn('ℹ️ Direct PostgreSQL unavailable, using Supabase REST fallback:', pgErr.message);
  }

  // 2. Supabase REST fallback
  const supabase = getSupabaseClient();
  if (!supabase) {
    console.error('❌ Neither PostgreSQL nor Supabase service-role REST client is configured.');
    process.exit(1);
  }

  const { data: existingSb, error: lookupErr } = await supabase
    .from('users')
    .select('id, email, username')
    .ilike('email', email)
    .limit(1)
    .maybeSingle();

  if (lookupErr) {
    console.error('❌ Supabase lookup failed:', lookupErr.message);
    process.exit(1);
  }

  if (existingSb) {
    const { error: updErr } = await supabase
      .from('users')
      .update({ full_name: fullName, password_hash: passwordHash, role: 'super_admin', email_verified: true })
      .eq('id', existingSb.id);
    if (updErr) {
      console.error('❌ Supabase update failed:', updErr.message);
      process.exit(1);
    }
    console.log(`✅ Promoted user #${existingSb.id} (${email}) to super_admin in Supabase.`);
  } else {
    const { data: insSb, error: insErr } = await supabase
      .from('users')
      .insert({
        username,
        email,
        password_hash: passwordHash,
        full_name: fullName,
        role: 'super_admin',
        email_verified: true
      })
      .select('id')
      .single();
    if (insErr) {
      console.error('❌ Supabase insert failed:', insErr.message);
      process.exit(1);
    }
    console.log(`✅ Created Super Admin #${insSb.id} (${email}) in Supabase.`);
  }
};

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Fatal error:', err.message);
    process.exit(1);
  });
