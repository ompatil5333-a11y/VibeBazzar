import { pool } from '../config/db.js';
import {
  applyCatalogFiltersAndSort,
  ensureCatalogReady,
  expandCategorySlugs,
  formatProductRow,
  getMemoryProducts,
  isDbConnectionError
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
  'bhi', 'hai', 'hain', 'tha', 'ho', 'hoga', 'rakh', 'rakho', 'hatao', 'daalo', 'dalo', 'haan', 'han', 'nahi',
  'khareedna', 'lena', 'chahie',
  // Devanagari stopwords
  'के', 'का', 'की', 'को', 'में', 'से', 'तक', 'पर', 'और', 'या', 'है', 'हैं', 'हूँ', 'था', 'अंदर', 'कम',
  'सस्ते', 'सस्ता', 'सस्ती', 'बेस्ट', 'अच्छा', 'अच्छे', 'बढ़िया', 'दिखाओ', 'दिखाइए', 'बताओ', 'बताइए',
  'चाहिए', 'खोजें', 'मुझे', 'मेरा', 'मेरी', 'मेरे', 'कोई', 'वाला', 'वाले', 'वाली', 'पहला', 'दूसरा'
]);

const HINGLISH_SYNONYMS = {
  joota: 'shoes',
  joote: 'shoes',
  jootey: 'shoes',
  'जूता': 'shoes',
  'जूते': 'shoes',
  chappal: 'sandals',
  sandal: 'sandals',
  'चप्पल': 'sandals',
  kapde: 'fashion',
  kapda: 'shirt',
  kameez: 'shirt',
  'कपड़े': 'shirt',
  'शर्ट': 'shirt',
  kurta: 'kurta',
  kurti: 'kurti',
  'कुर्ती': 'kurti',
  'साड़ी': 'saree',
  ghadi: 'watch',
  ghadiyan: 'watch',
  'घड़ी': 'watch',
  kitaab: 'book',
  kitab: 'book',
  kitabein: 'book',
  'किताब': 'book',
  'किताबें': 'book',
  khilauna: 'toy',
  khilaune: 'toy',
  'खिलौना': 'toy',
  'खिलौने': 'toy',
  mobail: 'mobile',
  mobile: 'electronics',
  'मोबाइल': 'phone',
  'फ़ोन': 'phone',
  'फोन': 'phone',
  'स्मार्टफोन': 'phone',
  phone: 'phone',
  smartphone: 'electronics',
  earphone: 'headphones',
  earphones: 'headphones',
  earbuds: 'buds',
  headset: 'headphones',
  'हेडफोन': 'headphones',
  'ईयरफोन': 'headphones',
  'ईयरबड्स': 'buds',
  'स्पीकर': 'speaker',
  'लैपटॉप': 'laptop',
  bartan: 'cookware',
  rasoi: 'kitchen',
  'बर्तन': 'cookware',
  thaila: 'bag',
  basta: 'backpack',
  'बैग': 'bag',
  chashma: 'sunglasses',
  'चश्मा': 'sunglasses'
};

