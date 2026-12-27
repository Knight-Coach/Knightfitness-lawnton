import { SITE } from 'astrowind:config';

/** Absolute canonical URL for a path, without a trailing slash (trailingSlash: 'never'). */
export const getCanonical = (path = '/'): string => {
  // build.format 'file' renders /about as about.html (served as /about by cleanUrls).
  path = path.replace(/(\/index)?\.html$/, '') || '/';
  const url = String(new URL(path, SITE.site));
  return path !== '/' && url.endsWith('/') ? url.slice(0, -1) : url;
};

/** Absolute URL for a public asset (Open Graph images etc.). */
export const getAbsoluteUrl = (path: string): string => (/^https?:\/\//.test(path) ? path : String(new URL(path, SITE.site)));
