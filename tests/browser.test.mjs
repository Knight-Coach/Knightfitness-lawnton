// Renders the built site (dist/) in headless Chromium against a local server that
// mirrors Vercel's cleanUrls / trailingSlash / redirects / 404 handling.
// Run `npm run build` first. Needs `npx playwright install chromium`.
//
// No third-party host is contacted: every request that isn't to the local server is
// aborted, except Knight Admin's enquiry form, which is answered by a small stand-in
// that behaves like the real one (posts its height, and {submitted: true} when sent).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { listen } from '../scripts/serve-dist.mjs';

const ROUTES = [
  '/',
  '/about',
  '/contact',
  '/reviews',
  '/privacy',
  '/thank-you',
  '/404',
  '/programs',
  '/programs/mens',
  '/programs/womens',
  '/programs/bootcamp',
  '/womens-club',
  '/42-hard',
  '/redcarpetevent',
];
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};
// Pages with the shared site header (desktop nav + hamburger drawer).
const WITH_SITE_NAV = ['/', '/about', '/contact', '/reviews', '/privacy', '/thank-you', '/programs', '/programs/mens', '/programs/womens', '/programs/bootcamp'];

const FORM_ORIGIN = 'https://knight-agent.vercel.app';
const FAKE_FORM = `<!doctype html><html lang="en"><title>Enquiry</title><body><button id="send">Send</button><script>
  parent.postMessage({ type: 'kf-form', height: 731 }, '*');
  document.getElementById('send').onclick = () => parent.postMessage({ type: 'kf-form', height: 240, submitted: true }, '*');
</script></body></html>`;

let server;
let base;
let browser;

before(async () => {
  const s = await listen(0);
  server = s.server;
  base = s.url;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

const isLocal = (u) => u.startsWith(base) || u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank';

async function open(path, viewport = VIEWPORTS.desktop, { waitUntil = 'load', reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const at = (m.location() && m.location().url) || '';
    // Blocked third-party requests (maps, analytics, booking widgets, Vimeo) are expected.
    if (/ERR_BLOCKED_BY_CLIENT|ERR_FAILED|ERR_ABORTED|net::/.test(m.text())) return;
    if (at && !isLocal(at)) return;
    errors.push(at ? `${m.text()} (${at})` : m.text());
  });
  await page.route(
    (u) => !isLocal(u.href),
    (route) => {
      const u = route.request().url();
      if (u.startsWith(`${FORM_ORIGIN}/form/enquiry`)) return route.fulfill({ contentType: 'text/html', body: FAKE_FORM });
      return route.abort('blockedbyclient');
    }
  );
  const response = await page.goto(base + path, { waitUntil });
  return { page, context, errors, response };
}

/** Scroll the whole page so lazy images, reveal animations and iframes run, then return to the top. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(innerHeight * 0.7));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 150));
    window.scrollTo(0, 0);
  });
  await settle(page);
}

/** Finish every transition and stop the marquees, so axe measures the resting colours
    rather than text caught half-way through a fade, a hover or the nav's scroll change. */
async function settle(page) {
  await page.waitForTimeout(150);
  await page.addStyleTag({
    content: '*,*::before,*::after{transition:none!important;animation-play-state:paused!important}',
  });
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
    }
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

async function axeReport(page, include) {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('iframe');
  if (include) builder.include(include);
  const results = await builder.analyze();
  const bad = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  return {
    count: bad.length,
    text: bad
      .map(
        (v) =>
          `${v.impact} ${v.id}: ${v.help}\n` +
          v.nodes
            .slice(0, 8)
            .map((n) => `    ${n.target.join(' ')} — ${(n.failureSummary || '').split('\n').slice(1).join(' ')}`)
            .join('\n')
      )
      .join('\n'),
  };
}

async function visibleImages(page) {
  await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((img) => (img.loading = 'eager')));
  const isShown = () =>
    [...document.images].filter((img) => {
      const r = img.getBoundingClientRect();
      const cs = getComputedStyle(img);
      const src = img.currentSrc || img.src;
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && src && src.startsWith(location.origin);
    });
  await page.waitForFunction(`(${isShown})().every((img) => img.complete)`, null, { timeout: 20000 });
  return page.evaluate(`(${isShown})().map((img) => ({ src: img.currentSrc || img.src, ok: img.complete && img.naturalWidth > 0 }))`);
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  for (const route of ROUTES) {
    test(`${route} @ ${name} ${viewport.width}px: status, axe WCAG 2.1 AA, no overflow, images load, no errors`, async () => {
      const { page, context, errors, response } = await open(route, viewport);
      try {
        // /404 requested directly may serve 404.html with either status; unknown paths are tested below.
        assert.ok(route === '/404' ? [200, 404].includes(response.status()) : response.status() === 200, `${route} status ${response.status()}`);
        await page.waitForSelector('h1');
        await scrollThrough(page);

        const axe = await axeReport(page);
        assert.equal(axe.count, 0, `axe found serious/critical violations on ${route} @ ${viewport.width}px:\n${axe.text}`);

        // The header again in its scrolled (solid) state.
        if (await page.locator('#main-nav').count()) {
          await page.evaluate(() => window.scrollTo(0, Math.min(1200, document.documentElement.scrollHeight)));
          await page.waitForFunction(() => document.getElementById('main-nav').classList.contains('scrolled') || scrollY < 61);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const nav = await axeReport(page, '#main-nav');
          assert.equal(nav.count, 0, `axe: scrolled header on ${route} @ ${viewport.width}px:\n${nav.text}`);
          await page.evaluate(() => window.scrollTo(0, 0));
        }

        const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
        assert.ok(overflow.sw <= overflow.cw + 1, `${route} @ ${viewport.width}px scrolls sideways: ${overflow.sw} > ${overflow.cw}`);

        const images = await visibleImages(page);
        const broken = images.filter((i) => !i.ok).map((i) => i.src);
        assert.deepEqual(broken, [], `${route} @ ${viewport.width}px has broken images`);

        assert.equal(await page.locator('h1').count(), 1, `${route} should have exactly one h1`);
        assert.deepEqual(errors, [], `${route} @ ${viewport.width}px logged errors`);
      } finally {
        await context.close();
      }
    });
  }
}