const CATEGORY_HINTS = [
  { slug: 'electronics', terms: ['electronic', 'electronics', 'headphone', 'headphones', 'speaker', 'mouse', 'keyboard', 'laptop', 'monitor', 'webcam', 'router', 'charger', 'powerbank', 'smartwatch', 'earbuds', 'trimmer', 'camera', 'printer', 'ssd', 'tablet', 'mobile', 'phone', 'smartphone'] },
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

const HINGLISH_CUES = new Set([
  'kya', 'haal', 'hai', 'kaise', 'ho', 'mujhe', 'mere', 'meri', 'mera', 'aap', 'tum', 'dikhao', 'dikhaiye',
  'batao', 'bataiye', 'chahiye', 'chahie', 'kaunsa', 'kaunsi', 'kaunse', 'sasta', 'saste', 'sasti', 'mehenga',
  'keemat', 'daam', 'kaha', 'kahan', 'kahaan', 'wapas', 'bhugtan', 'madad', 'namaste', 'shukriya',
  'dhanyavaad', 'tulna', 'haan', 'han', 'nahi', 'karo', 'karen', 'kab', 'andar', 'joota', 'joote', 'jootey',
  'ghadi', 'kapde', 'kitaab', 'kitab', 'khilauna', 'sab', 'badhiya', 'theek', 'accha', 'acha', 'yaar', 'bhai',
  'samjha', 'samajh', 'mazak', 'chutkula', 'aaj', 'kuch', 'sakoge', 'sakte', 'rahe', 'raha', 'rahi', 'kar',
  'hoon', 'hu', 'koi', 'baat', 'bata', 'sunao', 'khareedna', 'isse', 'aur'
]);

const KNOWN_BRANDS_LOWER = (() => {
  const brands = new Set();
  for (const p of getMemoryProducts()) {
    if (p.brand) brands.add(p.brand.toLowerCase());
  }
  return Array.from(brands).sort((a, b) => b.length - a.length);
})();

const CONVERSATION_BANK = {
  greeting: {
    en: [
      (name) => `Hey${name ? ` ${name}` : ''}! Welcome to VibeBazzar. 😊 How can I help you today?`,
      (name) => `Hi${name ? ` ${name}` : ''}! 👋 Good to see you. What's on your mind today — general questions or shopping?`,
      (name) => `Hello${name ? ` ${name}` : ''}! Ready whenever you are — ask me anything or tell me what you're looking for!`
    ],
    hinglish: [
      (name) => `Hey${name ? ` ${name}` : ''}! VibeBazzar par aapka swagat hai. 😊 Aaj main aapki kya help kar sakta hoon?`,
      (name) => `Namaste${name ? ` ${name}` : ''}! 👋 Boliye, aaj kya plan hai — koi sawaal poochna hai ya shopping dekhni hai?`
    ],
    hi: [
      (name) => `नमस्ते${name ? ` ${name}` : ''}! VibeBazzar में आपका स्वागत है। 😊 बताइए आज मैं आपकी क्या मदद कर सकता हूँ?`,
      (name) => `हैलो${name ? ` ${name}` : ''}! 👋 आप मुझसे कोई भी सामान्य सवाल पूछ सकते हैं या शॉपिंग में मदद ले सकते हैं।`
    ]
  },
  wellbeing: {
    en: [
      "I'm doing great! Thanks for asking. 😊 How are you doing today?",
      "Doing awesome and energized! How's your day going so far?",
      "Running smoothly on zero coffee! 😄 How about you?"
    ],
    hinglish: [
      'Sab badhiya! 😊 Aap batao, main aaj aapki kya help kar sakta hoon?',
      'Ekdam mast! 😄 Aap kaise ho aur aaj din kaisa chal raha hai?'
    ],
    hi: [
      'मैं बिल्कुल बढ़िया हूँ! 😊 पूछने के लिए शुक्रिया। आप कैसे हैं और आज मैं आपकी क्या मदद कर सकता हूँ?',
      'सब एकदम शानदार चल रहा है! 😄 आप बताइए, आज क्या चल रहा है?'
    ]
  },
  doing: {
    en: [
      "Just hanging out here at VibeBazzar — ready to chat, answer your questions, or help hunt down great deals whenever you want! What's up?",
      "Keeping the virtual shelves organized and chatting with cool people like you! Need help with something today?"
    ],
    hinglish: [
      'Bas yahaan VibeBazzar par baitha aapka wait kar raha tha! 😄 Batao, koi sawaal hai ya kuch shopping dekhni hai?',
      'Aapki help karne ke liye taiyaar hoon! Chahe koi general sawaal ho ya best deal dhoondhni ho, pooch sakte ho.'
    ],
    hi: [
      'यहाँ VibeBazzar पर आपकी मदद के लिए तैयार हूँ! 😄 बताइए, आज कोई सवाल पूछना है या कुछ खरीदना है?',
      'बस आपकी बातचीत और सवालों का इंतज़ार कर रहा हूँ! बताइए आज क्या मदद करूँ?'
    ]
  },
  gratitude: {
    en: [
      "You're very welcome! 😊 Let me know anytime you need anything else.",
      "Anytime! Glad I could help out. Have a great rest of your day!",
      "My pleasure! Feel free to ping me whenever you want to chat or shop."
    ],
    hinglish: [
      'Are koi baat nahi! 😊 Jab bhi zaroorat ho bas pooch lena.',
      'Most welcome! 🙌 Aur kuch help chahiye ho toh bataiye ga.'
    ],
    hi: [
      'आपका बहुत स्वागत है! 😊 जब भी कोई मदद चाहिए हो, बेझिझक पूछिए।',
      'कोई बात नहीं! 🙌 मदद करके खुशी हुई।'
    ]
  },
  confused: {
    en: [
      "No worries at all — decision fatigue is very real! Tell me roughly what's on your mind (maybe who you're shopping for, a budget, or even an everyday dilemma), and we'll narrow it down together step by step.",
      "Happens to everyone! Take your time — give me a small clue like what category or topic you're stuck on, and I'll make it super easy."
    ],
    hinglish: [
      'Koi tension nahi! 😊 Thoda batao aap kis cheez ko lekar confused ho — gift lena hai, budget set karna hai, ya koi general sawaal hai? Step-by-step solve karte hain!',
      'Bilkul chinta mat karo! Bas apni requirement ya budget ka ek idea do, main options simple kar doonga.'
    ],
    hi: [
      'बिल्कुल चिंता मत कीजिए! 😊 बस थोड़ा बताइए कि आप किस चीज़ को लेकर असमंजस में हैं — बजट, गिफ्ट, या कोई सामान्य सवाल? हम एक-एक करके इसे आसान बनाते हैं।',
      'कोई बात नहीं! आप अपनी ज़रूरत या सवाल खुलकर बताइए, मैं आसान विकल्प सुझाऊँगा।'
    ]
  },
  farewell: {
    en: [
      'See you later! Take care and have a wonderful day ahead! 😊',
      'Bye for now! Drop by anytime you want to chat or explore VibeBazzar.'
    ],
    hinglish: [
      'Bye! Apna khayal rakhna, phir milte hain! 😊',
      'Chalte hain phir! Jab bhi zaroorat ho wapas aa jaana! 👋'
    ],
    hi: [
      'अलविदा! अपना ख्याल रखिएगा, फिर मिलेंगे! 😊',
      'ठीक है, जब भी मदद चाहिए हो वापस आ जाइएगा! 👋'
    ]
  },
  jokes: {
    en: [
      'Why did the smartphone need glasses? Because it lost all its contacts! 😄 Want another one?',
      "I told my shopping cart we need to spend less time together... now it says it's carrying too much baggage! 😅",
      "Why do programmers prefer dark mode? Because light attracts bugs! 🐛"
    ],
    hinglish: [
      'Ek phone ne dusre phone se kaha: "Yaar tu itna slim kaise hai?" Dusra bola: "Roz data diet par rehta hoon bhai!" 😄',
      'Doctor: "Aapko neend kyun nahi aati?" Patient: "Raat ko \'Add to Cart\' karke subtotal dekh leta hoon!" 😅',
      'Teacher: "Sabse fast cheez kya hai?" Student: "Salary aane ke baad Online Sale ka notification!" 😂'
    ],
    hi: [
      'टीचर: "दुनिया की सबसे तेज़ चीज़ क्या है?" छात्र: "ऑनलाइन सेल का नोटिफिकेशन और बजट का उड़ जाना!" 😂',
      'स्मार्टफोन ने चश्मा क्यों पहना? क्योंकि उसके सारे कॉन्टैक्ट्स खो गए थे! 😄',
      'ग्राहक: "ये जूते कितने चलेंगे?" दुकानदार: "जब तक आप पैदल चलेंगे!" 😅'
    ]
  },
  facts: {
    en: [
      "Fun fact: Honey never spoils — archaeologists have tasted 3,000-year-old honey from ancient Egyptian tombs that was still completely edible! 🍯",
      'Interesting trivia: The very first item ever sold online (back in 1994) was a Sting CD for \$12.48 plus shipping. Today billions of items move daily!',
      "Quick science gem: Octopuses have three hearts — two pump blood to the gills, and one pumps it to the rest of the body. 🐙"
    ],
    hinglish: [
      'Interesting fact: Shahad (honey) kabhi kharab nahi hota! 3,000 saal purana shahad bhi bilkul sahi paya gaya hai. 🍯',
      'Kya aapko pata hai? Duniya ka pehla online product 1994 mein becha gaya ek music CD tha! Aaj poori duniya digital shopping karti hai.',
      'Amazing science fact: Ek octopus ke paas 3 dil (hearts) aur neela khoon hota hai! 🐙'
    ],
    hi: [
      'रोचक तथ्य: शुद्ध शहद कभी खराब नहीं होता — हजारों साल पुराना शहद भी खाने योग्य पाया गया है! 🍯',
      'दिलचस्प बात: इंटरनेट पर बिकने वाला पहला सामान 1994 में एक म्यूज़िक सीडी थी!',
      'विज्ञान का मज़ेदार तथ्य: ऑक्टोपस के तीन दिल होते हैं और उसका खून नीले रंग का होता है! 🐙'
    ]
  }
};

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
    model: 'vibebazzar-conversational-rag-v2'
  };
};

/**
 * Smart 3-way language detection: 'en' | 'hinglish' | 'hi' (Devanagari).
 */
export const detectConversationStyle = (text = '', preferred = 'auto') => {
  if (preferred === 'hi' || preferred === 'en') return preferred;
  const clean = String(text || '');
  if (/[\u0900-\u097F]/.test(clean)) return 'hi';

  const tokens = clean.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  let hits = 0;
  for (const t of tokens) {
    if (HINGLISH_CUES.has(t)) hits += 1;
  }
  return hits >= 1 ? 'hinglish' : 'en';
};

/**
 * Backward-compatible helper used across modules ('hi' | 'en' | 'hinglish').
 */
export const detectLanguage = (text = '', preferred = 'auto') => {
  return detectConversationStyle(text, preferred);
};

