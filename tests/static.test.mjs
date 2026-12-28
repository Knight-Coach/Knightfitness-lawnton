// Checks the built site (dist/) without a browser: every Lawnton route exists, every
// page has its own SEO metadata and the tracking script, no AstroWind demo content
// survived, vercel.json keeps the live site's redirects and headers, and every local
// image/video the HTML references was shipped. Run `npm run build` first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SITE = 'https://www.knightfitness-lawnton.com.au';

// route -> built file (Astro build.format: 'file'; Vercel cleanUrls serves /x from x.html)
const ROUTES = {
  '/': 'index.html',
  '/about': 'about.html',
  '/contact': 'contact.html',
  '/reviews': 'reviews.html',
  '/privacy': 'privacy.html',
  '/thank-you': 'thank-you.html',
  '/404': '404.html',
  '/programs': 'programs.html',
  '/programs/mens': 'programs/mens.html',
  '/programs/womens': 'programs/womens.html',
  '/programs/bootcamp': 'programs/bootcamp.html',
  '/programs/youth': 'programs/youth.html',
  '/womens-club': 'womens-club.html',
  '/42-hard': '42-hard.html',
  '/redcarpetevent': 'redcarpetevent.html',
  '/5rm': '5rm.html',
};
// Pages that are not normal site pages: the 5RM gym-TV app and the Young Knights redirect.
const SPECIAL = new Set(['/5rm', '/programs/youth']);
// As on the live site.
const NOINDEX = { '/thank-you': 'noindex, follow', '/404': 'noindex', '/5rm': 'noindex, nofollow', '/programs/youth': 'noindex, follow', '/42-hard': 'noindex, follow' };
const ENQUIRY_URL = 'https://knight-agent.vercel.app/form/enquiry?embed=1&site=lawnton';

