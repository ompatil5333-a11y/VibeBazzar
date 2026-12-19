-- VibeBazzar ReLoved Classified Marketplace Schema & Storage Policies
-- Run in Supabase SQL Editor or via server/src/config/migrate.js

-- 0. ReLoved Marketplace Separate User Accounts (Independent from VibeBazzar Store users)
CREATE TABLE IF NOT EXISTS reloved_users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(180) UNIQUE NOT NULL,
  phone VARCHAR(30) DEFAULT '',
  password_hash TEXT NOT NULL,
  city VARCHAR(100) DEFAULT '',
  state VARCHAR(100) DEFAULT '',
  avatar_url TEXT DEFAULT '/assets/images/logo/vibe-3d-logo.jpg',
  role VARCHAR(30) NOT NULL DEFAULT 'reloved_user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 1. ReLoved Categories (16 primary categories + dynamic attribute schemas)
CREATE TABLE IF NOT EXISTS reloved_categories (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  icon VARCHAR(80) DEFAULT 'Tag',
  description TEXT DEFAULT '',
  subcategories JSONB NOT NULL DEFAULT '[]'::jsonb,
  spec_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. ReLoved Seller Profiles (Linked 1:1 to existing users without modifying Store tables)
CREATE TABLE IF NOT EXISTS reloved_seller_profiles (
  id VARCHAR(80) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_name VARCHAR(150) NOT NULL,
  profile_image TEXT DEFAULT '/assets/images/logo/vibe-3d-logo.jpg',
  mobile_number VARCHAR(30) DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  state VARCHAR(100) NOT NULL DEFAULT '',
  seller_type VARCHAR(30) NOT NULL DEFAULT 'individual' CHECK (seller_type IN ('individual', 'business')),
  description TEXT DEFAULT '',
  verification_status VARCHAR(30) NOT NULL DEFAULT 'not_verified'
    CHECK (verification_status IN ('not_verified', 'verification_pending', 'verified', 'suspended')),
  show_contact BOOLEAN NOT NULL DEFAULT false,
  rating_avg DECIMAL(3, 2) NOT NULL DEFAULT 0.00,
  rating_count INT NOT NULL DEFAULT 0,
  completed_sales INT NOT NULL DEFAULT 0,
  response_time_label VARCHAR(60) DEFAULT 'Usually replies within 2 hrs',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id)
);

-- 3. ReLoved Product Listings
CREATE TABLE IF NOT EXISTS reloved_listings (
  id VARCHAR(80) PRIMARY KEY,
  seller_id VARCHAR(80) NOT NULL REFERENCES reloved_seller_profiles(id) ON DELETE CASCADE,
  seller_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  slug VARCHAR(280) NOT NULL,
  category_slug VARCHAR(80) NOT NULL REFERENCES reloved_categories(slug) ON UPDATE CASCADE,
  subcategory VARCHAR(120) DEFAULT '',
  brand VARCHAR(120) DEFAULT '',
  model VARCHAR(120) DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  selling_price DECIMAL(12, 2) NOT NULL CHECK (selling_price >= 0),
  original_price DECIMAL(12, 2) DEFAULT NULL,
  is_negotiable BOOLEAN NOT NULL DEFAULT true,
  condition VARCHAR(40) NOT NULL CHECK (condition IN ('Like New', 'Excellent', 'Good', 'Fair', 'For Parts / Repair')),
  purchase_year INT DEFAULT NULL,
  warranty_info VARCHAR(255) DEFAULT '',
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  city VARCHAR(100) NOT NULL DEFAULT '',
  state VARCHAR(100) NOT NULL DEFAULT '',
  locality VARCHAR(150) DEFAULT '',
  pincode VARCHAR(20) DEFAULT '',
  latitude DECIMAL(10, 7) DEFAULT NULL,
  longitude DECIMAL(10, 7) DEFAULT NULL,
  delivery_available BOOLEAN NOT NULL DEFAULT false,
  pickup_available BOOLEAN NOT NULL DEFAULT true,
  cover_image TEXT DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('draft', 'pending_approval', 'active', 'rejected', 'paused', 'sold', 'expired')),
  moderation_note TEXT DEFAULT '',
  is_featured BOOLEAN NOT NULL DEFAULT false,
  views_count INT NOT NULL DEFAULT 0,
  favorites_count INT NOT NULL DEFAULT 0,
  inquiries_count INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ DEFAULT (CURRENT_TIMESTAMP + INTERVAL '60 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. ReLoved Listing Images (Up to 10 images per listing)
CREATE TABLE IF NOT EXISTS reloved_listing_images (
  id VARCHAR(80) PRIMARY KEY,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  storage_path TEXT DEFAULT '',
  display_order INT NOT NULL DEFAULT 0,
  is_cover BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. ReLoved Favorites / Wishlist
CREATE TABLE IF NOT EXISTS reloved_favorites (
  id VARCHAR(80) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, listing_id)
);

-- 6. ReLoved Conversations (Strict Buyer-Seller chat threads per listing)
CREATE TABLE IF NOT EXISTS reloved_conversations (
  id VARCHAR(80) PRIMARY KEY,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  buyer_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked', 'closed')),
  blocked_by_user_id INT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  last_message_preview TEXT DEFAULT '',
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  buyer_unread INT NOT NULL DEFAULT 0,
  seller_unread INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(listing_id, buyer_user_id, seller_user_id)
);

-- 7. ReLoved Chat Messages (Real-time enabled in Supabase)
CREATE TABLE IF NOT EXISTS reloved_messages (
  id VARCHAR(80) PRIMARY KEY,
  conversation_id VARCHAR(80) NOT NULL REFERENCES reloved_conversations(id) ON DELETE CASCADE,
  sender_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_type VARCHAR(30) NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'offer', 'system')),
  content TEXT NOT NULL DEFAULT '',
  attachment_url TEXT DEFAULT '',
  offer_id VARCHAR(80) DEFAULT NULL,
  read_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 8. ReLoved Price Negotiation Offers
