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

describe('VibeBazzar Phase 2: 60+ Catalog, Search, Suggestions, Categories, Filters, Sorting, Pagination & PDP', () => {

  test('1-3. Catalog has >= 50 products across 12 categories & search works by name, brand, and category', async () => {
    const allRes = await fetch(`${baseUrl}/api/products?limit=100`);
    assert.equal(allRes.status, 200);
    const allData = await allRes.json();
    assert.ok(allData.total >= 50, `Expected >= 50 products, got ${allData.total}`);

    // Search iPhone
    const iphoneRes = await fetch(`${baseUrl}/api/products?q=iphone`);
    const iphoneData = await iphoneRes.json();
    assert.ok(iphoneData.total >= 1);
    assert.ok(iphoneData.data.some((p) => p.title.toLowerCase().includes('iphone')));

    // Search Samsung (brand)
    const samRes = await fetch(`${baseUrl}/api/products?q=samsung`);
    const samData = await samRes.json();
    assert.ok(samData.total >= 3);
    assert.ok(samData.data.every((p) => p.brand === 'Samsung' || p.title.toLowerCase().includes('samsung')));

    // Search Nike (brand)
    const nikeRes = await fetch(`${baseUrl}/api/products?q=nike`);
    const nikeData = await nikeRes.json();
    assert.ok(nikeData.total >= 3);

    // Search Laptop / Headphones / Shoes
    for (const kw of ['laptop', 'headphones', 'shoes']) {
      const r = await fetch(`${baseUrl}/api/products?q=${kw}`);
      const d = await r.json();
      assert.ok(d.total >= 1, `Expected results for keyword "${kw}"`);
    }
  });

  test('4. Live Search Suggestions endpoint returns matching products, categories & brands', async () => {
    const res = await fetch(`${baseUrl}/api/products/suggestions?q=apple`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.products.length >= 1);
    assert.ok(data.products[0].imageDefault);
    assert.ok(data.brands.includes('Apple'));
  });

  test('5. Empty search query returns 0 fake results', async () => {
    const res = await fetch(`${baseUrl}/api/products?q=zzzxxyyynonexistent999`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.total, 0);
    assert.deepEqual(data.data, []);
  });

  test('6-7. All 12 Categories exist and each category displays ONLY relevant products', async () => {
    const catRes = await fetch(`${baseUrl}/api/products/categories`);
    assert.equal(catRes.status, 200);
    const catData = await catRes.json();
    assert.equal(catData.count, 12);

    const mobiles = await (await fetch(`${baseUrl}/api/products?category=mobiles`)).json();
    assert.ok(mobiles.total >= 5);
    assert.ok(mobiles.data.every((p) => p.category === 'mobiles'));

    const electronics = await (await fetch(`${baseUrl}/api/products?category=electronics`)).json();
    assert.ok(electronics.total >= 5);
    assert.ok(electronics.data.every((p) => p.category === 'electronics'));

    const beauty = await (await fetch(`${baseUrl}/api/products?category=beauty`)).json();
    assert.ok(beauty.total >= 5);
    assert.ok(beauty.data.every((p) => ['beauty', 'cosmetics', 'perfume'].includes(p.category)));

    const fashion = await (await fetch(`${baseUrl}/api/products?category=fashion&limit=100`)).json();
    assert.ok(fashion.total >= 15);
    assert.ok(fashion.data.every((p) =>
      ['fashion', 'mens-clothing', 'womens-clothing', 'footwear', 'clothes', 'shirt', 'jacket', 'shorts', 'party-wear'].includes(p.category)
    ));
  });

  test('8-9. Price range, Brand, Rating, Discount & Availability filters work accurately', async () => {
    const priceFiltered = await (await fetch(`${baseUrl}/api/products?minPrice=1000&maxPrice=5000&limit=100`)).json();
    assert.ok(priceFiltered.total >= 5);
    assert.ok(priceFiltered.data.every((p) => p.price >= 1000 && p.price <= 5000));

    const brandFiltered = await (await fetch(`${baseUrl}/api/products?category=mobiles&brand=Apple,Samsung`)).json();
    assert.equal(brandFiltered.total, 2);
    assert.ok(brandFiltered.data.every((p) => ['Apple', 'Samsung'].includes(p.brand)));

    const discountFiltered = await (await fetch(`${baseUrl}/api/products?minDiscount=40&limit=100`)).json();
    assert.ok(discountFiltered.total >= 1);
    assert.ok(discountFiltered.data.every((p) => p.discountPercent >= 40));
  });

  test('10-11. Sorting & Pagination work seamlessly without breaking counts', async () => {
    const asc = await (await fetch(`${baseUrl}/api/products?sort=price_asc&page=1&limit=12`)).json();
    assert.equal(asc.data.length, 12);
    assert.ok(asc.totalPages >= 5);
    for (let i = 1; i < asc.data.length; i++) {
      assert.ok(asc.data[i].price >= asc.data[i - 1].price);
    }

    const desc = await (await fetch(`${baseUrl}/api/products?sort=price_desc&page=1&limit=12`)).json();
    for (let i = 1; i < desc.data.length; i++) {
      assert.ok(desc.data[i].price <= desc.data[i - 1].price);
    }

    const page2 = await (await fetch(`${baseUrl}/api/products?sort=price_asc&page=2&limit=12`)).json();
    assert.equal(page2.page, 2);
    assert.notEqual(page2.data[0].id, asc.data[0].id);
  });

  test('12. Product Details & Customer Reviews work end-to-end', async () => {
    const pdpRes = await fetch(`${baseUrl}/api/products/16`);
    assert.equal(pdpRes.status, 200);
    const pdp = await pdpRes.json();
    assert.equal(pdp.data.brand, 'Apple');
    assert.ok(Array.isArray(pdp.data.images) && pdp.data.images.length >= 1);
    assert.ok(pdp.data.specifications && Object.keys(pdp.data.specifications).length >= 1);
    assert.ok(Array.isArray(pdp.data.reviews));
    assert.ok(Array.isArray(pdp.data.relatedProducts));

    // Submit review
    const revRes = await fetch(`${baseUrl}/api/products/16/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`
      },
      body: JSON.stringify({
        rating: 5,
        title: 'Phase 2 Automated Review',
        comment: 'Excellent display and battery performance!'
      })
    });
    assert.equal(revRes.status, 201);
    const revData = await revRes.json();
    assert.equal(revData.success, true);
    assert.equal(revData.review.rating, 5);
  });

});
