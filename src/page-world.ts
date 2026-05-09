/*
 * MAIN-world script. Owns two independently toggleable patches:
 *
 *   - reduceMotion: wraps Element.prototype.animate so WAAPI tweens on
 *     slide elements collapse to duration: 0.
 *   - disableSmoothScroll: wraps Element/Window scrollTo, scrollBy, and
 *     scrollIntoView so any options-object form is coerced to
 *     `behavior: 'instant'`. Calls without an options object inherit
 *     scroll-behavior from CSS (the content script forces it to `auto`).
 *
 * Both wrappers stay installed for the lifetime of the page and gate
 * their behaviour on the `state` flags rather than swapping prototypes
 * back. References Notion's React code captured before disabling still
 * honour the off state, which prototype-restoration cannot guarantee.
 */

import {
  DEFAULT_STATE,
  SLIDE_SELECTOR,
  TOGGLE_EVENT,
  type ToggleEventDetail,
  type ToggleState,
} from './shared.ts';

const FLAG = '__notionReduceMotionInstalled';

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win[FLAG]) return;
  win[FLAG] = true;

  const state: ToggleState = { ...DEFAULT_STATE };
  let scheduledCancel = false;
  let observer: MutationObserver | null = null;

  patchAnimate();
  patchScrollMethods();
  document.addEventListener(TOGGLE_EVENT, onToggle as EventListener);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }

  function onToggle(event: CustomEvent<Partial<ToggleEventDetail>>): void {
    const detail = event.detail ?? {};
    state.reduceMotion =
      typeof detail.reduceMotion === 'boolean' ? detail.reduceMotion : DEFAULT_STATE.reduceMotion;
    state.disableSmoothScroll =
      typeof detail.disableSmoothScroll === 'boolean'
        ? detail.disableSmoothScroll
        : DEFAULT_STATE.disableSmoothScroll;

    if (state.reduceMotion) {
      cancelSlideAnimations();
      ensureObserver();
    } else {
      observer?.disconnect();
      observer = null;
    }
  }

  function patchAnimate(): void {
    const originalAnimate = Element.prototype.animate;
    Element.prototype.animate = function patchedAnimate(
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      options?: number | KeyframeAnimationOptions,
    ): Animation {
      if (!state.reduceMotion || !isSlideRelated(this)) {
        return originalAnimate.call(this, keyframes, options);
      }
      const animation = originalAnimate.call(this, keyframes, zeroTiming(options));
      try {
        animation.finish();
      } catch {
        try {
          animation.cancel();
        } catch {
          /* best effort */
        }
      }
      return animation;
    };
  }

  function patchScrollMethods(): void {
    patchScrollOnPrototype(
      Element.prototype as unknown as Record<string, unknown>,
      'scrollTo',
      'options',
    );
    patchScrollOnPrototype(
      Element.prototype as unknown as Record<string, unknown>,
      'scrollBy',
      'options',
    );
    patchScrollOnPrototype(
      Element.prototype as unknown as Record<string, unknown>,
      'scrollIntoView',
      'intoView',
    );
    patchScrollOnInstance(window, 'scrollTo');
    patchScrollOnInstance(window, 'scrollBy');
  }

  type ArgKind = 'options' | 'intoView';

  function patchScrollOnPrototype(
    proto: Record<string, unknown>,
    method: string,
    kind: ArgKind,
  ): void {
    const original = proto[method] as ((...args: unknown[]) => unknown) | undefined;
    if (typeof original !== 'function') return;
    proto[method] = function patched(this: unknown, ...args: unknown[]) {
      if (state.disableSmoothScroll) coerceArgs(args, kind);
      return Reflect.apply(original, this, args);
    };
  }

  function patchScrollOnInstance(target: Window, method: 'scrollTo' | 'scrollBy'): void {
    const original = target[method] as ((...args: unknown[]) => unknown) | undefined;
    if (typeof original !== 'function') return;
    target[method] = function patched(...args: unknown[]) {
      if (state.disableSmoothScroll) coerceArgs(args, 'options');
      return Reflect.apply(original, target, args);
    } as typeof target.scrollTo;
  }

  function coerceArgs(args: unknown[], kind: ArgKind): void {
    if (args.length === 0) return;
    const first = args[0];
    if (kind === 'intoView' && typeof first === 'boolean') return;
    if (typeof first !== 'object' || first === null) return;
    (first as ScrollOptions).behavior = 'instant';
  }

  function startObserver(): void {
    if (state.reduceMotion) {
      cancelSlideAnimations();
    }
    ensureObserver();
  }

  function ensureObserver(): void {
    if (!state.reduceMotion || observer) return;
    observer = new MutationObserver((mutations) => {
      if (!state.reduceMotion) return;
      for (const m of mutations) {
        if (m.type === 'attributes' && m.target instanceof Element && isSlideRelated(m.target)) {
          scheduleCancel();
          return;
        }
        if (m.type === 'childList') {
          for (const node of m.addedNodes) {
            if (
              node instanceof Element &&
              (node.matches(SLIDE_SELECTOR) || node.querySelector(SLIDE_SELECTOR))
            ) {
              scheduleCancel();
              return;
            }
          }
        }
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'aria-hidden'],
    });
  }

  function scheduleCancel(): void {
    if (scheduledCancel) return;
    scheduledCancel = true;
    queueMicrotask(() => {
      scheduledCancel = false;
      cancelSlideAnimations();
    });
  }

  function cancelSlideAnimations(): void {
    for (const slide of document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR)) {
      const anims =
        typeof slide.getAnimations === 'function' ? slide.getAnimations({ subtree: true }) : [];
      for (const anim of anims) {
        try {
          anim.cancel();
        } catch {
          /* best effort */
        }
      }
    }
  }

  function isSlideRelated(node: unknown): node is Element {
    return node instanceof Element && node.closest(SLIDE_SELECTOR) !== null;
  }

  function zeroTiming(
    options: number | KeyframeAnimationOptions | undefined,
  ): KeyframeAnimationOptions {
    const base = typeof options === 'object' && options !== null ? options : {};
    return { ...base, duration: 0, delay: 0, endDelay: 0, iterations: 1 };
  }
})();
