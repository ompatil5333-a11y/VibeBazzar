import { pool } from '../config/db.js';
import {
  applyCatalogFiltersAndSort,
  ensureCatalogReady,
  expandCategorySlugs,
  formatProductRow,
  getMemoryProducts,
  isDbConnectionError,
  matchesCategorySlug
} from './catalogService.js';
import { validatePincodeDelivery } from './locationService.js';
import { fetchOrdersForUser } from '../controllers/orderController.js';

const STORE_POLICIES = {
  shipping: {
    metroHours: '24–48 hours (Delhi NCR, Mumbai, Bengaluru, Hyderabad, Chennai, Kolkata)',
    panIndiaDays: '3–4 working days across serviceable PIN codes',
    expressLabel: 'Express Delivery available on eligible items and PIN codes'
  },
  returns: {
    windowDays: 7,
    summary: 'Easy 7-day doorstep return and replacement for eligible fashion, footwear, electronics, and accessory items in original condition with tags/packaging.',
    refunds: 'Instant bank/UPI refund verification after doorstep pickup completion.'
  },
  payments: {
    methods: ['Razorpay (Cards, UPI, NetBanking, Wallets — 256-bit encryption, RBI compliant)', 'Cash on Delivery (eligible PINs/orders)'],
    gst: 'Digital GST invoices available in My Orders.'
  },
  support: {
    phone: '1800-889-VIBE (Toll-Free, Mon–Sun, 8 AM to 11 PM)',
    email: 'support@vibebazzar.com'
  }
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'am', 'i', 'me', 'my', 'mine', 'we', 'our', 'you', 'your',
  'for', 'with', 'from', 'to', 'in', 'on', 'at', 'of', 'by', 'and', 'or', 'vs', 'versus', 'than', 'about',
  'show', 'find', 'search', 'get', 'give', 'suggest', 'recommend', 'please', 'pls', 'can', 'could', 'would',
  'want', 'need', 'looking', 'buy', 'shop', 'product', 'products', 'item', 'items', 'best', 'good', 'top',
  'nice', 'latest', 'new', 'available', 'stock', 'price', 'rate', 'cost', 'under', 'below', 'less', 'above',
  'more', 'between', 'upto', 'within', 'only', 'this', 'that', 'these', 'those', 'one', 'ones', 'some', 'any',
  'add', 'remove', 'delete', 'save', 'wishlist', 'cart', 'bag', 'compare', 'difference', 'which', 'better',
  'cheaper', 'cheap', 'budget', 'affordable', 'expensive', 'rated', 'discount', 'deal', 'deals', 'offer',
  'offers', 'inr', 'rs', 'rupees', 'rupee',
  // Hindi / Hinglish stopwords
  'mujhe', 'mere', 'meri', 'mera', 'humko', 'aap', 'dikhao', 'dikhaiye', 'batao', 'bataiye', 'chahiye',
  'lao', 'do', 'de', 'karo', 'karen', 'ke', 'ki', 'ka', 'ko', 'mein', 'me', 'se', 'tak', 'andar', 'kam',
  'zyada', 'sabse', 'accha', 'acha', 'achha', 'badhiya', 'sasta', 'saste', 'sasti', 'mehenga', 'wala', 'wale',
  'wali', 'kaunsa', 'kaunsi', 'kaunse', 'kuch', 'ek', 'pehla', 'dusra', 'teesra', 'tulna', 'liye', 'aur',
  'bhi', 'hai', 'hain', 'tha', 'ho', 'hoga', 'rakh', 'rakho', 'hatao', 'daalo', 'dalo', 'haan', 'han', 'nahi'
]);

const HINGLISH_SYNONYMS = {
  joota: 'shoes',
  joote: 'shoes',
  jootey: 'shoes',
  chappal: 'sandals',
  sandal: 'sandals',
  kapde: 'fashion',
  kapda: 'shirt',
  kameez: 'shirt',
  kurta: 'kurta',
  kurti: 'kurti',
  ghadi: 'watch',
  ghadiyan: 'watch',
  kitaab: 'book',
  kitab: 'book',
  kitabein: 'book',
  khilauna: 'toy',
  khilaune: 'toy',
  mobail: 'mobile',
  mobile: 'electronics',
  phone: 'electronics',
  smartphone: 'electronics',
  earphone: 'headphones',
  earphones: 'headphones',
  earbuds: 'buds',
  headset: 'headphones',
  bartan: 'cookware',
  rasoi: 'kitchen',
  thaila: 'bag',
  basta: 'backpack',
  chashma: 'sunglasses'
};

const CATEGORY_HINTS = [
  { slug: 'electronics', terms: ['electronic', 'electronics', 'headphone', 'headphones', 'speaker', 'mouse', 'keyboard', 'laptop', 'monitor', 'webcam', 'router', 'charger', 'powerbank', 'smartwatch', 'earbuds', 'trimmer', 'camera', 'printer', 'ssd', 'tablet', 'mobile', 'phone'] },
  { slug: 'footwear', terms: ['shoe', 'shoes', 'sneaker', 'sneakers', 'loafer', 'sandal', 'sandals', 'slipper', 'flip flop', 'boots', 'heels', 'running shoe', 'footwear', 'joota', 'joote', 'jootey'] },
  { slug: 'mens-fashion', terms: ['mens', "men's", 'shirt', 'polo', 'trouser', 'chinos', 'jeans', 'blazer', 'kurta', 'hoodie', 'tshirt', 't-shirt'] },
  { slug: 'womens-fashion', terms: ['womens', "women's", 'kurti', 'saree', 'dress', 'top', 'legging', 'palazzo', 'dupatta', 'skirt', 'anarkali', 'ethnic'] },
  { slug: 'kids-wear', terms: ['kids', 'kid', 'baby', 'boy', 'girl', 'toddler', 'frock', 'romper', 'onesie'] },
  { slug: 'home-kitchen', terms: ['kitchen', 'cooker', 'pan', 'tawa', 'kettle', 'mixer', 'grinder', 'blender', 'bottle', 'flask', 'bedsheet', 'pillow', 'towel', 'lamp', 'curtain', 'container', 'cookware', 'home'] },
  { slug: 'beauty-personal-care', terms: ['beauty', 'serum', 'face wash', 'moisturizer', 'cream', 'lipstick', 'sunscreen', 'shampoo', 'conditioner', 'perfume', 'deo', 'skincare', 'hair', 'lotion', 'kajal'] },
  { slug: 'grocery-gourmet', terms: ['grocery', 'tea', 'coffee', 'oil', 'rice', 'atta', 'biscuit', 'snack', 'namkeen', 'honey', 'oats', 'almond', 'dry fruit', 'noodle', 'masala'] },
  { slug: 'sports-fitness', terms: ['sport', 'sports', 'fitness', 'yoga', 'dumbbell', 'football', 'cricket', 'badminton', 'racket', 'gym', 'cycling', 'skipping', 'treadmill'] },
  { slug: 'bags-accessories', terms: ['bag', 'bags', 'backpack', 'luggage', 'suitcase', 'wallet', 'belt', 'handbag', 'tote', 'watch', 'sunglasses', 'duffel', 'accessories'] },
  { slug: 'books-stationery', terms: ['book', 'books', 'novel', 'pen', 'notebook', 'diary', 'stationery', 'pencil', 'sketch', 'exam', 'kitaab', 'kitab'] },
  { slug: 'toys-games', terms: ['toy', 'toys', 'game', 'games', 'puzzle', 'lego', 'board game', 'car', 'doll', 'nerf', 'chess', 'khilauna'] }
];