const html = Object.fromEntries(
  Object.entries(ROUTES).map(([route, file]) => [route, existsSync(join(DIST, file)) ? readFileSync(join(DIST, file), 'utf8') : ''])
);
const decode = (s) =>
  s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const metaContent = (doc, attr, name) => {
  const tag = doc.match(new RegExp(`<meta[^>]*${attr}="${name}"[^>]*>`, 'i'))?.[0];
  return tag ? decode(tag.match(/content="([^"]*)"/i)?.[1] ?? '') : null;
};
const title = (doc) => decode(doc.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? '');
const canonical = (doc) => {
  const tag = doc.match(/<link\b[^>]*rel="canonical"[^>]*>/i)?.[0];
  return tag ? decode(tag.match(/href="([^"]*)"/i)?.[1] ?? '') : null;
};
/** Tags named `tag` whose attributes include every [name, value-regex] pair, in any order. */
const findTags = (doc, tag, attrs) =>
  (doc.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi')) || []).filter((t) => attrs.every(([n, v]) => new RegExp(`\\b${n}(="${v}")?(?=[\\s>/])`, 'i').test(t)));

test('dist/ contains every Lawnton route plus sitemap, robots and favicon', () => {
  assert.ok(existsSync(DIST), 'dist/ is missing — run `npm run build` first');
  for (const [route, file] of Object.entries(ROUTES)) assert.ok(existsSync(join(DIST, file)), `${route}: dist/${file} is missing`);
  for (const f of ['sitemap-index.xml', 'robots.txt', 'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'og-image.jpg']) {
    assert.ok(existsSync(join(DIST, f)), `dist/${f} is missing`);
  }
});

test('sitemap lists the indexable pages only, and robots.txt points to it', () => {
  const index = readFileSync(join(DIST, 'sitemap-index.xml'), 'utf8');
  const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, ''));
  assert.ok(files.length > 0, 'sitemap-index.xml lists no sitemaps');
  const locs = files.flatMap((f) => [...readFileSync(join(DIST, f), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
  for (const route of ['/', '/about', '/contact', '/reviews', '/privacy', '/programs', '/programs/mens', '/programs/womens', '/programs/bootcamp', '/womens-club']) {
    assert.ok(locs.includes(route === '/' ? SITE : SITE + route), `sitemap is missing ${route}`);
  }
  for (const route of ['/thank-you', '/404', '/5rm', '/programs/youth', '/42-hard']) {
    assert.ok(!locs.includes(SITE + route), `sitemap must not list ${route}`);
  }
  assert.ok(locs.every((l) => l.startsWith(SITE) && (l === SITE || !l.endsWith('/'))), 'sitemap URLs must be absolute with no trailing slash');
  const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
  assert.match(robots, /^Sitemap: https:\/\/www\.knightfitness-lawnton\.com\.au\/sitemap-index\.xml$/m);
});

test('every page has a unique title and description, a canonical URL, Open Graph and Twitter tags', () => {
  const titles = new Map();
  const descriptions = new Map();
  for (const [route, doc] of Object.entries(html)) {
    const t = title(doc);
    const d = metaContent(doc, 'name', 'description');
    assert.ok(t.length > 10, `${route}: missing <title>`);
    assert.ok(d && d.length > 30, `${route}: missing meta description`);
    assert.ok(!titles.has(t), `${route}: title duplicates ${titles.get(t)}`);
    assert.ok(!descriptions.has(d), `${route}: description duplicates ${descriptions.get(d)}`);
    titles.set(t, route);
    descriptions.set(d, route);
    assert.match(doc, /<html[^>]*lang="en/i, `${route}: <html lang> missing`);
    assert.match(doc, /<meta[^>]*name="viewport"/i, `${route}: viewport meta missing`);
    if (SPECIAL.has(route)) continue;

    const c = canonical(doc);
    assert.equal(c, route === '/' ? SITE + '/' : SITE + route, `${route}: canonical`);
    assert.equal(metaContent(doc, 'property', 'og:url'), c, `${route}: og:url should match the canonical`);
    for (const p of ['og:title', 'og:description', 'og:type', 'og:site_name', 'og:image']) {
      assert.ok(metaContent(doc, 'property', p), `${route}: ${p} missing`);
    }
    assert.ok(metaContent(doc, 'property', 'og:image').startsWith(SITE + '/'), `${route}: og:image must be absolute`);
    for (const n of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
      assert.ok(metaContent(doc, 'name', n), `${route}: ${n} missing`);
    }
  }
});

test('noindex pages say so; every other page is indexable', () => {
  for (const [route, doc] of Object.entries(html)) {
    const robots = metaContent(doc, 'name', 'robots');
    if (NOINDEX[route]) assert.equal(robots, NOINDEX[route], `${route}: robots meta`);
    else assert.ok(!robots || !/noindex/.test(robots), `${route} must be indexable`);
  }
});

test('GA4 + Meta tracking script loads in <head> of every page', () => {
  for (const [route, doc] of Object.entries(html)) {
    const head = doc.slice(0, doc.indexOf('</head>'));
    const tags = findTags(head, 'script', [['src', '/assets/kf-tracking\\.js\\?v=2'], ['async', '']]);
    assert.equal(tags.length, 1, `${route}: kf-tracking.js (async) should be in <head> exactly once`);
  }
  const js = readFileSync(join(DIST, 'assets/kf-tracking.js'), 'utf8');
  assert.match(js, /GA4_ID = 'G-LPDJZ1128B'/);
  assert.match(js, /META_PIXEL_ID = '408666429737807'/);
});

test('pages embedding the Knight Admin enquiry form load enquiry-form.js and use the exact Lawnton URL', () => {
  const expectations = {
    '/': [ENQUIRY_URL],
    '/contact': null, // checked for the base URL below
    '/programs/mens': null,
    '/programs/womens': null,
  };
  for (const [route, doc] of Object.entries(html)) {
    const frames = [...doc.matchAll(/<iframe[^>]*src="(https:\/\/knight-agent\.vercel\.app\/form\/enquiry[^"]*)"/g)].map((m) => decode(m[1]));
    if (!frames.length) continue;
    assert.equal(findTags(doc, 'script', [['src', '/components/enquiry-form\\.js\\?v=4']]).length, 1, `${route}: embeds the enquiry form but not enquiry-form.js`);
    for (const f of frames) assert.ok(f.startsWith(ENQUIRY_URL), `${route}: unexpected enquiry URL ${f}`);
    if (expectations[route]) assert.deepEqual(frames, expectations[route], `${route}: enquiry iframe URL`);
  }
  assert.ok(/program=mens-club/.test(decode(html['/programs/mens'])), '/programs/mens: program=mens-club enquiry form missing');
  assert.ok(/program=womens-club/.test(decode(html['/programs/womens'])), '/programs/womens: program=womens-club enquiry form missing');
  assert.match(html['/programs/mens'], /data-program="mens-club"/);
});

test('third-party embeds are preserved exactly', () => {
  const wc = decode(html['/womens-club']);
  assert.ok(wc.includes('https://api.leadconnectorhq.com/widget/booking/FfdgqBU0vOOHp5l0Riuy'), '/womens-club booking iframe');
  assert.ok(wc.includes('/assets/lov/videos/womens-club-hannah.mp4'), "/womens-club Hannah's video");
  assert.ok(wc.includes('https://www.google.com/maps?q=664+Gympie+Road,+Lawnton+QLD+4501&output=embed'), '/womens-club Google Maps embed');
  const hard = decode(html['/42-hard']);
  assert.ok(hard.includes('https://api.leadconnectorhq.com/widget/form/0FAMUVKPH48B1AQR75Mu'), '/42-hard form iframe');
  assert.ok(hard.includes('https://link.msgsndr.com/js/form_embed.js'), '/42-hard form_embed.js');
  for (const route of ['/', '/contact']) assert.ok(/google\.com\/maps\/embed/.test(html[route]), `${route}: Google Maps embed`);
  const mens = html['/programs/mens'];
  for (const v of ['mens-hero-480.mp4', 'mens-hero-720.mp4', 'mens-story-busy-men-720.mp4', 'mens-member-story-720.mp4']) {
    assert.ok(mens.includes(`/assets/lov/mens/video/${v}`), `/programs/mens: ${v}`);
  }
  assert.ok(html['/programs/womens'].includes('/assets/lov/videos/womens-club-hannah.mp4'), '/programs/womens: Hannah video');
  assert.ok(!/\.\.\/assets\//.test(html['/programs/womens']), '/programs/womens: use absolute /assets/ paths');
});

test('iframes have titles, images have alt text, one <h1> per page', () => {
  for (const [route, doc] of Object.entries(html)) {
    for (const f of doc.match(/<iframe\b[^>]*>/g) || []) assert.match(f, /\btitle="[^"]+"/, `${route}: iframe without title: ${f.slice(0, 120)}`);
    for (const img of doc.match(/<img\b[^>]*>/g) || []) assert.match(img, /\balt="/, `${route}: img without alt: ${img.slice(0, 140)}`);
    if (route === '/5rm') continue; // React renders its heading client-side
    const h1 = (doc.match(/<h1\b/g) || []).length;
    assert.equal(h1, 1, `${route}: expected one <h1>, found ${h1}`);
  }
});

test('the homepage and Women\'s Club page ship no React/Babel runtime', () => {
  for (const route of ['/', '/womens-club', '/about', '/contact', '/reviews', '/programs', '/programs/mens', '/programs/womens', '/programs/bootcamp']) {
    assert.ok(!/react(-dom)?[.-][\d.]*.*\.js|babel/i.test(html[route].match(/<script[^>]*src="[^"]*"/g)?.join(' ') || ''), `${route} loads React/Babel`);
  }
  const rm = html['/5rm'];
  for (const s of ['/5rm/board.css', '/5rm/board-core.js', '/components/FiveRMBoard.jsx', '/assets/vendor/react-18.3.1.production.min.js', '/assets/vendor/react-dom-18.3.1.production.min.js', '/assets/vendor/babel-standalone-7.29.0.min.js']) {
    assert.ok(rm.includes(s), `/5rm must load ${s}`);
  }
  assert.ok(!/class="nav-wrapper"|class="kf-foot"/.test(rm), '/5rm must not have the site header/footer');
});

test('/programs/youth forwards to Young Knights with an accessible fallback', () => {
  const doc = html['/programs/youth'];
  assert.equal(findTags(doc, 'meta', [['http-equiv', 'refresh'], ['content', '0; url=https://www\\.youngknights\\.com\\.au']]).length, 1, 'meta refresh');
  assert.match(doc, /window\.location\.replace\(['"]https:\/\/www\.youngknights\.com\.au['"]\)/);
  assert.match(doc, /<a href="https:\/\/www\.youngknights\.com\.au"[^>]*>youngknights\.com\.au<\/a>/);
});

test('no AstroWind demo content is left in the build or the source', () => {
  const banned = /AstroWind|arthelokyo|Lorem ipsum|onwidget/i;
  const walk = (dir) =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  for (const file of walk(DIST).filter((f) => /\.(html|xml|txt|css)$/.test(f) || (f.includes('_astro') && f.endsWith('.js')))) {
    const m = readFileSync(file, 'utf8').match(banned);
    assert.ok(!m, `${file.replace(ROOT, '')} contains "${m?.[0]}"`);
  }
  for (const gone of ['src/pages/homes', 'src/pages/landing', 'src/data/post', 'src/pages/rss.xml.ts', 'src/pages/pricing.astro', 'src/pages/services.astro', 'src/pages/terms.md', 'public/decapcms']) {
    assert.ok(!existsSync(join(ROOT, gone)), `${gone} should have been removed`);
  }
});

test('vercel.json: Astro build, clean URLs, the live redirects and the security/caching headers', () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(cfg.framework, 'astro');
  assert.equal(cfg.buildCommand, 'npm run build');
  assert.equal(cfg.outputDirectory, 'dist');
  assert.equal(cfg.cleanUrls, true);
  assert.equal(cfg.trailingSlash, false);
  const redirects = Object.fromEntries(cfg.redirects.map((r) => [r.source, [r.destination, r.permanent]]));
  assert.deepEqual(redirects, {
    '/home': ['/', true],
    '/42hard': ['/42-hard', false],
    '/42-hard-challenge': ['/42-hard', false],
    '/challenge': ['/42-hard', false],
    '/message-received': ['/thank-you', false],
    '/message-received.html': ['/thank-you', false],
    '/thankyou': ['/thank-you', false],
    '/thanks': ['/thank-you', false],
  });
  const headers = (source) => Object.fromEntries((cfg.headers.find((h) => h.source === source)?.headers || []).map((h) => [h.key, h.value]));
  assert.deepEqual(headers('/(.*)'), {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  });
  const immutable = 'public, max-age=31536000, immutable';
  assert.equal(headers('/_astro/(.*)')['Cache-Control'], immutable);
  assert.equal(headers('/assets/(.*)')['Cache-Control'], immutable);
  assert.equal(headers('/(.*)\\.(js|css|svg|png|jpg|jpeg|webp|ico|woff2|mp4|vtt)')['Cache-Control'], immutable);
  assert.equal(headers('/thank-you')['X-Robots-Tag'], 'noindex');
});

test('astro.config.ts sets the site URL and no trailing slashes', () => {
  const src = readFileSync(join(ROOT, 'astro.config.ts'), 'utf8');
  assert.match(src, /site: 'https:\/\/www\.knightfitness-lawnton\.com\.au'/);
  assert.match(src, /trailingSlash: 'never'/);
  const yaml = readFileSync(join(ROOT, 'src/config.yaml'), 'utf8');
  assert.match(yaml, /site: 'https:\/\/www\.knightfitness-lawnton\.com\.au'/);
  assert.match(yaml, /trailingSlash: false/);
});

test('every local image, video, poster, script and stylesheet the HTML references exists in dist/', () => {
  const missing = [];
  for (const [route, doc] of Object.entries(html)) {
    const refs = new Set();
    for (const m of doc.matchAll(/\b(?:src|href|poster|data-src|data-lazysrc)="(\/[^"#?]*)[^"]*"/g)) refs.add(m[1]);
    for (const m of doc.matchAll(/\b(?:srcset|imagesrcset)="([^"]*)"/g)) for (const part of m[1].split(',')) refs.add(part.trim().split(/\s+/)[0]);
    for (const m of doc.matchAll(/url\((?:&quot;|['"])?(\/[^)'"&]+)/g)) refs.add(m[1]);
    for (const ref of refs) {
      if (!ref.startsWith('/') || ref.startsWith('//')) continue;
      // Page links (no extension) are checked by the route test; only check files.
      if (!/\.[a-z0-9]{2,5}$/i.test(ref)) continue;
      const path = decodeURIComponent(ref);
      if (!existsSync(join(DIST, path))) missing.push(`${route}: ${ref}`);
    }
  }
  assert.deepEqual(missing, [], 'referenced files missing from dist/');
});

test('internal links point at real pages', () => {
  const routes = new Set(Object.keys(ROUTES));
  const bad = [];
  for (const [route, doc] of Object.entries(html)) {
    for (const m of doc.matchAll(/<a\b[^>]*href="(\/[^"#?]*)/g)) {
      const p = m[1];
      if (p === '/' || /\.[a-z0-9]{2,5}$/i.test(p)) continue;
      if (!routes.has(p.replace(/\/$/, ''))) bad.push(`${route} → ${p}`);
    }
    assert.ok(!/href="[^"]*\.html"/.test(doc.replace(/<script[\s\S]*?<\/script>/g, '')), `${route}: links to a .html URL`);
  }
  assert.deepEqual(bad, []);
});

/** What a visitor or a search result can read: visible text, plus title, meta description and alt text. */
const readableText = (doc) => {
  const body = doc
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/i, ' ');
  const alts = [...body.matchAll(/\balt="([^"]*)"/g)].map((m) => m[1]);
  const text = body.replace(/<[^>]+>/g, ' ');
  return decode([title(doc), metaContent(doc, 'name', 'description') || '', ...alts, text].join('\n')).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&mdash;/g, '\u2014');
};

test('the homepage has no em dashes in its visible text, title, meta description or alt text', () => {
  const doc = html['/'];
  const text = readableText(doc);
  const hits = [...text.matchAll(/.{0,40}—.{0,40}/g)].map((m) => m[0].trim());
  assert.deepEqual(hits, [], 'em dashes (—) on the homepage');
  assert.ok(!/—/.test(title(doc)), 'em dash in <title>');
  assert.ok(!/—/.test(metaContent(doc, 'name', 'description')), 'em dash in the meta description');
});

/** The real Google reviews listed on /reviews (src/pages/reviews.astro): [{ name, date, text }]. */
const REAL_REVIEWS = (() => {
  const src = readFileSync(join(ROOT, 'src/pages/reviews.astro'), 'utf8');
  const start = src.indexOf('var REVIEWS = [');
  assert.ok(start > 0, 'REVIEWS list not found in src/pages/reviews.astro');
  return Function(`return ${src.slice(start + 'var REVIEWS = '.length, src.indexOf('];', start) + 1)}`)();
})();

test('homepage reviews are real Google reviews from /reviews, quoted word for word', () => {
  const real = REAL_REVIEWS;
  const cards = [...html['/'].matchAll(/<li class="kh-review"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  assert.ok(cards.length >= 3 && cards.length <= 6, `expected 3 to 6 homepage reviews, found ${cards.length}`);
  for (const card of cards) {
    const name = decode(card.match(/class="kh-review-name"[^>]*>([^<]*)</)?.[1] ?? '').trim();
    const quote = decode(card.match(/<blockquote[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '')
      .replace(/&ldquo;|&#8220;/g, '“')
      .replace(/&rdquo;|&#8221;/g, '”')
      .trim()
      .replace(/^[“"]|[”"]$/g, '');
    assert.ok(real.some((r) => r.name === name && r.text === quote), `homepage review from "${name}" does not match /reviews word for word`);
  }
});

test('the homepage timetable at #schedule keeps every Lawnton session time and note', () => {
  const doc = html['/'];
  const section = doc.match(/<section[^>]*id="schedule"[\s\S]*?<\/section>/)?.[0] ?? '';
  assert.ok(section, '#schedule section missing');
  const text = decode(section.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  const expect = [
    'Monday – Friday Same times every weekday',
    'Mornings 4:50 AM 5:40 AM 6:30 AM 7:30 AM Mon, Wed, Fri only 9:30 AM',
    'Afternoons & Evenings 4:00 PM 4:50 PM 5:40 PM 6:30 PM Mon–Thu only',
    'Weekend Mornings only',
    'Saturday 5:30 AM 6:30 AM 7:30 AM 8:30 AM 9:15 AM',
    'Sunday 7:00 AM',
    "Weekday times stay the same Monday to Friday, so it's easy to lock training into your routine.",
    'All sessions are coach-led from start to finish · Scaled to your level',
  ];
  for (const e of expect) assert.ok(text.includes(e), `timetable is missing "${e}"`);
  for (const id of ['id="top"', 'id="contact"', 'id="programs"']) assert.ok(doc.includes(id), `homepage is missing ${id}`);
  assert.ok(!/href="#(?!top"|contact"|schedule"|programs"|reviews"|main")[^"]*"/.test(doc.replace(/<script[\s\S]*?<\/script>/g, '')), 'homepage links to an anchor that is not on the page');
});

test('/contact review cards are real Google reviews from /reviews, quoted word for word', () => {
  const cards = [...html['/contact'].matchAll(/<article class="gr-card"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => m[1]);
  assert.equal(cards.length, 6, 'expected 6 review cards on /contact');
  for (const card of cards) {
    const name = decode(card.match(/class="gr-card-name"[^>]*>([^<]*)</)?.[1] ?? '').trim();
    const quote = decode(card.match(/class="gr-card-text"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '').trim();
    assert.ok(REAL_REVIEWS.some((r) => r.name === name && r.text === quote), `/contact review from "${name}" does not match /reviews word for word`);
  }
});

// Made-up reviewer names from earlier versions of the homepage and /contact.
const PLACEHOLDER_REVIEWERS = [
  'Anna Wilson', 'Teresa Santos', 'Natalie Bridge', 'Emily Mathews', 'Abigail Dela Cruz', 'Paul Welding', 'Sarah McKenzie',
  'Mark Thompson', 'Lisa Kowalski', 'James Hartley', 'Rachel Moore', 'Daniel Curtis', 'Mick Thompson', 'Em Richardson', 'Dave Patterson',
];

test('no page shows a placeholder reviewer name that is not a real reviewer on /reviews', () => {
  const realNames = new Set(REAL_REVIEWS.map((r) => r.name));
  const fake = PLACEHOLDER_REVIEWERS.filter((n) => !realNames.has(n));
  assert.ok(fake.length >= 13, 'most placeholder names are not real reviewers');
  for (const [route, doc] of Object.entries(html)) {
    if (route === '/reviews') continue;
    for (const n of fake) assert.ok(!doc.includes(n), `${route} still shows placeholder reviewer "${n}"`);
  }
  // Natalie Bridge's review is real; wherever it is quoted it must use the full /reviews wording.
  const natalie = REAL_REVIEWS.find((r) => r.name === 'Natalie Bridge').text;
  for (const route of ['/programs/womens', '/womens-club']) {
    const text = readableText(html[route]).replace(/\s+/g, ' ');
    if (text.includes('Natalie Bridge')) assert.ok(text.includes(natalie), `${route}: Natalie Bridge's review is not word for word`);
  }
});

test('every Google review count on every page says 365 (never 350+ or 500+)', () => {
  const countRe = /\b(\d{3})\+?\s+(?:google\s+|five-star\s+|5-star\s+)*reviews\b|\brated 5\.0 by (\d{3})\+?/gi;
  const bad = [];
  for (const [route, doc] of Object.entries(html)) {
    const text = [readableText(doc), metaContent(doc, 'property', 'og:description') || '', metaContent(doc, 'name', 'twitter:description') || '']
      .join('\n')
      .replace(/\s+/g, ' ');
    for (const m of text.matchAll(countRe)) if ((m[1] || m[2]) !== '365') bad.push(`${route}: "${m[0]}"`);
    if (/\b(350|500)\+\s*(?:google\s+|five-star\s+)*reviews/i.test(text)) bad.push(`${route}: 350+/500+ reviews`);
    for (const m of doc.matchAll(/"(?:reviewCount|ratingCount)"\s*:\s*"?(\d+)/g)) if (m[1] !== '365') bad.push(`${route}: JSON-LD count ${m[1]}`);
  }
  assert.deepEqual(bad, []);
  // Spot checks on the pages that used to say 350+ / 500+.
  for (const route of ['/', '/about', '/contact', '/programs/mens', '/programs/bootcamp'])
    assert.match(readableText(html[route]).replace(/\s+/g, ' '), /365\+ (?:Five-Star )?reviews/i, `${route} shows 365+ reviews`);
});

test('the homepage advertises no price', () => {
  const doc = html['/'];
  const hits = [...readableText(doc).matchAll(/.{0,30}\$\s?\d.{0,30}/g)].map((m) => m[0].trim());
  assert.deepEqual(hits, [], 'dollar price in homepage text');
  assert.ok(!/\$\s?\d/.test(doc), 'dollar figure anywhere in the homepage HTML');
  assert.ok(!/\/\s?wk\b|per week/i.test(readableText(doc)), 'weekly price wording on the homepage');
});

test('footers link the sister sites: Knight Fitness Morayfield and Young Knights', () => {
  const links = [
    ['https://www.knightfitness-morayfield.com.au/', 'Knight Fitness Morayfield'],
    ['https://www.youngknights.com.au/', 'Young Knights'],
  ];
  for (const [route, doc] of Object.entries(html)) {
    if (!/<footer\b/.test(doc) || SPECIAL.has(route)) continue;
    const footer = doc.match(/<footer\b[\s\S]*<\/footer>/)?.[0] ?? '';
    if (!footer.includes('kf-foot') && route !== '/') continue;
    for (const [href, text] of links) {
      const a = (footer.match(new RegExp(`<a\\b[^>]*href="${href.replace(/[.\/]/g, '\\$&')}"[^>]*>([^<]*)</a>`, 'g')) || [])[0];
      assert.ok(a, `${route}: footer has no link to ${href}`);
      assert.ok(a.includes(text), `${route}: footer link to ${href} should read "${text}"`);
      assert.match(a, /rel="noopener noreferrer"/, `${route}: ${href} needs rel="noopener noreferrer"`);
    }
  }
  assert.ok(!html['/'].includes('knightfitness-morayfield.com.au/home'), 'old Morayfield /home URL is gone');
});
