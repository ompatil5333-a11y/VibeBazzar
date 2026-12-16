import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';

let server;
let baseUrl;
let customerToken;

before(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_phase2_suite';
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: `revuser_${Date.now()}`,
      email: `rev_${Date.now()}@vibebazzar.in`,
      password: 'password123'
    })
  });
  const regData = await regRes.json();
  customerToken = regData.token;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('VibeBazzar 1,000-Product Catalog: Search, Suggestions, Categories, Filters, Sorting, Pagination & PDP', () => {

  test('1-3. Catalog has 1,000 products across 12 categories & search works by name, brand, slug, and category', async () => {
    const allRes = await fetch(`${baseUrl}/api/products?page=1&limit=24`);
    assert.equal(allRes.status, 200);
    const allData = await allRes.json();
    assert.equal(allData.total, 2351);
    assert.equal(allData.limit, 24);
    assert.equal(allData.data.length, 24);
    assert.equal(allData.totalPages, Math.ceil(2351 / 24));

    // Search Sony (brand or description compatibility match)
    const sonyRes = await fetch(`${baseUrl}/api/products?q=sony`);
    const sonyData = await sonyRes.json();
    assert.ok(sonyData.total >= 5);
    assert.ok(
      sonyData.data.every(
        (p) =>
          p.brand === 'Sony' ||
          p.title.toLowerCase().includes('sony') ||
          (p.description || '').toLowerCase().includes('sony')
      )
    );

    // Search Puma (brand)
    const pumaRes = await fetch(`${baseUrl}/api/products?q=puma`);
    const pumaData = await pumaRes.json();
    assert.ok(pumaData.total >= 10);

    // Search Pressure Cooker / Shoes / Shirt / Amazon Wayona / boAt
    for (const kw of ['cooker', 'shoes', 'shirt', 'Wayona', 'boAt']) {
      const r = await fetch(`${baseUrl}/api/products?q=${kw}`);
      const d = await r.json();
      assert.ok(d.total >= 1, `Expected results for keyword "${kw}"`);
    }
  });

  test('4. Live Search Suggestions endpoint returns matching products (with slug), categories & brands', async () => {
    const res = await fetch(`${baseUrl}/api/products/suggestions?q=puma`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.products.length >= 1);
    assert.ok(data.products[0].imageDefault);
    assert.ok(data.products[0].slug);
    assert.ok(data.brands.includes('Puma'));
  });

  test('5. Empty search query returns 0 fake results', async () => {
    const res = await fetch(`${baseUrl}/api/products?q=zzzxxyyynonexistent999`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.total, 0);
    assert.deepEqual(data.data, []);
  });

  test('6-7. All 12 JSON Categories exist and each category displays ONLY relevant products', async () => {
    const catRes = await fetch(`${baseUrl}/api/products/categories`);
    assert.equal(catRes.status, 200);
    const catData = await catRes.json();
    assert.equal(catData.count, 12);

    const kids = await (await fetch(`${baseUrl}/api/products?category=kids-wear`)).json();
    assert.equal(kids.total, 84);
    assert.ok(kids.data.every((p) => p.category === 'Kids Wear'));

    const electronics = await (await fetch(`${baseUrl}/api/products?category=electronics`)).json();
    assert.equal(electronics.total, 952);
    assert.ok(electronics.data.every((p) => p.category === 'Electronics'));

    const beauty = await (await fetch(`${baseUrl}/api/products?category=beauty-personal-care`)).json();
    assert.equal(beauty.total, 84);
    assert.ok(beauty.data.every((p) => p.category === 'Beauty & Personal Care'));

    const fashionAlias = await (await fetch(`${baseUrl}/api/products?category=fashion&page=1&limit=24`)).json();
    assert.ok(fashionAlias.total >= 300);
    assert.ok(fashionAlias.data.every((p) =>
      ["Women's Fashion", "Men's Fashion", 'Kids Wear', 'Footwear'].includes(p.category)
    ));
  });

  test('8-9. Price range, Brand, Rating, Discount & Availability filters work accurately', async () => {
    const priceFiltered = await (await fetch(`${baseUrl}/api/products?minPrice=1000&maxPrice=3000&limit=100`)).json();
    assert.ok(priceFiltered.total >= 20);
    assert.ok(priceFiltered.data.every((p) => p.price >= 1000 && p.price <= 3000));

    const brandFiltered = await (await fetch(`${baseUrl}/api/products?category=electronics&brand=Sony,Logitech`)).json();
    assert.ok(brandFiltered.total >= 15);
    assert.ok(brandFiltered.data.every((p) => ['Sony', 'Logitech'].includes(p.brand)));

    const discountFiltered = await (await fetch(`${baseUrl}/api/products?minDiscount=40&limit=100`)).json();
    assert.ok(discountFiltered.total >= 50);
    assert.ok(discountFiltered.data.every((p) => p.discountPercent >= 40));

    const inStockFiltered = await (await fetch(`${baseUrl}/api/products?availability=in_stock`)).json();
    assert.equal(inStockFiltered.total, 2346);
    assert.ok(inStockFiltered.data.every((p) => p.stock > 0));
  });

  test('10-11. Sorting & 24-per-page Pagination work seamlessly across 2,351 products', async () => {
    const defaultPaged = await (await fetch(`${baseUrl}/api/products?page=1`)).json();
    assert.equal(defaultPaged.limit, 24);
    assert.equal(defaultPaged.data.length, 24);
    assert.equal(defaultPaged.totalPages, 98);

    const asc = await (await fetch(`${baseUrl}/api/products?sort=price_asc&page=1&limit=24`)).json();
    assert.equal(asc.data.length, 24);
    for (let i = 1; i < asc.data.length; i++) {
      assert.ok(asc.data[i].price >= asc.data[i - 1].price);
    }

    const desc = await (await fetch(`${baseUrl}/api/products?sort=price_desc&page=1&limit=24`)).json();
    for (let i = 1; i < desc.data.length; i++) {
      assert.ok(desc.data[i].price <= desc.data[i - 1].price);
    }

    const page2 = await (await fetch(`${baseUrl}/api/products?sort=price_asc&page=2&limit=24`)).json();
    assert.equal(page2.page, 2);
    assert.notEqual(page2.data[0].id, asc.data[0].id);
  });

  test('12. Product Details (by ID and by Slug) & Customer Reviews work end-to-end', async () => {
    const pdpRes = await fetch(`${baseUrl}/api/products/1`);
    assert.equal(pdpRes.status, 200);
    const pdp = await pdpRes.json();
    assert.equal(pdp.data.brand, 'Babyhug');
    assert.equal(pdp.data.slug, 'babyhug-boys-denim-shorts-special-1');
    assert.ok(Array.isArray(pdp.data.images) && pdp.data.images.length >= 1);
    assert.ok(Array.isArray(pdp.data.reviews));
    assert.ok(Array.isArray(pdp.data.relatedProducts));

    // Also resolve directly by slug
    const slugRes = await fetch(`${baseUrl}/api/products/babyhug-boys-denim-shorts-special-1`);
    assert.equal(slugRes.status, 200);
    const slugPdp = await slugRes.json();
    assert.equal(slugPdp.data.id, 1);

    // Submit review
    const revRes = await fetch(`${baseUrl}/api/products/1/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        rating: 5,
        title: 'Great fabric and comfort',
        comment: 'Nice stitching and delivered fast across India!'
      })
    });
    assert.equal(revRes.status, 201);
    const revData = await revRes.json();
    assert.equal(revData.success, true);
    assert.equal(revData.review.rating, 5);

    // Also verify newly added Amazon CSV product (id 1001) with local image & customer review
    const amzRes = await fetch(`${baseUrl}/api/products/1001`);
    assert.equal(amzRes.status, 200);
    const amzData = await amzRes.json();
    assert.ok(amzData.data.id === 1001);
    assert.ok(amzData.data.imageDefault.startsWith('/images/amazon/') || amzData.data.imageDefault.startsWith('/images/'));
    assert.ok(Array.isArray(amzData.data.reviews) && amzData.data.reviews.length >= 1);
  });

});
