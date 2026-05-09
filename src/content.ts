/*
 * Content script (isolated world). Owns the user-toggleable layers and
 * forwards the full toggle state to page-world.ts via a CustomEvent on
 * `document`. Two independent toggles, both stored in chrome.storage.sync:
 *
 *   - reduceMotion (default ON):  kills CSS + WAAPI animations on slides.
 *   - disableSmoothScroll (default OFF): forces scroll-behavior: auto and
 *     instructs page-world.ts to coerce scroll API calls to behavior:
 *     'instant'.
 *
 * Each toggle owns one runtime-injected <style> element and (for motion)
 * one MutationObserver. The Web Animations API patch lives in the page
 * world because the isolated world cannot see Notion's prototype.
 */

import {
  DEFAULT_STATE,
  DISABLE_SMOOTH_SCROLL_DEFAULT,
  DISABLE_SMOOTH_SCROLL_KEY,
  REDUCE_MOTION_DEFAULT,
  REDUCE_MOTION_KEY,
  SLIDE_SELECTOR,
  TOGGLE_EVENT,
} from './shared.ts';
import type { ToggleEventDetail, ToggleState } from './shared.ts';

const MOTION_STYLE_ID = '__notion-reduce-motion-style__';
const SCROLL_STYLE_ID = '__notion-disable-smooth-scroll-style__';
const TRANSITION_RE = /(^|;)\s*transition[^:]*:[^;]*;?/gi;

const MOTION_RULES = `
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

const SCROLL_RULES = `
html,
body,
[class*='notion-scroller'],
[style*='overflow: auto'],
[style*='overflow-y: auto'],
[style*='overflow-x: auto'],
[style*='overflow:auto'],
[style*='overflow-y:auto'],
[style*='overflow-x:auto'] {
  scroll-behavior: auto !important;
}
`;

let scrubberObserver: MutationObserver | null = null;
const currentState: ToggleState = { ...DEFAULT_STATE };

void boot();

async function boot(): Promise<void> {
  const initial = await readState();
  applyState(initial);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;

    let dirty = false;
    if (REDUCE_MOTION_KEY in changes) {
      currentState.reduceMotion = readBoolean(changes[REDUCE_MOTION_KEY], REDUCE_MOTION_DEFAULT);
      dirty = true;
    }
    if (DISABLE_SMOOTH_SCROLL_KEY in changes) {
      currentState.disableSmoothScroll = readBoolean(
        changes[DISABLE_SMOOTH_SCROLL_KEY],
        DISABLE_SMOOTH_SCROLL_DEFAULT,
      );
      dirty = true;
    }
    if (dirty) applyState(currentState);
  });
}

async function readState(): Promise<ToggleState> {
  try {
    const result = await chrome.storage.sync.get([REDUCE_MOTION_KEY, DISABLE_SMOOTH_SCROLL_KEY]);
    return {
      reduceMotion: readValue(result[REDUCE_MOTION_KEY], REDUCE_MOTION_DEFAULT),
      disableSmoothScroll: readValue(
        result[DISABLE_SMOOTH_SCROLL_KEY],
        DISABLE_SMOOTH_SCROLL_DEFAULT,
      ),
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function readBoolean(change: chrome.storage.StorageChange | undefined, fallback: boolean): boolean {
  return readValue(change?.newValue, fallback);
}

function readValue(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

function applyState(state: ToggleState): void {
  currentState.reduceMotion = state.reduceMotion;
  currentState.disableSmoothScroll = state.disableSmoothScroll;
  setStyle(MOTION_STYLE_ID, MOTION_RULES, state.reduceMotion);
  setStyle(SCROLL_STYLE_ID, SCROLL_RULES, state.disableSmoothScroll);
  setScrubberEnabled(state.reduceMotion);
  notifyPageWorld(state);
}

function setStyle(id: string, css: string, enabled: boolean): void {
  const existing = document.getElementById(id);
  if (enabled) {
    if (existing) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = css;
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

function notifyPageWorld(state: ToggleState): void {
  const detail: ToggleEventDetail = state;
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