const HINDI_CUES = new Set([
  'mujhe', 'mere', 'meri', 'mera', 'dikhao', 'dikhaiye', 'batao', 'bataiye', 'chahiye', 'kaunsa', 'kaunsi',
  'kaunse', 'sasta', 'saste', 'sasti', 'mehenga', 'keemat', 'daam', 'kaha', 'kahan', 'kahaan', 'wapas',
  'bhugtan', 'madad', 'namaste', 'shukriya', 'dhanyavaad', 'tulna', 'haan', 'han', 'nahi', 'karo', 'kya',
  'kaise', 'kab', 'andar', 'joota', 'joote', 'jootey', 'ghadi', 'kapde', 'kitaab', 'kitab', 'khilauna'
]);

const KNOWN_BRANDS_LOWER = (() => {
  const brands = new Set();
  for (const p of getMemoryProducts()) {
    if (p.brand) brands.add(p.brand.toLowerCase());
  }
  return Array.from(brands).sort((a, b) => b.length - a.length);
})();

export const getExternalAiProviderStatus = () => {
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim();
  const openAiKey = (process.env.OPENAI_API_KEY || '').trim();
  const preferred = (process.env.AI_PROVIDER || '').trim().toLowerCase();

  if (preferred === 'openai' && openAiKey) {
    return {
      configured: true,
      provider: 'openai',
      model: (process.env.AI_MODEL || 'gpt-4o-mini').trim()
    };
  }
  if (preferred === 'gemini' && geminiKey) {
    return {
      configured: true,
      provider: 'gemini',
      model: (process.env.AI_MODEL || 'gemini-2.0-flash').trim()
    };
  }
  if (geminiKey) {
    return {
      configured: true,
      provider: 'gemini',
      model: (process.env.AI_MODEL || 'gemini-2.0-flash').trim()
    };
  }
  if (openAiKey) {
    return {
      configured: true,
      provider: 'openai',
      model: (process.env.AI_MODEL || 'gpt-4o-mini').trim()
    };
  }
  return {
    configured: false,
    provider: 'grounded_engine',
    model: 'vibebazzar-rag-v1'
  };
};

export const detectLanguage = (text = '', preferred = 'auto') => {
  if (preferred === 'hi' || preferred === 'en') return preferred;
  const clean = String(text || '');
  if (/[\u0900-\u097F]/.test(clean)) return 'hi';
  const tokens = clean.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  let hits = 0;
  for (const t of tokens) {
    if (HINDI_CUES.has(t)) hits += 1;
  }
  return hits >= 1 ? 'hi' : 'en';
};

const toNum = (rawStr) => {
  if (!rawStr) return null;
  const s = String(rawStr).replace(/,/g, '').trim().toLowerCase();
  if (s.endsWith('k')) {
    const val = Number(s.slice(0, -1));
    return Number.isFinite(val) ? Math.round(val * 1000) : null;
  }
  const val = Number(s);
  return Number.isFinite(val) ? val : null;
};

