import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const toCategorySlug = (name = '') =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const loadRawCatalogJson = () => {
  const candidates = [
    path.resolve(__dirname, '../../../products_1000.json'),
    path.resolve(process.cwd(), 'products_1000.json'),
    path.resolve(process.cwd(), '../products_1000.json')
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  }
  throw new Error('products_1000.json not found in expected workspace paths.');
};

const rawCatalog = loadRawCatalogJson();

const computeDiscount = (price, originalPrice) => {
  if (!originalPrice || originalPrice <= price) return 0;
  return Math.round(((originalPrice - price) / originalPrice) * 100);
};

export const productsData = rawCatalog.map((item) => {
  const id = Number(item.id);
  const price = Number(item.price);
  const originalPrice = Number(item.mrp || item.price);
  const discountPercent =
    item.discount_percent !== undefined && item.discount_percent !== null
      ? Number(item.discount_percent)
      : computeDiscount(price, originalPrice);
  const stock = Number(item.stock ?? 0);
  const reviews = Number(item.reviews ?? 0);
  const rating = Number(item.rating ?? 4.5);
  const imageUrl = String(item.image || '/images/placeholder-product.svg');

  return {
    id,
    slug: String(item.slug || `product-${id}`),
    title: String(item.name || '').trim(),
    brand: String(item.brand || 'VibeBazzar').trim(),
    category: String(item.category || 'General').trim(),
    subcategory: '', // Not present in products_1000.json
    badge: discountPercent > 0 ? `${discountPercent}% OFF` : '',
    price,
    originalPrice,
    discountPercent,
    currency: String(item.currency || 'INR'),
    costPrice: Number((price * 0.6).toFixed(2)),
    rating,
    ratingCount: reviews,
    stock,
    sold: Math.max(10, Math.min(250, Math.round(reviews / 20))),
    sku: `VB-${String(id).padStart(4, '0')}`,
    availability: stock > 0 ? (stock < 15 ? 'low_stock' : 'in_stock') : 'out_of_stock',
    imageDefault: imageUrl,
    imageHover: imageUrl, // Single image field in products_1000.json; fallback to primary image
    images: [imageUrl],
    specifications: {
      Brand: String(item.brand || 'VibeBazzar').trim(),
      Category: String(item.category || 'General').trim(),
      Currency: String(item.currency || 'INR')
    },
    keywords: `${item.name || ''} ${item.brand || ''} ${item.category || ''} ${item.slug || ''}`.toLowerCase(),
    isNew: id > 900,
    isTrending: reviews >= 2500,
    isTopRated: rating >= 4.5,
    isDealOfDay: discountPercent >= 35,
    description: String(item.description || '').trim()
  };
});

// Derive exact categories dynamically from products_1000.json preserving natural first-seen order
const categoryMetaMap = new Map();
for (const p of productsData) {
  const existing = categoryMetaMap.get(p.category);
  if (existing) {
    existing.count += 1;
  } else {
    categoryMetaMap.set(p.category, {
      id: categoryMetaMap.size + 1,
      name: p.category,
      slug: toCategorySlug(p.category),
      icon: p.imageDefault,
      count: 1
    });
  }
}

export const categoriesData = Array.from(categoryMetaMap.values());

export const bannersData = [
  {
    id: 1,
    subtitle: 'Great Indian Vibe Sale',
    title: 'Trending Styles & Festive Discounts',
    startingPrice: '₹499',
    image: '/assets/images/banner-1.jpg',
    buttonText: 'Explore Deals'
  },
  {
    id: 2,
    subtitle: 'Electronics & Smart Gadgets Carnival',
    title: 'Headphones, Watches & Audio Gear',
    startingPrice: '₹799',
    image: '/assets/images/banner-2.jpg',
    buttonText: 'Shop Electronics'
  },
  {
    id: 3,
    subtitle: 'Home, Kitchen & Daily Essentials',
    title: 'Cookware, Grocery & Home Store',
    startingPrice: '₹199',
    image: '/assets/images/banner-3.jpg',
    buttonText: 'Claim Offer'
  }
];

export const reviewsData = [
  {
    id: 1,
    productId: 1,
    authorName: 'Aarav Kulkarni',
    rating: 5,
    title: 'Great fabric and sizing',
    comment: 'Comfortable fit and durable stitching. Delivered quickly across India.',
    isVerified: true,
    createdAt: '2026-11-20T10:30:00Z'
  },
  {
    id: 2,
    productId: 2,
    authorName: 'Sneha Deshmukh',
    rating: 5,
    title: 'Sturdy cooker for everyday cooking',
    comment: 'Heats evenly and feels solid. Value for money deal on VibeBazzar.',
    isVerified: true,
    createdAt: '2026-11-24T14:15:00Z'
  },
  {
    id: 3,
    productId: 5,
    authorName: 'Rohan Joshi',
    rating: 5,
    title: 'Works smoothly right out of the box',
    comment: 'Good build quality and fast charging support.',
    isVerified: true,
    createdAt: '2026-11-18T09:10:00Z'
  }
];

export const testimonialsData = [
  {
    id: 1,
    name: 'Pooja Sharma',
    role: 'Verified Buyer, Bengaluru',
    quote: 'VibeBazzar is my go-to for fashion, electronics, and home essentials. Express delivery and smooth Razorpay UPI payments!',
    avatar: '/assets/images/testimonial-1.jpg'
  }
];

export const blogsData = [
  {
    id: 1,
    title: 'Top 10 Indian Festive Fashion Trends to Rock This Season',
    category: "Women's Fashion",
    author: 'Vibe Style Team',
    publishedDate: 'Oct 24, 2026',
    image: '/assets/images/blog-1.jpg'
  },
  {
    id: 2,
    title: 'How to Choose the Perfect Smartwatch & Audio Gear Daily',
    category: 'Electronics',
    author: 'Aman Verma',
    publishedDate: 'Oct 18, 2026',
    image: '/assets/images/blog-2.jpg'
  },
  {
    id: 3,
    title: 'Essential Footwear Care Tips to Make Shoes Last Years',
    category: 'Footwear',
    author: 'Rohan Kapoor',
    publishedDate: 'Oct 10, 2026',
    image: '/assets/images/blog-3.jpg'
  },
  {
    id: 4,
    title: 'Skincare Serums & Daily Beauty Routines: The Complete Guide',
    category: 'Beauty & Personal Care',
    author: 'Dr. Nivedita Sen',
    publishedDate: 'Oct 02, 2026',
    image: '/assets/images/blog-4.jpg'
  }
];
