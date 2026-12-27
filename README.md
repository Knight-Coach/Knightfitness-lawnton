# Knight Fitness Lawnton — website

The public site for Knight Fitness Lawnton (664 Gympie Road, Lawnton QLD 4501), live at
<https://www.knightfitness-lawnton.com.au>.

Built with [Astro 7](https://astro.build/) and Tailwind CSS v4 on the AstroWind architecture, as a fully static
site (`output: 'static'`) deployed on Vercel. Every word, price, time, review, photo, video and embed was
migrated verbatim from the previous hand-built site; do not paraphrase or invent copy.

| Path | What it is |
| --- | --- |
| `src/pages/` | One file per route (16): `/`, `/about`, `/contact`, `/reviews`, `/privacy`, `/thank-you`, `/404`, `/programs`, `/programs/mens`, `/programs/womens`, `/programs/bootcamp`, `/programs/youth` (redirect to Young Knights), `/womens-club`, `/42-hard`, `/redcarpetevent`, `/5rm` |
| `src/layouts/Layout.astro` | `<head>` (SEO, favicons, font preloads, `kf-tracking.js`), skip link, optional `enquiry-form.js` |
| `src/components/kf/` | `SiteHeader.astro` (desktop nav + Programs dropdown + mobile drawer) and `SiteFooter.astro` |
| `src/components/common/Metadata.astro` | Title, description, canonical, robots, Open Graph and Twitter tags |
| `src/styles/` | The Knight Fitness stylesheets from the live site (`lovable-home.css`, `program.css`), `site-header.css`, and one file per page in `pages/` |
| `src/scripts/home.ts` | Homepage behaviour (FAQ, reviews carousel, results marquee, sticky bar) — replaces the old React runtime |
| `src/navigation.ts` | Nav links, phone, email, address |
| `public/` | Photos, videos, fonts, favicons, `og-image.jpg`, `kf-tracking.js`, `components/enquiry-form.js`, the 5RM board |
| `apps-script/knight-5rm-save-back.gs` | Google Apps Script the 5RM board saves through |
| `vercel.json` | Astro build settings, clean URLs, redirects from old URLs, security + cache headers |

## Develop

```bash
npm ci
npm run dev          # http://localhost:4321
npm run build        # static site in dist/
npm run serve        # serve dist/ the way Vercel does (clean URLs, redirects, 404)
```

## Test

```bash
npx playwright install chromium   # once
npm run build
npm test             # all tests: 5RM board logic, static checks, browser checks
npm run test:static  # dist/ structure, SEO tags, redirects, headers, assets, no demo content
npm run test:browser # Chromium at 1440px and 390px: axe WCAG 2.1 AA, overflow, images, nav, videos, forms
npm run lighthouse   # Lighthouse on /, /programs/mens, /womens-club, /contact → lighthouse-report.json
```

The browser tests never touch the network: third-party requests are aborted and Knight Admin's
enquiry form is replaced by a stand-in that behaves like it. CI (`.github/workflows/ci.yml`) runs
the build, every test and Lighthouse on each push.

## Tracking and enquiries

- `/assets/kf-tracking.js?v=2` loads on every page from `<head>`: GA4 (`G-LPDJZ1128B`) and the Meta Pixel
  (`408666429737807`), plus `window.kfTrackLead()`.
- Pages that embed Knight Admin's enquiry form (`https://knight-agent.vercel.app/form/enquiry?embed=1&site=lawnton`)
  load `/components/enquiry-form.js?v=4` (pass `enquiry={{ program, launcher }}` to `Layout`). It sizes the iframe,
  fires one lead per sent enquiry, and opens the form in a sheet from any `[data-kf-open]` link.
- `/womens-club` books through LeadConnector (`/widget/booking/FfdgqBU0vOOHp5l0Riuy`); `/42-hard` uses the
  LeadConnector form `0FAMUVKPH48B1AQR75Mu` with `form_embed.js`.
