import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { pool } from './db.js';
import {
  productsData,
  categoriesData,
  reviewsData
} from '../data/initialData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const seedCatalogData = async (dbClient = pool) => {
  await dbClient.query(
    `SELECT setval(pg_get_serial_sequence('categories', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM categories), 1), 1))`
  );

  // 1. Replace stale categories and upsert all catalog categories cleanly
  const validSlugs = categoriesData.map((c) => c.slug);
  await dbClient.query('DELETE FROM categories WHERE NOT (slug = ANY($1::text[]))', [validSlugs]);

  for (const cat of categoriesData) {
    await dbClient.query(
      `INSERT INTO categories (name, slug, icon, item_count)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, item_count = EXCLUDED.item_count`,
      [cat.name, cat.slug, cat.icon, cat.count]
    );
  }

  // 2. Batch upsert products 1..1000 from products_1000.json while preserving custom admin products (id > 1000)
  const chunkSize = 100;
  for (let i = 0; i < productsData.length; i += chunkSize) {
    const chunk = productsData.slice(i, i + chunkSize);
    const values = [];
    const placeholders = chunk.map((p, idx) => {
      const base = idx * 27;
      const costPrice = p.costPrice || Number((p.price * 0.6).toFixed(2));
      values.push(
        p.id, p.title, p.slug || `product-${p.id}`, p.brand, p.category, p.subcategory || '', p.badge || '',
        p.price, p.originalPrice || p.price, p.discountPercent || 0, costPrice,
        p.rating, p.ratingCount, p.stock, p.sold || 0, p.sku,
        p.availability || 'in_stock', p.imageDefault, p.imageHover || p.imageDefault,
        JSON.stringify(p.images || [p.imageDefault]),
        JSON.stringify(p.specifications || {}),
        p.keywords || '',
        Boolean(p.isNew), Boolean(p.isTrending), Boolean(p.isTopRated),
        Boolean(p.isDealOfDay), p.description || ''
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14}, $${base + 15}, $${base + 16}, $${base + 17}, $${base + 18}, $${base + 19}, $${base + 20}::jsonb, $${base + 21}::jsonb, $${base + 22}, $${base + 23}, $${base + 24}, $${base + 25}, $${base + 26}, $${base + 27})`;
    });

    await dbClient.query(
      `INSERT INTO products (
        id, title, slug, brand, category, subcategory, badge, price, original_price,
        discount_percent, cost_price, rating, rating_count, stock, sold, sku,
        availability, image_default, image_hover, images, specifications, keywords,
        is_new, is_trending, is_top_rated, is_deal_of_day, description
      ) VALUES ${placeholders.join(',\n')}
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        slug = EXCLUDED.slug,
        brand = EXCLUDED.brand,
        category = EXCLUDED.category,
        subcategory = EXCLUDED.subcategory,
        badge = EXCLUDED.badge,
        price = EXCLUDED.price,
        original_price = EXCLUDED.original_price,
        discount_percent = EXCLUDED.discount_percent,
        cost_price = EXCLUDED.cost_price,
        rating = EXCLUDED.rating,
        rating_count = EXCLUDED.rating_count,
        stock = EXCLUDED.stock,
        sold = EXCLUDED.sold,
        sku = EXCLUDED.sku,
        availability = EXCLUDED.availability,
        image_default = EXCLUDED.image_default,
        image_hover = EXCLUDED.image_hover,
        images = EXCLUDED.images,
        specifications = EXCLUDED.specifications,
        keywords = EXCLUDED.keywords,
        is_new = EXCLUDED.is_new,
        is_trending = EXCLUDED.is_trending,
        is_top_rated = EXCLUDED.is_top_rated,
        is_deal_of_day = EXCLUDED.is_deal_of_day,
        description = EXCLUDED.description`,
      values
    );
  }

  // Advance sequence past seeded IDs so future Admin inserts never collide
  await dbClient.query(
    `SELECT setval(pg_get_serial_sequence('products', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM products), ${productsData.length}))`
  );
  await dbClient.query(
    `SELECT setval(pg_get_serial_sequence('categories', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM categories), ${categoriesData.length}))`
  );

  // 3. Seed sample verified reviews if empty
  const revCheck = await dbClient.query('SELECT COUNT(*) FROM product_reviews');
  if (parseInt(revCheck.rows[0].count, 10) === 0) {
    for (const r of reviewsData) {
      await dbClient.query(
        `INSERT INTO product_reviews (product_id, author_name, rating, title, comment, is_verified)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [r.productId, r.authorName, r.rating, r.title, r.comment, r.isVerified]
      );
    }
  }
};

export const runMigrations = async () => {
  console.log('🔄 Running Vibe Bazzar PostgreSQL Migrations for Phase 2 Catalog & Reviews...');

  const schemaPath = path.resolve(__dirname, '../../schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const relovedSchemaPath = path.resolve(__dirname, '../../reloved_schema.sql');
  const relovedSql = fs.existsSync(relovedSchemaPath) ? fs.readFileSync(relovedSchemaPath, 'utf8') : '';

  try {
    await pool.query(sql);
    if (relovedSql) {
      await pool.query(relovedSql);
    }
    await seedCatalogData(pool);
    console.log('✅ Tables, ReLoved marketplace schema, 12 store categories, and catalog seeded/verified in PostgreSQL.');

    // Seed / update admin or super_admin user from environment variables if configured
    if (process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD) {
      const saEmail = process.env.SUPER_ADMIN_EMAIL.trim().toLowerCase();
      const saUsername = (process.env.SUPER_ADMIN_USERNAME || saEmail.split('@')[0]).trim().toLowerCase();
      const passwordHash = await bcrypt.hash(process.env.SUPER_ADMIN_PASSWORD, 10);
      await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4, 'super_admin')
         ON CONFLICT (username) DO UPDATE SET role = 'super_admin', email = EXCLUDED.email, password_hash = EXCLUDED.password_hash`,
        [saUsername, saEmail, passwordHash, 'Vibe Bazzar Super Admin']
      );
      console.log('✅ Super Admin account verified in PostgreSQL from environment configuration.');
    }

    if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
      const adminUsername = process.env.ADMIN_USERNAME.trim().toLowerCase();
      const adminEmail = (process.env.ADMIN_EMAIL || `${adminUsername}@vibebazzar.com`).trim().toLowerCase();
      const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
      const envRole = (process.env.ADMIN_ROLE || 'admin').trim().toLowerCase() === 'super_admin' ? 'super_admin' : 'admin';
      await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (username) DO UPDATE SET role = CASE WHEN users.role = 'super_admin' THEN 'super_admin' ELSE EXCLUDED.role END, password_hash = EXCLUDED.password_hash`,
        [adminUsername, adminEmail, passwordHash, 'Vibe Bazzar Admin', envRole]
      );
      console.log('✅ Admin account verified in PostgreSQL from environment configuration.');
    }

    return true;
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    throw err;
  }
};

if (process.argv[1] && process.argv[1].endsWith('migrate.js')) {
  runMigrations()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
