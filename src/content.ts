/**
 * Defensive fallback for `content.css`. The stylesheet's
 * `transition: none !important` already beats Notion's *normal* inline
 * `transition: opacity 0.3s` per the CSS cascade; this script only matters
 * if Notion ever ships an inline `!important` transition, which CSS alone
 * cannot override.
 */

const SLIDE_SELECTOR = '[data-slide-index]';
const TRANSITION_RE = /(^|;)\s*transition\s*:[^;]*;?/gi;

function stripInlineTransition(el: HTMLElement): void {
  const inline = el.getAttribute('style');
  if (inline === null || !inline.toLowerCase().includes('transition')) return;

  const cleaned = inline.replace(TRANSITION_RE, '$1').trim();
  if (cleaned === inline) return;

  if (cleaned === '' || cleaned === ';') {
    el.removeAttribute('style');
  } else {
    el.setAttribute('style', cleaned);
  }
}

function scrubExisting(): void {
  const slides = document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR);
  for (const slide of slides) {
    stripInlineTransition(slide);
  }
}

function observe(): void {
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      const target = mutation.target;
      if (!(target instanceof HTMLElement)) continue;

      if (mutation.type === 'attributes' && mutation.attributeName === 'style') {
        if (target.matches(SLIDE_SELECTOR)) {
          stripInlineTransition(target);
        }
        continue;
      }

      if (mutation.type === 'childList') {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches(SLIDE_SELECTOR)) {
            stripInlineTransition(node);
          }
          for (const slide of node.querySelectorAll<HTMLElement>(SLIDE_SELECTOR)) {
            stripInlineTransition(slide);
          }
        }
      }
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style'],
  });
}

function start(): void {
  scrubExisting();
  observe();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
