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

  // 1. Upsert all 12 marketplace categories cleanly without PK conflicts
  for (const cat of categoriesData) {
    await dbClient.query(
      `INSERT INTO categories (name, slug, icon, item_count)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, item_count = EXCLUDED.item_count`,
      [cat.name, cat.slug, cat.icon, cat.count]
    );
  }

  // 2. Seed / enrich products 1..60 without deleting existing orders or custom admin products
  for (const p of productsData) {
    const costPrice = p.costPrice || Number((p.price * 0.6).toFixed(2));
    await dbClient.query(
      `INSERT INTO products (
        id, title, brand, category, subcategory, badge, price, original_price,
        discount_percent, cost_price, rating, rating_count, stock, sold, sku,
        availability, image_default, image_hover, images, specifications, keywords,
        is_new, is_trending, is_top_rated, is_deal_of_day, description
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19::jsonb, $20::jsonb, $21,
        $22, $23, $24, $25, $26
      )
      ON CONFLICT (id) DO UPDATE SET
        brand = COALESCE(NULLIF(products.brand, 'VibeBazzar'), EXCLUDED.brand),
        category = CASE WHEN products.id <= 15 THEN EXCLUDED.category ELSE products.category END,
        subcategory = COALESCE(NULLIF(products.subcategory, ''), EXCLUDED.subcategory),
        discount_percent = CASE WHEN products.discount_percent = 0 THEN EXCLUDED.discount_percent ELSE products.discount_percent END,
        sku = COALESCE(products.sku, EXCLUDED.sku),
        availability = COALESCE(products.availability, EXCLUDED.availability),
        image_default = CASE
          WHEN products.image_default IS NULL OR products.image_default = '' OR products.image_default LIKE '/assets/images/%'
          THEN EXCLUDED.image_default
          ELSE products.image_default
        END,
        image_hover = CASE
          WHEN products.image_hover IS NULL OR products.image_hover = '' OR products.image_hover LIKE '/assets/images/%'
          THEN EXCLUDED.image_hover
          ELSE products.image_hover
        END,
        images = CASE
          WHEN products.images IS NULL OR products.images = '[]'::jsonb OR products.images::text LIKE '%/assets/images/%'
          THEN EXCLUDED.images
          ELSE products.images
        END,
        specifications = CASE WHEN products.specifications IS NULL OR products.specifications = '{}'::jsonb THEN EXCLUDED.specifications ELSE products.specifications END,
        keywords = COALESCE(NULLIF(products.keywords, ''), EXCLUDED.keywords)`,
      [
        p.id, p.title, p.brand, p.category, p.subcategory || '', p.badge || '',
        p.price, p.originalPrice || p.price, p.discountPercent || 0, costPrice,
        p.rating, p.ratingCount, p.stock, p.sold || 0, p.sku,
        p.availability || 'in_stock', p.imageDefault, p.imageHover || p.imageDefault,
        JSON.stringify(p.images || [p.imageDefault]),
        JSON.stringify(p.specifications || {}),
        p.keywords || '',
        Boolean(p.isNew), Boolean(p.isTrending), Boolean(p.isTopRated),
        Boolean(p.isDealOfDay), p.description || ''
      ]
    );
  }

  // Advance sequence past seeded IDs so future Admin inserts never collide
  await dbClient.query(
    `SELECT setval(pg_get_serial_sequence('products', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM products), 60))`
  );
  await dbClient.query(
    `SELECT setval(pg_get_serial_sequence('categories', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM categories), 12))`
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

  try {
    await pool.query(sql);
    await seedCatalogData(pool);
    console.log('✅ Tables, 12 categories, and 60 products seeded/verified in PostgreSQL.');

    // Seed / update admin user from environment variables if configured
    if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
      const adminUsername = process.env.ADMIN_USERNAME.trim().toLowerCase();
      const adminEmail = (process.env.ADMIN_EMAIL || `${adminUsername}@vibebazzar.com`).trim().toLowerCase();
      const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
      await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4, 'admin')
         ON CONFLICT (username) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
        [adminUsername, adminEmail, passwordHash, 'Vibe Bazzar Admin']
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
