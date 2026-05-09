/*
 * Content script (isolated world).
 *
 * Layer 1 — `content.css` (loaded by manifest) kills CSS transitions and
 *   CSS animations on slide elements. Sufficient when Notion drives the
 *   animation with the `transition` property the inline `style` exposes.
 *
 * Layer 2 — Inject `page-world.js` into the page's MAIN world so it can
 *   patch `Element.prototype.animate` and cancel WAAPI animations that
 *   CSS cannot reach. Content scripts cannot do this from the isolated
 *   world.
 *
 * Layer 3 — Strip the inline `transition` declaration from any slide
 *   element whose `style` attribute is rewritten by Notion's React tree.
 *   Belt-and-braces in case a Notion build ever ships an inline
 *   `!important` transition (which would beat our stylesheet).
 */

const SLIDE_SELECTOR = '[data-slide-index]';
const TRANSITION_RE = /(^|;)\s*transition[^:]*:[^;]*;?/gi;

injectPageWorldScript();
startInlineStyleScrubber();

function injectPageWorldScript(): void {
  const url = chrome.runtime.getURL('page-world.js');
  const script = document.createElement('script');
  script.src = url;
  script.async = false;
  script.addEventListener('load', () => {
    script.remove();
  });
  (document.head || document.documentElement).appendChild(script);
}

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
  for (const slide of document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR)) {
    stripInlineTransition(slide);
  }
}

function startInlineStyleScrubber(): void {
  const run = (): void => {
    scrubExisting();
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
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
}