const formatINR = (val) => `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

const sanitizeProductCard = (p) => ({
  id: p.id,
  slug: p.slug || `product-${p.id}`,
  title: p.title,
  brand: p.brand || 'VibeBazzar',
  category: p.category || 'General',
  price: Number(p.price) || 0,
  originalPrice: p.originalPrice ? Number(p.originalPrice) : null,
  discountPercent: Number(p.discountPercent) || 0,
  rating: Number(p.rating) || 4.5,
  ratingCount: Number(p.ratingCount) || 0,
  stock: Number(p.stock ?? 0),
  availability: p.availability || ((p.stock ?? 0) > 0 ? 'in_stock' : 'out_of_stock'),
  imageDefault: p.imageDefault || '/images/placeholder-product.svg',
  specifications: p.specifications && typeof p.specifications === 'object' ? p.specifications : {}
});

/**
 * Fetches verified products from live PostgreSQL or catalog fallback.
 */
export const fetchProductsByIds = async (ids = []) => {
  const cleanIds = [...new Set(ids.map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
  if (cleanIds.length === 0) return [];

  try {
    await ensureCatalogReady();
    const res = await pool.query('SELECT * FROM products WHERE id = ANY($1::int[])', [cleanIds]);
    const byId = new Map(res.rows.map((r) => [r.id, formatProductRow(r)]));
    return cleanIds.map((id) => byId.get(id)).filter(Boolean);
  } catch (err) {
    if (!isDbConnectionError(err)) throw err;
  }

  const mem = getMemoryProducts();
  const byId = new Map(mem.map((p) => [p.id, p]));
  return cleanIds.map((id) => byId.get(id)).filter(Boolean);
};

/**
 * Searches real products across PostgreSQL / fallback catalog using natural-language constraints.
 */
export const searchCatalogProducts = async (opts = {}) => {
  const {
    q = '',
    category = 'all',
    brand = '',
    minPrice = null,
    maxPrice = null,
    minRating = null,
    minDiscount = null,
    availability = '',
    sort = 'relevance',
    limit = 6
  } = opts;

  try {
    await ensureCatalogReady();
    let where = 'WHERE 1=1';
    const params = [];
    let idx = 1;

    if (category && category !== 'all') {
      where += ` AND LOWER(category) = ANY($${idx++}::text[])`;
      params.push(expandCategorySlugs(category));
    }
    if (brand) {
      where += ` AND LOWER(brand) = LOWER($${idx++})`;
      params.push(brand);
    }
    if (q) {
      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
      for (const tok of tokens) {
        where += ` AND CONCAT_WS(' ', title, slug, brand, category, subcategory, description, keywords) ILIKE $${idx++}`;
        params.push(`%${tok}%`);
      }
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      where += ` AND price >= $${idx++}`;
      params.push(minPrice);
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      where += ` AND price <= $${idx++}`;
      params.push(maxPrice);
    }
    if (minRating !== null && Number.isFinite(minRating)) {
      where += ` AND rating >= $${idx++}`;
      params.push(minRating);
    }
    if (minDiscount !== null && Number.isFinite(minDiscount)) {
      where += ` AND discount_percent >= $${idx++}`;
      params.push(minDiscount);
    }
    if (availability === 'in_stock') {
      where += ' AND stock > 0';
    }

    let orderBy = 'ORDER BY sold DESC, rating DESC, id ASC';
    if (sort === 'price_asc') orderBy = 'ORDER BY price ASC, rating DESC';
    else if (sort === 'price_desc') orderBy = 'ORDER BY price DESC, rating DESC';
    else if (sort === 'rating') orderBy = 'ORDER BY rating DESC, rating_count DESC';
    else if (sort === 'discount') orderBy = 'ORDER BY discount_percent DESC, rating DESC';

    params.push(Math.min(20, Math.max(1, limit)));
    const rowsRes = await pool.query(`SELECT * FROM products ${where} ${orderBy} LIMIT $${idx++}`, params);
    return rowsRes.rows.map(formatProductRow);
  } catch (err) {
    if (!isDbConnectionError(err)) throw err;
  }

  const res = applyCatalogFiltersAndSort(getMemoryProducts(), {
    q,
    category,
    brand,
    minPrice: minPrice ?? undefined,
    maxPrice: maxPrice ?? undefined,
    minRating: minRating ?? undefined,
    minDiscount: minDiscount ?? undefined,
    availability,
    sort,
    page: 1,
    limit
  });
  return res.data;
};

/**
 * Extracts price bounds, brand, category, sorting, and clean keywords from user prompt.
 */
export const parseShoppingQuery = (rawMessage = '', prevContext = {}) => {
  const lower = String(rawMessage || '').toLowerCase();

  let minPrice = null;
  let maxPrice = null;
  const betweenMatch = lower.match(/(?:between|from)\s*₹?\s*(\d[\d,.]*k?)\s*(?:and|to|-)\s*₹?\s*(\d[\d,.]*k?)/i);
  if (betweenMatch) {
    minPrice = toNum(betweenMatch[1]);
    maxPrice = toNum(betweenMatch[2]);
  } else {
    const underMatch =
      lower.match(/(?:under|below|less\s+than|within|upto|up\s+to|max|budget)\s*₹?\s*(\d[\d,.]*k?)/i) ||
      lower.match(/₹?\s*(\d[\d,.]*k?)\s*(?:ke\s+andar|se\s+kam|tak)/i);
    if (underMatch) maxPrice = toNum(underMatch[1]);

    const aboveMatch =
      lower.match(/(?:above|over|more\s+than|min|minimum|starting\s+from)\s*₹?\s*(\d[\d,.]*k?)/i) ||
      lower.match(/₹?\s*(\d[\d,.]*k?)\s*(?:se\s+zyada|se\s+upar)/i);
    if (aboveMatch) minPrice = toNum(aboveMatch[1]);
  }

  // Brand detection
  let detectedBrand = '';
  for (const b of KNOWN_BRANDS_LOWER) {
    const escaped = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      detectedBrand = b;
      break;
    }
  }

  // Category detection
  let detectedCategory = 'all';
  for (const hint of CATEGORY_HINTS) {
    if (hint.terms.some((term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))) {
      detectedCategory = hint.slug;
      break;
    }
  }

  // Sort & rating & stock
  let sort = 'relevance';
  if (/\b(cheapest|lowest|budget|low\s+to\s+high|affordable|sasta|saste|sasti|kam\s+daam|cheaper)\b/i.test(lower)) {
    sort = 'price_asc';
  } else if (/\b(expensive|luxury|premium|highest\s+price|high\s+to\s+low|mehenga)\b/i.test(lower)) {
    sort = 'price_desc';
  } else if (/\b(best\s+rated|top\s+rated|highest\s+rated|best\s+quality|accha|badhiya)\b/i.test(lower)) {
    sort = 'rating';
  } else if (/\b(deal|deals|discount|sale|offer|offers|off|saving|savings|chhoot)\b/i.test(lower)) {
    sort = 'discount';
  }

  const minRating = /\b(4\+|4\s*star|top\s*rated|highly\s*rated)\b/i.test(lower) ? 4.2 : null;
  const minDiscount = /\b(heavy\s+discount|50%|40%|deal|sale|offer)\b/i.test(lower) && /\b50\b/.test(lower)
    ? 40
    : /\b(deal|deals|discount|sale|offer)\b/i.test(lower)
    ? 15
    : null;
  const availability = /\b(in\s+stock|available\s+now|ready\s+to\s+ship|stock)\b/i.test(lower) ? 'in_stock' : '';

  // Tokenize & normalize Hinglish nouns
  const cleaned = lower
    .replace(/(?:between|from|under|below|less\s+than|within|upto|up\s+to|above|over|more\s+than)\s*₹?\s*\d[\d,.]*k?/gi, ' ')
    .replace(/₹?\s*\d[\d,.]*k?\s*(?:ke\s+andar|se\s+kam|tak|se\s+zyada)/gi, ' ')
    .replace(/₹?\b\d{1,3}(?:,\d{3})+\b/g, ' ')
    .replace(/[^\w\s'-]/g, ' ');

  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const meaningfulTokens = [];
  for (const rawTok of rawTokens) {
    const mapped = HINGLISH_SYNONYMS[rawTok] || rawTok;
    if (STOP_WORDS.has(rawTok) || STOP_WORDS.has(mapped)) continue;
    if (/^\d+$/.test(mapped)) continue;
    if (detectedBrand && detectedBrand.includes(mapped)) continue;
    if (!meaningfulTokens.includes(mapped)) meaningfulTokens.push(mapped);
  }

  // Follow-up awareness: e.g. "show cheaper ones", "under 2000", "top rated ones"
  const isFollowUp =
    /\b(cheaper|more|another|similar|these|them|this|ones|instead|better|higher\s+rated|sasta|saste|aur|isse)\b/i.test(lower) ||
    (meaningfulTokens.length === 0 && detectedCategory === 'all' && !detectedBrand && (maxPrice !== null || minPrice !== null || sort !== 'relevance'));

  if (isFollowUp && prevContext && typeof prevContext === 'object') {
    if (detectedCategory === 'all' && prevContext.lastCategory && prevContext.lastCategory !== 'all') {
      detectedCategory = prevContext.lastCategory;
    }
    if (!detectedBrand && prevContext.lastBrand) {
      detectedBrand = prevContext.lastBrand;
    }
    if (meaningfulTokens.length === 0 && prevContext.lastQuery) {
      for (const tok of String(prevContext.lastQuery).split(/\s+/).filter(Boolean)) {
        if (!meaningfulTokens.includes(tok)) meaningfulTokens.push(tok);
      }
    }
    if (/\b(cheaper|less|budget|sasta|saste|isse\s+kam)\b/i.test(lower) && maxPrice === null && Number(prevContext.lastMaxObservedPrice) > 0) {
      maxPrice = Math.max(199, Math.round(Number(prevContext.lastMaxObservedPrice) * 0.85));
      sort = 'price_asc';
    }
  }

  // Avoid forcing overly specific words if they equal the detected category word
  const queryTokens = meaningfulTokens.filter((t) => {
    if (detectedCategory === 'footwear' && ['footwear'].includes(t)) return false;
    if (detectedCategory === 'electronics' && ['electronics', 'electronic', 'mobile', 'phone'].includes(t)) return false;
    if (detectedCategory === 'mens-fashion' && ['mens', 'men'].includes(t)) return false;
    if (detectedCategory === 'womens-fashion' && ['womens', 'women'].includes(t)) return false;
    return true;
  });

  return {
    q: queryTokens.join(' '),
    rawTokens: meaningfulTokens,
    category: detectedCategory,
    brand: detectedBrand,
    minPrice,
    maxPrice,
    minRating,
    minDiscount,
    availability,
    sort
  };
};

const runSmartCatalogSearch = async (parsed, limit = 4) => {
  // Attempt 1: strict all-filters search
  let items = await searchCatalogProducts({ ...parsed, limit });
  if (items.length > 0) return items;

  // Attempt 2: keep brand + category + price caps, relax multi-word AND tokens to strongest token(s)
  if (parsed.rawTokens.length > 1) {
    for (const tok of parsed.rawTokens) {
      items = await searchCatalogProducts({ ...parsed, q: tok, limit });
      if (items.length > 0) return items;
    }
  }

  // Attempt 3: search across category/price without literal keyword restriction when user typed descriptive wording
  if (parsed.category !== 'all' || parsed.brand || parsed.maxPrice !== null) {
    items = await searchCatalogProducts({ ...parsed, q: '', limit });
    if (items.length > 0) return items;
  }

  // Attempt 4: fallback keyword-only without category constraint
  if (parsed.q) {
    items = await searchCatalogProducts({ q: parsed.q, maxPrice: parsed.maxPrice, sort: parsed.sort, limit });
  }
  return items;
};

const resolveOrdinalProduct = (text, contextProducts = [], cartProducts = []) => {
  const lower = String(text || '').toLowerCase();
  const poolList = contextProducts.length > 0 ? contextProducts : cartProducts;
  if (poolList.length === 0) return null;

  if (/\b(first|1st|1|pehla|pehle)\b/i.test(lower)) return poolList[0];
  if (/\b(second|2nd|2|dusra|doosra)\b/i.test(lower) && poolList[1]) return poolList[1];
  if (/\b(third|3rd|3|teesra)\b/i.test(lower) && poolList[2]) return poolList[2];
  if (/\b(fourth|4th|4|chautha)\b/i.test(lower) && poolList[3]) return poolList[3];
  if (/\b(last|aakhiri|end)\b/i.test(lower)) return poolList[poolList.length - 1];
  if (/\b(this|it|that|yeh|ye|isko|ise)\b/i.test(lower) && poolList.length > 0) return poolList[0];
  return null;
};

const handleComparisonIntent = async ({ message, lang, contextProducts, clientContext }) => {
  const lower = message.toLowerCase();
  let targets = [];

  const splitParts = lower
    .replace(/\b(compare|comparison|difference|between|tulna|karo|batao|better|kaunsa)\b/gi, ' ')
    .split(/\b(?:vs\.?|versus|and|aur|,)\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  if (splitParts.length >= 2) {
    for (const part of splitParts.slice(0, 3)) {
      const parsedPart = parseShoppingQuery(part, {});
      const found = await runSmartCatalogSearch(parsedPart, 1);
      if (found[0] && !targets.some((t) => t.id === found[0].id)) {
        targets.push(found[0]);
      }
    }
  }

  if (targets.length < 2 && contextProducts.length >= 2) {
    targets = contextProducts.slice(0, 3);
  }

  if (targets.length < 2 && Array.isArray(clientContext.wishlist) && clientContext.wishlist.length >= 2) {
    const wlIds = clientContext.wishlist.map((w) => w.id).filter(Boolean).slice(0, 3);
    targets = await fetchProductsByIds(wlIds);
  }

  if (targets.length < 2) {
    const parsed = parseShoppingQuery(message, {});
    const found = await runSmartCatalogSearch(parsed, 3);
    targets = found.slice(0, 3);
  }

  if (targets.length < 2) {
    return {
      intent: 'compare',
      reply: lang === 'hi'
        ? 'तुलना (Compare) करने के लिए कम से कम 2 प्रोडक्ट्स चुनें — उदाहरण: "Apple vs Samsung compare करो" या पहले कोई श्रेणी खोजें।'
        : 'Please name at least two products or brands to compare (for example: "Compare Puma vs Adidas shoes"), or search for products first and say "Compare these".',
      products: targets.map(sanitizeProductCard),
      followUps: lang === 'hi'
        ? ['Puma vs Adidas compare करो', 'Best headphones under ₹2,000', 'Trending deals दिखाओ']
        : ['Compare Puma vs Adidas', 'Compare Prestige vs Solimo', 'Best headphones under ₹2,000']
    };
  }

  const cards = targets.map(sanitizeProductCard);
  const bestPrice = [...cards].sort((a, b) => a.price - b.price)[0];
  const topRated = [...cards].sort((a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount)[0];
  const maxDiscount = [...cards].sort((a, b) => b.discountPercent - a.discountPercent)[0];

  const comparison = {
    products: cards,
    highlights: {
      bestValueId: bestPrice.id,
      topRatedId: topRated.id,
      bestDiscountId: maxDiscount.id
    },
    rows: [
      { label: lang === 'hi' ? 'कीमत' : 'Selling Price', values: cards.map((c) => formatINR(c.price)) },
      { label: lang === 'hi' ? 'असली MRP' : 'Original MRP', values: cards.map((c) => (c.originalPrice ? formatINR(c.originalPrice) : formatINR(c.price))) },
      { label: lang === 'hi' ? 'छूट' : 'Discount', values: cards.map((c) => (c.discountPercent > 0 ? `${c.discountPercent}% OFF` : '—')) },
      { label: lang === 'hi' ? 'रेटिंग' : 'Rating', values: cards.map((c) => `${c.rating.toFixed(1)} ★ (${c.ratingCount})`) },
      { label: lang === 'hi' ? 'ब्रांड' : 'Brand', values: cards.map((c) => c.brand) },
      { label: lang === 'hi' ? 'श्रेणी' : 'Category', values: cards.map((c) => c.category) },
      {
        label: lang === 'hi' ? 'स्टॉक' : 'Availability',
        values: cards.map((c) => (c.stock > 0 ? `${lang === 'hi' ? 'उपलब्ध' : 'In Stock'} (${c.stock})` : (lang === 'hi' ? 'स्टॉक खत्म' : 'Out of Stock')))
      }
    ]
  };

  const reply = lang === 'hi'
    ? `यहाँ ${cards.map((c) => c.brand).join(' vs ')} की सीधी तुलना है: सबसे किफायती **${bestPrice.title}** (${formatINR(bestPrice.price)}) है, जबकि सबसे अच्छी रेटिंग **${topRated.title}** (${topRated.rating.toFixed(1)} ★) की है।`
    : `Here is a side-by-side comparison using live catalog specs: **${bestPrice.title}** offers the lowest price at ${formatINR(bestPrice.price)}, while **${topRated.title}** leads on customer rating (${topRated.rating.toFixed(1)} ★ across ${topRated.ratingCount} reviews).`;

  return {
    intent: 'compare',
    reply,
    products: cards,
    comparison,
    followUps: lang === 'hi'
      ? ['पहले वाले को कार्ट में जोड़ें', 'दूसरे को विशलिस्ट में सेव करें', 'और विकल्प दिखाएं']
      : ['Add the first one to my cart', 'Save the top rated one to wishlist', 'Show cheaper alternatives']
  };
};

const handleOrderTrackingIntent = async ({ message, lang, user }) => {
  if (!user || !user.id) {
    return {
      intent: 'order_tracking',
      requiresAuth: true,
      reply: lang === 'hi'
        ? 'सुरक्षा कारणों से, आपके व्यक्तिगत ऑर्डर देखने के लिए कृपया पहले साइन इन करें।'
        : 'For your account security, please sign in to view your personal order status and live shipment updates.',
      actions: [
        {
          type: 'OPEN_LOGIN',
          label: lang === 'hi' ? 'ऑर्डर देखने के लिए लॉगिन करें' : 'Sign In to Track Orders'
        }
      ],
      followUps: lang === 'hi'
        ? ['रिटर्न पॉलिसी क्या है?', 'आज की बेस्ट डील्स दिखाओ']
        : ['What is the return policy?', 'Show trending deals']
    };
  }

  const orderIdMatch = message.match(/\b(ORD-[A-Za-z0-9-]+)\b/i);
  const specificId = orderIdMatch ? orderIdMatch[1] : null;
  const orders = await fetchOrdersForUser(user.id, specificId);

  if (orders.length === 0) {
    return {
      intent: 'order_tracking',
      reply: specificId
        ? lang === 'hi'
          ? `आपके खाते में ऑर्डर **#${specificId}** नहीं मिला। आप "मेरे ऑर्डर्स" पेज पर सभी ऑर्डर देख सकते हैं।`
          : `I could not find order **#${specificId}** on your account. You can check all your purchases in My Orders.`
        : lang === 'hi'
        ? 'आपके खाते में अभी कोई ऑर्डर दर्ज नहीं है। जब आप कोई ऑर्डर करेंगे, तो मैं यहीं लाइव स्टेटस दिखाऊंगा।'
        : 'You do not have any orders placed on this account yet. Once you complete checkout, I can track every parcel status right here.',
      orders: [],
      actions: [
        {
          type: 'OPEN_ORDERS',
          label: lang === 'hi' ? 'मेरे ऑर्डर्स खोलें' : 'View My Orders'
        }
      ],
      followUps: lang === 'hi'
        ? ['बेस्ट रेटेड प्रोडक्ट्स दिखाओ', 'आज के डिस्काउंट ऑफर्स दिखाओ']
        : ['Show top-rated products', 'Show today’s biggest discounts']
    };
  }

  const latest = orders[0];
  const statusText = String(latest.orderStatus || 'pending').toUpperCase();
  const amtText = formatINR(latest.totalAmount);
  const reply = lang === 'hi'
    ? `आपके कुल **${orders.length}** ऑर्डर मिले हैं। नवीनतम ऑर्डर **#${latest.id}** (${amtText}) की वर्तमान स्थिति **${statusText}** है।`
    : `I found **${orders.length}** ${orders.length === 1 ? 'order' : 'orders'} on your account. Your latest order **#${latest.id}** (${amtText}) is currently **${statusText}**.`;

  return {
    intent: 'order_tracking',
    reply,
    orders: orders.slice(0, 3).map((o) => ({
      id: o.id,
      orderStatus: o.orderStatus || 'pending',
      paymentStatus: o.paymentStatus || 'pending',
      paymentMethod: o.paymentMethod || 'razorpay',
      totalAmount: Number(o.totalAmount) || 0,
      createdAt: o.createdAt,
      items: Array.isArray(o.items) ? o.items : []
    })),
    actions: [
      {
        type: 'OPEN_ORDERS',
        label: lang === 'hi' ? 'पूरा ट्रैकिंग पेज खोलें' : 'Open Order Tracking'
      }
    ],
    followUps: lang === 'hi'
      ? ['रिटर्न और रिफंड नियम बताएं', 'मेरे कार्ट में क्या है?']
      : ['What is the return policy?', 'Show recommendations for me']
  };
};