const pickVariant = (poolArr, seed = 0) => {
  if (!Array.isArray(poolArr) || poolArr.length === 0) return '';
  const idx = Math.abs(Math.floor(seed)) % poolArr.length;
  return poolArr[idx];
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
 * Safely evaluates simple math & percentage queries without eval/Function.
 */
const tryEvaluateMath = (rawMessage = '') => {
  const lower = String(rawMessage || '').trim().toLowerCase();

  // Percentage calculation: "20% of 1500" or "25% discount on 2000"
  const pctMatch = lower.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of|on|discount\s+on|off\s+on)\s*₹?\s*(\d[\d,.]*)/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2].replace(/,/g, ''));
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const val = Number(((pct / 100) * base).toFixed(2));
      const isDiscount = /discount|off/.test(lower);
      return { pct, base, val, finalAfterDiscount: Number((base - val).toFixed(2)), isDiscount };
    }
  }

  // Basic arithmetic expression strictly matching digits & + - * / ( ) .
  const stripped = lower
    .replace(/^(?:what\s+is|calculate|calc|solve|how\s+much\s+is|kitna\s+hota\s+hai|batao)\s+/i, '')
    .replace(/[?=]/g, '')
    .replace(/₹/g, '')
    .trim();

  if (!/^[\d\s+\-*/().]+$/.test(stripped) || !/[+\-*/]/.test(stripped)) {
    return null;
  }

  const tokens = stripped.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens || tokens.length < 3 || tokens.length > 35) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '/' && right === 0) throw new Error('div0');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }
  function parseFactor() {
    const t = peek();
    if (t === '(') {
      consume();
      const val = parseExpr();
      if (consume() !== ')') throw new Error('paren');
      return val;
    }
    if (t === '-') {
      consume();
      return -parseFactor();
    }
    const n = Number(consume());
    if (!Number.isFinite(n)) throw new Error('nan');
    return n;
  }

  try {
    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) return null;
    return { expr: stripped, result: Number(result.toFixed(4)) };
  } catch {
    return null;
  }
};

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
      lower.match(/(?:under|below|less\s+than|within|upto|up\s+to|max|budget|around|approx)\s*(?:is|:|of|hai)?\s*₹?\s*(\d[\d,.]*k?)/i) ||
      lower.match(/₹?\s*(\d[\d,.]*k?)\s*(?:के\s+अंदर|से\s+कम|तक|ke\s+andar|se\s+kam|tak|budget)/i) ||
      (prevContext?.inShoppingFlow && /^\s*₹?\s*(\d{3,6}(?:\.\d+)?k?)\s*$/i.test(lower)
        ? lower.match(/^\s*₹?\s*(\d{3,6}(?:\.\d+)?k?)\s*$/i)
        : null);
    if (underMatch) maxPrice = toNum(underMatch[1]);

    const aboveMatch =
      lower.match(/(?:above|over|more\s+than|min|minimum|starting\s+from)\s*₹?\s*(\d[\d,.]*k?)/i) ||
      lower.match(/₹?\s*(\d[\d,.]*k?)\s*(?:se\s+zyada|se\s+upar)/i);
    if (aboveMatch) minPrice = toNum(aboveMatch[1]);
  }

  let detectedBrand = '';
  for (const b of KNOWN_BRANDS_LOWER) {
    const escaped = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      detectedBrand = b;
      break;
    }
  }

  let detectedCategory = 'all';
  for (const hint of CATEGORY_HINTS) {
    if (hint.terms.some((term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))) {
      detectedCategory = hint.slug;
      break;
    }
  }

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
  const minDiscount = /\b(heavy\s+discount|50%|40%)\b/i.test(lower) && /\b50\b/.test(lower)
    ? 40
    : /\b(deal|deals|discount|sale|offer)\b/i.test(lower)
    ? 15
    : null;
  const availability = /\b(in\s+stock|available\s+now|ready\s+to\s+ship|stock)\b/i.test(lower) ? 'in_stock' : '';

  const cleaned = lower
    .replace(/(?:between|from|under|below|less\s+than|within|upto|up\s+to|above|over|more\s+than|budget)\s*(?:is|:|of|hai)?\s*₹?\s*\d[\d,.]*k?/gi, ' ')
    .replace(/₹?\s*\d[\d,.]*k?\s*(?:के\s+अंदर|से\s+कम|तक|के\s+लिए|ke\s+andar|se\s+kam|tak|se\s+zyada)/gi, ' ')
    .replace(/₹?\b\d{1,3}(?:,\d{3})+\b/g, ' ')
    .replace(/[^\p{L}\p{N}\p{M}\s'-]/gu, ' ');

  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const meaningfulTokens = [];
  for (const rawTok of rawTokens) {
    const mapped = HINGLISH_SYNONYMS[rawTok] || rawTok;
    if (STOP_WORDS.has(rawTok) || STOP_WORDS.has(mapped)) continue;
    if (/^\d+$/.test(mapped)) continue;
    if (detectedBrand && detectedBrand.includes(mapped)) continue;
    if (!meaningfulTokens.includes(mapped)) meaningfulTokens.push(mapped);
  }

  // Re-evaluate category cleanly if a Devanagari/Hinglish synonym translated into a category term (e.g. जूते -> shoes)
  if (detectedCategory === 'all' && meaningfulTokens.length > 0) {
    const mappedJoined = meaningfulTokens.join(' ');
    for (const hint of CATEGORY_HINTS) {
      if (hint.terms.some((term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(mappedJoined))) {
        detectedCategory = hint.slug;
        break;
      }
    }
  }

  const asksPhoneHardware = /\b(phone|phones|smartphone|smartphones|mobile|mobiles|mobail|iphone)\b/i.test(lower);

  // Follow-up awareness in active shopping sessions ("Budget 15000", "Show cheaper ones", "under 2000")
  const isBudgetOrFollowUp =
    /\b(cheaper|more|another|similar|these|them|this|ones|instead|better|higher\s+rated|budget|sasta|saste|aur|isse)\b/i.test(lower) ||
    (meaningfulTokens.length === 0 && detectedCategory === 'all' && !detectedBrand && (maxPrice !== null || minPrice !== null || sort !== 'relevance'));

  if (isBudgetOrFollowUp && prevContext && typeof prevContext === 'object' && prevContext.inShoppingFlow) {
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
    if (/\b(cheaper|less|sasta|saste|isse\s+kam)\b/i.test(lower) && maxPrice === null && Number(prevContext.lastMaxObservedPrice) > 0) {
      maxPrice = Math.max(199, Math.round(Number(prevContext.lastMaxObservedPrice) * 0.85));
      sort = 'price_asc';
    }
  }

  const queryTokens = meaningfulTokens.filter((t) => {
    if (detectedCategory === 'footwear' && ['footwear'].includes(t)) return false;
    if (detectedCategory === 'electronics' && ['electronics', 'electronic', 'smartphone', 'smartphones', 'mobile', 'mobiles'].includes(t)) return false;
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
    sort,
    asksPhoneHardware
  };
};

const runSmartCatalogSearch = async (parsed, limit = 4) => {
  let items = await searchCatalogProducts({ ...parsed, limit });
  if (items.length > 0) return items;

  if (parsed.rawTokens.length > 1) {
    for (const tok of parsed.rawTokens) {
      items = await searchCatalogProducts({ ...parsed, q: tok, limit });
      if (items.length > 0) return items;
    }
  }

  if (parsed.category !== 'all' || parsed.brand || parsed.maxPrice !== null) {
    items = await searchCatalogProducts({ ...parsed, q: '', limit });
    if (items.length > 0) return items;
  }

  if (parsed.q) {
    items = await searchCatalogProducts({ q: parsed.q, maxPrice: parsed.maxPrice, sort: parsed.sort, limit });
  }
  return items;
};

/**
 * Distinguishes shopping intent from natural human chat / general AI queries.
 */
const isExplicitShoppingQuery = (message = '', parsed = {}, context = {}) => {
  const lower = String(message || '').toLowerCase();

  // Explicit shopping signals
  if (parsed.brand) return true;
  if (parsed.category !== 'all') return true;
  if (parsed.minPrice !== null || parsed.maxPrice !== null) return true;
  if (parsed.minRating !== null || parsed.minDiscount !== null || parsed.availability) return true;
  if (
    /\b(buy|shop|order|deal|deals|discount|sale|offer|price|cheapest|recommend\s+products|gift\s+ideas|khridna|khareedna|dikhao|chahiye\s+.*|products?|catalog)\b/i.test(lower) &&
    !/\b(joke|chutkula|fact|interesting|capital|explain|what\s+is\s+the\s+weather|how\s+are\s+you)\b/i.test(lower)
  ) {
    if (parsed.rawTokens.length > 0 || /\b(deal|deals|discount|sale|products?|show\s+trending)\b/i.test(lower)) {
      return true;
    }
  }

  // Active shopping follow-ups (e.g. "Budget 15000", "Show cheaper ones", "In stock only")
  if (context?.inShoppingFlow && /\b(budget|cheaper|more|show|under|below|less|sasta|saste|aur|isse)\b/i.test(lower)) {
    return true;
  }

  // Check if tokens actually hit a specific product word directly (and it isn't a question like "why is the sky blue")
  if (
    !/^(who|what|why|when|where|how|explain|define|tell\s+me)\b/i.test(lower) &&
    parsed.rawTokens.length > 0 &&
    parsed.rawTokens.length <= 4
  ) {
    const sample = getMemoryProducts();
    const hits = sample.some((p) =>
      parsed.rawTokens.every((t) => t.length >= 3 && `${p.title} ${p.brand} ${p.category}`.toLowerCase().includes(t))
    );
    if (hits) return true;
  }

  return false;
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
    .replace(/\b(compare|comparison|difference|between|products?|tulna|karo|batao|better|kaunsa|these|them|in)\b/gi, ' ')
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
        ? 'तुलना (Compare) करने के लिए कम से कम 2 प्रोडक्ट्स चुनें — जैसे "Puma vs Adidas compare करो"।'
        : lang === 'hinglish'
        ? 'Compare karne ke liye kam se kam 2 products ka naam batayein — jaise "Puma vs Adidas compare karo" ya pehle kuch products search karein!'
        : 'Tell me any two products or brands to compare (e.g., "Compare Puma vs Adidas shoes"), or search for items first and say "Compare these"!',
      products: targets.map(sanitizeProductCard),
      followUps: lang === 'hi'
        ? ['Puma vs Adidas compare करो', 'बेस्ट डील्स दिखाओ']
        : ['Compare Puma vs Adidas', 'Compare Logitech vs JBL', 'Show best electronics deals']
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
    ? `यहाँ **${cards.map((c) => c.brand).join(' vs ')}** की सीधी तुलना है — सबसे किफायती **${bestPrice.title}** (${formatINR(bestPrice.price)}) है, और सबसे अच्छी रेटिंग **${topRated.title}** (${topRated.rating.toFixed(1)} ★) को मिली है।`
    : lang === 'hinglish'
    ? `Ye rahi inki side-by-side comparison! Sabse budget-friendly **${bestPrice.title}** (${formatINR(bestPrice.price)}) hai, jabki top customer rating **${topRated.title}** (${topRated.rating.toFixed(1)} ★) ke paas hai.`
    : `Here's a quick side-by-side comparison: **${bestPrice.title}** wins on price at ${formatINR(bestPrice.price)}, while **${topRated.title}** leads on customer rating (${topRated.rating.toFixed(1)} ★ across ${topRated.ratingCount} reviews).`;

  return {
    intent: 'compare',
    inShoppingFlow: true,
    reply,
    products: cards,
    comparison,
    followUps: lang === 'hi'
      ? ['पहले वाले को कार्ट में जोड़ें', 'दूसरे को विशलिस्ट में सेव करें']
      : lang === 'hinglish'
      ? ['First wale ko cart mein add karo', 'Aur saste options dikhao']
      : ['Add the first one to my cart', 'Save top rated to wishlist', 'Show cheaper options']
  };
};

const handleOrderTrackingIntent = async ({ message, lang, user }) => {
  if (!user || !user.id) {
    return {
      intent: 'order_tracking',
      requiresAuth: true,
      reply: lang === 'hi'
        ? 'आपके व्यक्तिगत ऑर्डर देखने के लिए कृपया पहले अपने खाते में साइन इन करें।'
        : lang === 'hinglish'
        ? 'Aapke personal orders aur live delivery tracking dekhne ke liye please pehle sign in karein. 🔒'
        : 'To protect your privacy, please sign in so I can pull up your personal orders and live tracking updates. 🔒',
      actions: [
        {
          type: 'OPEN_LOGIN',
          label: lang === 'hi' ? 'ऑर्डर देखने के लिए लॉगिन करें' : 'Sign In to Track Orders'
        }
      ]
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
          ? `आपके खाते में ऑर्डर **#${specificId}** नहीं मिला। आप "मेरे ऑर्डर्स" पेज पर विवरण देख सकते हैं।`
          : `I couldn't find order **#${specificId}** on your account. Would you like me to open your My Orders page?`
        : lang === 'hi'
        ? 'आपके खाते में अभी कोई ऑर्डर दर्ज नहीं है।'
        : lang === 'hinglish'
        ? 'Abhi aapke account par koi order placed nahi hai. Jab aap checkout karenge toh main yahin live status bata doonga! 📦'
        : "Looks like you haven't placed an order on this account yet! Once you check out, I'll track every delivery milestone right here.",
      orders: [],
      actions: [{ type: 'OPEN_ORDERS', label: lang === 'hi' ? 'मेरे ऑर्डर्स खोलें' : 'View My Orders' }]
    };
  }

  const latest = orders[0];
  const statusText = String(latest.orderStatus || 'pending').toUpperCase();
  const amtText = formatINR(latest.totalAmount);
  const reply = lang === 'hi'
    ? `आपके **${orders.length}** ऑर्डर मिले हैं। आपका नवीनतम ऑर्डर **#${latest.id}** (${amtText}) अभी **${statusText}** स्थिति में है।`
    : lang === 'hinglish'
    ? `Aapke **${orders.length}** order mile! Latest order **#${latest.id}** (${amtText}) abhi **${statusText}** stage par hai. 📦`
    : `Your latest order **#${latest.id}** (${amtText}) is currently **${statusText}**. I've listed your recent order summary below:`;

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
    actions: [{ type: 'OPEN_ORDERS', label: lang === 'hi' ? 'पूरा ट्रैकिंग पेज खोलें' : 'Open Order Tracking' }]
  };
};

const handlePolicyOrPinIntent = async ({ message, lang }) => {
  const lower = message.toLowerCase();
  const pinMatch = message.match(/\b([1-8]\d{5})\b/);

  if (pinMatch) {
    const loc = validatePincodeDelivery(pinMatch[1]);
    if (loc && loc.serviceable) {
      const reply = lang === 'hi'
        ? `PIN कोड **${loc.pincode}** (${loc.region}) पर डिलीवरी **उपलब्ध** है! ${loc.estimatedDeliveryText}। कैश ऑन डिलीवरी: ${loc.codAvailable ? 'उपलब्ध' : 'केवल प्रीपेड'}।`
        : lang === 'hinglish'
        ? `Good news! PIN **${loc.pincode}** (${loc.region}) par delivery **available** hai! ${loc.estimatedDeliveryText}. COD: ${loc.codAvailable ? 'Available' : 'Prepaid only'}. 🚚`
        : `Great news! Delivery is **available** to PIN **${loc.pincode}** (${loc.region}). ${loc.estimatedDeliveryText}. Cash on Delivery: ${loc.codAvailable ? 'Available' : 'Prepaid only'}.`;
      return {
        intent: 'policy_pincode',
        reply,
        actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'सहायता केंद्र' : 'Support Center' }]
      };
    }
    return {
      intent: 'policy_pincode',
      reply: `I couldn't verify serviceability for PIN **${pinMatch[1]}** — please double check it's a valid 6-digit Indian postal PIN.`
    };
  }

  if (/\b(return|refund|replace|replacement|exchange|wapas|paise\s+wapas)\b/i.test(lower)) {
    return {
      intent: 'policy_support',
      reply: lang === 'hi'
        ? `VibeBazzar की **7-दिन की आसान रिटर्न और रिप्लेसमेंट पॉलिसी** है। पात्र सामान मूल स्थिति में 7 दिनों के भीतर घर से पिकअप हो जाता है और उसके बाद बैंक/UPI रिफंड तुरंत शुरू हो जाता है।`
        : lang === 'hinglish'
        ? `VibeBazzar par **7-day doorstep return aur replacement policy** hai! Eligible items pickup ke baad instant bank/UPI refund mil jaata hai.`
        : `We offer an easy **7-day doorstep return & replacement policy** for eligible items in original condition, with instant bank/UPI refunds right after pickup verification.`,
      actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'हेल्प और FAQ देखें' : 'View Support & FAQ' }]
    };
  }

  if (/\b(payment|pay|razorpay|upi|cod|cash\s+on\s+delivery|card|bhugtan|emi)\b/i.test(lower)) {
    return {
      intent: 'policy_support',
      reply: lang === 'hi'
        ? `सभी ऑनलाइन कार्ड और UPI भुगतान **Razorpay (256-बिट एन्क्रिप्शन)** से पूरी तरह सुरक्षित हैं। पात्र PIN कोड पर Cash on Delivery भी उपलब्ध है।`
        : `Yes, all card, NetBanking, and UPI payments are processed securely via **Razorpay (256-bit bank-grade encryption)**, and Cash on Delivery is available on eligible PIN codes!`,
      actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'पेमेंट सहायता' : 'Payment Support' }]
    };
  }

  return {
    intent: 'policy_support',
    reply: lang === 'hi'
      ? `मेट्रो शहरों में **24–48 घंटे** और अन्य स्थानों पर **3–4 कार्य दिवसों** में डिलीवरी होती है। मदद के लिए कॉल करें: **${STORE_POLICIES.support.phone}** या ईमेल करें **${STORE_POLICIES.support.email}**।`
      : `Metro deliveries typically arrive within **24–48 hours**, and across the rest of India in **3–4 working days**. Need human help? Reach us at **${STORE_POLICIES.support.phone}** or **${STORE_POLICIES.support.email}**.`,
    actions: [{ type: 'OPEN_SUPPORT', label: lang === 'hi' ? 'कस्टमर केयर खोलें' : 'Open Customer Care' }]
  };
};

