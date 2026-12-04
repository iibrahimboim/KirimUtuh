import assert from 'node:assert/strict';

async function verifyPublicRoutes() {
  const baseUrl = 'http://localhost:3000';

  console.log('1) Verifying Landing Page SSR HTML (/ inside (landing) route group)...');
  const homeRes = await fetch(`${baseUrl}/`);
  assert.equal(homeRes.status, 200, 'Expected HTTP 200 on /');
  const homeHtml = await homeRes.text();

  assert.match(homeHtml, /<html[^>]*lang="id"/, 'Expected <html lang="id">');
  assert.match(homeHtml, /<title>[^<]*KirimUtuh[^<]*<\/title>/, 'Expected <title> with KirimUtuh');
  assert.match(homeHtml, /<header/, 'Expected <header> landmark');
  assert.match(homeHtml, /<nav/, 'Expected <nav> landmark');
  assert.match(homeHtml, /<main[^>]*id="konten-utama"/, 'Expected <main id="konten-utama"> landmark');
  assert.match(homeHtml, /<footer/, 'Expected <footer> landmark');

  const liquidGlassInstances = homeHtml.match(/class="[^"]*liquid-glass[^"]*"/g) ?? [];
  assert.ok(
    liquidGlassInstances.length <= 2,
    `R-10 Dose Cap: expected at most 2 .liquid-glass elements, found ${liquidGlassInstances.length}`
  );

  const h1Matches = homeHtml.match(/<h1[\s>]/g) ?? [];
  assert.equal(h1Matches.length, 1, `Expected exactly 1 <h1> on /, found ${h1Matches.length}`);
  assert.ok(
    !homeHtml.includes('\u2014'),
    'Expected zero em-dash characters in rendered / HTML'
  );
  assert.ok(
    homeHtml.includes('id="fitur-utama"') &&
      homeHtml.includes('id="live-kurs"') &&
      homeHtml.includes('id="p2p-market"'),
    'Expected all navbar anchor destination sections (#fitur-utama, #live-kurs, #p2p-market) to exist in DOM'
  );
  assert.ok(
    homeHtml.includes('href="/dashboard"'),
    'Expected Mulai Transaksi CTA on / to link directly to /dashboard'
  );
  console.log('   - / SSR HTML, landmarks, single <h1>, /dashboard CTA link & zero em-dash PASSED.');

  console.log('1b) Verifying Dynamic Workspace (/dashboard & ?view=... sub-views with Liquid Glass cards)...');
  const dashViews = [
    '/dashboard',
    '/dashboard?view=swap&corridor=SAR',
    '/dashboard?view=wallets',
    '/dashboard?view=splits',
    '/dashboard?view=ledger',
  ];

  for (const dashPath of dashViews) {
    const dRes = await fetch(`${baseUrl}${dashPath}`);
    assert.equal(dRes.status, 200, `Expected HTTP 200 on ${dashPath}`);
    const dHtml = await dRes.text();
    assert.match(dHtml, /<aside/, `Expected sidebar <aside> on ${dashPath}`);
    assert.match(dHtml, /<header/, `Expected top <header> on ${dashPath}`);
    assert.match(dHtml, /<main/, `Expected <main> on ${dashPath}`);
    assert.ok(
      dHtml.includes('ku-liquid-card'),
      `Expected Liquid Glass cards (.ku-liquid-card) rendered on ${dashPath}`
    );
    assert.ok(
      !dHtml.includes('\u2014'),
      `Expected zero em-dash characters in rendered ${dashPath} HTML`
    );
  }
  console.log('   - /dashboard and all 5 dynamic views HTTP 200, Liquid Glass cards & zero em-dash PASSED.');

  console.log('2) Verifying Fumadocs MDX Chapters (/docs, /docs/arsitektur-p2p-matching, /docs/panduan-auto-split)...');
  const docRoutes = [
    { path: '/docs', expectedTitle: 'Pengenalan KirimUtuh' },
    { path: '/docs/arsitektur-p2p-matching', expectedTitle: 'Arsitektur P2P Matching' },
    { path: '/docs/panduan-auto-split', expectedTitle: 'Panduan Auto-Split' },
  ];

  for (const route of docRoutes) {
    const res = await fetch(`${baseUrl}${route.path}`);
    assert.equal(res.status, 200, `Expected HTTP 200 on ${route.path}`);
    const html = await res.text();
    assert.ok(
      html.includes(route.expectedTitle),
      `Expected "${route.expectedTitle}" in ${route.path}`
    );
    assert.ok(
      !html.includes('\u2014'),
      `Expected zero em-dash characters in rendered ${route.path} HTML`
    );
    console.log(`   - ${route.path} ("${route.expectedTitle}") HTTP 200 & zero em-dash PASSED.`);
  }

  console.log('3) Verifying Fumadocs Full-Text Search API (/api/search?query=Escrow)...');
  const searchRes = await fetch(`${baseUrl}/api/search?query=Escrow`);
  assert.equal(searchRes.status, 200, 'Expected HTTP 200 on /api/search');
  const searchResults = (await searchRes.json()) as unknown[];
  assert.ok(Array.isArray(searchResults) && searchResults.length > 0, 'Expected non-empty search results for "Escrow"');
  console.log(`   - /api/search returned ${searchResults.length} matching documentation entries.`);

  console.log('4) Verifying Interactive Data Endpoints (/api/orders Empty & Populated states, /api/rates, /api/health)...');
  const myrOrdersRes = await fetch(`${baseUrl}/api/orders?currency=MYR`);
  const myrOrdersJson = await myrOrdersRes.json();
  assert.equal(myrOrdersRes.status, 200);
  assert.equal(myrOrdersJson.ok, true);
  assert.equal(myrOrdersJson.order_book.length, 0, 'Expected empty MYR order book to exercise Empty State');

  const usdOrdersRes = await fetch(`${baseUrl}/api/orders?currency=USD`);
  const usdOrdersJson = await usdOrdersRes.json();
  assert.equal(usdOrdersRes.status, 200);
  assert.ok(usdOrdersJson.order_book.length > 0, 'Expected populated USD order book');

  const healthRes = await fetch(`${baseUrl}/api/health`);
  const healthJson = await healthRes.json();
  assert.equal(healthRes.status, 200);
  assert.equal(healthJson.ledger_integrity.healthy, true);
  console.log('   - Interactive endpoints (/api/orders, /api/health) verified.');

  console.log('\nALL PUBLIC LANDING & FUMADOCS ROUTE VERIFICATIONS PASSED!');
}

verifyPublicRoutes().catch((err) => {
  console.error('PUBLIC ROUTE VERIFICATION FAILED:', err);
  process.exit(1);
});