test('unknown paths get the 404 page with a 404 status; old URLs redirect', async () => {
  const { page, context, response } = await open('/this-page-does-not-exist');
  try {
    assert.equal(response.status(), 404);
    assert.match(await page.locator('h1').innerText(), /Rep Doesn't Exist/i);
    for (const [from, to] of [['/thanks', '/thank-you'], ['/42hard', '/42-hard'], ['/home', '/'], ['/about.html', '/about'], ['/about/', '/about']]) {
      const r = await page.goto(base + from);
      assert.equal(new URL(page.url()).pathname, to, `${from} should end at ${to}`);
      assert.equal(r.status(), 200);
    }
  } finally {
    await context.close();
  }
});

test('GA4 + Meta tracking and window.kfTrackLead load on every page', async () => {
  for (const route of [...ROUTES, '/5rm']) {
    const { page, context } = await open(route);
    try {
      await page.waitForFunction(() => typeof window.kfTrackLead === 'function', null, { timeout: 10000 });
      const t = await page.evaluate(() => ({
        ga: (window.dataLayer || []).map((x) => Array.from(x)),
        meta: ((window.fbq && window.fbq.queue) || []).map((x) => Array.from(x)),
        script: !!document.querySelector('head script[src^="/assets/kf-tracking.js?v=2"]'),
      }));
      assert.ok(t.script, `${route}: kf-tracking.js is not in <head>`);
      assert.ok(t.ga.some((c) => c[0] === 'config' && c[1] === 'G-LPDJZ1128B'), `${route}: GA4 config was not queued`);
      assert.ok(t.meta.some((c) => c[0] === 'init' && c[1] === '408666429737807'), `${route}: Meta Pixel init was not queued`);
      assert.ok(!t.ga.some((c) => c[0] === 'event' && c[1] === 'generate_lead'), `${route}: a lead fired on page load`);
    } finally {
      await context.close();
    }
  }
});

test('enquiry form iframes size themselves and send exactly one lead when submitted', async () => {
  for (const route of ['/', '/contact', '/programs/mens']) {
    const { page, context } = await open(route);
    try {
      const frame = page.locator('iframe[data-kf-form]').first();
      const src = await frame.getAttribute('src');
      assert.ok(src.startsWith('https://knight-agent.vercel.app/form/enquiry?embed=1&site=lawnton'), `${route}: form URL ${src}`);
      if (route === '/programs/mens') assert.match(src, /program=mens-club/);
      assert.ok(await frame.getAttribute('title'), `${route}: form iframe has no title`);
      await frame.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector('iframe[data-kf-form]').style.height === '731px', null, { timeout: 15000 });
      await page.frameLocator('iframe[data-kf-form]').first().locator('#send').click();
      await page.waitForFunction(() => (window.dataLayer || []).some((x) => x[0] === 'event' && x[1] === 'generate_lead'), null, { timeout: 10000 });
      await page.frameLocator('iframe[data-kf-form]').first().locator('#send').click();
      await page.waitForTimeout(300);
      const leads = await page.evaluate(() => (window.dataLayer || []).filter((x) => x[0] === 'event' && x[1] === 'generate_lead').length);
      assert.equal(leads, 1, `${route}: expected one generate_lead`);
    } finally {
      await context.close();
    }
  }
});