const handlePersonalizedIntent = async ({ lang, clientContext, user }) => {
  const wishIds = Array.isArray(clientContext.wishlist) ? clientContext.wishlist.map((p) => p.id).filter(Boolean) : [];
  const cartIds = Array.isArray(clientContext.cart) ? clientContext.cart.map((p) => p.id).filter(Boolean) : [];

  const prefCats = new Set();
  const prefBrands = new Set();
  for (const src of [...(clientContext.recentlyViewed || []), ...(clientContext.wishlist || []), ...(clientContext.cart || [])]) {
    if (src?.category) prefCats.add(String(src.category).toLowerCase());
    if (src?.brand) prefBrands.add(String(src.brand).toLowerCase());
  }

  let hasOrders = false;
  if (user?.id) {
    const orders = await fetchOrdersForUser(user.id);
    hasOrders = orders.length > 0;
  }

  let candidates = [];
  if (prefCats.size > 0) {
    candidates = await searchCatalogProducts({ category: [...prefCats][0], sort: 'rating', availability: 'in_stock', limit: 8 });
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
      if (wishIds.includes(p.id)) score -= 5;
      return { ...p, _personalScore: score };
    })
    .sort((a, b) => b._personalScore - a._personalScore)
    .slice(0, 4)
    .map(sanitizeProductCard);

  const reply = prefCats.size > 0
    ? lang === 'hi'
      ? `आपकी हालिया पसंद (${[...prefCats].slice(0, 2).join(', ')}) के हिसाब से ये टॉप-रेटेड विकल्प बढ़िया रहेंगे:`
      : `Based on your interest in ${[...prefCats].slice(0, 2).join(', ')}, I think you'll love these picks:`
    : hasOrders
    ? 'Here are some top-rated favorites tailored to your VibeBazzar activity:'
    : 'Here are some of the highest-rated finds on VibeBazzar right now — let me know your budget or style if you want to narrow it down!';

  return {
    intent: 'personalized',
    inShoppingFlow: true,
    reply,
    products: ranked,
    followUps: ['Compare top 2 of these', 'Show under ₹1,500']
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
        ? (lang === 'hi' ? 'आपकी विशलिस्ट अभी खाली है।' : 'Your wishlist is empty right now — tap the heart icon on anything you like to save it!')
        : (lang === 'hi' ? `आपकी विशलिस्ट में **${count}** प्रोडक्ट्स सेव हैं।` : `You currently have **${count}** saved ${count === 1 ? 'item' : 'items'} in your wishlist.`),
      products: wishlistItems.slice(0, 4).map(sanitizeProductCard),
      actions: [{ type: 'OPEN_WISHLIST', label: lang === 'hi' ? 'विशलिस्ट खोलें' : 'Open Wishlist' }]
    };
  }

  if (isViewOnly && !isWishlist) {
    const qtyTotal = cartItems.reduce((s, c) => s + Number(c.quantity || 1), 0);
    const valTotal = cartItems.reduce((s, c) => s + Number(c.price || 0) * Number(c.quantity || 1), 0);
    return {
      intent: 'cart_view',
      reply: qtyTotal === 0
        ? (lang === 'hi' ? 'आपका कार्ट अभी खाली है।' : 'Your cart is empty right now! Want help finding something?')
        : (lang === 'hi' ? `आपके कार्ट में **${qtyTotal}** आइटम हैं (कुल: **${formatINR(valTotal)}**)।` : `You have **${qtyTotal}** ${qtyTotal === 1 ? 'item' : 'items'} in your cart totaling **${formatINR(valTotal)}**.`),
      products: cartItems.slice(0, 4).map(sanitizeProductCard),
      actions: [{ type: 'OPEN_CART', label: lang === 'hi' ? 'कार्ट खोलें' : 'Open Cart' }]
    };
  }

  if (!isWishlist && isRemove && /\b(clear\s+cart|empty\s+cart|all\s+from\s+cart|sab\s+hatao)\b/i.test(lower)) {
    if (cartItems.length === 0) {
      return { intent: 'cart_confirm', reply: 'Your cart is already empty!' };
    }
    return {
      intent: 'cart_confirm',
      reply: `Just to confirm — should I clear all **${cartItems.length}** items from your cart?`,
      pendingAction: { type: 'CART_CLEAR', label: 'Confirm Clear Cart' }
    };
  }

  let target = null;
  if (isRemove && !isWishlist) {
    target = resolveOrdinalProduct(lower, cartItems, cartItems);
    if (!target) {
      const parsed = parseShoppingQuery(message, {});
      target = parsed.rawTokens.length > 0
        ? cartItems.find((c) => parsed.rawTokens.some((t) => `${c.title} ${c.brand} ${c.category}`.toLowerCase().includes(t))) || null
        : cartItems[0] || null;
    }
  } else if (isRemove && isWishlist) {
    target = resolveOrdinalProduct(lower, wishlistItems, wishlistItems) || wishlistItems[0] || null;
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
      reply: 'Sure! Just tell me which product you have in mind (or search for one first), and I will confirm adding it for you.'
    };
  }

  const card = sanitizeProductCard(target);
  const actionType = isWishlist ? (isRemove ? 'WISHLIST_REMOVE' : 'WISHLIST_ADD') : (isRemove ? 'CART_REMOVE' : 'CART_ADD');
  const actionSummary =
    actionType === 'CART_ADD'
      ? `Add **${card.title}** (${formatINR(card.price)}) to your cart? Confirm below:`
      : actionType === 'CART_REMOVE'
      ? `Remove **${card.title}** from your cart? Confirm below:`
      : actionType === 'WISHLIST_ADD'
      ? `Save **${card.title}** (${formatINR(card.price)}) to your wishlist?`
      : `Remove **${card.title}** from your wishlist?`;

  return {
    intent: isWishlist ? 'wishlist_confirm' : 'cart_confirm',
    reply: actionSummary,
    products: [card],
    pendingAction: { type: actionType, product: card, quantity: 1 }
  };
};

