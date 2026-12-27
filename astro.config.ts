import path from 'path';
import { fileURLToPath } from 'url';

import { defineConfig } from 'astro/config';

import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import compress from 'astro-compress';

import astrowind from './vendor/integration';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Pages that must stay out of the sitemap: confirmation / utility / redirect pages,
// noindex campaign pages, and pages the live site never listed.
const SITEMAP_EXCLUDE = /\/(thank-you|404|5rm|programs\/youth|42-hard|redcarpetevent)\/?$/;

export default defineConfig({
  site: 'https://www.knightfitness-lawnton.com.au',
  output: 'static',
  trailingSlash: 'never',
  build: {
    // /about -> about.html, served as /about by Vercel (cleanUrls: true, trailingSlash: false).
    format: 'file',
    // Keep every stylesheet as a cached /_astro/*.css file rather than inlining it per page.
    inlineStylesheets: 'never',
  },

  // Every navigation is a full static page load (no <ClientRouter />, no prefetch script),
  // so GA4, the Meta Pixel and the enquiry iframes initialise cleanly on each page.
  prefetch: false,

  integrations: [
    sitemap({
      filter: (page) => !SITEMAP_EXCLUDE.test(page),
    }),

    compress({
      // csso off on purpose: its parser doesn't understand the media range syntax
      // Tailwind v4 emits (`@media (width>=48rem)`). lightningcss parses it correctly.
      CSS: { csso: false, lightningcss: { minify: true } },
      HTML: {
        'html-minifier-terser': {
          removeAttributeQuotes: false,
          // Keep inline scripts (redirects, tracking hooks, page behaviour) byte-for-byte as written.
          minifyJS: false,
          minifyCSS: false,
        },
      },
      Image: false,
      // Vite already minifies the Astro bundles; public/ scripts (kf-tracking.js, enquiry-form.js, 5RM) ship as-is.
      JavaScript: false,
      SVG: false,
      Logger: 1,
    }),

    astrowind({
      config: './src/config.yaml',
    }),
  ],

  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '~': path.resolve(__dirname, './src'),
      },
    },
  },
});
