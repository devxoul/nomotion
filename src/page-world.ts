/*
 * MAIN-world script (declared in manifest with `world: "MAIN"`). Patches
 * `Element.prototype.animate` so Web Animations API tweens on slide
 * elements collapse to zero duration. Native prototypes seen by Notion's
 * React code can only be patched from this world; the isolated content
 * script reaches us via a CustomEvent on `document`.
 *
 * The patch is toggleable: when the user disables the extension we
 * restore the original `animate` so cached references made AFTER
 * restoration get the real implementation. References cached BEFORE
 * restoration retain our wrapper, so the patched function checks the
 * `enabled` flag every call rather than relying on prototype identity.
 */

const TOGGLE_EVENT = '__notion_reduce_motion_toggle__';
const SLIDE_SELECTOR = '[data-slide-index]';
const FLAG = '__notionReduceMotionInstalled';

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win[FLAG]) return;
  win[FLAG] = true;

  let enabled = true;
  let scheduledCancel = false;
  let observer: MutationObserver | null = null;

  patchAnimate();
  document.addEventListener(TOGGLE_EVENT, onToggle as EventListener);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }

  function onToggle(event: CustomEvent<{ enabled?: unknown }>): void {
    const next = typeof event.detail?.enabled === 'boolean' ? event.detail.enabled : true;
    enabled = next;
    if (next) {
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
      if (!enabled || !isSlideRelated(this)) {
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

  function startObserver(): void {
    cancelSlideAnimations();
    ensureObserver();
  }

  function ensureObserver(): void {
    if (observer) return;
    observer = new MutationObserver((mutations) => {
      if (!enabled) return;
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
