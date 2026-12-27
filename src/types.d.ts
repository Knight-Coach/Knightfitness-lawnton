export interface MetaData {
  /** Full <title> (no template is applied). */
  title: string;
  description: string;
  /** Path or absolute URL; defaults to the page's own URL. */
  canonical?: string;
  /** Raw robots value, e.g. "noindex, follow". Omitted = indexable. */
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogType?: string;
  /** Path under public/ or absolute URL. Defaults to /og-image.jpg. */
  ogImage?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  twitterTitle?: string;
  twitterDescription?: string;
  themeColor?: string;
}

export interface EnquiryOptions {
  /** data-program for /components/enquiry-form.js (e.g. "mens-club"). */
  program?: string | null;
  /** Adds the floating "Message us" launcher. */
  launcher?: boolean;
}
