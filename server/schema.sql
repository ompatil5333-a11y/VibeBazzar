-- ==============================================================================
-- Supabase PostgreSQL Schema & Migration for Vibe Bazzar Full-Stack eCommerce
-- Paste this script into your Supabase Dashboard -> SQL Editor and click RUN
-- ==============================================================================

-- 1. Users Table (Authentication & Customer Profiles)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(100) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE,
  password_hash VARCHAR(255),
  full_name VARCHAR(255),
  phone VARCHAR(50),
  mobile_verified BOOLEAN DEFAULT FALSE,
  profile_image TEXT DEFAULT '',
  address TEXT,
  role VARCHAR(50) DEFAULT 'customer', -- 'super_admin' | 'admin' | 'merchant' | 'customer'
  store_name VARCHAR(255) DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Upgrade existing public.users table safely (filter table_schema='public' so auth.users never masks columns)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'email' AND is_nullable = 'NO') THEN
    ALTER TABLE public.users ALTER COLUMN email DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password_hash' AND is_nullable = 'NO') THEN
    ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;
  END IF;
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'customer';
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT TRUE;
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS mobile_verified BOOLEAN DEFAULT FALSE;
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS profile_image TEXT DEFAULT '';
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_name VARCHAR(255) DEFAULT '';
  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
END $$;

DROP INDEX IF EXISTS idx_users_phone_unique;
CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone);

-- 1a. Supabase Profiles Table (Synced automatically on signup/login & profile updates)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(50) DEFAULT '',
  avatar_url TEXT DEFAULT '',
  preferences JSONB DEFAULT '{"orderUpdates": true, "promoEmails": true, "priceAlerts": true}'::jsonb,
  email_verified BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

DO $$
BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferences JSONB DEFAULT '{"orderUpdates": true, "promoEmails": true, "priceAlerts": true}'::jsonb;
END $$;

-- 1b. Customer Saved Addresses Table (Supports Google Maps coordinates, Area & Complete Address)
CREATE TABLE IF NOT EXISTS user_addresses (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR(50) DEFAULT 'Home',
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(20) DEFAULT '',
  address_line1 VARCHAR(500) NOT NULL,
  address_line2 VARCHAR(500) DEFAULT '',
  area VARCHAR(255) DEFAULT '',
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) DEFAULT 'Maharashtra',
  pincode VARCHAR(10) NOT NULL,
  formatted_address TEXT DEFAULT '',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  is_default BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

DO $$
BEGIN
  ALTER TABLE public.user_addresses ADD COLUMN IF NOT EXISTS area VARCHAR(255) DEFAULT '';
  ALTER TABLE public.user_addresses ADD COLUMN IF NOT EXISTS formatted_address TEXT DEFAULT '';
  ALTER TABLE public.user_addresses ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
  ALTER TABLE public.user_addresses ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_addresses' AND column_name = 'phone' AND is_nullable = 'NO') THEN
    ALTER TABLE public.user_addresses ALTER COLUMN phone DROP NOT NULL;
  END IF;
END $$;

-- 1d. Server-side Revoked Session JTIs Table (Enforces real Logout invalidation)
CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti VARCHAR(128) PRIMARY KEY,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  revoked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. User Cart Table (Persistent Shopping Cart per User)
CREATE TABLE IF NOT EXISTS user_cart (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  product_id INT NOT NULL,
  quantity INT DEFAULT 1,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, product_id)
);

-- 2b. User Wishlist Table (Persistent Saved Wishlist per User)
CREATE TABLE IF NOT EXISTS user_wishlist (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  product_id INT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, product_id)
);

-- 3. Categories Table
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,
  icon VARCHAR(255),
  item_count INT DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Products Table (Includes Brand, Subcategory, SKU, Images, Specs, Costing, Inventory & Deals)
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  slug VARCHAR(255) DEFAULT '',
  brand VARCHAR(100) DEFAULT 'VibeBazzar',
  category VARCHAR(100) NOT NULL,
  subcategory VARCHAR(100) DEFAULT '',
  badge VARCHAR(50),
  price DECIMAL(10, 2) NOT NULL,
  original_price DECIMAL(10, 2),
  discount_percent INT DEFAULT 0,
  cost_price DECIMAL(10, 2) DEFAULT 0.00, -- Merchant costing for margin calculation
  rating DECIMAL(3, 1) DEFAULT 5.0,
  rating_count INT DEFAULT 0,
  stock INT DEFAULT 50,
  sold INT DEFAULT 0,
  sku VARCHAR(100),
  availability VARCHAR(50) DEFAULT 'in_stock',
  image_default VARCHAR(255) NOT NULL,
  image_hover VARCHAR(255),
  images JSONB DEFAULT '[]'::jsonb,
  specifications JSONB DEFAULT '{}'::jsonb,
  keywords TEXT DEFAULT '',
  merchant_id INT REFERENCES users(id) ON DELETE SET NULL,
  is_new BOOLEAN DEFAULT FALSE,
  is_trending BOOLEAN DEFAULT FALSE,
  is_top_rated BOOLEAN DEFAULT FALSE,
  is_deal_of_day BOOLEAN DEFAULT FALSE,
  deal_end_time TIMESTAMP WITH TIME ZONE,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- If products table already exists in Supabase, safely add any missing Phase 2 columns:
