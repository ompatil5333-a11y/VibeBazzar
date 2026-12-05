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
  { name: 'Mobiles', slug: 'mobiles', subtitle: 'Apple, Samsung, OnePlus, Redmi', image: '/assets/images/catalog/iphone-15.svg' },
  { name: 'Electronics', slug: 'electronics', subtitle: 'Laptops, Sony, JBL, boAt', image: '/assets/images/catalog/hp-pavilion.svg' },
  { name: 'Fashion', slug: 'fashion', subtitle: 'Clothing, Footwear & Style', image: '/assets/images/products/jacket-3.jpg' },
  { name: "Men's Clothing", slug: 'mens-clothing', subtitle: "Levi's, Nike, Puma, Shirts", image: '/assets/images/products/shirt-1.jpg' },
  { name: "Women's Clothing", slug: 'womens-clothing', subtitle: 'Kurtas, Dresses, Hoodies', image: '/assets/images/products/clothes-2.jpg' },
  { name: 'Footwear', slug: 'footwear', subtitle: 'Nike, Adidas, Puma, Leather', image: '/assets/images/products/sports-2.jpg' },
  { name: 'Home & Kitchen', slug: 'home-kitchen', subtitle: 'Prestige, Milton, Borosil', image: '/assets/images/catalog/prestige-cooker.svg' },
  { name: 'Beauty & Personal Care', slug: 'beauty', subtitle: "L'Oreal, Minimalist, Perfumes", image: '/assets/images/products/perfume.jpg' },
  { name: 'Home Appliances', slug: 'appliances', subtitle: 'LG, Samsung, Philips, Kent', image: '/assets/images/catalog/lg-washer.svg' },
  { name: 'Grocery', slug: 'grocery', subtitle: 'Tata, Fortune, Aashirvaad', image: '/assets/images/catalog/tata-dal.svg' },
  { name: 'Sports & Fitness', slug: 'sports', subtitle: 'Yonex, Nike, Gym Gear', image: '/assets/images/catalog/yonex-racket.svg' },
  { name: 'Watches & Accessories', slug: 'accessories', subtitle: 'Apple Watch, Titan, Jewellery', image: '/assets/images/catalog/apple-watch.svg' }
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