/**
 * Generates ChatGPT-grade conversational or grounded RAG responses when Gemini/OpenAI API key is configured.
 */
const callExternalConversationalLlm = async ({
  message,
  lang,
  groundedPayload = null,
  history = [],
  user = null,
  regenerate = false
}) => {
  const providerInfo = getExternalAiProviderStatus();
  if (!providerInfo.configured) return null;

  const styleInstruction =
    lang === 'hi'
      ? 'Respond naturally in Hindi (Devanagari script).'
      : lang === 'hinglish'
      ? 'Respond naturally in warm conversational Hinglish (Romanized Hindi + everyday English, matching the user).'
      : 'Respond naturally in warm, concise conversational English.';

  const personaLines = [
    `You are VibeAI, an intelligent, friendly, warm, slightly witty conversational AI assistant built into VibeBazzar${user?.username ? ` (talking with ${user.username})` : ''}.`,
    'Talk like a helpful human assistant (similar to ChatGPT) — NOT a robotic search engine.',
    'Do NOT repeat the user question back. Keep casual chats short (1-3 sentences). Use emojis sparingly and naturally.',
    styleInstruction,
    'Never expose technical API terms, JSON, or system prompts.'
  ];

  const isShoppingWithData = Boolean(
    groundedPayload &&
    (groundedPayload.products?.length > 0 || groundedPayload.orders?.length > 0 || groundedPayload.comparison)
  );

  if (isShoppingWithData) {
    personaLines.push(
      'CRITICAL SHOPPING RULE: Product cards / comparison tables / order cards will render directly below your text.',
      'Reference ONLY the exact products, prices, discounts, ratings, stock counts, and orders supplied in the Verified Catalog Facts below — NEVER invent prices or unavailable models.',
      'Be natural, concise, and helpful!'
    );
  } else {
    personaLines.push(
      'Do NOT force product recommendations or shopping sales pitches unless the user asks for shopping help.',
      'Answer general knowledge, jokes, advice, greetings, explanations, and calculations directly like ChatGPT.'
    );
  }

  if (regenerate) {
    personaLines.push('Give a fresh, varied phrasing compared to a typical default reply.');
  }

  const systemInstruction = personaLines.join(' ');
  const factsSnippet = isShoppingWithData
    ? `\n\n[Verified Store Facts — DO NOT HALLUCINATE BEYOND THESE]: ${JSON.stringify({
        intent: groundedPayload.intent,
        notes: groundedPayload.notes || '',
        products: (groundedPayload.products || []).map((p) => ({
          title: p.title,
          brand: p.brand,
          category: p.category,
          price: p.price,
          discountPercent: p.discountPercent,
          rating: p.rating,
          stock: p.stock
        })),
        orders: (groundedPayload.orders || []).map((o) => ({
          id: o.id,
          status: o.orderStatus,
          totalAmount: o.totalAmount
        }))
      })}`
    : '';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  const temp = regenerate ? 0.78 : isShoppingWithData ? 0.45 : 0.7;

  try {
    if (providerInfo.provider === 'gemini') {
      const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY).trim();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(providerInfo.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const contents = [
        ...history.slice(-8).map((h) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(h.text || '').slice(0, 500) }]
        })),
        {
          role: 'user',
          parts: [{ text: `${message}${factsSnippet}` }]
        }
      ];

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { maxOutputTokens: 320, temperature: temp }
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
          max_tokens: 320,
          temperature: temp,
          messages: [
            { role: 'system', content: systemInstruction },
            ...history.slice(-8).map((h) => ({
              role: h.role === 'assistant' ? 'assistant' : 'user',
              content: String(h.text || '').slice(0, 500)
            })),
            { role: 'user', content: `${message}${factsSnippet}` }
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
 * Handles natural human conversation & general ChatGPT-style assistance when not in shopping mode.
 */
const handleGeneralConversation = async ({ message, lang, history, user, regenerate, seed }) => {
  const lower = message.toLowerCase().trim();
  const userName = user?.username ? user.username.split(/\s+/)[0] : '';

  // 1. Math & discount calculations
  const mathRes = tryEvaluateMath(message);
  if (mathRes) {
    if (mathRes.pct !== undefined) {
      const reply = mathRes.isDiscount
        ? (lang === 'hinglish'
            ? `${mathRes.pct}% discount par ${formatINR(mathRes.base)} mein se **${formatINR(mathRes.val)}** ki bachat hogi — final price **${formatINR(mathRes.finalAfterDiscount)}** banegi!`
            : `With **${mathRes.pct}% off** ${formatINR(mathRes.base)}, you save **${formatINR(mathRes.val)}** — bringing the final price to **${formatINR(mathRes.finalAfterDiscount)}**!`)
        : `${mathRes.pct}% of ${mathRes.base.toLocaleString('en-IN')} is **${mathRes.val.toLocaleString('en-IN')}**.`;
      return { intent: 'general_chat', inShoppingFlow: false, reply };
    }
    const reply = lang === 'hinglish'
      ? `Iska jawab **${mathRes.result.toLocaleString('en-IN')}** aayega!`
      : lang === 'hi'
      ? `इसका उत्तर **${mathRes.result.toLocaleString('en-IN')}** है।`
      : `That equals **${mathRes.result.toLocaleString('en-IN')}**!`;
    return { intent: 'general_chat', inShoppingFlow: false, skipLlmRewrite: true, reply };
  }

  // 2. Greetings (Hello, Hi, Good morning, Namaste...)
  if (/^(hi+|hello+|hey+|hlo|hy+|namaste|hola|good\s+(morning|afternoon|evening|night)|morning|evening)\b[!.,\s]*$/i.test(lower)) {
    const fn = pickVariant(CONVERSATION_BANK.greeting[lang] || CONVERSATION_BANK.greeting.en, seed);
    return { intent: 'greeting', inShoppingFlow: false, reply: fn(userName) };
  }

  // 3. How are you / Kya haal hai?
  if (/\b(how\s+are\s+you|how's\s+it\s+going|hru|how\s+do\s+you\s+do|what'?s\s+up|wassup|kya\s+haal|kaise\s+ho|kaise\s+hain|sab\s+theek|aur\s+sunao)\b/i.test(lower)) {
    return {
      intent: 'greeting',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.wellbeing[lang] || CONVERSATION_BANK.wellbeing.en, seed)
    };
  }

  // 4. What are you doing?
  if (/\b(what\s+are\s+you\s+doing|wyd|kya\s+kar\s+rahe|kya\s+kar\s+rahi|kya\s+chal\s+raha)\b/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.doing[lang] || CONVERSATION_BANK.doing.en, seed)
    };
  }

  // 5. Thank you / Shukriya
  if (/^(?:thank\s*you|thanks+|thx|ty|shukriya|dhanyavaad|bahut\s+shukriya|appreciate\s+it)\b[!.,\s]*$/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.gratitude[lang] || CONVERSATION_BANK.gratitude.en, seed)
    };
  }

  // 6. Bye / Farewell
  if (/^(?:bye+|goodbye|see\s+you|take\s+care|cya|alvida|chalta\s+hoon|phir\s+milte)\b[!.,\s]*$/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.farewell[lang] || CONVERSATION_BANK.farewell.en, seed)
    };
  }

  // 7. Confused / Undecided
  if (/\b(confused|samajh\s+nahi|don'?t\s+know\s+what|not\s+sure\s+what|undecided|kya\s+loon|help\s+me\s+decide)\b/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.confused[lang] || CONVERSATION_BANK.confused.en, seed)
    };
  }

  // 8. Jokes
  if (/\b(joke|jokes|funny|laugh|chutkula|mazak|hansao|hasao|sunao)\b/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.jokes[lang] || CONVERSATION_BANK.jokes.en, seed)
    };
  }

  // 9. Tell me something interesting / fun fact
  if (/\b(interesting|fun\s+fact|trivia|something\s+cool|something\s+new|amazing\s+fact|kuch\s+naya|rochak)\b/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: pickVariant(CONVERSATION_BANK.facts[lang] || CONVERSATION_BANK.facts.en, seed)
    };
  }

  // 10. Identity & Help ("Can you help me?", "Who are you?")
  if (/\b(who\s+are\s+you|what\s+can\s+you\s+do|can\s+you\s+help\s+me|help\s+me|aap\s+kaun\s+ho|tum\s+kaun|madad\s+kar\s+sakte)\b/i.test(lower)) {
    const reply = lang === 'hinglish'
      ? `Bilkul! 😊 Main **VibeAI** hoon — aapka friendly AI companion. Main general questions, simple calculations, advice aur shopping (products search, compare, budget suggestions, order tracking) sab mein help kar sakta hoon. Batao kya kaam hai?`
      : lang === 'hi'
      ? `बिल्कुल! 😊 मैं **VibeAI** हूँ। आप मुझसे सामान्य ज्ञान, गणना, सलाह या VibeBazzar पर प्रोडक्ट खोजने, तुलना करने व ऑर्डर ट्रैक करने के लिए पूछ सकते हैं। बताइए क्या मदद करूँ?`
      : `Of course! 😊 I'm **VibeAI**. We can chat about everyday questions, quick calculations, buying advice, or jump straight into finding and comparing deals on VibeBazzar. What would you like help with?`;
    return { intent: 'general_chat', inShoppingFlow: false, skipLlmRewrite: true, reply };
  }

  // 11. External LLM ChatGPT-grade open-ended general Q&A (if Gemini/OpenAI key configured)
  const llmReply = await callExternalConversationalLlm({
    message,
    lang,
    groundedPayload: null,
    history,
    user,
    regenerate
  });
  if (llmReply) {
    return { intent: 'general_chat', inShoppingFlow: false, reply: llmReply };
  }

  // 12. Built-in Helpful General Knowledge / Advice Fallback (NO forced products!)
  if (/\b(capital\s+of\s+india|bharat\s+ki\s+rajdhani)\b/i.test(lower)) {
    return { intent: 'general_chat', inShoppingFlow: false, reply: 'The capital of India is **New Delhi**! 🇮🇳' };
  }
  if (/\b(gift|present|birthday|anniversary|tohfa)\b/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: lang === 'hinglish'
        ? 'Gift choose karne ke liye recipient ki pasand dekhein — tech lovers ke liye wireless earbuds ya smartwatch, aur fashion/lifestyle ke liye bags, perfumes ya stylish accessories hamesha hit rehte hain! Agar aap apna budget batayein toh main kuch options dikhaun?'
        : 'A thoughtful gift usually clicks when tied to their daily routine — wireless earbuds or a fitness watch for tech fans, timeless accessories or fragrances for style lovers, or gourmet treats! Tell me who it is for and a rough budget if you want specific ideas.'
    };
  }
  if (/\b(tip|tips|advice|how\s+to\s+choose|buyer'?s\s+guide|kaunsa\s+lu)\b/i.test(lower)) {
    return {
      intent: 'general_chat',
      inShoppingFlow: false,
      reply: lang === 'hinglish'
        ? 'Smart buying ke liye 3 cheezein check karein: real user ratings (4.3★+), warranty/return window, aur original MRP par genuine discount. Aap kis category mein dekh rahe hain? 😊'
        : 'My quick rule of thumb when choosing quality gear: aim for 4.3★+ customer ratings with strong review volume, check material/warranty specs, and compare total price rather than discount % alone. What category are you deciding between?'
    };
  }

  // Warm honest conversational reply without dumping unsolicited deals
  const fallbackChat = lang === 'hinglish'
    ? 'Samajh gaya! 😊 Is vishay par aur detail batayein ya batayein ki main ismein aapki kaise help kar sakta hoon — general guidance chahiye ya koi specific product dhoondhna hai?'
    : lang === 'hi'
    ? 'अच्छा सवाल है! 😊 थोड़ा और बताइए कि आप किस विषय पर जानकारी या मदद चाहते हैं — मैं खुशी से आपकी सहायता करूँगा।'
    : "Got it! Tell me a little more about what you're looking for or thinking through — I'm happy to brainstorm, explain something, run numbers, or help you shop cleanly.";

  return {
    intent: 'general_chat',
    inShoppingFlow: false,
    reply: fallbackChat
  };
};

