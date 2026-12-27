// Homepage behaviour, in place of the old React runtime (AppContentV5.jsx).
// The markup is rendered statically by src/pages/index.astro; this only adds interaction.

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* Reveal-on-scroll for cards and section headers. */
function initReveal() {
  const els = document.querySelectorAll('.stat-item, .program-card, .google-review, .section-header');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('visible'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('visible')),
    { threshold: 0.15 }
  );
  els.forEach((el) => io.observe(el));
}

/* The sticky "Get in touch" bar steps aside over the contact form and the footer. */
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

/* FAQ accordion: one answer open at a time. */
function initFaq() {
  const items = Array.from(document.querySelectorAll<HTMLElement>('.faq-item'));
  const setOpen = (item: HTMLElement, open: boolean) => {
    item.classList.toggle('open', open);
    item.querySelector('.faq-question')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    const answer = item.querySelector('.faq-answer');
    if (open) answer?.removeAttribute('aria-hidden');
    else answer?.setAttribute('aria-hidden', 'true');
  };
  items.forEach((item) => {
    item.querySelector('.faq-question')?.addEventListener('click', () => {
      const open = !item.classList.contains('open');
      items.forEach((other) => setOpen(other, other === item ? open : false));
    });
  });
}

/* Member results marquee: decorative motion with a Pause control (WCAG 2.2.2). */
function initResultsMarquee() {
  document.querySelectorAll<HTMLElement>('.results-marquee-wrap').forEach((wrap) => {
    const btn = wrap.querySelector<HTMLButtonElement>('.carousel-btn--toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const paused = !wrap.classList.contains('is-paused');
      wrap.classList.toggle('is-paused', paused);
      btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      btn.innerHTML = `${paused ? 'Play' : 'Pause'}<span class="sr-only"> member results slideshow</span>`;
    });
  });
}

/* Reviews: auto-scrolling marquee, or (after any control, an arrow key, or with
   prefers-reduced-motion) a manual, swipeable one-row carousel with a live region. */
function initReviewCarousel() {
  document.querySelectorAll<HTMLElement>('.reviews-carousel').forEach((carousel) => {
    const marquee = carousel.querySelector<HTMLElement>('.reviews-marquee');
    const [prev, toggle, next] = Array.from(carousel.querySelectorAll<HTMLButtonElement>('.carousel-controls .carousel-btn'));
    const live = carousel.querySelector<HTMLElement>('[aria-live]');
    if (!marquee || !prev || !toggle || !next) return;
    const label = carousel.getAttribute('aria-label') || 'Reviews';

    // The real cards (each marquee row repeats its cards, aria-hidden, for the seamless loop).
    const cards = Array.from(marquee.querySelectorAll<HTMLElement>('.google-review:not([aria-hidden="true"])'));
    const total = cards.length;
    let track: HTMLElement | null = null;
    let index = 0;

    const buildTrack = () => {
      const t = document.createElement('div');
      t.className = 'reviews-manual';
      t.tabIndex = 0;
      t.setAttribute('aria-label', `${label}: use the arrow keys to move between reviews`);
      cards.forEach((card, i) => {
        const c = card.cloneNode(true) as HTMLElement;
        c.classList.add('visible');
        c.setAttribute('aria-label', `${i + 1} of ${total}`);
        t.appendChild(c);
      });
      t.addEventListener(
        'scroll',
        () => {
          const center = t.scrollLeft + t.clientWidth / 2;
          let best = 0;
          let min = Infinity;
          Array.from(t.children).forEach((c, i) => {
            const el = c as HTMLElement;
            const d = Math.abs(el.offsetLeft - t.offsetLeft + el.offsetWidth / 2 - center);
            if (d < min) {
              min = d;
              best = i;
            }
          });
          index = best;
        },
        { passive: true }
      );
      return t;
    };

    const setManual = (manual: boolean) => {
      carousel.classList.toggle('is-manual', manual);
      toggle.setAttribute('aria-pressed', manual ? 'true' : 'false');
      toggle.innerHTML = `${manual ? 'Auto-scroll' : 'Pause'}<span class="sr-only"> reviews</span>`;
      if (manual && !track) {
        track = buildTrack();
        marquee.after(track);
      }
      marquee.hidden = manual;
      if (track) track.hidden = !manual;
      if (live) live.textContent = '';
    };

    const show = (i: number) => {
      index = (i + total) % total;
      setManual(true);
      const card = track?.children[index] as HTMLElement | undefined;
      if (track && card) {
        track.scrollTo({
          left: card.offsetLeft - track.offsetLeft - (track.clientWidth - card.offsetWidth) / 2,
          behavior: reduceMotion() ? 'auto' : 'smooth',
        });
      }
      const name = cards[index]?.querySelector('.review-name')?.textContent || '';
      if (live) live.textContent = `Review ${index + 1} of ${total}, from ${name}`;
    };

    prev.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));
    toggle.addEventListener('click', () => setManual(!carousel.classList.contains('is-manual')));
    carousel.addEventListener('keydown', (e) => {
      const keys: Record<string, () => void> = {
        ArrowRight: () => show(index + 1),
        ArrowLeft: () => show(index - 1),
        Home: () => show(0),
        End: () => show(total - 1),
      };
      const fn = keys[e.key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    });
    if (reduceMotion()) setManual(true);
  });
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

initReveal();
initStickyBar();
initFaq();
initResultsMarquee();
initReviewCarousel();
initEnquiryFrame();