const handlePolicyOrPinIntent = async ({ message, lang }) => {
  const lower = message.toLowerCase();
  const pinMatch = message.match(/\b([1-8]\d{5})\b/);

  if (pinMatch) {
    const loc = validatePincodeDelivery(pinMatch[1]);
    if (loc && loc.serviceable) {
      const reply = lang === 'hi'
        ? `PIN कोड **${loc.pincode}** (${loc.region}) पर डिलीवरी **उपलब्ध** है! अनुमानित समय: **${loc.estimatedDeliveryText}**। कैश ऑन डिलीवरी: ${loc.codAvailable ? 'उपलब्ध' : 'केवल प्रीपेड'}।`
        : `Delivery is **available** to PIN **${loc.pincode}** (${loc.region})! ${loc.estimatedDeliveryText}. Cash on Delivery: ${loc.codAvailable ? 'Available' : 'Prepaid only'}.`;
      return {
        intent: 'policy_pincode',
        reply,
        actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'सहायता केंद्र' : 'Support Center' }],
        followUps: lang === 'hi' ? ['रिटर्न पॉलिसी क्या है?', 'बेस्ट डील्स दिखाओ'] : ['What is your return policy?', 'Show trending deals']
      };
    }
    return {
      intent: 'policy_pincode',
      reply: lang === 'hi'
        ? `क्षमा करें, अभी PIN कोड **${pinMatch[1]}** पर सेवा जानकारी सत्यापित नहीं हो सकी। कृपया मान्य 6-अंकीय भारतीय PIN डालें।`
        : `I could not verify serviceability for PIN **${pinMatch[1]}**. Please try a valid 6-digit Indian PIN code.`,
      followUps: ['Check delivery for 425001', 'Show shipping policy']
    };
  }

  if (/\b(return|refund|replace|replacement|exchange|wapas|paise\s+wapas)\b/i.test(lower)) {
    return {
      intent: 'policy_support',
      reply: lang === 'hi'
        ? `VibeBazzar की **${STORE_POLICIES.returns.windowDays}-दिन डोरस्टेप रिटर्न और रिप्लेसमेंट पॉलिसी**: पात्र उत्पाद मूल स्थिति में 7 दिनों के भीतर वापस या बदले जा सकते हैं। पिकअप के बाद बैंक/UPI रिफंड तुरंत शुरू हो जाता है।`
        : `**${STORE_POLICIES.returns.windowDays}-Day Doorstep Returns & Replacement:** ${STORE_POLICIES.returns.summary} ${STORE_POLICIES.returns.refunds}`,
      actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'हेल्प और FAQ देखें' : 'View Support & FAQ' }],
      followUps: lang === 'hi' ? ['डिलीवरी में कितने दिन लगते हैं?', 'पेमेंट कितना सुरक्षित है?'] : ['How long does delivery take?', 'Is Razorpay payment safe?']
    };
  }

  if (/\b(payment|pay|razorpay|upi|cod|cash\s+on\s+delivery|card|bhugtan|emi)\b/i.test(lower)) {
    return {
      intent: 'policy_support',
      reply: lang === 'hi'
        ? `**सुरक्षित भुगतान:** सभी ऑनलाइन कार्ड, UPI और नेटबैंकिंग भुगतान **Razorpay (256-बिट एन्क्रिप्शन, RBI अनुपालित)** द्वारा सुरक्षित हैं। पात्र PIN कोड पर Cash on Delivery भी उपलब्ध है।`
        : `**Payment Security:** All card, NetBanking, and UPI payments run via **${STORE_POLICIES.payments.methods[0]}**. ${STORE_POLICIES.payments.methods[1]}. ${STORE_POLICIES.payments.gst}`,
      actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'पेमेंट सहायता' : 'Payment Support' }],
      followUps: lang === 'hi' ? ['रिटर्न पॉलिसी बताएं', 'ऑर्डर ट्रैक करें'] : ['7-day return policy', 'Track my order']
    };
  }

  return {
    intent: 'policy_support',
    reply: lang === 'hi'
      ? `**शिपिंग व सहायता:** मेट्रो शहरों में **24–48 घंटे** और भारत भर में **3–4 कार्य दिवसों** में डिलीवरी। टोल-फ्री हेल्पलाइन: **${STORE_POLICIES.support.phone}** | ईमेल: **${STORE_POLICIES.support.email}**।`
      : `**Shipping & Support:** Deliveries arrive in **${STORE_POLICIES.shipping.metroHours}** and **${STORE_POLICIES.shipping.panIndiaDays}**. Helpline: **${STORE_POLICIES.support.phone}** | Email: **${STORE_POLICIES.support.email}**.`,
    actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'कस्टमर केयर खोलें' : 'Open Customer Care' }],
    followUps: lang === 'hi' ? ['रिटर्न और रिफंड पॉलिसी', 'PIN 425001 चेक करें'] : ['Return & refund policy', 'Check delivery for 411001']
  };
};

