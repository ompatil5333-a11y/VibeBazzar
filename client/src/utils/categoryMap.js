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
  { name: 'Kids Wear', slug: 'kids-wear', subtitle: 'Babyhug, FirstCry, Hopscotch', image: 'https://loremflickr.com/600/600/boys,shorts?lock=1' },
  { name: 'Home & Kitchen', slug: 'home-kitchen', subtitle: 'Prestige, Solimo, Butterfly, Bajaj', image: 'https://loremflickr.com/600/600/pressure,cooker?lock=2' },
  { name: 'Toys & Games', slug: 'toys-games', subtitle: 'Mattel, Ravensburger, Hot Wheels', image: 'https://loremflickr.com/600/600/toy,car?lock=3' },
  { name: 'Footwear', slug: 'footwear', subtitle: 'Puma, Campus, Woodland, Red Chief', image: 'https://loremflickr.com/600/600/sandals,shoes?lock=4' },
  { name: 'Electronics', slug: 'electronics', subtitle: 'Sony, Logitech, realme, Portronics', image: 'https://loremflickr.com/600/600/usb,cable?lock=5' },
  { name: "Women's Fashion", slug: 'womens-fashion', subtitle: 'Aurelia, Anouk, Biba, Sangria', image: 'https://loremflickr.com/600/600/leggings,fashion?lock=7' },
  { name: 'Beauty & Personal Care', slug: 'beauty-personal-care', subtitle: 'Maybelline, Nivea, Mamaearth, Minimalist', image: 'https://loremflickr.com/600/600/moisturizer,cream?lock=9' },
  { name: 'Grocery & Gourmet', slug: 'grocery-gourmet', subtitle: "Saffola, Haldiram's, Amul, Aashirvaad", image: 'https://loremflickr.com/600/600/coffee,jar?lock=10' },
  { name: "Men's Fashion", slug: 'mens-fashion', subtitle: 'Peter England, Allen Solly, Roadster, Puma', image: 'https://loremflickr.com/600/600/casual,shirt?lock=13' },
  { name: 'Bags & Accessories', slug: 'bags-accessories', subtitle: 'Fastrack, Safari, Ray-Ban, Fossil', image: 'https://loremflickr.com/600/600/leather,belt?lock=14' },
  { name: 'Books & Stationery', slug: 'books-stationery', subtitle: 'Arihant, Faber-Castell, Camlin, Penguin', image: 'https://loremflickr.com/600/600/paperback,book?lock=15' },
  { name: 'Sports & Fitness', slug: 'sports-fitness', subtitle: 'Yonex, Cosco, Decathlon, Fitkit', image: 'https://loremflickr.com/600/600/shaker,bottle?lock=23' }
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