test('mobile menu opens and closes (button, Escape, link) on every page with the site header', async () => {
  for (const route of WITH_SITE_NAV) {
    const { page, context } = await open(route, VIEWPORTS.phone);
    try {
      const toggle = page.locator('.nav-toggle');
      const drawer = page.locator('#mobile-nav');
      assert.ok(await toggle.isVisible(), `${route}: hamburger not visible on phone`);
      assert.ok(!(await page.locator('.nav-links').isVisible()), `${route}: desktop links should be hidden on phone`);
      await toggle.click();
      await page.waitForFunction(() => document.getElementById('mobile-nav').classList.contains('open'));
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      await page.waitForTimeout(350);
      assert.ok(await drawer.locator('a[href="/about"]').isVisible(), `${route}: drawer links not visible`);
      await page.keyboard.press('Escape');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', `${route}: Escape should close the menu`);
      assert.equal(await drawer.evaluate((d) => d.inert), true, `${route}: closed drawer should be inert`);
      await toggle.click();
      await page.waitForTimeout(350);
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', `${route}: second click should close the menu`);
    } finally {
      await context.close();
    }
  }
  // Desktop: links visible, hamburger hidden, Programs dropdown opens on focus.
  const { page, context } = await open('/about', VIEWPORTS.desktop);
  try {
    assert.ok(await page.locator('.nav-links').isVisible());
    assert.ok(!(await page.locator('.nav-toggle').isVisible()));
    await page.locator('.nav-dropdown-trigger').focus();
    await page.waitForTimeout(300);
    assert.ok(await page.locator('.nav-dropdown-menu a[href="/programs/mens"]').isVisible(), 'Programs dropdown should open on focus');
  } finally {
    await context.close();
  }
});