const handlePersonalizedIntent = async ({ lang, clientContext, user }) => {
  const recentIds = Array.isArray(clientContext.recentlyViewed) ? clientContext.recentlyViewed.map((p) => p.id).filter(Boolean) : [];
  const wishIds = Array.isArray(clientContext.wishlist) ? clientContext.wishlist.map((p) => p.id).filter(Boolean) : [];
  const cartIds = Array.isArray(clientContext.cart) ? clientContext.cart.map((p) => p.id).filter(Boolean) : [];

  const prefCats = new Set();
  const prefBrands = new Set();
  for (const src of [...(clientContext.recentlyViewed || []), ...(clientContext.wishlist || []), ...(clientContext.cart || [])]) {
    if (src?.category) prefCats.add(String(src.category).toLowerCase());
    if (src?.brand) prefBrands.add(String(src.brand).toLowerCase());
  }

  let orderItemsCount = 0;
  if (user?.id) {
    const orders = await fetchOrdersForUser(user.id);
    for (const o of orders) {
      for (const it of o.items || []) orderItemsCount += 1;
    }
  }

  let candidates = [];
  if (prefCats.size > 0) {
    const firstCat = [...prefCats][0];
    candidates = await searchCatalogProducts({ category: firstCat, sort: 'rating', availability: 'in_stock', limit: 8 });
  }
  if (candidates.length < 4) {
    const topRated = await searchCatalogProducts({ sort: 'rating', availability: 'in_stock', limit: 8 });
    for (const p of topRated) {
      if (!candidates.some((c) => c.id === p.id)) candidates.push(p);
    }
  }

  const seenSet = new Set([...cartIds]);
  const ranked = candidates
    .filter((p) => !seenSet.has(p.id))
    .map((p) => {
      let score = (p.rating || 4) * 10 + (p.discountPercent || 0) * 0.4;
      if (prefCats.has(String(p.category || '').toLowerCase())) score += 25;
      if (prefBrands.has(String(p.brand || '').toLowerCase())) score += 20;
      if (recentIds.includes(p.id) || wishIds.includes(p.id)) score -= 5;
      return { ...p, _personalScore: score };
    })
    .sort((a, b) => b._personalScore - a._personalScore)
    .slice(0, 4)
    .map(sanitizeProductCard);

  const signalSummary =
    prefCats.size > 0
      ? lang === 'hi'
        ? `आपकी हालिया पसंद (${[...prefCats].slice(0, 2).join(', ')}) के आधार पर शीर्ष रेटेड सुझाव:`
        : `Personalized picks tailored to your activity in ${[...prefCats].slice(0, 2).join(', ')}:`
      : orderItemsCount > 0
      ? lang === 'hi'
        ? 'आपके पिछले ऑर्डर्स और लोकप्रिय कैटलॉग के आधार पर सुझाव:'
        : 'Top-rated VibeBazzar picks curated from your shopping activity:'
      : lang === 'hi'
      ? 'हमारे स्टोर के सबसे अधिक रेटिंग और छूट वाले लोकप्रिय उत्पाद:'
      : 'Top-rated & high-discount picks trending across VibeBazzar right now:';

  return {
    intent: 'personalized',
    reply: signalSummary,
    products: ranked,
    followUps: lang === 'hi'
      ? ['इनमें से शीर्ष 2 की तुलना करें', 'पहले वाले को कार्ट में जोड़ें', 'सस्ते विकल्प दिखाएं']
      : ['Compare top 2 of these', 'Add the first one to cart', 'Show budget options under ₹1,500']
  };
};

