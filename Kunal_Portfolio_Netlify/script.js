'use strict';

const header = document.querySelector('#header');
const menu = document.querySelector('#hamburger');
const nav = document.querySelector('#nav');
const links = [...nav.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
const back = document.querySelector('.back');
const compact = matchMedia('(max-width: 760px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
document.querySelector('#year').textContent = new Date().getFullYear();

function toggleMenu(open, restore = false) {
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  if (restore) menu.focus({preventScroll: true});
}

const menuOpen = () => menu.getAttribute('aria-expanded') === 'true';
menu.addEventListener('click', () => toggleMenu(!menuOpen()));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menuOpen()) {
    e.preventDefault();
    toggleMenu(false, true);
  }
});
document.addEventListener('click', e => {
  if (!menuOpen() || menu.contains(e.target)) return;
  if (e.target.closest('a') || !header.contains(e.target)) {
    toggleMenu(false, !e.target.closest('a,button,input,textarea'));
  }
});
document.addEventListener('focusin', e => {
  if (menuOpen() && !header.contains(e.target)) toggleMenu(false);
});
compact.addEventListener('change', () => {
  const active = document.activeElement;
  toggleMenu(false, compact.matches && nav.contains(active));
  if (!compact.matches && active === menu) {
    (nav.querySelector('[aria-current]') || links[0]).focus({preventScroll:true});
  }
});
document.documentElement.classList.add('enhanced');

// Follow the top of the reading area. The last section may be shorter than the viewport.
let queued = false;
function updatePosition() {
  queued = false;
  const boundary = header.offsetHeight + Math.min(130, innerHeight * .18);
  let selected = 0;
  sections.forEach((section, i) => {
    if (section.getBoundingClientRect().top <= boundary) selected = i;
  });
  if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) selected = sections.length - 1;
  links.forEach((a, i) => {
    if (i === selected) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  });
  back.classList.toggle('shown', scrollY > 400);
}
function schedulePosition() {
  if (!queued) requestAnimationFrame(updatePosition);
  queued = true;
}
window.addEventListener('scroll', schedulePosition, {passive:true});
window.addEventListener('resize', schedulePosition);
window.addEventListener('load', schedulePosition);
updatePosition();

// Elements start fully visible. Only newly entering items animate, once.
if ('IntersectionObserver' in window && !reduced.matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (reduced.matches) continue;
      const item = entry.target;
      item.classList.add('entered');
      const done = () => item.classList.remove('entered');
      item.addEventListener('animationend', done, {once:true});
      item.addEventListener('animationcancel', done, {once:true});
      item.addEventListener('focusin', done, {once:true});
    }
  }, {rootMargin:'0px 0px 40px'});
  document.querySelectorAll('.reveal').forEach(item => observer.observe(item));
  reduced.addEventListener('change', () => {
    if (reduced.matches) observer.disconnect();
  });
}

// Native fragment navigation also works with scripting disabled.
const subject = document.querySelector('#subject');
document.querySelectorAll('.service-card').forEach(card => {
  card.addEventListener('click', e => {
    if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || subject.value.trim() || subject.readOnly) return;
    subject.value = card.querySelector('h3').textContent.trim();
    subject.dispatchEvent(new Event('input', {bubbles:true}));
  });
});

// With no dialog support, the same anchors simply open the full image.
const viewer = document.querySelector('#viewer');
if (typeof viewer.showModal === 'function') {
  const close = viewer.querySelector('button');
  const slot = viewer.querySelector('.viewer-image');
  let opener;
  document.querySelectorAll('[data-preview]').forEach(card => {
    card.setAttribute('aria-haspopup','dialog');
    card.addEventListener('click', e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      opener = card;
      const full = card.querySelector('img').cloneNode();
      full.removeAttribute('id');
      full.loading = 'eager';
      full.src = card.href;
      slot.replaceChildren(full);
      viewer.querySelector('h2').textContent = card.querySelector('h3').textContent;
      viewer.querySelector('#preview-stack').textContent = card.querySelector('p').textContent;
      viewer.showModal();
      close.focus({preventScroll:true});
    });
  });
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('keydown', e => {
    // The close button is the only interactive element in this modal.
    if (e.key === 'Tab') {
      e.preventDefault();
      close.focus();
    }
  });
  viewer.addEventListener('click', e => {
    if (e.target !== viewer) return;
    const rect = viewer.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) viewer.close();
  });
  viewer.addEventListener('close', () => {
    // A queued close event can arrive after the next preview has opened.
    if (viewer.open) return;
    slot.replaceChildren();
    if (document.activeElement === document.body) opener?.focus({preventScroll:true});
  });
}

// Netlify Forms receives a standard URL-encoded POST. A failed request keeps the draft.
const form = document.querySelector('#contactForm');
const submit = form.querySelector('button[type="submit"]');
const caption = submit.querySelector('span');
const feedback = form.querySelector('#feedback');
const fallback = form.querySelector('.fallback');
const fields = [...form.querySelectorAll('label input[required],textarea')];
const message = form.querySelector('#message');
let sending = false;

form.addEventListener('input', () => {
  message.setCustomValidity(message.value && message.value.trim().length < 10 ?
    'Please enter at least 10 characters, excluding extra spaces.' : '');
  if (!sending) {
    feedback.textContent = '';
    fallback.hidden = true;
    caption.textContent = 'Send Message';
  }
});
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (sending || !form.reportValidity()) return;
  const body = new URLSearchParams(new FormData(form));
  body.set('form-name', form.getAttribute('name'));
  sending = true;
  submit.disabled = true;
  fields.forEach(field => field.readOnly = true);
  caption.textContent = 'Sending…';
  feedback.textContent = 'Sending your message…';
  fallback.hidden = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(form.action, {
      method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:body.toString(),
      signal:controller.signal
    });
    if (!response.ok) throw new Error('Submission failed');
    form.reset();
    feedback.textContent = 'Thank you. Your message was submitted.';
    caption.textContent = 'Send Message';
  } catch {
    feedback.textContent = 'We couldn’t confirm your submission. Your draft is still here. Try again or use email.';
    fallback.hidden = false;
    caption.textContent = 'Try Again';
  } finally {
    clearTimeout(timer);
    sending = false;
    fields.forEach(field => field.readOnly = false);
    submit.disabled = false;
  }
});
