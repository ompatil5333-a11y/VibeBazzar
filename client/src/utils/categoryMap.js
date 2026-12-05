export const CATEGORY_GROUPS = {
  mobiles: ['mobiles'],
  electronics: ['electronics'],
  fashion: ['fashion', 'mens-clothing', 'womens-clothing', 'footwear', 'clothes', 'shirt', 'jacket', 'shorts', 'party-wear'],
  'mens-clothing': ['mens-clothing', 'shirt', 'jacket', 'shorts'],
  'womens-clothing': ['womens-clothing', 'clothes'],
  footwear: ['footwear', 'party-wear'],
  'home-kitchen': ['home-kitchen'],
  beauty: ['beauty', 'cosmetics', 'perfume'],
  appliances: ['appliances'],
  grocery: ['grocery'],
  sports: ['sports'],
  accessories: ['accessories', 'watches', 'jewellery', 'glasses-lens']
};

export const ALL_CATEGORIES_META = [
  { name: 'Mobiles', slug: 'mobiles', subtitle: 'Apple, Samsung, OnePlus, Redmi', image: '/images/products/mobiles/iphone-15.webp' },
  { name: 'Electronics', slug: 'electronics', subtitle: 'Laptops, Sony, JBL, boAt', image: '/images/products/electronics/sony-anc-headphones.webp' },
  { name: 'Fashion', slug: 'fashion', subtitle: 'Clothing, Footwear & Style', image: '/images/products/fashion/mens-winter-bomber-jacket.webp' },
  { name: "Men's Clothing", slug: 'mens-clothing', subtitle: "Levi's, Nike, Puma, Shirts", image: '/images/products/fashion/mens-cotton-casual-shirt.webp' },
  { name: "Women's Clothing", slug: 'womens-clothing', subtitle: 'Kurtas, Dresses, Hoodies', image: '/images/products/fashion/womens-anarkali-kurta.webp' },
  { name: 'Footwear', slug: 'footwear', subtitle: 'Nike, Adidas, Puma, Leather', image: '/images/products/footwear/all-terrain-running-shoes.webp' },
  { name: 'Home & Kitchen', slug: 'home-kitchen', subtitle: 'Prestige, Milton, Borosil', image: '/images/products/home-kitchen/stainless-pressure-cooker.webp' },
  { name: 'Beauty & Personal Care', slug: 'beauty', subtitle: "L'Oreal, Minimalist, Perfumes", image: '/images/products/beauty/argan-hair-spa-combo.webp' },
  { name: 'Home Appliances', slug: 'appliances', subtitle: 'LG, Samsung, Philips, Kent', image: '/images/products/appliances/front-load-washing-machine.webp' },
  { name: 'Grocery', slug: 'grocery', subtitle: 'Tata, Fortune, Aashirvaad', image: '/images/products/grocery/unpolished-toor-dal-pack.webp' },
  { name: 'Sports & Fitness', slug: 'sports', subtitle: 'Yonex, Nike, Gym Gear', image: '/images/products/sports/graphite-badminton-racket.webp' },
  { name: 'Watches & Accessories', slug: 'accessories', subtitle: 'Apple Watch, Titan, Jewellery', image: '/images/products/accessories/midnight-square-smartwatch.webp' }
];

export const matchesCategoryFilter = (product, selectedCategory) => {
  if (!selectedCategory || selectedCategory === 'all') return true;
  const target = String(selectedCategory).trim().toLowerCase();
  const prodCat = String(product?.category || '').trim().toLowerCase();
  if (prodCat === target) return true;
  const groupMatches = CATEGORY_GROUPS[target];
  if (Array.isArray(groupMatches) && groupMatches.includes(prodCat)) return true;
  return false;
};

export const getCategoryLabel = (slug) => {
  if (!slug || slug === 'all') return 'All Categories';
  const found = ALL_CATEGORIES_META.find((c) => c.slug === String(slug).toLowerCase());
  if (found) return found.name;
  return String(slug).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};