const handleCartOrWishlistIntent = async ({ message, lang, contextProducts, clientContext }) => {
  const lower = message.toLowerCase();
  const isWishlist = /\b(wishlist|wish\s+list|favorite|favourite|pasandida|save\s+for\s+later|save\s+to\s+wishlist)\b/i.test(lower);
  const isRemove = /\b(remove|delete|drop|hatao|nikalo|clear)\b/i.test(lower);
  const isViewOnly = /\b(show|view|open|what\s+is\s+in|check|mere|kya\s+hai|kitne)\b/i.test(lower) && !/\b(add|daalo|jodo|remove|hatao|save)\b/i.test(lower);

  const cartItems = Array.isArray(clientContext.cart) ? clientContext.cart : [];
  const wishlistItems = Array.isArray(clientContext.wishlist) ? clientContext.wishlist : [];

  if (isViewOnly && isWishlist) {
    const count = wishlistItems.length;
    return {
      intent: 'wishlist_view',
      reply: count === 0
        ? (lang === 'hi' ? 'आपकी विशलिस्ट अभी खाली है। किसी भी प्रोडक्ट पर "विशलिस्ट में सेव करें" चुनें।' : 'Your wishlist is currently empty. Ask me for recommendations or tap the heart icon on any product card to save it.')
        : (lang === 'hi' ? `आपकी विशलिस्ट में **${count}** प्रोडक्ट्स सेव हैं।` : `You have **${count}** saved ${count === 1 ? 'item' : 'items'} in your wishlist.`),
      products: wishlistItems.slice(0, 4).map(sanitizeProductCard),
      actions: [{ type: 'OPEN_WISHLIST', label: lang === 'hi' ? 'विशलिस्ट खोलें' : 'Open Wishlist Page' }]
    };
  }

  if (isViewOnly && !isWishlist) {
    const qtyTotal = cartItems.reduce((s, c) => s + Number(c.quantity || 1), 0);
    const valTotal = cartItems.reduce((s, c) => s + Number(c.price || 0) * Number(c.quantity || 1), 0);
    return {
      intent: 'cart_view',
      reply: qtyTotal === 0
        ? (lang === 'hi' ? 'आपका शॉपिंग कार्ट अभी खाली है। कुछ शानदार प्रोडक्ट्स खोजें?' : 'Your shopping cart is currently empty. Tell me what you are looking for and I can help add items.')
        : (lang === 'hi' ? `आपके कार्ट में **${qtyTotal}** आइटम हैं (कुल मूल्य: **${formatINR(valTotal)}**)।` : `You currently have **${qtyTotal}** ${qtyTotal === 1 ? 'item' : 'items'} in your cart totaling **${formatINR(valTotal)}**.`),
      products: cartItems.slice(0, 4).map(sanitizeProductCard),
      actions: [{ type: 'OPEN_CART', label: lang === 'hi' ? 'कार्ट ड्रॉअर खोलें' : 'Open Shopping Cart' }]
    };
  }

  if (!isWishlist && isRemove && /\b(clear\s+cart|empty\s+cart|all\s+from\s+cart|sab\s+hatao)\b/i.test(lower)) {
    if (cartItems.length === 0) {
      return {
        intent: 'cart_confirm',
        reply: lang === 'hi' ? 'आपका कार्ट पहले से ही खाली है।' : 'Your shopping cart is already empty.'
      };
    }
    return {
      intent: 'cart_confirm',
      reply: lang === 'hi'
        ? `क्या आप वाकई कार्ट से सभी **${cartItems.length}** प्रोडक्ट्स हटाना चाहते हैं? कृपया पुष्टि करें:`
        : `Please confirm if you want me to clear all **${cartItems.length}** items from your shopping cart:`,
      pendingAction: {
        type: 'CART_CLEAR',
        label: lang === 'hi' ? 'सभी आइटम हटाएं' : 'Confirm Clear Cart'
      }
    };
  }

  // Locate target product (for cart remove -> prefer current cart items; else catalog/context)
  let target = null;
  if (isRemove && !isWishlist) {
    target = resolveOrdinalProduct(lower, cartItems, cartItems);
    if (!target) {
      const parsed = parseShoppingQuery(message, {});
      if (parsed.rawTokens.length > 0) {
        target = cartItems.find((c) =>
          parsed.rawTokens.some((tok) => `${c.title || ''} ${c.brand || ''} ${c.category || ''}`.toLowerCase().includes(tok))
        ) || null;
      } else if (cartItems.length === 1) {
        target = cartItems[0];
      }
    }
  } else if (isRemove && isWishlist) {
    target = resolveOrdinalProduct(lower, wishlistItems, wishlistItems);
    if (!target) {
      const parsed = parseShoppingQuery(message, {});
      target = wishlistItems.find((w) =>
        parsed.rawTokens.some((tok) => `${w.title || ''} ${w.brand || ''}`.toLowerCase().includes(tok))
      ) || wishlistItems[0] || null;
    }
  } else {
    target = resolveOrdinalProduct(lower, contextProducts, cartItems);
    if (!target) {
      const parsed = parseShoppingQuery(message, {});
      if (parsed.rawTokens.length > 0 || parsed.brand || parsed.category !== 'all') {
        const found = await runSmartCatalogSearch(parsed, 1);
        target = found[0] || null;
      } else if (contextProducts.length > 0) {
        target = contextProducts[0];
      }
    }
  }

  if (!target) {
    return {
      intent: isWishlist ? 'wishlist_confirm' : 'cart_confirm',
      reply: lang === 'hi'
        ? 'कृपया बताएं कि किस प्रोडक्ट पर यह क्रिया करनी है — उदाहरण: "Apple watch कार्ट में जोड़ें" या पहले प्रोडक्ट खोजें।'
        : 'Please specify which product you want me to act on (for example: "Add Sony headphones to cart" or "Save the first product to wishlist").'
    };
  }

  const card = sanitizeProductCard(target);
  const actionType = isWishlist
    ? (isRemove ? 'WISHLIST_REMOVE' : 'WISHLIST_ADD')
    : (isRemove ? 'CART_REMOVE' : 'CART_ADD');

  const actionSummary =
    actionType === 'CART_ADD'
      ? lang === 'hi'
        ? `क्या मैं **${card.title}** (${formatINR(card.price)}) को आपके शॉपिंग कार्ट में जोड़ दूं? कृपया नीचे पुष्टि करें:`
        : `Ready to add **${card.title}** (${formatINR(card.price)}) to your cart. Please confirm below:`
      : actionType === 'CART_REMOVE'
      ? lang === 'hi'
        ? `क्या मैं **${card.title}** को आपके शॉपिंग कार्ट से हटा दूं? कृपया पुष्टि करें:`
        : `Ready to remove **${card.title}** from your cart. Please confirm below:`
      : actionType === 'WISHLIST_ADD'
      ? lang === 'hi'
        ? `क्या मैं **${card.title}** (${formatINR(card.price)}) को आपकी विशलिस्ट में सेव कर दूं?`
        : `Save **${card.title}** (${formatINR(card.price)}) to your VibeBazzar wishlist?`
      : lang === 'hi'
      ? `क्या मैं **${card.title}** को आपकी विशलिस्ट से हटा दूं?`
      : `Remove **${card.title}** from your wishlist?`;

  return {
    intent: isWishlist ? 'wishlist_confirm' : 'cart_confirm',
    reply: actionSummary,
    products: [card],
    pendingAction: {
      type: actionType,
      product: card,
      quantity: 1
    }
  };
};

