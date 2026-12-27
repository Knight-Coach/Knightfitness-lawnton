# Knight Fitness Lawnton — agent instructions

Static Astro 7 + Tailwind CSS v4 site (AstroWind architecture) for Knight Fitness Lawnton, deployed on Vercel.
See [README.md](./README.md) for the file map and commands.

## Rules

- **Never invent content.** Copy, prices, timetables, reviews, coach bios, stats, addresses, phone numbers,
  embed URLs and tracking IDs must match the live site exactly. If something is missing, ask.
- Keep all 16 routes. URLs have no trailing slash (`trailingSlash: 'never'`, Vercel `cleanUrls`).
- Every page goes through `src/layouts/Layout.astro` (except `/5rm` and `/programs/youth`, which are standalone
  on purpose) so it gets its SEO tags and `kf-tracking.js`.
- Pages that embed the Knight Admin enquiry iframe must pass `enquiry` to `Layout` so `enquiry-form.js` loads.
- Accessibility is tested: WCAG 2.1 AA (axe, 0 serious/critical), no sideways scroll at 1440px and 390px, one
  `<h1>` per page, `alt` on images, `title` on iframes. Red text on white uses `#b91c1c`/`#c8161d` or darker.
- No React/Babel on content pages. Only `/5rm` uses the self-hosted React + Babel in `public/assets/vendor/`.
- Tailwind only scans `src/components` and `src/layouts` (see `src/assets/styles/tailwind.css`): the migrated
  page markup uses class names like `.container`/`.visible` that must not receive Tailwind utilities.
- Inline scripts in pages are `is:inline` so they ship byte-for-byte; `{`/`}` in page text are written as
  `&#123;`/`&#125;`.

## Before finishing

```bash
npm run build && npm test && npm run lighthouse
```

Don't commit `dist/` or `lighthouse-report.json`.
