/*
 * Content script (isolated world). Owns the user-toggleable layers:
 *
 *   - Layer 1: a runtime-injected <style> element with !important rules
 *     killing CSS transitions/animations on slide elements. Removed when
 *     the toggle is off.
 *   - Layer 3: a MutationObserver that scrubs inline `transition` from
 *     [data-slide-index] elements rewritten by Notion's React tree.
 *     Disconnected when the toggle is off.
 *
 * Layer 2 (Web Animations API patch) lives in `page-world.ts` which runs
 * in the page's MAIN world. We notify it via a CustomEvent on `document`
 * because the isolated world cannot reach page JS prototypes.
 */

import { DEFAULT_ENABLED, SLIDE_SELECTOR, STORAGE_KEY, TOGGLE_EVENT } from './shared.ts';
import type { ToggleEventDetail } from './shared.ts';

const STYLE_ID = '__notion-reduce-motion-style__';
const TRANSITION_RE = /(^|;)\s*transition[^:]*:[^;]*;?/gi;

const STYLE_RULES = `
[data-slide-index],
[data-slide-index] *,
[style*='transition'][style*='opacity'] {
  transition: none !important;
  transition-property: none !important;
  transition-duration: 0s !important;
  transition-delay: 0s !important;
  animation: none !important;
  animation-duration: 0s !important;
  animation-delay: 0s !important;
}
`;

let scrubberObserver: MutationObserver | null = null;

void boot();

async function boot(): Promise<void> {
  const initial = await readEnabled();
  applyEnabled(initial);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const change = changes[STORAGE_KEY];
    if (!change) return;
    const next = typeof change.newValue === 'boolean' ? change.newValue : DEFAULT_ENABLED;
    applyEnabled(next);
  });
}

async function readEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.sync.get(STORAGE_KEY);
    const value = result[STORAGE_KEY];
    return typeof value === 'boolean' ? value : DEFAULT_ENABLED;
  } catch {
    return DEFAULT_ENABLED;
  }
}

function applyEnabled(enabled: boolean): void {
  setStyleEnabled(enabled);
  setScrubberEnabled(enabled);
  notifyPageWorld(enabled);
}

function setStyleEnabled(enabled: boolean): void {
  const existing = document.getElementById(STYLE_ID);
  if (enabled) {
    if (existing) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE_RULES;
    (document.head ?? document.documentElement).appendChild(style);
  } else {
    existing?.remove();
  }
}

function setScrubberEnabled(enabled: boolean): void {
  if (enabled) {
    if (scrubberObserver) return;
    scrubExisting();
    scrubberObserver = new MutationObserver(handleMutations);
    scrubberObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style'],
    });
  } else {
    scrubberObserver?.disconnect();
    scrubberObserver = null;
  }
}

function notifyPageWorld(enabled: boolean): void {
  const detail: ToggleEventDetail = { enabled };
  document.dispatchEvent(new CustomEvent(TOGGLE_EVENT, { detail }));
}

function handleMutations(mutations: MutationRecord[]): void {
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
}

function scrubExisting(): void {
  for (const slide of document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR)) {
    stripInlineTransition(slide);
  }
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