/**
 * Optional Gemini / OpenAI generative phrasing strictly grounded in retrieved facts.
 */
const enhanceReplyWithLlm = async ({ message, lang, groundedPayload, history = [] }) => {
  const providerInfo = getExternalAiProviderStatus();
  if (!providerInfo.configured) return null;

  const compactProducts = (groundedPayload.products || []).map((p) => ({
    id: p.id,
    title: p.title,
    brand: p.brand,
    category: p.category,
    price: p.price,
    discountPercent: p.discountPercent,
    rating: p.rating,
    stock: p.stock
  }));

  const compactOrders = (groundedPayload.orders || []).map((o) => ({
    id: o.id,
    status: o.orderStatus,
    paymentStatus: o.paymentStatus,
    totalAmount: o.totalAmount
  }));

  const systemPrompt = [
    'You are VibeAI, the concise shopping concierge for VibeBazzar.',
    `Reply strictly in ${lang === 'hi' ? 'Hindi (Devanagari)' : 'English'}.`,
    'CRITICAL FACTUALITY RULE: Never invent products, prices, discounts, stock counts, or orders.',
    'Reference ONLY the retrieved JSON facts below. Keep your answer crisp (1-3 short sentences), as interactive cards render right below your message.'
  ].join(' ');

  const factsBlock = JSON.stringify({
    intent: groundedPayload.intent,
    baseReply: groundedPayload.reply,
    products: compactProducts,
    orders: compactOrders,
    requiresAuth: Boolean(groundedPayload.requiresAuth)
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);

  try {
    if (providerInfo.provider === 'gemini') {
      const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY).trim();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(providerInfo.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\nRecent context: ${JSON.stringify(history.slice(-3))}\nUser message: ${message}\nVerified Store Facts: ${factsBlock}` }]
            }
          ],
          generationConfig: { maxOutputTokens: 200, temperature: 0.3 }
        })
      });
      if (!res.ok) return null;
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text || null;
    }

    if (providerInfo.provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY.trim();
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: providerInfo.model,
          max_tokens: 200,
          temperature: 0.3,
          messages: [
            { role: 'system', content: systemPrompt },
            ...history.slice(-4).map((h) => ({
              role: h.role === 'assistant' ? 'assistant' : 'user',
              content: String(h.text || '').slice(0, 300)
            })),
            { role: 'user', content: `${message}\n\nVerified Store Facts: ${factsBlock}` }
          ]
        })
      });
      if (!res.ok) return null;
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      return text || null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
  return null;
};

/**
 * Main AI Shopping Assistant chat orchestration entry point.
 */
export const processAssistantChat = async ({
  message,
  language = 'auto',
  history = [],
  context = {},
  clientContext = {},
  user = null
}) => {
  const cleanMsg = String(message || '').trim().slice(0, 500);
  const lang = detectLanguage(cleanMsg, language);
  const lower = cleanMsg.toLowerCase();

  // Hydrate previously discussed products from DB/catalog for follow-up context awareness
  const prevIds = Array.isArray(context?.lastProductIds) ? context.lastProductIds : [];
  const contextProducts = await fetchProductsByIds(prevIds);
  const cartList = Array.isArray(clientContext?.cart) ? clientContext.cart : [];

  let result;

  // 1. Check pending confirmation follow-ups ("yes", "confirm", "haan", "no", "cancel")
  if (context?.pendingAction && /\b(yes|confirm|sure|ok|okay|do\s+it|proceed|haan|han|kar\s+do|theek)\b/i.test(lower) && cleanMsg.split(/\s+/).length <= 5) {
    result = {
      intent: 'confirm_executed',
      reply: lang === 'hi'
        ? 'बहुत बढ़िया! मैंने आपकी पुष्टि के अनुसार कार्यवाही कर दी है।'
        : 'Confirmed! Applying your requested update now.',
      executePendingAction: context.pendingAction,
      clearPendingAction: true,
      followUps: lang === 'hi' ? ['मेरा कार्ट देखें', 'और प्रोडक्ट्स खोजें'] : ['View my cart', 'Show trending deals']
    };
  } else if (context?.pendingAction && /\b(no|cancel|nope|stop|nahi|mat\s+karo|rehne)\b/i.test(lower) && cleanMsg.split(/\s+/).length <= 5) {
    result = {
      intent: 'confirm_cancelled',
      reply: lang === 'hi'
        ? 'ठीक है, मैंने इसे रद्द कर दिया है। बताइए मैं और क्या मदद करूं?'
        : 'Got it, I cancelled that action. What else can I help you find?',
      clearPendingAction: true,
      followUps: lang === 'hi' ? ['बेस्ट डील्स दिखाओ', 'मेरा ऑर्डर ट्रैक करें'] : ['Show today’s deals', 'Recommend products for me']
    };
  } else if (/^(hi|hello|hey|namaste|hlo|good\s+(morning|afternoon|evening))\b[!.\s]*$/i.test(cleanMsg)) {
    result = {
      intent: 'greeting',
      reply: lang === 'hi'
        ? `नमस्ते${user?.username ? ` ${user.username}` : ''}! मैं VibeAI हूं — आपका स्मार्ट शॉपिंग असिस्टेंट। आप मुझसे प्रोडक्ट खोजने, तुलना करने, ऑर्डर ट्रैक करने, या कार्ट/विशलिस्ट मैनेज करने के लिए कह सकते हैं।`
        : `Hello${user?.username ? ` ${user.username}` : ''}! I am VibeAI, your VibeBazzar Shopping Assistant. Ask me to find products by budget, compare brands, track your orders, check PIN delivery, or manage your cart and wishlist.`,
      followUps: lang === 'hi'
        ? ['₹2,000 के अंदर बेस्ट हेडफोन दिखाओ', 'Puma vs Adidas compare करो', 'मेरा ऑर्डर कहाँ है?', 'रिटर्न पॉलिसी बताओ']
        : ['Best headphones under ₹2,000', 'Compare Puma vs Adidas', 'Track my latest order', 'What is your return policy?']
    };
  } else if (
    /\b(track\s+(?:my\s+)?order|where\s+is\s+(?:my\s+)?order|my\s+orders?|order\s+status|shipment|parcel|ORD-[A-Za-z0-9-]+|mera\s+order|order\s+kaha|order\s+track)\b/i.test(lower)
  ) {
    result = await handleOrderTrackingIntent({ message: cleanMsg, lang, user });
  } else if (
    /\b(cart|bag|wishlist|wish\s+list)\b/i.test(lower) ||
    /\b(add\s+.+\s+(?:to|in)|save\s+.+\s+to|remove\s+.+\s+from|car[dt]\s+mein|jodo|daalo|hatao)\b/i.test(lower)
  ) {
    result = await handleCartOrWishlistIntent({
      message: cleanMsg,
      lang,
      contextProducts,
      clientContext: { ...clientContext, cart: cartList }
    });
  } else if (/\b(compare|comparison|vs\.?|versus|difference\s+between|tulna)\b/i.test(lower)) {
    result = await handleComparisonIntent({
      message: cleanMsg,
      lang,
      contextProducts,
      clientContext
    });
  } else if (
    /\b([1-8]\d{5})\b/.test(cleanMsg) ||
    /\b(return\s+policy|refund\s+policy|replacement|exchange\s+policy|shipping\s+policy|delivery\s+time|how\s+long\s+does\s+delivery|razorpay|payment\s+safe|cash\s+on\s+delivery|customer\s+care|helpline|support\s+number|wapas|paise\s+wapas|bhugtan)\b/i.test(lower)
  ) {
    result = await handlePolicyOrPinIntent({ message: cleanMsg, lang });
  } else if (
    /\b(recommend\s+for\s+me|personalized|for\s+me|based\s+on\s+my|my\s+taste|sujhav|mere\s+liye\s+recommend)\b/i.test(lower)
  ) {
    result = await handlePersonalizedIntent({ lang, clientContext, user });
  } else {
    // 1. Smart Natural Language Product Discovery
    const parsed = parseShoppingQuery(cleanMsg, context);
    const items = await runSmartCatalogSearch(parsed, 4);
    const cards = items.map(sanitizeProductCard);

    if (cards.length === 0) {
      const fallbackTop = await searchCatalogProducts({ sort: 'discount', availability: 'in_stock', limit: 3 });
      result = {
        intent: 'discovery_empty',
        reply: lang === 'hi'
          ? `मुझे "${cleanMsg}" के लिए सटीक मैच नहीं मिला। हालांकि हमारे पास अभी ये लोकप्रिय डील्स उपलब्ध हैं:`
          : `I could not find an exact catalog match for "${cleanMsg}", so I have pulled top live deals you might like instead:`,
        products: fallbackTop.map(sanitizeProductCard),
        followUps: lang === 'hi'
          ? ['सभी इलेक्ट्रॉनिक्स दिखाओ', '₹1,500 के अंदर प्रोडक्ट्स', 'बेस्ट डील्स दिखाओ']
          : ['Show Electronics', 'Show Footwear under ₹2,000', 'Show Beauty & Skincare']
      };
    } else {
      const priceNote = parsed.maxPrice
        ? lang === 'hi' ? ` ${formatINR(parsed.maxPrice)} के अंदर` : ` under ${formatINR(parsed.maxPrice)}`
        : '';
      const catNote = parsed.category !== 'all' ? ` in ${parsed.category.replace(/-/g, ' ')}` : '';
      const reply = lang === 'hi'
        ? `मुझे VibeBazzar डेटाबेस में${priceNote} **${cards.length}** बेहतरीन विकल्प मिले हैं:`
        : `I found **${cards.length}** matching ${cards.length === 1 ? 'product' : 'products'}${catNote}${priceNote} from the live catalog:`;

      result = {
        intent: 'discovery',
        reply,
        products: cards,
        searchMeta: {
          q: parsed.q,
          category: parsed.category,
          brand: parsed.brand,
          maxPrice: parsed.maxPrice,
          minPrice: parsed.minPrice,
          maxObservedPrice: cards.length ? Math.max(...cards.map((c) => c.price)) : null
        },
        actions: cards.length > 0 && (parsed.q || parsed.category !== 'all')
          ? [{
              type: parsed.category !== 'all' && !parsed.q ? 'OPEN_CATEGORY' : 'OPEN_SEARCH',
              value: parsed.category !== 'all' && !parsed.q ? parsed.category : (parsed.q || cleanMsg),
              label: lang === 'hi' ? 'सभी परिणाम देखें' : 'Browse Full Catalog Results'
            }]
          : undefined,
        followUps: lang === 'hi'
          ? ['शीर्ष 2 की तुलना करें', 'पहले वाले को कार्ट में जोड़ें', 'इससे सस्ता दिखाएं']
          : ['Compare top 2 of these', 'Add the first one to cart', 'Show cheaper options']
      };
    }
  }

  // Optional external LLM phrasing enhancement (falls back seamlessly if unconfigured)
  if (!result.requiresAuth && result.intent !== 'confirm_executed' && result.intent !== 'confirm_cancelled') {
    const llmText = await enhanceReplyWithLlm({
      message: cleanMsg,
      lang,
      groundedPayload: result,
      history
    });
    if (llmText) {
      result.reply = llmText;
    }
  }

  const nextProducts = result.products || [];
  const providerStatus = getExternalAiProviderStatus();

  return {
    ...result,
    language: lang,
    aiMode: providerStatus.provider,
    contextUpdate: {
      lastProductIds: nextProducts.length > 0 ? nextProducts.map((p) => p.id) : prevIds,
      lastCategory: result.searchMeta?.category || context?.lastCategory || 'all',
      lastBrand: result.searchMeta?.brand || context?.lastBrand || '',
      lastQuery: result.searchMeta?.q ?? context?.lastQuery ?? '',
      lastMaxObservedPrice: result.searchMeta?.maxObservedPrice || context?.lastMaxObservedPrice || null,
      pendingAction: result.clearPendingAction
        ? null
        : result.pendingAction !== undefined
        ? result.pendingAction
        : context?.pendingAction || null
    }
  };
};
