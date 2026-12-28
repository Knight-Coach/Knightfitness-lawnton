// Homepage behaviour. The markup is rendered statically by src/pages/index.astro;
// this only adds the sticky bar's hide-over-the-form rule and the form fade-in.

/* The sticky "Call / Contact us" bar steps aside over the contact form and the footer. */
function initStickyBar() {
  const bar = document.querySelector<HTMLElement>('.sticky-cta');
  if (!bar || !('IntersectionObserver' in window)) return;
  const links = bar.querySelectorAll<HTMLAnchorElement>('a');
  const covered = new Set<Element>();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? covered.add(e.target) : covered.delete(e.target)));
    const hidden = covered.size > 0;
    bar.classList.toggle('is-hidden', hidden);
    if (hidden) bar.setAttribute('aria-hidden', 'true');
    else bar.removeAttribute('aria-hidden');
    links.forEach((a) => (hidden ? a.setAttribute('tabindex', '-1') : a.removeAttribute('tabindex')));
  });
  document.querySelectorAll('#contact .contact-form-wrap, footer').forEach((el) => io.observe(el));
}

/* Inline enquiry form: drop the skeleton and fade the frame in once it loads.
   (Height and kfTrackLead are handled by /components/enquiry-form.js.) */
function initEnquiryFrame() {
  const frame = document.getElementById('kf-enquiry-home') as HTMLIFrameElement | null;
  if (!frame) return;
  const done = () => {
    frame.style.opacity = '1';
    const wrap = frame.closest<HTMLElement>('.ghl-form-frame-wrap');
    if (wrap) wrap.style.minHeight = '0';
    wrap?.querySelector('.ghl-form-skeleton')?.remove();
  };
  frame.addEventListener('load', done, { once: true });
}

initStickyBar();
initEnquiryFrame();
