import assert from 'node:assert/strict';
import { createSupabaseAdminClient } from '../lib/supabase/admin';

try {
  process.loadEnvFile?.('.env.local');
} catch {
  // Environment variables may already be loaded
}

function mergeSetCookies(
  jar: Map<string, string>,
  setCookieHeaders: string[]
): string {
  for (const raw of setCookieHeaders) {
    const firstPart = raw.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    const val = firstPart.slice(eqIdx + 1).trim();
    if (!val || /Max-Age=0/i.test(raw)) {
      jar.delete(name);
    } else {
      jar.set(name, val);
    }
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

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
    `R-10 Dose Cap: expected at most 2 .liquid-glass elements on /, found ${liquidGlassInstances.length}`
  );

  const h1Matches = homeHtml.match(/<h1[\s>]/g) ?? [];
  assert.equal(h1Matches.length, 1, `Expected exactly 1 <h1> on /, found ${h1Matches.length}`);
  assert.ok(
    !homeHtml.includes('\u2014'),
    'Expected zero em-dash characters in rendered / HTML'
  );
  assert.ok(
    homeHtml.includes('id="simulasi-xray"') &&
      homeHtml.includes('id="auto-split"') &&
      homeHtml.includes('id="live-kurs"'),
    'Expected all navbar anchor sections (#simulasi-xray, #auto-split, #live-kurs) to exist in / DOM'
  );
  assert.ok(
    homeHtml.includes('Jeda 3D'),
    'Expected 44px 3D particle pause control (Jeda 3D) on / per R-39'
  );
  assert.ok(
    homeHtml.includes('href="/login?next=%2Fdashboard%3Fcorridor%3DUSD"'),
    'Expected unauthenticated Mulai Transaksi CTA on / to point to /login?next=/dashboard?corridor=USD'
  );
  assert.ok(
    homeHtml.includes('/logo_KirimUtuh.png') &&
      homeHtml.includes('/images/landing-bg.webp') &&
      homeHtml.includes('/images/landing-bg-light.webp') &&
      /fetchpriority="high"/i.test(homeHtml),
    'Expected owner logo (/logo_KirimUtuh.png) and dual dark/light backgrounds in / HTML'
  );

  const logoRes = await fetch(`${baseUrl}/logo_KirimUtuh.png`);
  assert.equal(logoRes.status, 200, 'Expected HTTP 200 on /logo_KirimUtuh.png');
  assert.match(logoRes.headers.get('content-type') ?? '', /image\/png/i);

  const bgRes = await fetch(`${baseUrl}/images/landing-bg.webp`);
  assert.equal(bgRes.status, 200, 'Expected HTTP 200 on /images/landing-bg.webp');
  assert.match(bgRes.headers.get('content-type') ?? '', /image\/webp/i);

  const bgLightRes = await fetch(`${baseUrl}/images/landing-bg-light.webp`);
  assert.equal(bgLightRes.status, 200, 'Expected HTTP 200 on /images/landing-bg-light.webp');
  assert.match(bgLightRes.headers.get('content-type') ?? '', /image\/webp/i);
  console.log('   - / SSR HTML, landmarks, single <h1>, logo & dual dark/light blur backgrounds, 3D pause control & zero em-dash PASSED.');

  console.log('1b) Verifying Auth Pages (/login & /register) and Mandatory /dashboard Auth Gate...');
  const loginPageRes = await fetch(`${baseUrl}/login`);
  assert.equal(loginPageRes.status, 200, 'Expected HTTP 200 on /login');
  const loginHtml = await loginPageRes.text();
  assert.equal((loginHtml.match(/<h1[\s>]/g) ?? []).length, 1, 'Expected single <h1> on /login');
  assert.ok(
    loginHtml.includes('Belum punya akun? Daftar'),
    'Expected "Belum punya akun? Daftar" link on /login'
  );
  assert.ok(!loginHtml.includes('\u2014'), 'Expected zero em-dash on /login');

  const regPageRes = await fetch(`${baseUrl}/register`);
  assert.equal(regPageRes.status, 200, 'Expected HTTP 200 on /register');
  const regHtml = await regPageRes.text();
  assert.equal((regHtml.match(/<h1[\s>]/g) ?? []).length, 1, 'Expected single <h1> on /register');
  assert.ok(!regHtml.includes('\u2014'), 'Expected zero em-dash on /register');

  const unauthDashRes = await fetch(`${baseUrl}/dashboard?corridor=SAR`, {
    redirect: 'manual',
  });
  assert.ok(
    [302, 303, 307, 308].includes(unauthDashRes.status),
    `Expected unauthenticated /dashboard to redirect, got ${unauthDashRes.status}`
  );
  const redirectLocation = unauthDashRes.headers.get('location') ?? '';
  assert.ok(
    redirectLocation.includes('/login') && redirectLocation.includes('next='),
    `Expected redirect location to point to /login?next=..., got "${redirectLocation}"`
  );
  console.log('   - /login, /register & unauthenticated /dashboard -> /login redirect PASSED.');

  console.log('1c) Verifying New Account Registration, Profile Update, PIN Guard & Logout Flow...');
  const regJar = new Map<string, string>();
  const tempEmail = `qa.auth.${Date.now()}@kirimutuh.id`;
  const regApiRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Raka Pratama',
      email: tempEmail,
      password: 'PasswordKuat2027!',
      role: 'sender',
      countryCode: 'JP',
      pin: '246810',
    }),
  });
  assert.equal(regApiRes.status, 201, 'Expected HTTP 201 from POST /api/auth/register');
  const regApiJson = await regApiRes.json();
  assert.equal(regApiJson.ok, true);
  assert.equal(regApiJson.user.has_pin, true);
  const createdUserId = regApiJson.user.id as string;
  let regCookieHeader = mergeSetCookies(regJar, regApiRes.headers.getSetCookie());
  assert.ok(regCookieHeader.length > 0, 'Expected session cookies after registration');

  const patchProfileRes = await fetch(`${baseUrl}/api/auth/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: regCookieHeader,
    },
    body: JSON.stringify({
      fullName: 'Raka Pratama Tokyo',
      countryCode: 'SG',
      role: 'seeker',
    }),
  });
  assert.equal(patchProfileRes.status, 200, 'Expected HTTP 200 from PATCH /api/auth/me');
  const patchProfileJson = await patchProfileRes.json();
  assert.equal(patchProfileJson.ok, true);
  assert.equal(patchProfileJson.user.full_name, 'Raka Pratama Tokyo');
  assert.equal(patchProfileJson.user.country_code, 'SG');
  assert.equal(patchProfileJson.user.role, 'seeker');
  assert.ok(
    Array.isArray(patchProfileJson.security_logs) &&
      patchProfileJson.security_logs.some(
        (l: { event_type: string }) => l.event_type === 'PROFILE_UPDATED'
      ),
    'Expected PROFILE_UPDATED entry in security_logs'
  );

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: regCookieHeader },
  });
  assert.equal(logoutRes.status, 200);
  regCookieHeader = mergeSetCookies(regJar, logoutRes.headers.getSetCookie());

  const afterLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: regCookieHeader ? { Cookie: regCookieHeader } : {},
  });
  assert.equal(afterLogoutMe.status, 401, 'Expected 401 on /api/auth/me after logout');

  // Clean up temporary QA user so seed data remains pristine
  const admin = createSupabaseAdminClient();
  await admin.from('security_audit_logs').delete().eq('user_id', createdUserId);
  await admin.auth.admin.deleteUser(createdUserId);
  console.log('   - Register -> Profile PATCH -> Security Log -> Logout -> Cleanup PASSED.');

  console.log('1d) Verifying Authenticated /dashboard & All 6 Views (incl. Neo-Bank Sidebar & Profil Saya)...');
  const demoJar = new Map<string, string>();
  const demoLoginRes = await fetch(`${baseUrl}/api/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ persona: 'sender' }),
  });
  assert.equal(demoLoginRes.status, 200, 'Expected 200 on explicit demo-login');
  const demoCookieHeader = mergeSetCookies(demoJar, demoLoginRes.headers.getSetCookie());

  // Authenticated /login should redirect straight to /dashboard
  const authLoginRedirect = await fetch(`${baseUrl}/login`, {
    headers: { Cookie: demoCookieHeader },
    redirect: 'manual',
  });
  assert.ok(
    [302, 303, 307, 308].includes(authLoginRedirect.status),
    'Expected authenticated /login request to redirect to /dashboard'
  );

  // Authenticated / should render direct /dashboard?corridor=USD CTA instead of /login
  const authHomeRes = await fetch(`${baseUrl}/`, {
    headers: { Cookie: demoCookieHeader },
  });
  assert.equal(authHomeRes.status, 200);
  const authHomeHtml = await authHomeRes.text();
  assert.ok(
    authHomeHtml.includes('href="/dashboard?corridor=USD"') &&
      authHomeHtml.includes('Buka Ruang Transaksi'),
    'Expected authenticated / to point CTA directly to /dashboard?corridor=USD'
  );

  const dashViews = [
    '/dashboard',
    '/dashboard?view=swap&corridor=SAR',
    '/dashboard?view=wallets',
    '/dashboard?view=splits',
    '/dashboard?view=ledger',
    '/dashboard?view=profile',
  ];

  for (const dashPath of dashViews) {
    const dRes = await fetch(`${baseUrl}${dashPath}`, {
      headers: { Cookie: demoCookieHeader },
    });
    assert.equal(dRes.status, 200, `Expected HTTP 200 on authenticated ${dashPath}`);
    const dHtml = await dRes.text();
    assert.match(dHtml, /<aside/, `Expected sidebar <aside> on ${dashPath}`);
    assert.match(dHtml, /<header/, `Expected top <header> on ${dashPath}`);
    assert.match(dHtml, /<main/, `Expected <main> on ${dashPath}`);
    assert.ok(
      dHtml.includes('Selamat datang,') && dHtml.includes('Profil Saya'),
      `Expected Neo-Bank greeting card & Profil Saya nav on ${dashPath}`
    );
    assert.ok(
      dHtml.includes('ku-liquid-card'),
      `Expected Liquid Glass cards (.ku-liquid-card) rendered on ${dashPath}`
    );
    assert.ok(
      !dHtml.includes('\u2014'),
      `Expected zero em-dash characters in rendered ${dashPath} HTML`
    );
  }
  console.log('   - Authenticated /dashboard and all 6 dynamic views (incl. ?view=profile) PASSED.');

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

  console.log('\nALL PUBLIC, AUTH GATE, PROFILE & FUMADOCS ROUTE VERIFICATIONS PASSED!');
}

verifyPublicRoutes().catch((err) => {
  console.error('PUBLIC ROUTE VERIFICATION FAILED:', err);
  process.exit(1);
});
