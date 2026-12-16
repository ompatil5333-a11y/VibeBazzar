import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const toCategorySlug = (name = '') =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const loadRawCatalog1000 = () => {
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

let rawAmazonCatalog = [];
try {
  rawAmazonCatalog = require('./amazon_products.json');
} catch {
  const altAmazonPath = path.resolve(__dirname, 'amazon_products.json');
  if (fs.existsSync(altAmazonPath)) {
    rawAmazonCatalog = JSON.parse(fs.readFileSync(altAmazonPath, 'utf8'));
  }
}

const rawCatalog = [
  ...loadRawCatalog1000(),
  ...(Array.isArray(rawAmazonCatalog) ? rawAmazonCatalog : [])
];

const LOCAL_CATEGORY_POOLS = {
  'kids-wear': [
    '/images/products/fashion/mens-terry-lounge-shorts.webp',
    '/images/products/fashion/womens-cropped-sweatshirt.webp',
    '/images/products/fashion/mens-cotton-casual-shirt.webp',
    '/images/products/footwear/white-cushion-sneakers.webp'
  ],
  'home-kitchen': [
    '/images/products/home-kitchen/stainless-pressure-cooker.webp',
    '/images/products/home-kitchen/thermosteel-vacuum-flask.webp',
    '/images/products/home-kitchen/mixer-grinder-3-jars.webp',
    '/images/products/home-kitchen/stainless-electric-kettle.webp',
    '/images/products/home-kitchen/opalware-dinner-set.webp',
    '/images/products/appliances/digital-air-fryer.webp'
  ],
  'toys-games': [
    '/images/amazon/B00DJ5N9VK.webp',
    '/images/products/accessories/classic-bezel-smartwatch.webp'
  ],
  footwear: [
    '/images/products/footwear/all-terrain-running-shoes.webp',
    '/images/products/footwear/white-cushion-sneakers.webp',
    '/images/products/footwear/mens-classic-oxford-shoes.webp',
    '/images/products/footwear/mens-leather-formal-oxford.webp',
    '/images/products/footwear/womens-shimmer-block-heels.webp'
  ],
  electronics: [
    '/images/products/electronics/boat-tws-earbuds.webp',
    '/images/products/electronics/sony-anc-headphones.webp',
    '/images/products/electronics/jbl-portable-speaker.webp',
    '/images/products/accessories/amoled-bluetooth-smartwatch.webp',
    '/images/products/electronics/dell-inspiron-laptop.webp',
    '/images/amazon/B07JW9H4J1.webp'
  ],
  'womens-fashion': [
    '/images/products/fashion/womens-anarkali-kurta.webp',
    '/images/products/fashion/womens-pleated-midi-dress.webp',
    '/images/products/fashion/womens-cotton-tunic-top.webp',
    '/images/products/fashion/womens-cropped-sweatshirt.webp',
    '/images/products/fashion/womens-tailored-blazer-coat.webp'
  ],
  'beauty-personal-care': [
    '/images/products/beauty/hyaluronic-face-serum.webp',
    '/images/products/beauty/vitamin-c-glow-serum.webp',
    '/images/products/beauty/argan-hair-spa-combo.webp',
    '/images/products/beauty/oudh-amber-eau-de-parfum.webp',
    '/images/products/beauty/hybrid-beard-trimmer.webp'
  ],
  'grocery-gourmet': [
    '/images/products/grocery/instant-coffee-glass-jar.webp',
    '/images/products/grocery/natural-rolled-oats-pack.webp',
    '/images/products/grocery/sunflower-cooking-oil-jar.webp',
    '/images/products/grocery/unpolished-toor-dal-pack.webp',
    '/images/products/grocery/whole-wheat-atta-pack.webp'
  ],
  'mens-fashion': [
    '/images/products/fashion/mens-cotton-casual-shirt.webp',
    '/images/products/fashion/mens-slim-casual-shirt.webp',
    '/images/products/fashion/mens-denim-trucker-jacket.webp',
    '/images/products/fashion/mens-fleece-zip-jacket.webp',
    '/images/products/fashion/mens-winter-bomber-jacket.webp',
    '/images/products/fashion/mens-terry-lounge-shorts.webp'
  ],
  'sports-fitness': [
    '/images/products/sports/adjustable-dumbbell-set.webp',
    '/images/products/sports/anti-slip-yoga-mat.webp',
    '/images/products/sports/graphite-badminton-racket.webp',
    '/images/products/sports/moulded-match-football.webp',
    '/images/products/sports/training-gym-duffel-bag.webp'
  ],
  'bags-accessories': [
    '/images/products/accessories/classic-bezel-smartwatch.webp',
    '/images/products/accessories/midnight-square-smartwatch.webp',
    '/images/products/accessories/ultra-slim-ceramic-watch.webp',
    '/images/products/fashion/mens-reversible-leather-belt.webp',
    '/images/products/fashion/polarized-aviator-sunglasses.webp',
    '/images/products/sports/training-gym-duffel-bag.webp'
  ],
  'books-stationery': [
    '/images/amazon/B07KCMR8D6.webp',
    '/images/amazon/B00LZLQ624.webp',
    '/images/amazon/B00UGZWM2I.webp',
    '/images/amazon/B00LHZWD0C.webp',
    '/images/amazon/B00LM4W1N2.webp'
  ]
};

const resolveLocalImage = (item, id) => {
  const raw = String(item.image || '').trim();
  if (raw && !raw.startsWith('https://loremflickr.com')) {
    return raw;
  }
  const title = String(item.name || '').toLowerCase();
  const catSlug = toCategorySlug(item.category || '');

  // Specific keyword-accurate matches for the 1,000 base items
  if (/\b(?:heels|sandals)\b/.test(title) && catSlug === 'footwear') return '/images/products/footwear/womens-shimmer-block-heels.webp';
  if (/\b(?:running|sports)\s+shoes?\b/.test(title)) return '/images/products/footwear/all-terrain-running-shoes.webp';
  if (/\b(?:oxford|formal|leather)\s+shoes?\b/.test(title)) return '/images/products/footwear/mens-leather-formal-oxford.webp';
  if (/\b(?:sneaker|school shoes)\b/.test(title)) return '/images/products/footwear/white-cushion-sneakers.webp';
  if (/\b(?:pressure\s+cooker)\b/.test(title)) return '/images/products/home-kitchen/stainless-pressure-cooker.webp';
  if (/\b(?:kettle)\b/.test(title)) return '/images/products/home-kitchen/stainless-electric-kettle.webp';
  if (/\b(?:mixer|grinder|blender)\b/.test(title)) return '/images/products/home-kitchen/mixer-grinder-3-jars.webp';
  if (/\b(?:bottle|flask)\b/.test(title) && catSlug === 'home-kitchen') return '/images/products/home-kitchen/thermosteel-vacuum-flask.webp';
  if (/\b(?:dinner|plates|bowl)\b/.test(title)) return '/images/products/home-kitchen/opalware-dinner-set.webp';
  if (/\b(?:air\s+fryer|induction|cooktop)\b/.test(title)) return '/images/products/appliances/digital-air-fryer.webp';
  if (/\b(?:earbud|buds|tws)\b/.test(title)) return '/images/products/electronics/boat-tws-earbuds.webp';
  if (/\b(?:headphone|headset|neckband|earphone)\b/.test(title)) return '/images/products/electronics/sony-anc-headphones.webp';
  if (/\b(?:speaker)\b/.test(title)) return '/images/products/electronics/jbl-portable-speaker.webp';
  if (/\b(?:smart\s*watch|smartwatch)\b/.test(title)) return '/images/products/accessories/amoled-bluetooth-smartwatch.webp';
  if (/\b(?:usb|cable|charger)\b/.test(title)) return '/images/amazon/B07JW9H4J1.webp';
  if (/\b(?:laptop)\b/.test(title)) return '/images/products/electronics/hp-pavilion-laptop.webp';
  if (/\b(?:trimmer)\b/.test(title)) return '/images/products/beauty/hybrid-beard-trimmer.webp';
  if (/\b(?:perfume|deo|fragrance)\b/.test(title)) return '/images/products/beauty/oudh-amber-eau-de-parfum.webp';
  if (/\b(?:serum)\b/.test(title)) return '/images/products/beauty/vitamin-c-glow-serum.webp';
  if (/\b(?:coffee)\b/.test(title)) return '/images/products/grocery/instant-coffee-glass-jar.webp';
  if (/\b(?:oats|almond)\b/.test(title)) return '/images/products/grocery/natural-rolled-oats-pack.webp';
  if (/\b(?:oil)\b/.test(title) && catSlug === 'grocery-gourmet') return '/images/products/grocery/sunflower-cooking-oil-jar.webp';
  if (/\b(?:dal)\b/.test(title)) return '/images/products/grocery/unpolished-toor-dal-pack.webp';
  if (/\b(?:atta)\b/.test(title)) return '/images/products/grocery/whole-wheat-atta-pack.webp';
  if (/\b(?:kurti|anarkali|saree)\b/.test(title)) return '/images/products/fashion/womens-anarkali-kurta.webp';
  if (/\b(?:dress)\b/.test(title)) return '/images/products/fashion/womens-pleated-midi-dress.webp';
  if (/\b(?:blazer)\b/.test(title)) return '/images/products/fashion/womens-tailored-blazer-coat.webp';
  if (/\b(?:top|tunic)\b/.test(title) && catSlug === 'womens-fashion') return '/images/products/fashion/womens-cotton-tunic-top.webp';
  if (/\b(?:jacket|bomber)\b/.test(title)) return '/images/products/fashion/mens-winter-bomber-jacket.webp';
  if (/\b(?:hoodie|sweatshirt)\b/.test(title)) return '/images/products/fashion/mens-fleece-zip-jacket.webp';
  if (/\b(?:shirt)\b/.test(title) && catSlug === 'mens-fashion') return '/images/products/fashion/mens-cotton-casual-shirt.webp';
  if (/\b(?:shorts)\b/.test(title)) return '/images/products/fashion/mens-terry-lounge-shorts.webp';
  if (/\b(?:belt)\b/.test(title)) return '/images/products/fashion/mens-reversible-leather-belt.webp';
  if (/\b(?:sunglasses)\b/.test(title)) return '/images/products/fashion/polarized-aviator-sunglasses.webp';
  if (/\b(?:duffel|trolley|bag|backpack)\b/.test(title)) return '/images/products/sports/training-gym-duffel-bag.webp';
  if (/\b(?:dumbbell|resistance)\b/.test(title)) return '/images/products/sports/adjustable-dumbbell-set.webp';
  if (/\b(?:yoga|mat)\b/.test(title)) return '/images/products/sports/anti-slip-yoga-mat.webp';
  if (/\b(?:badminton|racket)\b/.test(title)) return '/images/products/sports/graphite-badminton-racket.webp';
  if (/\b(?:football)\b/.test(title)) return '/images/products/sports/moulded-match-football.webp';
  if (/\b(?:watch)\b/.test(title)) return '/images/products/accessories/classic-bezel-smartwatch.webp';
  if (/\b(?:earring)\b/.test(title)) return '/images/products/accessories/rose-gold-teardrop-earrings.webp';

  const poolArr = LOCAL_CATEGORY_POOLS[catSlug] || LOCAL_CATEGORY_POOLS.electronics;
  return poolArr[Math.abs(id) % poolArr.length];
};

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
  const imageUrl = resolveLocalImage(item, id);

  return {
    id,
    slug: String(item.slug || `product-${id}`),
    title: String(item.name || '').trim(),
    brand: String(item.brand || 'VibeBazzar').trim(),
    category: String(item.category || 'General').trim(),
    subcategory: String(item.subcategory || '').trim(),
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
    sku: item.asin ? String(item.asin) : `VB-${String(id).padStart(4, '0')}`,
    availability: stock > 0 ? (stock < 15 ? 'low_stock' : 'in_stock') : 'out_of_stock',
    imageDefault: imageUrl,
    imageHover: imageUrl,
    images: [imageUrl],
    specifications: {
      Brand: String(item.brand || 'VibeBazzar').trim(),
      Category: String(item.category || 'General').trim(),
      ...(item.subcategory ? { Subcategory: String(item.subcategory).trim() } : {}),
      ...(item.asin ? { ModelCode: String(item.asin).trim() } : {}),
      Currency: String(item.currency || 'INR')
    },
    keywords: `${item.name || ''} ${item.brand || ''} ${item.category || ''} ${item.subcategory || ''} ${item.asin || ''} ${item.slug || ''}`.toLowerCase(),
    isNew: id > 900,
    isTrending: reviews >= 2500,
    isTopRated: rating >= 4.5,
    isDealOfDay: discountPercent >= 35,
    description: String(item.description || '').trim()
  };
});

const amazonSampleReviews = rawCatalog
  .filter((item) => item.sampleReview && Number(item.id) > 1000)
  .slice(0, 80)
  .map((item, idx) => ({
    id: 10 + idx,
    productId: Number(item.id),
    authorName: String(item.sampleReview.author || 'Verified Buyer').slice(0, 120),
    rating: Math.max(1, Math.min(5, Math.round(Number(item.rating) || 4))),
    title: String(item.sampleReview.title || 'Verified Purchase').slice(0, 180),
    comment: String(item.sampleReview.comment || 'Great value and reliable delivery.').slice(0, 500),
    isVerified: true,
    createdAt: '2026-12-01T10:00:00Z'
  }));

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
  },
  ...amazonSampleReviews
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