CREATE TABLE IF NOT EXISTS reloved_offers (
  id VARCHAR(80) PRIMARY KEY,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  conversation_id VARCHAR(80) NOT NULL REFERENCES reloved_conversations(id) ON DELETE CASCADE,
  buyer_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offered_amount DECIMAL(12, 2) NOT NULL CHECK (offered_amount > 0),
  counter_amount DECIMAL(12, 2) DEFAULT NULL,
  agreed_amount DECIMAL(12, 2) DEFAULT NULL,
  note TEXT DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'countered', 'withdrawn', 'expired')),
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ DEFAULT (CURRENT_TIMESTAMP + INTERVAL '72 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 9. ReLoved Transactions (Arrange local pickup / delivery agreement - no fake escrow claim)
CREATE TABLE IF NOT EXISTS reloved_transactions (
  id VARCHAR(80) PRIMARY KEY,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  offer_id VARCHAR(80) DEFAULT NULL REFERENCES reloved_offers(id) ON DELETE SET NULL,
  conversation_id VARCHAR(80) DEFAULT NULL REFERENCES reloved_conversations(id) ON DELETE SET NULL,
  buyer_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agreed_price DECIMAL(12, 2) NOT NULL CHECK (agreed_price >= 0),
  handover_mode VARCHAR(30) NOT NULL DEFAULT 'local_pickup' CHECK (handover_mode IN ('local_pickup', 'delivery')),
  meeting_location TEXT DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'initiated'
    CHECK (status IN ('initiated', 'awaiting_confirmation', 'confirmed', 'completed', 'cancelled', 'disputed')),
  buyer_confirmed BOOLEAN NOT NULL DEFAULT false,
  seller_confirmed BOOLEAN NOT NULL DEFAULT false,
  notes TEXT DEFAULT '',
  completed_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 10. ReLoved Seller Ratings & Reviews (Requires genuine completed transaction)
CREATE TABLE IF NOT EXISTS reloved_reviews (
  id VARCHAR(80) PRIMARY KEY,
  transaction_id VARCHAR(80) NOT NULL REFERENCES reloved_transactions(id) ON DELETE CASCADE,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  seller_id VARCHAR(80) NOT NULL REFERENCES reloved_seller_profiles(id) ON DELETE CASCADE,
  buyer_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL DEFAULT '',
  seller_reply TEXT DEFAULT '',
  seller_replied_at TIMESTAMPTZ DEFAULT NULL,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(transaction_id, buyer_user_id)
);

-- 11. ReLoved Safety & Moderation Reports (Listings, Sellers, Conversations, Reviews, Disputes)
CREATE TABLE IF NOT EXISTS reloved_reports (
  id VARCHAR(80) PRIMARY KEY,
  reporter_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type VARCHAR(40) NOT NULL CHECK (target_type IN ('listing', 'seller', 'conversation', 'review', 'transaction')),
  target_id VARCHAR(80) NOT NULL,
  reason VARCHAR(120) NOT NULL,
  details TEXT DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'dismissed')),
  resolution_note TEXT DEFAULT '',
  reviewed_by_user_id INT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 12. ReLoved Listing Views & Recently Viewed
CREATE TABLE IF NOT EXISTS reloved_listing_views (
  id VARCHAR(80) PRIMARY KEY,
  listing_id VARCHAR(80) NOT NULL REFERENCES reloved_listings(id) ON DELETE CASCADE,
  viewer_user_id INT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  viewer_key VARCHAR(120) DEFAULT '',
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 13. ReLoved Admin Moderation Audit Logs
CREATE TABLE IF NOT EXISTS reloved_moderation_logs (
  id VARCHAR(80) PRIMARY KEY,
  admin_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action VARCHAR(80) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_id VARCHAR(80) NOT NULL,
  reason TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_reloved_listings_status_cat ON reloved_listings(status, category_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reloved_listings_city ON reloved_listings(city, state, status);
CREATE INDEX IF NOT EXISTS idx_reloved_listings_seller ON reloved_listings(seller_user_id, status);
CREATE INDEX IF NOT EXISTS idx_reloved_listings_price ON reloved_listings(selling_price);
CREATE INDEX IF NOT EXISTS idx_reloved_images_listing ON reloved_listing_images(listing_id, display_order);
CREATE INDEX IF NOT EXISTS idx_reloved_fav_user ON reloved_favorites(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reloved_conv_participants ON reloved_conversations(buyer_user_id, seller_user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_reloved_msg_conv ON reloved_messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_reloved_offers_listing ON reloved_offers(listing_id, status);
CREATE INDEX IF NOT EXISTS idx_reloved_tx_users ON reloved_transactions(buyer_user_id, seller_user_id, status);
CREATE INDEX IF NOT EXISTS idx_reloved_reviews_seller ON reloved_reviews(seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reloved_reports_status ON reloved_reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reloved_views_listing ON reloved_listing_views(listing_id, viewed_at DESC);

-- Enable Row Level Security across all ReLoved tables
ALTER TABLE reloved_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_seller_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_listing_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_listing_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE reloved_moderation_logs ENABLE ROW LEVEL SECURITY;

-- Public read policies (Service Role bypasses RLS safely on Express backend)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reloved_categories' AND policyname = 'Public read active categories') THEN
    CREATE POLICY "Public read active categories" ON reloved_categories FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reloved_listings' AND policyname = 'Public read active listings') THEN
    CREATE POLICY "Public read active listings" ON reloved_listings FOR SELECT USING (status IN ('active', 'sold'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reloved_listing_images' AND policyname = 'Public read listing images') THEN
    CREATE POLICY "Public read listing images" ON reloved_listing_images FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reloved_seller_profiles' AND policyname = 'Public read seller profiles') THEN
    CREATE POLICY "Public read seller profiles" ON reloved_seller_profiles FOR SELECT USING (verification_status != 'suspended');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reloved_reviews' AND policyname = 'Public read visible reviews') THEN
    CREATE POLICY "Public read visible reviews" ON reloved_reviews FOR SELECT USING (is_hidden = false);
  END IF;
END $$;

-- Dedicated Storage Bucket for ReLoved Marketplace Product & Chat Images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('reloved-images', 'reloved-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read reloved-images') THEN
    CREATE POLICY "Public read reloved-images" ON storage.objects FOR SELECT USING (bucket_id = 'reloved-images');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated upload own reloved-images') THEN
    CREATE POLICY "Authenticated upload own reloved-images" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'reloved-images' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated delete own reloved-images') THEN
    CREATE POLICY "Authenticated delete own reloved-images" ON storage.objects
      FOR DELETE TO authenticated
      USING (bucket_id = 'reloved-images' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;
