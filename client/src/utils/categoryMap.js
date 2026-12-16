export const CATEGORY_GROUPS = {
  'kids-wear': ['kids wear', 'kids-wear'],
  'kids wear': ['kids wear', 'kids-wear'],
  'home-kitchen': ['home & kitchen', 'home-kitchen'],
  'home & kitchen': ['home & kitchen', 'home-kitchen'],
  'toys-games': ['toys & games', 'toys-games'],
  'toys & games': ['toys & games', 'toys-games'],
  footwear: ['footwear'],
  electronics: ['electronics'],
  'womens-fashion': ["women's fashion", 'womens-fashion'],
  "women's fashion": ["women's fashion", 'womens-fashion'],
  'beauty-personal-care': ['beauty & personal care', 'beauty-personal-care', 'beauty'],
  'beauty & personal care': ['beauty & personal care', 'beauty-personal-care', 'beauty'],
  beauty: ['beauty & personal care', 'beauty-personal-care', 'beauty'],
  'grocery-gourmet': ['grocery & gourmet', 'grocery-gourmet', 'grocery'],
  'grocery & gourmet': ['grocery & gourmet', 'grocery-gourmet', 'grocery'],
  grocery: ['grocery & gourmet', 'grocery-gourmet', 'grocery'],
  'mens-fashion': ["men's fashion", 'mens-fashion'],
  "men's fashion": ["men's fashion", 'mens-fashion'],
  'bags-accessories': ['bags & accessories', 'bags-accessories', 'accessories'],
  'bags & accessories': ['bags & accessories', 'bags-accessories', 'accessories'],
  accessories: ['bags & accessories', 'bags-accessories', 'accessories'],
  'books-stationery': ['books & stationery', 'books-stationery'],
  'books & stationery': ['books & stationery', 'books-stationery'],
  'sports-fitness': ['sports & fitness', 'sports-fitness', 'sports'],
  'sports & fitness': ['sports & fitness', 'sports-fitness', 'sports'],
  sports: ['sports & fitness', 'sports-fitness', 'sports'],
  // Legacy aliases for backward-compatible deep links & banner CTAs
  fashion: ["women's fashion", "men's fashion", 'kids wear', 'footwear', 'womens-fashion', 'mens-fashion', 'kids-wear', 'fashion'],
  'mens-clothing': ["men's fashion", 'mens-fashion'],
  'womens-clothing': ["women's fashion", 'womens-fashion'],
  mobiles: ['electronics'],
  appliances: ['home & kitchen', 'electronics', 'home-kitchen']
};

export const ALL_CATEGORIES_META = [
  { name: 'Kids Wear', slug: 'kids-wear', subtitle: 'Babyhug, FirstCry, Hopscotch', image: '/images/products/fashion/mens-terry-lounge-shorts.webp' },
  { name: 'Home & Kitchen', slug: 'home-kitchen', subtitle: 'Bajaj, Prestige, Solimo, Butterfly', image: '/images/products/home-kitchen/stainless-pressure-cooker.webp' },
  { name: 'Toys & Games', slug: 'toys-games', subtitle: 'Mattel, Faber-Castell, Hot Wheels', image: '/images/amazon/B00DJ5N9VK.webp' },
  { name: 'Footwear', slug: 'footwear', subtitle: 'Puma, Campus, Woodland, Bata', image: '/images/products/footwear/all-terrain-running-shoes.webp' },
  { name: 'Electronics', slug: 'electronics', subtitle: 'Sony, boAt, Samsung, OnePlus, Mi', image: '/images/amazon/B0B6F7LX4C.jpg' },
  { name: "Women's Fashion", slug: 'womens-fashion', subtitle: 'Aurelia, Anouk, Biba, Sangria', image: '/images/products/fashion/womens-anarkali-kurta.webp' },
  { name: 'Beauty & Personal Care', slug: 'beauty-personal-care', subtitle: 'Minimalist, Plum, Nivea, Mamaearth', image: '/images/products/beauty/vitamin-c-glow-serum.webp' },
  { name: 'Grocery & Gourmet', slug: 'grocery-gourmet', subtitle: "Saffola, Haldiram's, Tata, Britannia", image: '/images/products/grocery/instant-coffee-glass-jar.webp' },
  { name: "Men's Fashion", slug: 'mens-fashion', subtitle: 'Peter England, Allen Solly, Roadster, Puma', image: '/images/products/fashion/mens-cotton-casual-shirt.webp' },
  { name: 'Bags & Accessories', slug: 'bags-accessories', subtitle: 'Fastrack, Safari, Skybags, Fossil', image: '/images/products/accessories/classic-bezel-smartwatch.webp' },
  { name: 'Books & Stationery', slug: 'books-stationery', subtitle: 'Classmate, Casio, Faber-Castell, Arihant', image: '/images/amazon/B07KCMR8D6.webp' },
  { name: 'Sports & Fitness', slug: 'sports-fitness', subtitle: 'Yonex, Nivia, Decathlon, Fitkit', image: '/images/products/sports/graphite-badminton-racket.webp' }
];

export const matchesCategoryFilter = (product, selectedCategory) => {
  if (!selectedCategory || selectedCategory === 'all') return true;
  const target = String(selectedCategory).trim().toLowerCase();
  const prodCat = String(product?.category || '').trim().toLowerCase();
  if (prodCat === target) return true;
  const groupMatches = CATEGORY_GROUPS[target];
  if (Array.isArray(groupMatches) && groupMatches.includes(prodCat)) return true;
  return prodCat.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') === target;
};

export const getCategoryLabel = (slug) => {
  if (!slug || slug === 'all') return 'All Categories';
  const low = String(slug).trim().toLowerCase();
  const found = ALL_CATEGORIES_META.find(
    (c) => c.slug === low || c.name.toLowerCase() === low
  );
  if (found) return found.name;
  return String(slug).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};