DO $$ 
BEGIN 
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'slug') THEN 
    ALTER TABLE products ADD COLUMN slug VARCHAR(255) DEFAULT ''; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'cost_price') THEN 
    ALTER TABLE products ADD COLUMN cost_price DECIMAL(10, 2) DEFAULT 0.00; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'brand') THEN 
    ALTER TABLE products ADD COLUMN brand VARCHAR(100) DEFAULT 'VibeBazzar'; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'subcategory') THEN 
    ALTER TABLE products ADD COLUMN subcategory VARCHAR(100) DEFAULT ''; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'discount_percent') THEN 
    ALTER TABLE products ADD COLUMN discount_percent INT DEFAULT 0; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'sku') THEN 
    ALTER TABLE products ADD COLUMN sku VARCHAR(100); 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'availability') THEN 
    ALTER TABLE products ADD COLUMN availability VARCHAR(50) DEFAULT 'in_stock'; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'images') THEN 
    ALTER TABLE products ADD COLUMN images JSONB DEFAULT '[]'::jsonb; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'specifications') THEN 
    ALTER TABLE products ADD COLUMN specifications JSONB DEFAULT '{}'::jsonb; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'keywords') THEN 
    ALTER TABLE products ADD COLUMN keywords TEXT DEFAULT ''; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'merchant_id') THEN 
    ALTER TABLE products ADD COLUMN merchant_id INT REFERENCES users(id) ON DELETE SET NULL; 
  END IF;
END $$;

-- 4b. Product Reviews Table
CREATE TABLE IF NOT EXISTS product_reviews (
  id SERIAL PRIMARY KEY,
  product_id INT REFERENCES products(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  author_name VARCHAR(150) NOT NULL,
  rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  title VARCHAR(200),
  comment TEXT NOT NULL,
  is_verified BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Hero Banners Table
CREATE TABLE IF NOT EXISTS banners (
  id SERIAL PRIMARY KEY,
  subtitle VARCHAR(255),
  title VARCHAR(255) NOT NULL,
  starting_price VARCHAR(100),
  image VARCHAR(255) NOT NULL,
  button_text VARCHAR(100) DEFAULT 'Shop Now',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Testimonials Table
CREATE TABLE IF NOT EXISTS testimonials (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  role VARCHAR(255),
  quote TEXT NOT NULL,
  avatar VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. Blogs Table
CREATE TABLE IF NOT EXISTS blogs (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(100) NOT NULL,
  author VARCHAR(100) DEFAULT 'Admin',
  published_date VARCHAR(50),
  image VARCHAR(255) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. Orders Table (With Accept / Reject Order Tracking & Payment Verification)
CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(64) PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  customer_name VARCHAR(255) NOT NULL,
  customer_email VARCHAR(255) NOT NULL,
  customer_phone VARCHAR(50),
  shipping_address TEXT NOT NULL,
  total_amount DECIMAL(10, 2) NOT NULL,
  payment_method VARCHAR(50) DEFAULT 'razorpay',
  payment_status VARCHAR(50) DEFAULT 'pending',
  payment_id VARCHAR(128),
  razorpay_order_id VARCHAR(128),
  order_status VARCHAR(50) DEFAULT 'pending', -- 'pending' | 'accepted' | 'rejected' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  admin_notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- If orders table already exists in Supabase, ensure required columns exist:
DO $$ 
BEGIN 
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'admin_notes') THEN 
    ALTER TABLE orders ADD COLUMN admin_notes TEXT; 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'payment_id') THEN 
    ALTER TABLE orders ADD COLUMN payment_id VARCHAR(128); 
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'razorpay_order_id') THEN 
    ALTER TABLE orders ADD COLUMN razorpay_order_id VARCHAR(128); 
  END IF;
END $$;

-- 9. Order Items Table
CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id VARCHAR(64) REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT,
  product_title VARCHAR(255) NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,
  total_price DECIMAL(10, 2) NOT NULL
);

-- 10. Newsletter Subscribers Table
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  subscribed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 11. Coupons & Discounts Table
CREATE TABLE IF NOT EXISTS coupons (
  id SERIAL PRIMARY KEY,
  code VARCHAR(64) UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  discount_type VARCHAR(20) NOT NULL DEFAULT 'percent',
  discount_value DECIMAL(10, 2) NOT NULL DEFAULT 10.00,
  min_order_amount DECIMAL(10, 2) DEFAULT 0.00,
  max_discount DECIMAL(10, 2),
  merchant_id INT REFERENCES users(id) ON DELETE SET NULL,
  active BOOLEAN DEFAULT TRUE,
  usage_limit INT DEFAULT 1000,
  used_count INT DEFAULT 0,
  expires_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Enable Row-Level Security cleanly on sensitive tables (backend service role bypasses RLS)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_cart ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_wishlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE revoked_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;

-- Allow authenticated Supabase users to view, insert, and update ONLY their own profile row
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can read own profile') THEN
    CREATE POLICY "Users can read own profile" ON profiles FOR SELECT USING (auth.uid() = id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can insert own profile') THEN
    CREATE POLICY "Users can insert own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can update own profile') THEN
    CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can delete own profile') THEN
    CREATE POLICY "Users can delete own profile" ON profiles FOR DELETE USING (auth.uid() = id);
  END IF;
END $$;

-- =========================================================================
-- SUPABASE STORAGE: `profile-images` BUCKET & OWNER-ONLY RLS POLICIES
-- =========================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'profile-images',
  'profile-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read access for profile images'
  ) THEN
    CREATE POLICY "Public read access for profile images"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'profile-images');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Users upload own profile images'
  ) THEN
    CREATE POLICY "Users upload own profile images"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'profile-images'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Users update own profile images'
  ) THEN
    CREATE POLICY "Users update own profile images"
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'profile-images'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
      WITH CHECK (
        bucket_id = 'profile-images'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Users delete own profile images'
  ) THEN
    CREATE POLICY "Users delete own profile images"
      ON storage.objects FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'profile-images'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;