test('skip link moves focus to the main content', async () => {
  const { page, context } = await open('/about');
  try {
    await page.keyboard.press('Tab');
    const skip = page.locator('a.kf-skip');
    assert.ok(await skip.evaluate((a) => a === document.activeElement), 'first Tab should focus the skip link');
    assert.ok(await skip.isVisible(), 'focused skip link should be visible');
    await page.keyboard.press('Enter');
    assert.match(page.url(), /#main$/);
  } finally {
    await context.close();
  }
});

test('homepage: FAQ accordion, reviews carousel and results pause work without React', async () => {
  const { page, context, errors } = await open('/');
  try {
    const scripts = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean));
    assert.ok(!scripts.some((s) => /react|babel|home-app/i.test(s)), `homepage loads ${scripts.join(', ')}`);

    const q0 = page.locator('#faq-q-0');
    const q1 = page.locator('#faq-q-1');
    await q0.scrollIntoViewIfNeeded();
    await q0.click();
    assert.equal(await q0.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#faq-a-0').getAttribute('aria-hidden'), null);
    await page.waitForTimeout(400);
    assert.ok((await page.locator('#faq-a-0').boundingBox()).height > 20, 'FAQ answer should expand');
    await q1.click();
    assert.equal(await q0.getAttribute('aria-expanded'), 'false', 'opening one FAQ closes the other');
    assert.equal(await q1.getAttribute('aria-expanded'), 'true');
    await q1.click();
    assert.equal(await q1.getAttribute('aria-expanded'), 'false');

    const carousel = page.locator('.reviews-carousel');
    await carousel.scrollIntoViewIfNeeded();
    await carousel.locator('button[aria-label="Next review"]').click();
    assert.match(await carousel.getAttribute('class'), /is-manual/);
    assert.ok(await carousel.locator('.reviews-manual').isVisible(), 'manual track should show');
    assert.match(await carousel.locator('[aria-live]').innerText(), /^Review 2 of \d+, from /);
    await carousel.locator('.carousel-btn--toggle').click();
    assert.doesNotMatch(await carousel.getAttribute('class'), /is-manual/);

    const results = page.locator('.results-marquee-wrap');
    await results.locator('.carousel-btn--toggle').click();
    assert.match(await results.getAttribute('class'), /is-paused/);
    assert.equal(await results.locator('.carousel-btn--toggle').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('homepage reviews start in manual mode for reduced-motion visitors', async () => {
  const { page, context } = await open('/', VIEWPORTS.phone, { reducedMotion: 'reduce' });
  try {
    assert.match(await page.locator('.reviews-carousel').getAttribute('class'), /is-manual/);
  } finally {
    await context.close();
  }
});

async function playVideo(page, video) {
  await page.waitForFunction(
    (v) => {
      const el = document.querySelector(v);
      return el && !el.paused && el.currentTime > 0 && el.readyState >= 2 && el.videoWidth > 0;
    },
    video,
    { timeout: 20000 }
  );
  return page.evaluate((v) => {
    const el = document.querySelector(v);
    return { src: new URL(el.currentSrc).pathname, w: el.videoWidth, h: el.videoHeight };
  }, video);
}

test('/programs/mens: the explainer and member-story videos play their local H.264 files', async () => {
  for (const viewport of Object.values(VIEWPORTS)) {
    const { page, context, errors } = await open('/programs/mens', viewport);
    try {
      // Explainer: native controls.
      const explainer = page.locator('.pp-explainer-video video');
      await explainer.scrollIntoViewIfNeeded();
      await explainer.evaluate((v) => {
        v.id = 'kf-test-explainer';
        v.muted = true;
        return v.play();
      });
      const a = await playVideo(page, '#kf-test-explainer');
      assert.equal(a.src, '/assets/lov/mens/video/mens-story-busy-men-720.mp4');
      assert.ok(a.w > 0 && a.h > 0);
      await explainer.evaluate((v) => v.pause());

      // Member stories: Lance's, Robbo's and Sean's vertical reels, then the original story, each through the page's own overlay.
      const stories = [
        ['[data-story="lance"] .pp-video--reel', 'kf-test-reel', '/assets/lov/mens/video/lance-member-story-720.mp4'],
        ['[data-story="robbo"] .pp-video--reel', 'kf-test-robbo', '/assets/lov/mens/video/robbo-member-story-720.mp4'],
        ['[data-story="sean"] .pp-video--reel', 'kf-test-sean', '/assets/lov/mens/video/sean-member-story-720.mp4'],
        ['.pp-video-wrap > .pp-video', 'kf-test-story', '/assets/lov/mens/video/mens-member-story-720.mp4'],
      ];
      for (const [sel, id, src] of stories) {
        const wrap = page.locator(sel);
        assert.equal(await wrap.count(), 1);
        await wrap.scrollIntoViewIfNeeded();
        await wrap.locator('video').evaluate((v, vid) => {
          v.id = vid;
          v.muted = true;
        }, id);
        await wrap.locator('.pp-video-overlay').click();
        const b = await playVideo(page, '#' + id);
        assert.equal(b.src, src);
        assert.ok(b.w > 0 && b.h > 0);
        assert.match(await wrap.getAttribute('class'), /playing/);
        await wrap.locator('video').evaluate((v) => v.pause());
      }

      // The hero background loop is the 480/720 pair.
      const hero = await page.$$eval('video[data-bg-loop] source', (s) => s.map((x) => new URL(x.src).pathname));
      assert.deepEqual(hero, ['/assets/lov/mens/video/mens-hero-480.mp4', '/assets/lov/mens/video/mens-hero-720.mp4']);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("/programs/womens: Maria's member-story reel plays its local H.264 file", async () => {
  for (const viewport of Object.values(VIEWPORTS)) {
    const { page, context, errors } = await open('/programs/womens', viewport);
    try {
      const wrap = page.locator('.pp-video--reel');
      assert.equal(await wrap.count(), 1);
      await wrap.scrollIntoViewIfNeeded();
      await wrap.locator('video').evaluate((v) => {
        v.id = 'kf-test-maria';
        v.muted = true;
      });
      await wrap.locator('.pp-video-overlay').click();
      const v = await playVideo(page, '#kf-test-maria');
      assert.equal(v.src, '/assets/lov/womens/video/maria-member-story-720.mp4');
      assert.ok(v.w > 0 && v.h > 0);
      assert.match(await wrap.getAttribute('class'), /playing/);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("/womens-club: Hannah's video plays from /assets/lov/videos/womens-club-hannah.mp4", async () => {
  for (const viewport of Object.values(VIEWPORTS)) {
    const { page, context, errors } = await open('/womens-club', viewport);
    try {
      const video = page.locator('#kfHannahVideo');
      await video.scrollIntoViewIfNeeded();
      await video.evaluate((v) => (v.muted = true));
      await page.locator('#kfHannahPlay').click();
      const v = await playVideo(page, '#kfHannahVideo');
      assert.equal(v.src, '/assets/lov/videos/womens-club-hannah.mp4');
      assert.ok(v.w > 0 && v.h > 0);
      assert.ok(!(await page.locator('#kfHannahPlay').isVisible()), 'play overlay should hide while playing');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('/5rm loads the standalone board and renders into #root', async () => {
  const { page, context, errors, response } = await open('/5rm');
  try {
    assert.equal(response.status(), 200);
    await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, null, { timeout: 30000 });
    assert.equal(await page.locator('.nav-wrapper, .kf-foot').count(), 0, '/5rm must not show the site header/footer');
    assert.deepEqual(
      errors.filter((e) => !/You are using the in-browser Babel transformer/.test(e)),
      []
    );
  } finally {
    await context.close();
  }
});