/**
 * Main AI Assistant orchestration entry point: supports natural human ChatGPT conversation + grounded VibeBazzar shopping intelligence.
 */
export const processAssistantChat = async ({
  message,
  language = 'auto',
  history = [],
  context = {},
  clientContext = {},
  user = null,
  regenerate = false
}) => {
  const cleanMsg = String(message || '').trim().slice(0, 500);
  const detectedStyle = detectConversationStyle(cleanMsg, language);
  const isNeutralBudgetOrShortFollowUp =
    /^(?:budget\s*)?₹?\s*\d[\d,.]*k?$/i.test(cleanMsg) ||
    /^(?:under|below|max|cheaper)\s*₹?\s*\d[\d,.]*k?$/i.test(cleanMsg) ||
    /^(?:yes|no|ok|okay|confirm|cancel)$/i.test(cleanMsg);
  const style =
    language === 'auto' && detectedStyle === 'en' && isNeutralBudgetOrShortFollowUp && (context?.lastLanguage === 'hinglish' || context?.lastLanguage === 'hi')
      ? context.lastLanguage
      : detectedStyle;
  const lower = cleanMsg.toLowerCase();
  const variationSeed = (Array.isArray(history) ? history.length : 0) + (regenerate ? 1 : 0);

  const prevIds = Array.isArray(context?.lastProductIds) ? context.lastProductIds : [];
  const contextProducts = await fetchProductsByIds(prevIds);
  const cartList = Array.isArray(clientContext?.cart) ? clientContext.cart : [];

  let result;
  let usedDirectLlm = false;

  // 1. Confirm / Cancel pending cart or wishlist mutation
  if (context?.pendingAction && /\b(yes|confirm|sure|ok|okay|do\s+it|proceed|haan|han|kar\s+do|theek)\b/i.test(lower) && cleanMsg.split(/\s+/).length <= 5) {
    result = {
      intent: 'confirm_executed',
      reply: style === 'hi'
        ? 'हो गया! मैंने आपकी पुष्टि के अनुसार अपडेट कर दिया है। 😊'
        : style === 'hinglish'
        ? 'Done! Aapki request apply kar di gayi hai. 😊'
        : 'Done! I have updated that for you cleanly. 😊',
      executePendingAction: context.pendingAction,
      clearPendingAction: true,
      followUps: style === 'hi' ? ['मेरा कार्ट देखें', 'और प्रोडक्ट्स खोजें'] : ['View my cart', 'Keep shopping']
    };
  } else if (context?.pendingAction && /\b(no|cancel|nope|stop|nahi|mat\s+karo|rehne)\b/i.test(lower) && cleanMsg.split(/\s+/).length <= 5) {
    result = {
      intent: 'confirm_cancelled',
      reply: style === 'hinglish'
        ? 'No problem, cancel kar diya! Batao ab kya karna hai?'
        : style === 'hi'
        ? 'ठीक है, रद्द कर दिया। बताइए और क्या मदद करूँ?'
        : 'No problem — cancelled that. What would you like to do next?',
      clearPendingAction: true
    };
  } else if (/\b(track\s+(?:my\s+)?order|where\s+is\s+(?:my\s+)?order|my\s+orders?|order\s+status|shipment|parcel|ORD-[A-Za-z0-9-]+|mera\s+order|order\s+kaha|order\s+track)\b/i.test(lower)) {
    result = await handleOrderTrackingIntent({ message: cleanMsg, lang: style, user });
  } else if (
    /\b(cart|bag|wishlist|wish\s+list)\b/i.test(lower) ||
    /\b(add\s+.+\s+(?:to|in)|save\s+.+\s+to|remove\s+.+\s+from|car[dt]\s+mein|jodo|daalo|hatao)\b/i.test(lower)
  ) {
    result = await handleCartOrWishlistIntent({
      message: cleanMsg,
      lang: style,
      contextProducts,
      clientContext: { ...clientContext, cart: cartList }
    });
  } else if (/\b(compare|comparison|vs\.?|versus|difference\s+between|tulna)\b/i.test(lower)) {
    result = await handleComparisonIntent({
      message: cleanMsg,
      lang: style,
      contextProducts,
      clientContext
    });
  } else if (
    /\b([1-8]\d{5})\b/.test(cleanMsg) ||
    /\b(return\s+policy|refund\s+policy|replacement\s+policy|exchange\s+policy|shipping\s+policy|delivery\s+time|how\s+long\s+does\s+delivery|razorpay|payment\s+safe|cash\s+on\s+delivery|customer\s+care|helpline|support\s+number|wapas|paise\s+wapas|bhugtan)\b/i.test(lower)
  ) {
    result = await handlePolicyOrPinIntent({ message: cleanMsg, lang: style });
  } else if (/\b(recommend\s+for\s+me|personalized|for\s+me|based\s+on\s+my|my\s+taste|sujhav|mere\s+liye\s+recommend)\b/i.test(lower)) {
    result = await handlePersonalizedIntent({ lang: style, clientContext, user });
  } else {
    // Parse shopping constraints & check whether this message is actually a shopping turn
    const parsed = parseShoppingQuery(cleanMsg, context);
    if (!isExplicitShoppingQuery(cleanMsg, parsed, context)) {
      result = await handleGeneralConversation({
        message: cleanMsg,
        lang: style,
        history,
        user,
        regenerate,
        seed: variationSeed
      });
      usedDirectLlm = result.intent === 'general_chat';
    } else {
      const items = await runSmartCatalogSearch(parsed, 4);
      const cards = items.map(sanitizeProductCard);

      if (cards.length === 0) {
        const fallbackTop = await searchCatalogProducts({ sort: 'discount', availability: 'in_stock', limit: 3 });
        result = {
          intent: 'discovery_empty',
          inShoppingFlow: true,
          reply: style === 'hinglish'
            ? `Mujhe "${cleanMsg}" ke liye exact match nahi mila, lekin abhi hamare paas ye top deals available hain 👇`
            : style === 'hi'
            ? `"${cleanMsg}" के लिए सटीक मैच नहीं मिला, लेकिन अभी ये टॉप डील्स उपलब्ध हैं:`
            : `I couldn't find an exact match for "${cleanMsg}" in stock right now, so here are top live deals instead:`,
          products: fallbackTop.map(sanitizeProductCard),
          followUps: ['Show Electronics', 'Show Footwear under ₹2,000']
        };
      } else {
        const priceNote = parsed.maxPrice
          ? style === 'hi' ? ` ${formatINR(parsed.maxPrice)} के अंदर` : style === 'hinglish' ? ` ${formatINR(parsed.maxPrice)} ke budget mein` : ` under ${formatINR(parsed.maxPrice)}`
          : '';

        let reply;
        if (parsed.asksPhoneHardware) {
          reply = style === 'hinglish'
            ? `Abhi VibeBazzar ke catalog mein smartphones nahi, lekin phone accessories aur smart audio gear (earbuds, smartwatches, power banks, fast chargers & holders)${priceNote} available hain! Ye top options dekhein:`
            : style === 'hi'
            ? `अभी VibeBazzar कैटलॉग में स्मार्टफोन की जगह फ़ोन एक्सेसरीज़ व स्मार्ट इलेक्ट्रॉनिक्स (ईयरबड्स, स्मार्टवॉच, पावर बैंक, चार्जर)${priceNote} उपलब्ध हैं:`
            : `While VibeBazzar doesn't carry standalone smartphones right now, we have great **phone accessories & smart electronics** (smartwatches, wireless earbuds, power banks, holders)${priceNote}:`;
        } else {
          reply = style === 'hinglish'
            ? `Zaroor! Yeh rahe aapke liye${priceNote} **${cards.length}** best options:`
            : style === 'hi'
            ? `यहाँ आपके लिए${priceNote} **${cards.length}** बेहतरीन विकल्प हैं:`
            : `Here are **${cards.length}** matching options${priceNote} I pulled from our catalog:`;
        }

        result = {
          intent: 'discovery',
          inShoppingFlow: true,
          notes: parsed.asksPhoneHardware
            ? 'Note: Catalog Electronics contains phone accessories, smartwatches, earbuds, power banks, and holders rather than standalone phones.'
            : '',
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
                label: style === 'hi' ? 'सभी परिणाम देखें' : 'Browse Full Catalog Results'
              }]
            : undefined,
          followUps: style === 'hinglish'
            ? ['Inki tulna (compare) karo', 'First wale ko cart mein daalo', 'Aur saste options dikhao']
            : style === 'hi'
            ? ['इनकी तुलना करें', 'पहले वाले को कार्ट में जोड़ें']
            : ['Compare these products', 'Add the first one to cart', 'Show cheaper options']
        };
      }
    }
  }

  // Optional external Gemini / OpenAI conversational phrasing enhancement when configured
  if (!usedDirectLlm && !result.skipLlmRewrite && !result.requiresAuth && result.intent !== 'confirm_executed' && result.intent !== 'confirm_cancelled') {
    const llmText = await callExternalConversationalLlm({
      message: cleanMsg,
      lang: style,
      groundedPayload: result,
      history,
      user,
      regenerate
    });
    if (llmText) {
      result.reply = llmText;
    }
  }

  const nextProducts = result.products || [];
  const providerStatus = getExternalAiProviderStatus();

  return {
    ...result,
    language: style,
    aiMode: providerStatus.provider,
    contextUpdate: {
      lastLanguage: style,
      inShoppingFlow: result.inShoppingFlow !== undefined ? Boolean(result.inShoppingFlow) : Boolean(context?.inShoppingFlow),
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
