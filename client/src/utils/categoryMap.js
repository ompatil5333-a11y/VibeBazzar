/**
 * Maps high-level marketplace navigation categories (e.g., Fashion, Electronics, Beauty)
 * to matching database product categories so real DB products always surface accurately.
 */
export const CATEGORY_GROUPS = {
  fashion: ['clothes', 'shirt', 'jacket', 'shorts', 'footwear', 'party-wear', 'jewellery', 'glasses-lens', 'hat', 'fashion'],
  electronics: ['watches', 'electronics', 'smartwatches', 'audio', 'gadgets'],
  mobiles: ['mobiles', 'smartphones', 'phones'],
  'home-kitchen': ['home-kitchen', 'home', 'kitchen', 'decor'],
  beauty: ['cosmetics', 'perfume', 'beauty', 'skincare'],
  grocery: ['grocery', 'groceries', 'food', 'beverages'],
  appliances: ['appliances', 'home-appliances', 'electronics'],
  sports: ['sports', 'footwear', 'fitness']
};

export const matchesCategoryFilter = (product, selectedCategory) => {
  if (!selectedCategory || selectedCategory === 'all') return true;

  const target = String(selectedCategory).trim().toLowerCase();
  const prodCat = String(product?.category || '').trim().toLowerCase();

  if (prodCat === target) return true;

  const groupMatches = CATEGORY_GROUPS[target];
  if (Array.isArray(groupMatches) && groupMatches.includes(prodCat)) {
    return true;
  }

  return prodCat.includes(target);
};

export const getCategoryLabel = (slug) => {
  const labels = {
    all: 'All Categories',
    mobiles: 'Mobiles',
    electronics: 'Electronics',
    fashion: 'Fashion',
    'home-kitchen': 'Home & Kitchen',
    beauty: 'Beauty & Personal Care',
    grocery: 'Grocery & Gourmet',
    appliances: 'Appliances',
    sports: 'Sports & Fitness',
    watches: 'Smartwatches & Wearables',
    footwear: 'Footwear & Shoes',
    jacket: 'Winter Jackets',
    shirt: 'Cotton Shirts',
    clothes: 'Ethnic & Western Wear',
    jewellery: 'Jewellery',
    cosmetics: 'Cosmetics & Care',
    perfume: 'Luxury Perfumes',
    shorts: 'Shorts & Lounge',
    'glasses-lens': 'Eyewear & Sunglasses',
    'party-wear': 'Party Wear'
  };
  return labels[slug] || String(slug || '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};
